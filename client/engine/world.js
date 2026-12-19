import { TileCache } from './cache.js';
import { TileAdmissions, tileResultWeight } from './admissions.js';
import { CollisionWorld } from './collision.js';
import { TILE_SIZE } from '../../shared/enums.js';
import { tileOf } from '../../shared/geo.js';
import { planTiles, selectTiles, spawnRefinement, spawnTiles, tileKey, tileLeaves } from './lod.js';
import { WALK_HEIGHT } from './player.js';
import { compareTileRequests } from './pool.js';
import { urbanNeighbourhood } from './urban-neighbours.js';

const MIB = 1024 ** 2;
const SPAWN_BUDGET_MS = 5_000;
const ADMISSION_BUDGET_MS = 3;
const ADMISSIONS_PER_FRAME = 3;
const PROGRAM_WAIT_MS = 5_000;

function gpuBytes(payload) {
  const views = new Set();
  for (const mesh of payload.meshes) {
    for (const data of [mesh.positions, mesh.normals, mesh.uvs, mesh.colors, mesh.indices]) if (data) views.add(data);
    for (const attribute of Object.values(mesh.attrs ?? {})) views.add(attribute.array);
  }
  for (const batch of payload.instances ?? []) {
    views.add(batch.matrices);
    if (batch.colors) views.add(batch.colors);
  }
  let bytes = 0;
  for (const view of views) bytes += view.byteLength;
  if (payload.bitmap) bytes += Math.ceil(payload.bitmap.width * payload.bitmap.height * (4 + 4 / 3));
  return bytes;
}

export class World {
  #results = new TileAdmissions();
  #preparing = new Map();
  #failed = new Set();
  #deferred = new Set();
  #roots = [];
  #signature = '';
  #lastE = Infinity;
  #lastN = Infinity;
  #currentL0 = null;
  #urbanKeys = new Set();
  #plan = { visible: new Map(), requests: new Map(), protectedKeys: new Set() };
  #collision = new CollisionWorld();
  #terrainReady = 0;
  #placeTiles = new Set();
  #revision = 0;
  #dirty = false;
  #startup = null;
  #waitForPrograms = true;

  constructor({ adapter, createPool, origin, mock = false, maxBytes = 512 * MIB, quality = 'ultra',
    profile, admissionClock = () => performance.now(), programWaitMs = PROGRAM_WAIT_MS }) {
    this.adapter = adapter;
    this.origin = origin;
    this.mock = mock;
    this.quality = quality;
    this.profile = profile;
    this.admissionClock = admissionClock;
    this.programWaitMs = programWaitMs;
    this.zone = 0;
    this.cache = new TileCache(maxBytes, tile => {
      const started = profile?.mark();
      this.#failed.delete(tile.key);
      if (tile.level === 0) this.#collision.remove(tile);
      this.#placeTiles.delete(tile);
      this.adapter.dispose(tile);
      profile?.record('tile.remove', started);
    });
    this.pool = createPool((request, data) => this.#results.push(request, data));
  }

  setZone(zone) {
    if (zone === this.zone) return;
    this.zone = zone;
    this.cache.clear();
    this.#plan.visible.clear();
    this.#lastE = Infinity;
    this.#failed.clear();
    this.#deferred.clear();
    this.#startup = null;
    this.#waitForPrograms = true;
    this.#urbanKeys.clear();
    this.#clearResults();
    this.#revision++;
    this.pool.sync(new Map());
  }

  setQuality(quality) {
    if (this.quality === quality) return;
    this.quality = quality;
    this.#revision++;
    this.#lastE = Infinity;
    this.#waitForPrograms = true;
    this.#failed.clear();
    this.#deferred.clear();
    this.#clearResults();
    if (this.#startup) {
      const { e, n } = this.#startup;
      this.#startup.focus = spawnRefinement(selectTiles(this.zone, e, n, quality));
      this.#startup.nearKeys = undefined;
    }
  }

  beginSpawn(e, n, now, measuredFrom = now) {
    this.#waitForPrograms = true;
    if (this.#failed.size) {
      this.#failed.clear();
      this.#refresh();
    }
    const nodes = spawnTiles(this.zone, e, n);
    const focus = spawnRefinement(selectTiles(this.zone, e, n, this.quality));
    this.#startup = { e, n, keys: new Map(nodes.map(node => [node.key, node])), started: now, measuredFrom,
      occupied: tileKey(this.zone, 0, ...tileOf(0, e, n)),
      focus, firstL0Ms: null, firstVisibleL0Ms: null, firstVisible9Ms: null, ringMs: null, nearReadyMs: null,
      pending: nodes.length, nearbyPending: focus.nearby.length, nearIncomplete: focus.nearby.length, nearFailed: 0 };
    this.#dirty = true;
  }

  retargetSpawn(e, n) {
    const startup = this.#startup;
    if (startup && startup.occupied !== tileKey(this.zone, 0, ...tileOf(0, e, n))) {
      this.beginSpawn(e, n, startup.started, startup.measuredFrom);
    }
  }

  rebase(e, n, force = false) {
    if (!this.origin.rebase(e, n, force)) return;
    const started = this.profile?.mark();
    for (const tile of this.cache.values()) this.adapter.position(tile, this.origin);
    for (const { tile } of this.#preparing.values()) this.adapter.position(tile, this.origin);
    this.profile?.record('tile.rebase', started);
  }

  #occupiedSpawn() {
    const startup = this.#startup;
    if (startup?.firstVisibleL0Ms === null && startup.occupied === this.#currentL0) {
      return startup.occupied;
    }
  }

  #refresh(replaced) {
    const previous = this.#plan.visible;
    const started = this.profile?.mark();
    this.#plan = planTiles(this.#roots, key => this.cache.has(key), previous, this.#failed);
    if (this.#startup?.active) {
      const { bases, parents } = this.#startup.focus;
      for (const key of [...bases.keys(), ...parents.keys()]) if (this.cache.has(key)) this.#plan.protectedKeys.add(key);
    }
    const occupied = this.#occupiedSpawn();
    if (occupied && this.cache.has(occupied)) this.#plan.protectedKeys.add(occupied);
    this.profile?.record('lod.plan', started);
    for (const key of previous.keys()) {
      if (this.#plan.visible.has(key)) continue;
      const at = this.profile?.mark();
      this.adapter.show(this.cache.peek(key), false);
      this.profile?.record('tile.hide', at);
    }
    for (const key of this.#plan.visible.keys()) {
      if (!previous.has(key) || replaced?.has(key)) {
        const at = this.profile?.mark();
        this.adapter.show(this.cache.peek(key), true);
        this.cache.touch(key);
        this.profile?.record('tile.show', at);
      }
    }
  }

  #spawnProgress(now) {
    const startup = this.#startup;
    if (!startup) return false;
    const elapsed = Math.max(0, now - startup.measuredFrom);
    if (startup.firstL0Ms === null && this.cache.has(startup.occupied)) startup.firstL0Ms = elapsed;
    if (startup.firstVisibleL0Ms === null && this.#plan.visible.has(startup.occupied)) startup.firstVisibleL0Ms = elapsed;
    if (startup.firstVisible9Ms === null) {
      let missing = 0;
      startup.nearbyPending = startup.focus.nearby.filter(node => {
        if (this.#plan.visible.has(node.key)) return false;
        if (this.#failed.has(node.key)) { missing++; return false; }
        return true;
      }).length;
      if (!startup.nearbyPending && !missing) startup.firstVisible9Ms = elapsed;
    }
    if (startup.nearReadyMs === null) this.#nearProgress(startup, elapsed);
    if (startup.ringMs === null) {
      let missing = 0;
      startup.pending = 0;
      for (const key of startup.keys.keys()) {
        if (this.cache.has(key)) continue;
        if (this.#failed.has(key)) missing++;
        else startup.pending++;
      }
      if (!startup.pending && !missing) startup.ringMs = elapsed;
    }
    return startup.nearbyPending > 0 && !this.#failed.has(startup.occupied) &&
      now - startup.started < SPAWN_BUDGET_MS;
  }

  // The nine level-0 tiles nearest the spawn are complete when each is on screen in its full build
  // (the extension that adds plugin content has arrived) at the current quality, or has failed.
  // Plugins build their per-tile content synchronously when a tile is shown, so this is the point
  // at which nothing more is coming for the area around the player.
  #nearProgress(startup, elapsed) {
    let incomplete = 0, failed = 0;
    for (const { key } of startup.focus.nearby) {
      if (this.#failed.has(key)) { failed++; continue; }
      const tile = this.#plan.visible.has(key) && this.cache.peek(key);
      if (!tile || !(tile.sea || tile.quality === this.quality && !tile.baseOnly)) incomplete++;
    }
    startup.nearIncomplete = incomplete;
    startup.nearFailed = failed;
    if (!incomplete && startup.firstVisibleL0Ms !== null) startup.nearReadyMs = elapsed;
  }

  #extension(key, startupActive) {
    if (startupActive || !this.#plan.visible.has(key)) return undefined;
    const tile = this.cache.peek(key);
    if (!tile || tile.sea || (tile.quality === this.quality && !tile.baseOnly)) return undefined;
    return tile.quality === this.quality;
  }

  #targets(time, startupActive, e, n) {
    const requests = new Map(this.#plan.requests);
    if (startupActive) {
      const { focus } = this.#startup;
      for (const [key, node] of focus.parents) {
        if (!this.cache.has(key) && node.children.some(child => !this.cache.has(child.key) && !this.#failed.has(child.key))) {
          requests.set(key, { ...node, essential: true, priority: 6 });
        }
      }
      for (const [key, node] of focus.bases) {
        if (this.cache.has(key)) {
          this.#plan.protectedKeys.add(key);
        } else {
          requests.set(key, { ...node, essential: true, priority: 3 });
        }
      }
    } else {
      for (const [key, node] of this.#plan.visible) {
        const extension = this.#extension(key, startupActive);
        if (extension !== undefined) {
          requests.set(key, { ...node, extension, essential: true,
            priority: extension ? -1 : 0 });
        }
      }
    }
    const occupied = this.#occupiedSpawn();
    if (occupied && !this.cache.has(occupied)) {
      requests.set(occupied, { ...this.#startup.keys.get(occupied), essential: true, priority: 7 });
    }
    const pluginIds = this.adapter.pluginIds?.();
    for (const [key, request] of requests) {
      const focus = startupActive ? this.#startup.focus : null;
      const priority = focus?.parents.has(key) ? 6 : focus?.scaffold.has(key) ? 3 : request.priority;
      requests.set(key, {
        ...request, priority, children: undefined, time, mock: this.mock, quality: this.quality, revision: this.#revision,
        baseOnly: Boolean(focus && (focus.bases.has(key) || (request.level <= 1 && focus.scaffold.has(key)))),
        landmarkIds: this.adapter.landmarkIds, pluginIds,
        ...(request.level === 0 && !request.extension && request.distance < TILE_SIZE[0] &&
          this.quality !== 'low' && Number.isFinite(e) && Number.isFinite(n) && { facadeEye: [e,n] }),
      });
    }
    return requests;
  }

  #clearResults() {
    this.#results.clear(data => { if (!data.stage) data.payload?.bitmap?.close(); });
    for (const { tile } of this.#preparing.values()) this.adapter.dispose(tile);
    this.#preparing.clear();
  }

  #releaseProgramWait(now) {
    for (const [key, entry] of this.#preparing) {
      if (!entry.weight || now < entry.deadline) continue;
      // One shared program can hold every tile's staging promise. Let the
      // per-mesh draw gate handle it for the rest of this visit.
      this.#waitForPrograms = false;
      for (const pending of this.#preparing.values()) this.#queuePrepared(pending);
      this.adapter.problem?.(key, 'Program preparation timed out; admitting tiles with the draw gate active');
      break;
    }
  }

  #queuePrepared(entry) {
    if (!entry?.weight) return false;
    const { request, data } = entry.completion;
    entry.weight = 0;
    entry.completion = null;
    this.#results.push(request, data);
    return true;
  }

  #watchPrograms(key, ticket, pending) {
    // A compiler promise can outlive an evicted or admitted tile. Keep only
    // the key and ticket in its callbacks, never the staged resources.
    const ready = () => {
      const current = this.#preparing.get(key);
      return current?.ticket === ticket && this.#queuePrepared(current);
    };
    Promise.resolve(pending).then(ready, error => {
      if (ready()) this.adapter.problem?.(key, error.message);
    });
  }

  update(e, n, time, now, budgetMs = ADMISSION_BUDGET_MS, admissionLimit = ADMISSIONS_PER_FRAME) {
    let dirty = this.#dirty;
    this.#dirty = false;
    const currentL0 = this.#startup?.firstVisibleL0Ms === null
      ? tileKey(this.zone, 0, ...tileOf(0, e, n)) : null;
    if (currentL0 !== this.#currentL0) {
      this.#currentL0 = currentL0;
      dirty = true;
    }
    if (Math.hypot(e - this.#lastE, n - this.#lastN) >= 24) {
      this.#lastE = e;
      this.#lastN = n;
      const at = this.profile?.mark();
      this.#roots = selectTiles(this.zone, e, n, this.quality);
      const leaves = tileLeaves(this.#roots);
      const signature = leaves.map(tile => tile.key).join(',');
      this.profile?.record('lod.select', at);
      if (signature !== this.#signature) {
        this.#signature = signature;
        this.#deferred.clear();
        this.#urbanKeys = new Set();
        if (!this.mock) for (const tile of leaves) {
          const urban = urbanNeighbourhood(tile);
          if (urban) this.#urbanKeys.add(urban.key);
        }
      }
      this.#refresh();
      dirty = true;
    }
    const startupActive = this.#spawnProgress(now);
    if (this.#startup && startupActive !== this.#startup.active) {
      this.#startup.active = startupActive;
      this.#refresh();
      dirty = true;
    }
    this.#releaseProgramWait(now);
    if (!dirty && !this.#results.length) return;
    let replan = false, replaced;
    this.#results.drain(compareTileRequests, (request, data) => {
      const key = request.key;
      const staged = data.stage;
      if (staged) {
        if (this.#preparing.get(key) !== staged) return;
        this.#preparing.delete(key);
      }
      const extension = this.#extension(key, startupActive);
      const focus = startupActive ? this.#startup.focus : null;
      const wanted = extension !== undefined || this.#plan.requests.has(key) || !this.cache.has(key) &&
        (key === this.#occupiedSpawn() || focus?.bases.has(key) || focus?.parents.has(key));
      if (!wanted || request.revision !== this.#revision || Boolean(request.extension) !== Boolean(extension)) {
        if (staged) this.adapter.dispose(staged.tile);
        else data.payload?.bitmap?.close();
        return;
      }
      if (data.type === 'error') {
        if (!data.reported) this.adapter.problem?.(key, data.message);
        this.#failed.add(key);
        replan = true;
        return;
      }
      if (data.type !== 'tile') return;
      this.#failed.delete(request.key);
      const old = this.cache.peek(request.key);
      const tile = staged?.tile ?? { ...data.payload, payload: data.payload, quality: request.quality, baseOnly: request.baseOnly };
      const at = this.profile?.mark();
      if (!staged && this.adapter.stage) {
        let pending;
        try { pending = this.adapter.stage(tile, this.origin, Boolean(request.extension)); }
        catch (error) {
          this.adapter.dispose(tile);
          this.adapter.problem?.(key, `Tile staging: ${error.message}`);
          this.#failed.add(key);
          replan = true;
          return;
        }
        data.stage = { tile, weight: tileResultWeight(data) };
        if (pending && this.#waitForPrograms) {
          const entry = data.stage;
          entry.deadline = now + this.programWaitMs;
          entry.ticket = Symbol();
          entry.completion = { request, data };
          this.#preparing.set(key, entry);
          this.#watchPrograms(key, entry.ticket, pending);
          this.profile?.record('tile.preparePrograms', at);
          return;
        }
        if (pending) Promise.resolve(pending).catch(error => this.adapter.problem?.(key, error.message));
      }
      if (request.extension && old) {
        this.adapter.extend(old, data.payload, data.stage?.tile);
        this.cache.grow(old.key, gpuBytes(data.payload));
        old.baseOnly = false;
        this.profile?.record('tile.extend', at);
        return;
      }
      if (!this.cache.admit(tile.key, tile, gpuBytes(tile), this.#plan.protectedKeys, request.essential, Boolean(old))) {
        if (data.stage) this.adapter.dispose(tile);
        else tile.bitmap?.close();
        this.#deferred.add(tile.key);
        return;
      }
      if (!data.stage) this.adapter.mount(tile, this.origin);
      if (tile.level === 0) {
        this.#collision.add(tile);
        this.#terrainReady++;
        if (tile.places.length) this.#placeTiles.add(tile);
      }
      this.profile?.record('tile.mount', at);
      // Protect new siblings until the single visibility commit below.
      this.#plan.protectedKeys.add(tile.key);
      replan = true;
      if (old) (replaced ??= new Set()).add(tile.key);
    }, { clock: this.admissionClock, budgetMs, limit: admissionLimit });
    if (replan) this.#refresh(replaced);
    const active = this.#spawnProgress(now);
    if (this.#startup && active !== this.#startup.active) {
      this.#startup.active = active;
      this.#refresh();
    }
    const at = this.profile?.mark();
    const requests = new Map();
    const available = new Set(this.#results.keys());
    const next = this.#targets(time, active, e, n);
    let compiling = 0;
    for (const [key, entry] of this.#preparing) {
      if (!next.has(key)) {
        this.#preparing.delete(key);
        this.adapter.dispose(entry.tile);
      } else compiling += entry.weight;
    }
    for (const [key, request] of next) {
      if (this.#failed.has(key) || this.#deferred.has(key) && !request.essential ||
          available.has(key) || this.#preparing.has(key)) continue;
      requests.set(key, request);
    }
    this.cache.trim(this.#plan.protectedKeys);
    const occupiedUrban = !this.mock && urbanNeighbourhood(next.get(this.#currentL0));
    const urbanKeys = occupiedUrban && !this.#urbanKeys.has(occupiedUrban.key)
      ? new Set([...this.#urbanKeys, occupiedUrban.key]) : this.#urbanKeys;
    this.pool.sync(requests, this.#results.weight + compiling, urbanKeys);
    this.profile?.record('lod.queue', at);
  }

  // Keys of the nine level-0 tiles nearest the current spawn (see #nearProgress), or an empty set.
  nearTileKeys() {
    const startup = this.#startup;
    if (!startup) return new Set();
    return startup.nearKeys ??= new Set(startup.focus.nearby.map(node => node.key));
  }

  get terrainRevision() { return this.#terrainReady; }
  get streamReady() {
    return this.#plan.requests.size === 0 && this.#results.length === 0 && this.#preparing.size === 0 && this.pool.pending === 0 &&
      [...this.#plan.visible.keys()].every(key => {
        const tile = this.cache.peek(key);
        return this.#failed.has(key) || tile?.sea || tile && tile.quality === this.quality && !tile.baseOnly;
      });
  }

  ground(e, n) { return this.#collision.ground(this.zone, e, n); }
  sampleGround(e, n) { return this.ground(e, n)?.h ?? null; }

  collideCircle(e, n, radius, feet, head, vehicle) {
    return this.#collision.collide(this.zone, e, n, radius, feet, head, vehicle);
  }

  spawn(e, n, radius, vehicle) {
    if (!this.ground(e, n)) return null;
    const safe = (x, y) => {
      const ground = this.ground(x, y);
      if (!ground || ground.water ||
          this.collideCircle(x, y, radius + 0.1, ground.h, ground.h + WALK_HEIGHT, vehicle).hit) return null;
      return { e: x, n: y, h: ground.h };
    };
    const exact = safe(e, n);
    if (exact) return exact;
    for (const distance of [2, 4, 8, 12, 20, 32, 48, 72, 108, 160, 240]) {
      for (let i = 0; i < 12; i++) {
        const angle = i * Math.PI / 6;
        const site = safe(e + Math.sin(angle) * distance, n + Math.cos(angle) * distance);
        if (site) return site;
      }
    }
    return null;
  }

  nearestPlace(e, n, maxDistance = Infinity) {
    let closest = '', distance = maxDistance;
    for (const tile of this.#placeTiles) {
      for (const place of tile.places) {
        const meters = Math.hypot(e - tile.originX - place.x, n - tile.originY - place.y);
        if (meters >= distance) continue;
        distance = meters;
        closest = place.name;
      }
    }
    return { name: closest, distance };
  }

  *mapPlaces() {
    for (const tile of this.#placeTiles) {
      for (const place of tile.places) {
        yield { name: place.name, zone: tile.zone, e: tile.originX + place.x, n: tile.originY + place.y };
      }
    }
  }

  debug(value) {
    this.adapter.setDebug(value);
    for (const tile of this.cache.values()) this.adapter.debug(tile);
  }

  stats() {
    const tiles = { 0: 0, 1: 0, 2: 0, 3: 0 };
    const visibleTiles = { ...tiles };
    for (const tile of this.cache.values()) tiles[tile.level]++;
    for (const tile of this.#plan.visible.values()) visibleTiles[tile.level]++;
    const preparing = [...this.#preparing.values()].reduce((count, entry) => count + Number(entry.weight > 0), 0);
    return { tiles, pending: this.pool.pending + this.#results.length + preparing, preparing, buffered: this.#results.length,
      memMB: this.cache.bytes / MIB,
      visibleTiles,
      startup: this.#startup && {
        budgetMs: SPAWN_BUDGET_MS, pending: this.#startup.pending, firstL0Ms: this.#startup.firstL0Ms,
        firstVisibleL0Ms: this.#startup.firstVisibleL0Ms, ringMs: this.#startup.ringMs,
        firstVisible9Ms: this.#startup.firstVisible9Ms, nearbyPending: this.#startup.nearbyPending,
        nearReady: this.#startup.nearReadyMs !== null, nearReadyMs: this.#startup.nearReadyMs,
        nearIncomplete: this.#startup.nearIncomplete, nearFailed: this.#startup.nearFailed,
        groundUnavailable: this.#failed.has(this.#startup.occupied) && !this.cache.has(this.#startup.occupied),
      } };
  }

  close() {
    this.pool.close();
    this.cache.clear();
    this.#clearResults();
    this.adapter.close?.();
  }
}
