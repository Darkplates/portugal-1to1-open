import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { gunzipSync } from 'node:zlib';
import { project } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import * as buildings from '../../client/buildings/build.js';
import { LISBON_BENCH_PATH, timingSummary } from '../../client/engine/bench.js';
import { selectTiles, spawnTiles, tileKey, tileLeaves } from '../../client/engine/lod.js';
import { START } from '../../client/engine/mock.js';
import { FloatingOrigin } from '../../client/engine/origin.js';
import { TilePool } from '../../client/engine/pool.js';
import { distanceToTileBounds, propDetail, showStaticProp, staticPropKind } from '../../client/engine/prop-lod.js';
import { solarPosition } from '../../client/engine/solar.js';
import { World } from '../../client/engine/world.js';
import * as ground from '../../client/ground/build.js';
import { importPlugin, PLUGIN_IDS } from '../../client/plugins.js';
import * as props from '../../client/props/build.js';
import { createPropModels } from '../../client/props/models.js';
import { cascadeSlices, presetFor } from '../../client/render/settings.js';
import { mergeTileInstances, mergeTileMeshes } from '../../client/workers/merge.js';
import { buildTilePayload, transferables } from '../../client/workers/tile-worker.js';

const root = new URL('../../', import.meta.url);
const defaultBaseline = 'eebfc3a';
const pluginIds = ['ocean', 'landscape', 'decor', 'life', 'audio'].filter(id => PLUGIN_IDS.includes(id));

async function baselineModule(ref, filename) {
  const source = execFileSync('git', ['show', `${ref}:${filename}`], { cwd: fileURLToPath(root), encoding: 'utf8' });
  const path = new URL(filename, root);
  const linked = source.replace(/(from |import\()(['"])(\.\.?\/[^'"]+)\2/g,
    (_match, prefix, quote, name) => `${prefix}${quote}${new URL(name, path).href}${quote}`);
  return import(`data:text/javascript,${encodeURIComponent(linked)}`);
}

async function modules() {
  const loaded = await Promise.all(pluginIds.map(id => importPlugin(id, 'build.js')
    .catch(error => { if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error; })));
  return { ground, buildings, props,
    styleRuralBuildings: loaded[pluginIds.indexOf('landscape')]?.styleRuralBuildings,
    plugins: Object.fromEntries(loaded.flatMap((entry, i) => entry?.build ? [[pluginIds[i], entry.build]] : [])) };
}

async function readTile(directory, request) {
  try { return decodeTile(gunzipSync(await readFile(resolve(directory, request.key + '.bin.gz')))); }
  catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

if (!isMainThread) {
  const { directory, baseline } = workerData;
  const build = baseline ? (await baselineModule(baseline, 'client/workers/tile-worker.js')).buildTilePayload : buildTilePayload;
  const deps = await modules();
  const pending = new Map();
  parentPort.on('message', async ({ type, id, request }) => {
    if (type === 'cancel') {
      pending.get(id)?.abort();
      return;
    }
    const controller = new AbortController();
    pending.set(id, controller);
    try {
      const tile = await readTile(directory, request);
      const payload = await build(request, tile, deps, controller.signal);
      parentPort.postMessage({ id, type: 'tile', payload }, transferables(payload));
    } catch (error) {
      parentPort.postMessage(controller.signal.aborted
        ? { id, type: 'cancelled' } : { id, type: 'error', message: error.message });
    } finally { pending.delete(id); }
  });
} else {
  const directory = resolve(process.argv[2] ?? 'data/tiles-lisbon-flat');
  const baseline = process.argv[3] ?? defaultBaseline;
  if (!await readTile(directory, { key: '0/0/-172/-207' })) {
    console.info('SKIP: the Praça Luís de Camões L0 tile is unavailable.');
  } else {
    await measure(directory, baseline);
  }
}

// Use the real property model topology without allocating WebGL resources.
function propsTriangles() {
  class Geometry {
    setAttribute(name, attribute) { if (name === 'position') this.tris = attribute.length / 9; }
    computeBoundingBox() {}
    computeBoundingSphere() {}
  }
  class Attribute { constructor(array) { this.length = array.length; } }
  const models = createPropModels({ THREE: {
    BufferGeometry: Geometry, Float32BufferAttribute: Attribute, MeshStandardMaterial: class {},
  } });
  return Object.fromEntries(Object.entries(models).map(([name, { geometry }]) => [name, geometry.tris]));
}

function candidateCounts(payload, modelTriangles, shadow, detail, visibleProp = () => true) {
  const meshes = payload.meshes.filter(mesh => mesh.indices.length &&
    (!shadow || mesh.key.startsWith('bld.') || mesh.key === 'fallback.buildings'));
  const batches = (payload.instances ?? []).filter(batch =>
    batch.model in modelTriangles && visibleProp(batch) &&
    (!shadow || detail.castShadow || !(batch.model + '@far' in modelTriangles)));
  return { draws: meshes.length + batches.length, tris: meshes.reduce((sum, mesh) => sum + mesh.indices.length / 3, 0) +
    batches.reduce((sum, { model, matrices }) => sum +
      (detail.far ? modelTriangles[model + '@far'] ?? modelTriangles[model] : modelTriangles[model]) * matrices.length / 16, 0) };
}

function tileInView(tile, e, n, yaw) {
  // A horizontal 1440p view with the game's default 67-degree vertical FOV.
  const tangent = Math.tan(67 * Math.PI / 360) * 16 / 9;
  const forward = [-Math.sin(yaw), Math.cos(yaw)], right = [Math.cos(yaw), Math.sin(yaw)];
  const radius = tile.size / 2 + 16;
  const dx = tile.originX + tile.size / 2 - e, dy = tile.originY + tile.size / 2 - n;
  return [-1, 1].every(side => {
    const x = forward[0] * tangent + right[0] * side, y = forward[1] * tangent + right[1] * side;
    return x * dx + y * dy + radius * (Math.abs(x) + Math.abs(y)) >= 0;
  });
}

function shadowTests(quality, e, n, { yaw, pitch, height }) {
  const sun = solarPosition(START.lat, START.lon, Date.UTC(2026, 5, 21, 14)).direction;
  const [sx, sy, sz] = sun;
  const horizontal = Math.hypot(sx, sz);
  const right = [sz / horizontal, 0, -sx / horizontal];
  const up = [sy * right[2], sz * right[0] - sx * right[2], -sy * right[0]];
  const forward = [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
  const tangent = Math.tan(67 * Math.PI / 360) * Math.hypot(1, 16 / 9);
  const slices = cascadeSlices(0.1, 125_000, presetFor(quality).splits);
  return slices.map(({ end, start }, index) => {
    const near = slices[index - 1]?.fade ?? start;
    const radius = Math.ceil(Math.hypot((end - near) / 2, end * tangent) + 1);
    const offset = (end + near) / 2;
    const centre = [e + forward[0] * offset, height + forward[1] * offset, -n + forward[2] * offset];
    return (tile, minH, maxH) => {
      const xy = tile.size / 2 + 16, h = (maxH - minH) / 2;
      const delta = [tile.originX + tile.size / 2 - centre[0], minH + h - centre[1], -(tile.originY + tile.size / 2) - centre[2]];
      // Measure candidates against the cascade's side planes. Three.js additionally tests each object and depth.
      return [right, up].every(axis => Math.abs(axis.reduce((sum, value, i) => sum + value * delta[i], 0)) <=
        radius + (Math.abs(axis[0]) + Math.abs(axis[2])) * xy + Math.abs(axis[1]) * h);
    };
  });
}

async function measure(directory, baseline) {
  const oldBuild = (await baselineModule(baseline, 'client/workers/tile-worker.js')).buildTilePayload;
  const OldWorld = (await baselineModule(baseline, 'client/engine/world.js')).World;
  const OldPool = (await baselineModule(baseline, 'client/engine/pool.js')).TilePool;
  const deps = await modules(), modelTriangles = propsTriangles();
  const [e, n] = project(0, START.lon, START.lat), yaw = LISBON_BENCH_PATH[0].yaw;
  const counts = [];
  for (const [label, quality, build, cull, merge, adaptProps = false] of [
    ['Baseline', 'ultra', oldBuild, false, false],
    ['Tile frustums', 'ultra', oldBuild, true, false],
    ['Tile frustums + batching', 'ultra', oldBuild, true, true],
    ['Wave 3 ultra', 'ultra', buildTilePayload, true, false, true],
    ['Wave 3 high without prop LOD', 'high', buildTilePayload, true, false],
    ['Wave 3 high', 'high', buildTilePayload, true, false, true],
    ['Wave 3 medium', 'medium', buildTilePayload, true, false, true],
    ['Wave 3 low', 'low', buildTilePayload, true, false, true],
  ]) {
    const total = { label, mainDraws: 0, mainTris: 0, shadowDraws: 0, shadowTris: 0 };
    const cascades = shadowTests(quality, e, n, LISBON_BENCH_PATH[0]);
    const started = performance.now();
    for (const node of tileLeaves(selectTiles(0, e, n, quality))) {
      const request = { ...node, quality, pluginIds };
      const payload = await build(request, await readTile(directory, request), deps);
      if (merge) {
        payload.meshes = mergeTileMeshes(payload.meshes);
        payload.instances = mergeTileInstances(payload.instances ?? []);
      }
      const distance = distanceToTileBounds(e, n, payload);
      const detail = adaptProps && node.level === 0 ? propDetail(quality, distance)
        : { far: false, castShadow: true };
      const visibleProp = adaptProps && node.level === 0
        ? batch => showStaticProp(quality, staticPropKind(batch.model, Boolean(batch.colors)), distance)
        : undefined;
      if (!cull || tileInView(payload, e, n, yaw)) {
        const { draws, tris } = candidateCounts(payload, modelTriangles, false, detail, visibleProp);
        total.mainDraws += draws;
        total.mainTris += tris;
      }
      if (node.level === 0) {
        let minY = 0, maxY = 0;
        for (const { positions } of payload.meshes) {
          for (let i = 1; i < positions.length; i += 3) {
            minY = Math.min(minY, positions[i]);
            maxY = Math.max(maxY, positions[i]);
          }
        }
        const views = cull ? cascades.filter(test => test(payload, minY - 16, maxY + 16)).length : cascades.length;
        const shadow = candidateCounts(payload, modelTriangles, true, detail, visibleProp);
        total.shadowDraws += shadow.draws * views;
        total.shadowTris += shadow.tris * views;
      }
    }
    counts.push({ ...total, cpuMs: Math.round(performance.now() - started) });
  }
  console.table(counts);
  for (const [label, build, baseOnly] of [
    ['Baseline Camões payload', oldBuild, false],
    ['Wave 3 high full payload', buildTilePayload, false],
    ['Wave 3 high base payload', buildTilePayload, true],
  ]) {
    const request = { zone: 0, level: 0, x: -172, y: -207, key: '0/0/-172/-207', quality: 'high', pluginIds, baseOnly };
    const tile = await readTile(directory, request), times = [];
    for (let i = 0; i < 17; i++) {
      const time = performance.now();
      await build(request, tile, deps);
      if (i >= 5) times.push(performance.now() - time);
    }
    console.log(label, timingSummary(times));
  }
  for (const [label, prior, WorldType, Pool, quality] of [
    ['Baseline', baseline, OldWorld, OldPool, 'ultra'],
    ['Wave 3 ultra', undefined, World, TilePool, 'ultra'],
    ['Wave 3 high', undefined, World, TilePool, 'high'],
  ]) {
    for (let trial = 1; trial <= 3; trial++) {
      console.log(label, trial, await stream(directory, prior, WorldType, Pool, quality, e, n));
    }
  }
}

async function stream(directory, baseline, WorldType, Pool, quality, e, n) {
  const home = tileKey(0, 0, Math.floor(e / 512), Math.floor(n / 512));
  const ring = spawnTiles(0, e, n).map(tile => tile.key);
  const now = performance.now();
  let firstL0Ms, firstVisibleL0Ms, ringMs;
  const world = new WorldType({
    quality, origin: new FloatingOrigin(e, n), maxBytes: 2_560 * 1024 ** 2,
    adapter: {
      mount(tile) { if (tile.key === home) firstL0Ms ??= performance.now() - now; },
      show(tile, visible) { if (tile?.key === home && visible) firstVisibleL0Ms ??= performance.now() - now; },
      position() {}, dispose() {}, extend() {}, pluginIds: () => pluginIds,
      problem(key, message) { console.warn(key, message); },
    },
    createPool: receive => new Pool(6, () => {
      const worker = new Worker(new URL(import.meta.url), { workerData: { directory, baseline } });
      return {
        addEventListener(type, handler) {
          worker.on(type, value => handler(type === 'message' ? { data: value } : value));
        },
        postMessage: value => worker.postMessage(value),
        terminate: () => worker.terminate(),
      };
    }, receive),
  });
  world.beginSpawn?.(e, n, now);
  try {
    while (performance.now() - now < 15_000) {
      world.update(e, n, 15, performance.now());
      if (ring.every(key => world.cache.has(key))) ringMs ??= performance.now() - now;
      if (firstVisibleL0Ms && ringMs) break;
      await wait(8);
    }
    return { firstL0Ms, firstVisibleL0Ms, ringMs };
  } finally { world.close(); }
}
