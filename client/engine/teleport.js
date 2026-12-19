import { AREA, BF, LC, RF, ROAD, TILE_SIZE } from '../../shared/enums.js';
import { planBuildingArcades } from '../buildings/build.js';
import { planBuildingInfill } from '../buildings/infill.js';
import { SIDEWALK_WIDTH } from '../ground/roads.js';
import { hasSidewalk, roadWidth } from '../ground/styles.js';
import { buildingInput, hasBuildingInput } from './building-input.js';
import { buildingColliders, circlePolygonPush, CollisionWorld, inPolygon } from './collision.js';
import { tileKey } from './lod.js';
import { WALK_HEIGHT, WALK_RADIUS } from './player.js';
import { loadTile } from './tile-source.js';
import { isUrbanInfillTile, prepareUrbanBuildingInput } from './urban-neighbours.js';

export const TELEPORT_RADIUS = 150;
export const TELEPORT_CLEARANCE = 1.5;
const BLOCKED_SNAP_RADIUS = 60;
const EXACT_CLEARANCE = WALK_RADIUS + 0.1;
const UNVERIFIED_ALTITUDE = 3_000;
const FLIGHT_CLEARANCE = 25;
// Inferred urban plots can cross their owner tile's boundary.
const INFILL_EDGE_REACH = 24;
const PEDESTRIAN_ROADS = new Set([ROAD.LIVING_STREET, ROAD.PEDESTRIAN, ROAD.FOOTWAY, ROAD.PATH, ROAD.STEPS]);
const LOCAL_STREETS = new Set([ROAD.UNCLASSIFIED, ROAD.RESIDENTIAL, ROAD.SERVICE, ROAD.TRACK]);
const PEDESTRIAN_AREAS = new Set([AREA.PLAZA, AREA.FOOTWAY_AREA]);
const WATER_AREAS = new Set([AREA.WATER, AREA.SWIMMING_POOL, AREA.MARINA, AREA.SALT_PAN]);
const SLOPE_OFFSETS = [[-TELEPORT_CLEARANCE, 0], [TELEPORT_CLEARANCE, 0], [0, -TELEPORT_CLEARANCE], [0, TELEPORT_CLEARANCE]];
const clamp = (x, min, max) => Math.min(max, Math.max(min, x));

export function teleportTileRequests({ zone, e, n }, exact = false) {
  const size = TILE_SIZE[0], radius = exact ? EXACT_CLEARANCE : TELEPORT_RADIUS + TELEPORT_CLEARANCE;
  const requests = [];
  // Buildings are stored once, in the tile containing their bounding-box centre.
  for (let y = Math.floor((n - radius) / size) - 1; y <= Math.floor((n + radius) / size) + 1; y++) {
    for (let x = Math.floor((e - radius) / size) - 1; x <= Math.floor((e + radius) / size) + 1; x++) {
      requests.push({ zone, level: 0, x, y, key: tileKey(zone, 0, x, y) });
    }
  }
  return requests;
}

function boxFor(points, x, y) {
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (let i = 0; i < points.length; i += 2) {
    box.minX = Math.min(box.minX, x + points[i]);
    box.maxX = Math.max(box.maxX, x + points[i]);
    box.minY = Math.min(box.minY, y + points[i + 1]);
    box.maxY = Math.max(box.maxY, y + points[i + 1]);
  }
  return box;
}

function touches(box, x, y, margin) {
  return box.minX <= x + margin && box.maxX >= x - margin && box.minY <= y + margin && box.maxY >= y - margin;
}

function nearTarget(tile, { e, n }, margin = TELEPORT_RADIUS + TELEPORT_CLEARANCE) {
  const { originX: x, originY: y, size } = tile;
  return touches({ minX: x, minY: y, maxX: x + size, maxY: y + size }, e, n, margin);
}

function needsUrbanColliders(tile, target) {
  return nearTarget(tile, target, TELEPORT_RADIUS + TELEPORT_CLEARANCE + INFILL_EDGE_REACH) &&
    isUrbanInfillTile(tile);
}

function worldBounds(bounds, x, y) {
  return { minX: x + bounds.minX, minY: y + bounds.minY, maxX: x + bounds.maxX, maxY: y + bounds.maxY };
}

function segment(a, b, x, y) {
  const dx = x - a, dy = y - b, length = Math.hypot(dx, dy);
  if (!(length > 0)) return null;
  return { a, b, length, ux: dx / length, uy: dy / length,
    minX: Math.min(a, x), minY: Math.min(b, y), maxX: Math.max(a, x), maxY: Math.max(b, y) };
}

function localPoint(line, x, y) {
  const dx = x - line.a, dy = y - line.b;
  return [dx * line.ux + dy * line.uy, dy * line.ux - dx * line.uy];
}

function nearLine(line, x, y, margin) {
  if (!touches(line, x, y, margin)) return false;
  const [along, side] = localPoint(line, x, y);
  return Math.hypot(along - clamp(along, 0, line.length), side) < margin;
}

function terrainCeiling(tile, e, n) {
  const { originX, originY, size, terrain } = tile;
  const step = size / (terrain.n - 1), radius = TELEPORT_RADIUS + step;
  const minI = Math.max(0, Math.ceil((e - radius - originX) / step));
  const maxI = Math.min(terrain.n - 1, Math.floor((e + radius - originX) / step));
  const minJ = Math.max(0, Math.ceil((n - radius - originY) / step));
  const maxJ = Math.min(terrain.n - 1, Math.floor((n + radius - originY) / step));
  let ceiling = 0;
  for (let j = minJ; j <= maxJ; j++) {
    for (let i = minI; i <= maxI; i++) ceiling = Math.max(ceiling, terrain.heights[j * terrain.n + i]);
  }
  return ceiling;
}

export function coldBuildingColliders(tile, buildingRequest, styleRuralBuildings, {
  includeOutlines = true, planInfill = true,
} = {}) {
  let infillPlan, arcadePlans;
  if (hasBuildingInput(tile)) {
    const { ruralTile, buildingOpts } = buildingInput(tile, {
      detail: 1, level: 0, time: buildingRequest?.time, quality: buildingRequest?.quality,
    }, buildingRequest, styleRuralBuildings);
    if (planInfill) infillPlan = planBuildingInfill(ruralTile, buildingOpts);
    arcadePlans = planBuildingArcades(ruralTile, { ...buildingOpts, infillPlan });
  }
  return buildingColliders(tile, { includeOutlines, infillPlan, arcadePlans });
}

function collectFeatures(tiles, target, buildingRequest, styleRuralBuildings, urbanBuildingInputs) {
  const { zone, e, n } = target;
  const world = new CollisionWorld();
  const paths = [], pavements = [], plazas = [], water = [], barriers = [], traffic = [];
  const radius = TELEPORT_RADIUS + TELEPORT_CLEARANCE;
  let ceiling = 0;
  for (const tile of tiles) {
    if (tile?.zone !== zone || tile.level !== 0) continue;
    const { originX: x, originY: y, size } = tile;
    const nearTile = nearTarget(tile, target);
    const key = tileKey(zone, 0, tile.x, tile.y);
    let colliders = tile.colliders;
    if (colliders) {
      // Payload colliders omit outline buildings; a spawn must also avoid them.
      const outlines = tile.buildings?.filter(b => b.flags & BF.OUTLINE_HAS_PARTS) ?? [];
      if (outlines.length) colliders = [...colliders, ...buildingColliders({ ...tile, buildings: outlines }, { includeOutlines: true })];
    } else colliders = coldBuildingColliders(tile, urbanBuildingInputs?.get(key) ?? buildingRequest,
      styleRuralBuildings, { planInfill: nearTile || needsUrbanColliders(tile, target) });
    colliders = colliders.filter(({ bounds, topZ }) => {
      if (bounds && !touches(worldBounds(bounds, x, y), e, n, radius)) return false;
      ceiling = Math.max(ceiling, topZ);
      return true;
    });
    world.add({ ...tile, key, colliders });
    if (!nearTile) continue;
    ceiling = Math.max(ceiling, terrainCeiling(tile, e, n));
    for (const { cls, rings } of tile.areas) {
      if (!rings[0] || !PEDESTRIAN_AREAS.has(cls) && !WATER_AREAS.has(cls)) continue;
      const box = boxFor(rings[0], x, y);
      if (!touches(box, e, n, radius)) continue;
      (PEDESTRIAN_AREAS.has(cls) ? plazas : water).push({ ...box, x, y, rings });
    }
    for (const road of tile.roads) {
      const { cls, flags, pts } = road;
      if (flags & RF.TUNNEL) continue;
      const wall = cls === ROAD.WALL || cls === ROAD.CITY_WALL;
      const channel = cls >= ROAD.RIVER && cls <= ROAD.DRAIN;
      const pedestrian = PEDESTRIAN_ROADS.has(cls);
      const local = LOCAL_STREETS.has(cls);
      const carriageway = cls >= ROAD.MOTORWAY && cls <= ROAD.LINK && !pedestrian;
      if (!wall && !channel && !carriageway && !pedestrian) continue;
      const half = roadWidth(road, channel ? 'water' : undefined) / 2;
      for (let i = 2; i < pts.length; i += 2) {
        const line = segment(x + pts[i - 2], y + pts[i - 1], x + pts[i], y + pts[i + 1]);
        if (!line || !touches(line, e, n, radius + half + SIDEWALK_WIDTH)) continue;
        if (wall || channel) barriers.push({ ...line, half });
        if (flags & RF.BRIDGE) continue;
        if (pedestrian) {
          const inset = Math.max(0, half - TELEPORT_CLEARANCE);
          paths.push({ ...line, low: -inset, high: inset, surface: 'pedestrian' });
        }
        if (carriageway) {
          traffic.push({ ...line, half });
          const left = hasSidewalk(road, 1), right = hasSidewalk(road, -1);
          const inner = half + EXACT_CLEARANCE, outer = half + SIDEWALK_WIDTH - EXACT_CLEARANCE;
          if (left) pavements.push({ ...line, low: inner, high: outer, surface: 'sidewalk' });
          if (right) pavements.push({ ...line, low: -outer, high: -inner, surface: 'sidewalk' });
          if (local && !left && !right) paths.push({ ...line, low: 0, high: 0, surface: 'street' });
        }
      }
    }
  }
  return { world, paths, pavements, plazas, water, barriers, traffic, ceiling };
}

function sampleStrip(line, e, n, offer, radius) {
  const [along, side] = localPoint(line, e, n);
  const closest = clamp(along, 0, line.length), lateral = clamp(side, line.low, line.high);
  const width = line.high - line.low;
  function at(u, v) {
    offer(line.a + line.ux * u - line.uy * v, line.b + line.uy * u + line.ux * v);
  }
  at(closest, lateral);
  const start = Math.max(0, along - radius), end = Math.min(line.length, along + radius);
  if (end < start) return;
  const count = Math.ceil(end - start);
  for (let i = 0; i <= count; i++) {
    const u = count ? start + (end - start) * i / count : start;
    at(u, lateral);
    if (width > 0) at(u, (line.low + line.high) / 2);
    if (width > 2) {
      at(u, line.low);
      at(u, line.high);
    }
  }
}

function samplePlaza(area, e, n, offer, limit, searchRadius) {
  const [ring, ...holes] = area.rings;
  const sample = (x, y) => {
    const u = x - area.x, v = y - area.y;
    if (inPolygon(ring, holes, u, v) && !holes.some(hole => circlePolygonPush(u, v, 0.02, hole))) offer(x, y);
  };
  sample(e, n);
  for (const boundary of area.rings) {
    for (let i = 0, j = boundary.length - 2; i < boundary.length; j = i, i += 2) {
      const line = segment(area.x + boundary[j], area.y + boundary[j + 1],
        area.x + boundary[i], area.y + boundary[i + 1]);
      if (!line || !touches(line, e, n, limit)) continue;
      // The baked outer is CCW and holes are CW, so the interior is on the left.
      sampleStrip({ ...line, low: 0.06, high: 0.06 }, e, n, sample, limit);
    }
  }
  const radius = Math.min(limit, searchRadius());
  const startX = Math.max(Math.ceil(area.minX - e), -TELEPORT_RADIUS);
  const startY = Math.max(Math.ceil(area.minY - n), -TELEPORT_RADIUS);
  // Clip the search without shifting the original two-metre sample lattice.
  const minX = startX + 2 * Math.max(0, Math.ceil((-radius - startX) / 2));
  const minY = startY + 2 * Math.max(0, Math.ceil((-radius - startY) / 2));
  const maxX = Math.min(Math.floor(area.maxX - e), Math.floor(radius));
  const maxY = Math.min(Math.floor(area.maxY - n), Math.floor(radius));
  for (let y = minY; y <= maxY; y += 2) {
    for (let x = minX; x <= maxX; x += 2) {
      if (x * x + y * y <= radius * radius) sample(e + x, n + y);
    }
  }
}

function lookAt(location, target) {
  const de = target.e - location.e, dn = target.n - location.n;
  const eye = location.mode === 'walk' ? 1.68 : 0;
  const distance = Math.hypot(de, dn), dh = target.h - (location.h + eye);
  return {
    ...location,
    ...(distance > 0.01 && { yaw: Math.atan2(-de, dn) }),
    pitch: location.mode === 'walk' && distance <= 0.01 ? 0 : clamp(Math.atan2(dh, distance), -1.25, 1.25),
  };
}

export function findTeleportSpot(target, tiles, {
  exact = false, landmark, flightHeight, flightClearance = 1, faceTarget = false, buildingRequest, styleRuralBuildings,
  urbanBuildingInputs,
} = {}) {
  const { zone, e, n } = target;
  const { world, paths, pavements, plazas, water, barriers, traffic, ceiling } =
    collectFeatures(tiles, target, buildingRequest, styleRuralBuildings, urbanBuildingInputs);
  const ground = (x, y) => world.ground(zone, x, y);
  const targetGround = ground(e, n);
  const height = landmark?.heightM ?? 0;
  const aimE = landmark?.e ?? e, aimN = landmark?.n ?? n;
  const aimBase = landmark?.heightRef === 'sea' ? 0 : ground(aimE, aimN)?.h ?? landmark?.groundM ?? targetGround?.h ?? 0;
  const aim = { e: aimE, n: aimN, h: aimBase + (height ? height * 0.55 : 1.68) };
  const hitsBarrier = (x, y, radius) => barriers.some(line => nearLine(line, x, y, line.half + radius));

  function walkable(x, y, radius, open = false, arcade = false) {
    const at = ground(x, y);
    if (!at || at.water || !Number.isFinite(at.h)) return null;
    if (!world.dryDisk(zone, x, y, radius)) return null;
    if (open) {
      for (const [dx, dy] of SLOPE_OFFSETS) {
        if (Math.abs((ground(x + dx, y + dy)?.h ?? Infinity) - at.h) > radius) return null;
      }
    }
    if (water.some(area => touches(area, x, y, radius) &&
        circlePolygonPush(x - area.x, y - area.y, radius, area.rings[0], area.rings.slice(1)))) return null;
    if (hitsBarrier(x, y, radius)) return null;
    if (open && traffic.some(line => nearLine(line, x, y, line.half + radius))) return null;
    if (landmark?.mode === 'structure' && Math.hypot(x - aimE, y - aimN) < radius) return null;
    if (arcade ? world.overlaps(zone, x, y, radius, at.h, at.h + WALK_HEIGHT, true)
      : world.overlaps(zone, x, y, radius)) return null;
    return { e: x, n: y, h: at.h, mode: 'walk' };
  }

  if (Number.isFinite(flightHeight)) {
    const minimum = (targetGround?.water ? Math.max(0, targetGround.h) : targetGround?.h ?? 0) + flightClearance;
    const h = world.clearFlightHeight(zone, e, n, Math.max(minimum, flightHeight));
    return { e, n, h, mode: 'fly', surface: 'flight' };
  }
  const flight = () => lookAt({ e, n, h: Math.max(ceiling, aimBase + height) + FLIGHT_CLEARANCE, mode: 'fly' }, aim);
  const underArcade = targetGround && world.underArcade(zone, e, n, targetGround.h + WALK_HEIGHT);
  if (exact) {
    const point = walkable(e, n, EXACT_CLEARANCE, false, underArcade);
    return point ? { ...point, surface: 'exact' } : { ...flight(), surface: 'flight' };
  }
  if (underArcade) {
    const point = walkable(e, n, EXACT_CLEARANCE, false, true);
    if (point) return lookAt({ ...point, surface: 'arcade' }, aim);
  }

  const blocked = world.overlaps(zone, e, n, TELEPORT_CLEARANCE) || hitsBarrier(e, n, TELEPORT_CLEARANCE);
  let best, bestLine, bestDistance = Infinity, searchLimit = TELEPORT_RADIUS;
  function offer(x, y, surface, line) {
    const distance = (x - e) ** 2 + (y - n) ** 2;
    if (distance > searchLimit ** 2 || distance >= bestDistance) return;
    const location = walkable(x, y, TELEPORT_CLEARANCE, surface === 'open');
    if (!location) return;
    best = { ...location, surface };
    bestLine = line;
    bestDistance = distance;
  }
  function searchMapped(limit) {
    searchLimit = limit;
    for (const line of [...paths, ...pavements]) {
      if (!touches(line, e, n, limit + Math.max(Math.abs(line.low), Math.abs(line.high)))) continue;
      sampleStrip(line, e, n, (x, y) => offer(x, y, line.surface, line), limit);
    }
    for (const area of plazas) {
      if (bestDistance === 0) break;
      if (!touches(area, e, n, limit)) continue;
      samplePlaza(area, e, n, (x, y) => offer(x, y, 'pedestrian'), limit, () => Math.sqrt(bestDistance));
    }
  }
  if (blocked) searchMapped(BLOCKED_SNAP_RADIUS);
  if (!best) searchMapped(TELEPORT_RADIUS);
  if (!best) {
    offer(e, n, 'open');
    for (let y = -12; y <= 12 && bestDistance !== 0; y++) {
      for (let x = -12; x <= 12; x++) offer(e + x, n + y, 'open');
    }
    if (bestDistance > 12 ** 2) {
      for (let y = -TELEPORT_RADIUS; y <= TELEPORT_RADIUS; y += 2) {
        for (let x = -TELEPORT_RADIUS; x <= TELEPORT_RADIUS; x += 2) {
          if (Math.abs(x) > 12 || Math.abs(y) > 12) offer(e + x, n + y, 'open');
        }
      }
    }
  }
  if (!best) return { ...flight(), surface: 'flight' };
  const clearSteps = (ux, uy) => {
    let step = 1;
    for (; step <= 16; step++) {
      const distance = step * WALK_RADIUS;
      if (!walkable(best.e + ux * distance, best.n + uy * distance, WALK_RADIUS)) break;
    }
    return step;
  };
  if (!bestLine) {
    const view = lookAt(best, aim);
    if (!blocked || landmark || !Number.isFinite(view.yaw)) return view;
    // A square can lack a mapped street tangent. Turn towards its open side.
    let yaw = view.yaw, clearance = clearSteps(-Math.sin(yaw), Math.cos(yaw));
    for (let i = 1; i < 8 && clearance <= 16; i++) {
      const angle = view.yaw + i * Math.PI / 4;
      const steps = clearSteps(-Math.sin(angle), Math.cos(angle));
      if (steps > clearance) {
        yaw = Math.atan2(Math.sin(angle), Math.cos(angle));
        clearance = steps;
      }
    }
    return { ...view, yaw, pitch: 0 };
  }
  if (!blocked && (landmark || faceTarget)) return lookAt(best, aim);
  const dot = bestLine.ux * (e - best.e) + bestLine.uy * (n - best.n);
  let direction = dot < -0.01 ? -1 : 1;
  const { ux, uy } = bestLine;
  if (blocked && clearSteps(-ux * direction, -uy * direction) > clearSteps(ux * direction, uy * direction)) direction *= -1;
  return { ...best, yaw: Math.atan2(-ux * direction, uy * direction), pitch: 0 };
}

async function prepareColdUrbanInputs(tiles, requests, target, request, load, signal) {
  const owners = tiles.filter(tile => tile && !tile.colliders && hasBuildingInput(tile) &&
    needsUrbanColliders(tile, target));
  if (!owners.length) return undefined;
  const reads = new Map(requests.map(({ key }, i) => [key, tiles[i]]));
  const read = (address, waiting) => {
    if (!reads.has(address.key)) reads.set(address.key, Promise.resolve().then(() => load(address, waiting)));
    return reads.get(address.key);
  };
  const results = await Promise.all(owners.map(async tile => [
    tileKey(tile.zone, 0, tile.x, tile.y),
    await prepareUrbanBuildingInput(tile, request, read, signal),
  ]));
  return new Map(results);
}

export function connectTeleport(ctx, landmarks, mock, {
  scope = globalThis, load = loadTile, timeoutMs = 8_000,
} = {}) {
  const { events, player } = ctx;
  if (!events || !player) return () => {};
  let active, options, game, originalTeleport, wrappedTeleport, closed = false;

  function exposeOptions() {
    if (closed || game || scope.__game?.player !== player || typeof scope.__game.teleport !== 'function') return;
    game = scope.__game;
    originalTeleport = game.teleport;
    wrappedTeleport = (lat, lon, settings) => {
      const flying = settings?.mode === 'fly' || settings?.mode !== 'walk' && player.mode === 'fly';
      options = {
        exact: settings?.exact === true,
        flightHeight: flying ? (Number.isFinite(settings?.h) ? settings.h : player.h) : undefined,
        // settings.above: the least height above the ground for a flying arrival (the map's fast travel uses it).
        flightClearance: flying && Number.isFinite(settings?.above) ? Math.max(1, settings.above) : 1,
      };
      try {
        return originalTeleport(lat, lon) ? active?.done ?? true : false;
      } finally {
        options = undefined;
      }
    };
    game.teleport = wrappedTeleport;
  }

  function onTeleport({ detail: target }) {
    if (!target || !player.spawning || player.zone !== target.zone || player.e !== target.e || player.n !== target.n) return;
    // The shell publishes __game at the end of startup, after its first teleport event.
    if (!game) queueMicrotask(exposeOptions);
    active?.controller.abort();
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(timeoutMs)]);
    const { exact = false, flightHeight, flightClearance } = options ?? {};
    const faceTarget = !options;
    let landmark;
    if (!exact && flightHeight === undefined) {
      let landmarkDistance = 16;
      for (const entry of landmarks) {
        if (entry.zone !== target.zone) continue;
        const distance = Math.hypot(entry.e - target.e, entry.n - target.n);
        if (distance > landmarkDistance) continue;
        landmark = entry;
        landmarkDistance = distance;
      }
    }
    player.holdTeleport(UNVERIFIED_ALTITUDE);
    const done = (async () => {
      let location;
      try {
        const requests = teleportTileRequests(target, exact || flightHeight !== undefined);
        const decoded = await Promise.all(requests.map(request => load({ ...request, mock }, signal)));
        const { world } = ctx;
        const buildingRequest = { pluginIds: world?.adapter?.pluginIds?.(), landmarkIds: world?.adapter?.landmarkIds,
          quality: world?.quality, mock };
        const loaded = key => world?.cache?.peek(key);
        const tiles = decoded.map((tile, i) => {
          const payload = loaded(requests[i].key);
          return tile && payload?.colliders ? { ...tile, colliders: payload.colliders } : tile;
        });
        const [landscape, urbanBuildingInputs] = await Promise.all([
          buildingRequest.pluginIds?.includes('landscape') &&
            tiles.some(tile => tile && !tile.colliders && hasBuildingInput(tile))
            ? import('../landscape/build.js').catch(() => undefined) : undefined,
          !mock ? prepareColdUrbanInputs(tiles, requests, target, buildingRequest, load, signal) : undefined,
        ]);
        signal.throwIfAborted();
        location = findTeleportSpot(target, tiles, {
          exact, landmark, flightHeight, flightClearance, faceTarget, buildingRequest, urbanBuildingInputs,
          styleRuralBuildings: landscape?.styleRuralBuildings,
        });
        // A request that names the direction to face (the first spawn) keeps it when the player lands on foot nearby.
        if (Number.isFinite(target.yaw) && location?.mode === 'walk' &&
            Math.hypot(location.e - target.e, location.n - target.n) < 15) location = { ...location, yaw: target.yaw, pitch: 0 };
      } catch {
        location = { e: target.e, n: target.n, h: Math.max(flightHeight ?? 0, UNVERIFIED_ALTITUDE),
          mode: 'fly', ...(flightHeight === undefined && { pitch: -1.25 }) };
      }
      if (controller.signal.aborted || !player.finishTeleport(target, location)) return false;
      ctx.world?.retargetSpawn(location.e, location.n);
      return true;
    })();
    active = { controller, done };
  }
  events.addEventListener('teleport', onTeleport);
  return () => {
    closed = true;
    active?.controller.abort();
    events.removeEventListener('teleport', onTeleport);
    if (game && game.teleport === wrappedTeleport) game.teleport = originalTeleport;
  };
}
