import { LC, PT, TILE_SIZE } from '../../shared/enums.js';
import { abortable } from '../../shared/regional-data.js';
import { planBuildingInfill, planUrbanBuildingInfill } from '../buildings/infill.js';
import { buildingInput, hasBuildingInput } from '../engine/building-input.js';
import { buildingColliders, sampleTerrain } from '../engine/collision.js';
import { loadTile } from '../engine/tile-source.js';
import { prepareUrbanBuildingInput } from '../engine/urban-neighbours.js';
import { importPlugin, PLUGIN_IDS } from '../plugins.js';
import { meshBounds } from './bounds.js';
import { fallbackBlocks, fallbackBuildings, fallbackRoads, fallbackTerrain, seaMesh } from './fallback.js';
import { mergeTileInstances, mergeTileMeshes } from './merge.js';
import { timeStage } from './timing.js';
import { canShareUrbanGeometry, UrbanTileCache } from './urban-cache.js';

const optional = promise => promise.catch(() => null);
const pluginImports = new Map(), failedBuilders = new Set();
let groundImport, buildingImport, propImport;

function reportBuilder(id, phase, error) {
  if (failedBuilders.has(id)) return;
  failedBuilders.add(id);
  console.warn(`Tile plugin ${id} (${phase}):`, error);
}

async function builders(tile, { pluginIds = PLUGIN_IDS, baseOnly, extension }) {
  if (tile.sea) pluginIds = pluginIds.filter(id => id === 'ocean' && tile.level <= 1);
  const base = Promise.all([
    extension || tile.sea ? null : groundImport ??= optional(import('../ground/build.js')),
    extension || !hasBuildingInput(tile) ? null : buildingImport ??= optional(import('../buildings/build.js')),
    tile.sea || tile.level >= 3 || (baseOnly && !extension && tile.level !== 0)
      ? null : propImport ??= optional(import('../props/build.js')),
  ]);
  const [components, loaded] = await Promise.all([base, loadPluginBuilders(pluginIds, baseOnly, extension)]);
  const [ground, buildings, props] = components;
  const plugins = Object.fromEntries(loaded.filter(([, module]) => typeof module?.build === 'function')
    .map(([id, module]) => [id, module.build]));
  return { ground, buildings, props, plugins,
    preparers: loaded.filter(([, module]) => typeof module?.prepare === 'function'),
    adjustLakeTerrain: loaded.find(([id]) => id === 'ocean')?.[1]?.adjustLakeTerrain,
    styleRuralBuildings: loaded.find(([id]) => id === 'landscape')?.[1]?.styleRuralBuildings };
}

export async function prepareTileBuilders(tile, preparers, signal, timings) {
  signal?.throwIfAborted();
  if (!preparers?.length) return;
  const started = timings && performance.now();
  try {
    await abortable(Promise.all(preparers.map(async ([id, module]) => {
      const at = timings && performance.now();
      try { await module.prepare(tile, signal); }
      catch (error) {
        if (!signal?.aborted) reportBuilder(id, 'prepare', error);
      } finally {
        if (timings) timings[`prepare.${id}`] = performance.now() - at;
      }
    })), signal);
    signal?.throwIfAborted();
  } finally {
    if (timings) timings.prepare = performance.now() - started;
  }
}

function loadPluginBuilder(id) {
  if (!pluginImports.has(id)) {
    pluginImports.set(id, importPlugin(id, 'build.js').catch(error => {
      // A missing worker entry point is normal for main-thread-only plugins.
      if (error.code !== 'ERR_MODULE_NOT_FOUND' && !(error instanceof TypeError)) reportBuilder(id, 'load', error);
      return null;
    }));
  }
  return pluginImports.get(id);
}

// Imports every builder a full tile build can need, through the same caches the builds use, so
// a worker's first job does not pay for module loading. Never rejects.
export function warmBuilders() {
  return Promise.all([
    groundImport ??= optional(import('../ground/build.js')),
    buildingImport ??= optional(import('../buildings/build.js')),
    propImport ??= optional(import('../props/build.js')),
    ...PLUGIN_IDS.map(loadPluginBuilder),
  ]).then(() => undefined, () => undefined);
}

async function loadPluginBuilders(pluginIds, baseOnly, extension) {
  return Promise.all(pluginIds.filter(id => PLUGIN_IDS.includes(id) &&
      (!extension || id !== 'ocean') && (!baseOnly || id === 'ocean' || id === 'landscape'))
    .map(async id => [id, await loadPluginBuilder(id)]));
}

async function warmCoastalData(address, signal) {
  const ocean = await loadPluginBuilder('ocean');
  if (!signal.aborted) {
    // Ocean's sea preparation is the address-only coast and waterfront query.
    // Presence of a tile, its lake bounds and its scatter filter are resolved later.
    await ocean?.prepare?.(address, signal);
  }
}

function meshList(result) {
  if (!result) return [];
  return Array.isArray(result) ? result : result.meshes ?? [result];
}

const TERRAIN_STRIDE = {
  low: [4, 4, 8, 8], medium: [2, 4, 4, 8], high: [2, 4, 4, 8], ultra: [1, 2, 4, 8],
};
const TERRAIN_BITMAP = {
  low: [256, 128, 128, 64], medium: [512, 256, 128, 64], high: [512, 256, 128, 128], ultra: [512, 512, 256, 128],
};

function terrainAtRenderResolution(tile, quality) {
  const stride = (TERRAIN_STRIDE[quality] ?? TERRAIN_STRIDE.ultra)[tile.level];
  const source = tile.terrain;
  if (stride === 1 || (source.n - 1) % stride !== 0) return tile;
  const n = (source.n - 1) / stride + 1;
  const heights = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) heights[j * n + i] = source.heights[j * stride * source.n + i * stride];
  }
  const terrain = { n, heights };
  if (tile.level === 0) {
    // Keep fine terrain wherever decimation would separate the surface from
    // the baked roads or the full-resolution collision height.
    const step = tile.size / (source.n - 1);
    const tolerance = quality === 'high' ? 0.02 : 0.12;
    for (let j = 0; j < source.n; j++) {
      for (let i = 0; i < source.n; i++) {
        if (i % stride === 0 && j % stride === 0) continue;
        const height = sampleTerrain(terrain, tile.size, i * step, j * step);
        if (Math.abs(height - source.heights[j * source.n + i]) > tolerance) return tile;
      }
    }
  }
  return { ...tile, terrain };
}

function waterMeshes(tile, opts, ground) {
  if (!ground?.buildWater) return [];
  // W06 shares a water material between the ocean and inland bodies. Build
  // separate batches so an ocean plugin can replace only the sea surface.
  const meshes = meshList(ground.buildWater({ ...tile, landcover: undefined }, opts));
  if (tile.landcover?.cls.includes(LC.SEA)) {
    for (const mesh of meshList(ground.buildWater({ ...tile, areas: [], roads: [] }, opts))) {
      meshes.push({ ...mesh, seaSurface: true });
    }
  }
  return meshes;
}

function addPluginPayload(tile, opts, modules, { baseOnly, extension }, meshes, instances, plugins, timings) {
  for (const [id, build] of Object.entries(modules.plugins ?? {})) {
    if ((baseOnly && id !== 'ocean') || (extension && id === 'ocean')) continue;
    try {
      const { meshes: additions = [], instances: batches = [], data } =
        timeStage(timings, `build.${id}`, () => build(tile, opts)) ?? {};
      if (!Array.isArray(additions) || !Array.isArray(batches)) throw new TypeError('Expected arrays of tile meshes and instances');
      meshes.push(...additions);
      instances.push(...batches);
      if (data !== undefined) plugins[id] = data;
    } catch (error) {
      reportBuilder(id, 'build', error);
    }
  }
}

export function packedColliders(tile, infillPlan, arcadePlans) {
  // Walking, driving and audio use building parts, not the outline that encloses them:
  // an outline can span arcades and passages between its parts. Teleport adds outlines itself.
  const colliders = buildingColliders(tile, { infillPlan, arcadePlans });
  let length = 0;
  for (const { ring, holes } of colliders) {
    length += ring.length;
    for (const hole of holes) length += hole.length;
  }
  const coordinates = new Float32Array(length);
  let offset = 0;
  function pack(ring) {
    coordinates.set(ring, offset);
    const view = new Float32Array(coordinates.buffer, offset * Float32Array.BYTES_PER_ELEMENT, ring.length);
    offset += ring.length;
    return view;
  }
  for (const collider of colliders) {
    collider.ring = pack(collider.ring);
    if (collider.holes.length) collider.holes = collider.holes.map(pack);
  }
  return colliders;
}

export async function buildTilePayload(request, tile, modules, signal, timings, regionalReady,
  planInfill = planBuildingInfill) {
  const { zone, level, x, y, key, time, quality, baseOnly = false, extension } = request;
  const size = TILE_SIZE[level];
  const meta = { key, zone, level, x, y, size, originX: x * size, originY: y * size };
  signal?.throwIfAborted();
  const plugins = {};
  if (!tile && extension) return { ...meta, meshes: [], instances: [], plugins };
  if (!tile) {
    if (regionalReady) await regionalReady();
    const sea = { ...meta, sea: true };
    const meshes = [meshBounds(seaMesh(level))];
    addPluginPayload(sea, { level, time, quality }, modules, request, meshes, [], plugins, timings);
    return { ...sea, meshes, colliders: [], places: [], plugins };
  }
  const { ground, buildings, props } = modules;
  const madeiraReady = zone === 1 && level === 0 && !extension && ground?.prepareMadeiraGround?.(tile);
  const measure = (phase, run) => timeStage(timings, phase, run);
  const finish = (meshes, instances) => {
    const merged = measure('merge', () => mergeTileMeshes(meshes));
    return { meshes: measure('bounds', () => merged.map(meshBounds)),
      instances: measure('merge', () => mergeTileInstances(instances)) };
  };
  const opts = { detail: level === 0 ? 1 : 0, level, time };
  if (quality !== undefined) opts.quality = quality;
  if (extension) {
    const meshes = [], instances = [...(measure('build.props', () =>
      props?.buildProps?.(tile, { ...opts, yards: false }))?.instances ?? [])];
    if (regionalReady) await regionalReady();
    addPluginPayload(tile, opts, modules, request, meshes, instances, plugins, timings);
    return { ...meta, ...finish(meshes, instances), plugins };
  }
  const { ruralTile, buildingOpts } = measure('build.rural', () =>
    buildingInput(tile, opts, request, modules.styleRuralBuildings));
  if (level <= 1 && ['medium','high','ultra'].includes(quality)) buildingOpts.residentRoofscape = true;
  let arcadePlans;
  if (level === 0 && buildings?.buildBuildings) {
    buildingOpts.infillPlan = measure('build.infill', () => planInfill(ruralTile, buildingOpts));
    buildingOpts.onArcades = (building, plan) => (arcadePlans ??= new Map()).set(building.ring, plan);
  }
  const terrainTile = measure('build.terrainResolution', () => terrainAtRenderResolution(tile, quality));
  // Apertures belong to an L0 tile and survive cache reuse from a different
  // viewpoint. The existing eye remains available to other close details.
  const eye = request.facadeEye;
  const detailCenter = Array.isArray(eye) && eye.length === 2 && eye.every(Number.isFinite)
    ? [eye[0]-tile.originX,eye[1]-tile.originY] : undefined;
  const buildingDrawOpts = level === 0 && quality !== 'low'
    ? { ...buildingOpts, detail: 2, streamedFacadeRelief: true, nearWindowReveals: true,
      ...(detailCenter && Number.isFinite(request.distance) && request.distance >= 0 &&
        request.distance < TILE_SIZE[0] && {detailCenter}) }
    : level === 0 ? { ...buildingOpts, nearWindowReveals: true } : buildingOpts;
  // These passes depend on the decoded tile. Finish them while the regional
  // data needed by Ground and the plugin builds is being read.
  const buildStructures = () => [
    ...meshList(measure('build.buildings', () => buildings?.buildBuildings
      ? buildings.buildBuildings(ruralTile, buildingDrawOpts) : fallbackBuildings(ruralTile))),
    ...measure('build.blocks', () => fallbackBlocks(tile)),
  ];
  let structures;
  if (regionalReady) {
    structures = buildStructures();
    await regionalReady();
  }
  if (madeiraReady) await madeiraReady;
  const optionalGround = measure('build.terrain', () => ground?.buildTerrain?.(terrainTile, opts));
  const meshes = optionalGround ? meshList(optionalGround) : [fallbackTerrain(terrainTile)];
  meshes.push(
    ...meshList(measure('build.roads', () => ground?.buildRoads ? ground.buildRoads(tile, opts) : fallbackRoads(tile))),
    ...meshList(measure('build.areas', () => ground?.buildAreas?.(tile, opts))),
    ...measure('build.water', () => waterMeshes(tile, opts, ground)),
    ...(structures ?? buildStructures()),
  );
  const instanceResult = baseOnly
    ? level === 0 && measure('build.props', () => props?.buildYardProps?.(tile, buildingOpts))
    : measure('build.props', () => props?.buildProps?.(tile, level === 0 ? buildingOpts : opts));
  const instances = [...(instanceResult?.instances ?? [])];
  addPluginPayload(tile, opts, modules, request, meshes, instances, plugins, timings);
  if (modules.adjustLakeTerrain) measure('build.lakeFloor', () => modules.adjustLakeTerrain(tile, meshes));
  const paintStarted = timings && performance.now();
  const bitmap = optionalGround && ground.paintGroundTexture && typeof OffscreenCanvas !== 'undefined'
    ? await ground.paintGroundTexture(tile, (TERRAIN_BITMAP[quality] ?? TERRAIN_BITMAP.ultra)[level])
    : undefined;
  if (timings && bitmap) timings['build.texture'] = performance.now() - paintStarted;
  if (signal?.aborted) bitmap?.close();
  signal?.throwIfAborted();
  return {
    ...meta, ...finish(meshes, instances), bitmap, plugins,
    terrain: level === 0 ? tile.terrain : terrainTile.terrain,
    // The codec can expose landcover as a view of the entire encoded tile.
    landcover: level === 0 && tile.landcover ? { ...tile.landcover, cls: tile.landcover.cls.slice() } : undefined,
    colliders: measure('build.colliders', () => packedColliders(tile, buildingOpts.infillPlan, arcadePlans)),
    places: tile.points.filter(point => point.kind === PT.PLACE_LABEL && point.name),
  };
}

export function transferables(value) {
  const transfers = new Set();
  function visit(item) {
    if (!item || typeof item !== 'object') return;
    if (ArrayBuffer.isView(item)) {
      if (item.buffer instanceof ArrayBuffer) transfers.add(item.buffer);
    }
    else if (item instanceof ArrayBuffer || (typeof ImageBitmap !== 'undefined' && item instanceof ImageBitmap)) {
      transfers.add(item);
    } else for (const child of Object.values(item)) visit(child);
  }
  visit(value);
  return [...transfers];
}

export function listenForTiles(scope, load = loadTile) {
  const active = new Map();
  const urban = new UrbanTileCache();
  scope.addEventListener('message', async ({ data }) => {
    const { id, type, request, keys, urbanPlan } = data;
    if (type === 'urban-scope') {
      urban.retain(keys);
      return;
    }
    if (type === 'cancel') {
      active.get(id)?.abort();
      return;
    }
    if (type !== 'load') return;
    const controller = new AbortController();
    let buildingInputReady;
    active.set(id, controller);
    try {
      const timings = request.profile ? {} : undefined;
      const { zone, level, x, y } = request;
      const size = TILE_SIZE[level];
      const address = { zone, level, x, y, size, originX: x * size, originY: y * size, sea: true };
      const cached = urban.visit(request);
      const read = cached ? (address, signal, timings) => cached.visit.read(address, load, signal, timings) : load;
      const reading = read(request, controller.signal, timings);
      // Missing coarse tiles skip all regional reads. Fine tiles need this
      // query even on a 404 to preserve shore masks and implicit platforms.
      if (!request.mock && !request.extension && level <= 1 && (request.pluginIds ?? PLUGIN_IDS).includes('ocean')) {
        warmCoastalData(address, controller.signal).catch(() => {});
      }
      const tile = await reading;
      controller.signal.throwIfAborted();
      const infillStarted = timings && performance.now();
      buildingInputReady = tile && !request.extension && level === 0 && hasBuildingInput(tile)
        ? prepareUrbanBuildingInput(tile, request, read, controller.signal) : undefined;
      if (timings && buildingInputReady) buildingInputReady = buildingInputReady.then(input => {
        timings['prepare.infill'] = performance.now() - infillStarted;
        return input;
      });
      // Other preparation can fail while these reads are still outstanding.
      buildingInputReady?.catch(() => {});
      const importStarted = timings && performance.now();
      const prepareTile = tile ?? address;
      const modules = tile || !request.extension ? await builders(prepareTile, request) : {};
      if (timings) timings.imports = performance.now() - importStarted;
      let regionalReady;
      if (modules.preparers?.length) {
        const prepared = prepareTileBuilders(prepareTile, modules.preparers, controller.signal, timings);
        // A synchronous builder can throw before the barrier is reached.
        prepared.catch(() => {});
        regionalReady = async () => {
          const at = timings && performance.now();
          await prepared;
          controller.signal.throwIfAborted();
          if (timings) timings['prepare.wait'] = performance.now() - at;
        };
        // Dispatch the loader's queued reads before starting synchronous work.
        await Promise.resolve();
      }
      const buildingRequest = buildingInputReady ? await buildingInputReady : request;
      const canCache = cached && buildingRequest !== request &&
        (!request.landmarkIds?.length || tile.zone !== 0 || buildingRequest.landmarkFootprints);
      const neighbours = buildingRequest.neighbours;
      const tiles = canCache ? new Set([tile, ...neighbours]) : undefined;
      const missing = urbanPlan && canCache ? cached.visit.observations(cached.neighbourhood, tiles) : undefined;
      const lead = urbanPlan === true;
      const publish = (owners, missing) => scope.postMessage({ id, type: 'urban-plan', owners, missing });
      let share = Boolean(missing && modules.buildings?.buildBuildings &&
        (!(request.pluginIds ?? PLUGIN_IDS).includes('landscape') || modules.styleRuralBuildings));
      if (share && lead) {
        share = canShareUrbanGeometry(tile, neighbours, modules.styleRuralBuildings);
        if (share && buildingRequest.landmarkFootprints?.length) {
          const { canShareUrbanLandmarks } = await import('../engine/urban-landmarks.js');
          share = canShareUrbanLandmarks(tile, neighbours, cached.neighbourhood.requests, request.landmarkIds);
        }
      }
      if (lead && !share) publish();
      const planInfill = (owner, options) => {
        if (share && lead) {
          const owners = planUrbanBuildingInfill(owner, options);
          if (owners) {
            if (timings) timings['build.urbanPlanRuns'] = 1;
            // Let this owner's synchronous structures finish before peers
            // begin decoding. Ground can run alongside the released owners.
            queueMicrotask(() => {
              if (!controller.signal.aborted) publish(owners, missing);
            });
            return owners.get(request.key);
          }
          publish();
        }
        if (share && !lead && missing.length === urbanPlan.missing.length &&
            missing.every((key, i) => key === urbanPlan.missing[i])) {
          if (timings) timings['build.infillShared'] = 1;
          return urbanPlan.houses;
        }
        return canCache ? cached.visit.plan(request, cached.neighbourhood, tiles,
          () => planBuildingInfill(owner, options), timings) : planBuildingInfill(owner, options);
      };
      const payload = await buildTilePayload(buildingRequest, tile, modules, controller.signal, timings, regionalReady,
        planInfill);
      const transfers = timeStage(timings, 'transfer.list', () => {
        const buffers = transferables(payload);
        if (!cached || !tile) return buffers;
        // The raw tile can still be a neighbour of another owner. In
        // particular the collision height grid is returned by reference.
        const retained = new Set(transferables(tile));
        return buffers.filter(buffer => !retained.has(buffer));
      });
      const profile = timings && { timings, bytes: transfers.reduce((sum, buffer) => sum + (buffer.byteLength ?? 0), 0),
        sendAt: performance.timeOrigin + performance.now() };
      scope.postMessage({ id, type: 'tile', payload, ...(profile && { profile }) }, transfers);
    } catch (error) {
      scope.postMessage(controller.signal.aborted
        ? { id, type: 'cancelled' }
        : { id, type: 'error', message: error.message });
    } finally {
      if (buildingInputReady) controller.abort();
      active.delete(id);
    }
  });
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  listenForTiles(self);
  // The pool starts a job's clock only after this (client/engine/pool.js, awaitReady).
  warmBuilders().then(() => self.postMessage({ type: 'ready' }));
}
