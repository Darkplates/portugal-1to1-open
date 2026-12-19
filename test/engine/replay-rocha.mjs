import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { gunzipSync } from 'node:zlib';
import { FloatingOrigin } from '../../client/engine/origin.js';
import { loadLandmarkSources, indexLandmarks } from '../../client/engine/landmarks.js';
import { selectTiles } from '../../client/engine/lod.js';
import { TilePool } from '../../client/engine/pool.js';
import { TILE_BUDGET_MB } from '../../client/engine/settings.js';
import { urbanNeighbourhood } from '../../client/engine/urban-neighbours.js';
import { World } from '../../client/engine/world.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';

const script = new URL(import.meta.url);
const timeoutMs = 8_000;

function nodeWorker(tiles) {
  const worker = new Worker(script, { workerData: { tiles } });
  return {
    addEventListener(type, receive) {
      worker.on(type, message => receive(type === 'message' ? { data: message } : message));
    },
    postMessage(message) { worker.postMessage(message); },
    terminate() { return worker.terminate(); },
  };
}

async function attachWorker(tiles) {
  // Use async regional reads as in the browser, with local files in place of HTTP.
  process.getBuiltinModule = undefined;
  globalThis.fetch = async (url, { signal } = {}) => {
    try { return new Response(await readFile(url, { signal })); }
    catch (error) {
      if (error.code === 'ENOENT') return new Response(null, { status: 404 });
      throw error;
    }
  };
  // Exercise bitmap generation and the production worker protocol without WebGL.
  globalThis.OffscreenCanvas = class {
    constructor(width, height) { Object.assign(this, { width, height }); }
    getContext() {
      return {
        createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        putImageData() {}, setTransform() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {},
        fill() {}, rect() {}, clip() {}, save() {}, restore() {}, drawImage() {},
      };
    }
    transferToImageBitmap() { return { width: this.width, height: this.height }; }
  };
  const { listenForTiles } = await import('../../client/workers/tile-worker.js');
  listenForTiles({
    addEventListener(_type, receive) { parentPort.on('message', data => receive({ data })); },
    postMessage(data, buffers) { parentPort.postMessage(data, buffers); },
  }, async ({ key }, signal, timings) => {
    const started = performance.now();
    let compressed;
    try { compressed = await readFile(join(tiles, `${key}.bin.gz`), { signal }); }
    catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
    if (timings) timings.fetch = performance.now() - started;
    const decoding = performance.now();
    const tile = decodeTile(gunzipSync(compressed));
    if (timings) timings.decode = performance.now() - decoding;
    return tile;
  });
}

async function replayFineTiles({ tiles, roots, landmarkIds, time, quality }) {
  const fine = [];
  function collect(node) {
    if (node.level <= 1) fine.push(node);
    node.children.forEach(collect);
  }
  roots.forEach(collect);
  const results = [];
  const pool = new TilePool(1, () => nodeWorker(tiles), (request, data) => {
    results.push({ key: request.key, ms: performance.now() - request.started,
      type: data.type, sea: data.payload?.sea ?? false, message: data.message, timing: data.profile?.timings });
  }, { jobTimeoutMs: timeoutMs, warn: console.warn });
  try {
    for (const { children, ...node } of fine) {
      const request = { ...node, landmarkIds, time, quality, profile: true, started: performance.now() };
      const completed = results.length;
      pool.sync(new Map([[request.key, request]]));
      while (results.length === completed && performance.now() - request.started < 2 * timeoutMs + 1_000) await delay(4);
      if (results.length === completed) throw new Error(`No reply for ${request.key}`);
    }
    return results;
  } finally { pool.close(); }
}

async function replayStream({ e, n, time, tiles, quality, landmarkIds, stall, baseline }) {
  const scopedUrban = new Set();
  const requests = new Set();
  const visible = new Set();
  const problems = [];
  const staged = new Set(), workers = [];
  const link = Promise.withResolvers();
  const WorldType = baseline?.World ?? World;
  const PoolType = baseline?.TilePool ?? TilePool;
  const world = new WorldType({
    origin: new FloatingOrigin(e, n), quality, maxBytes: TILE_BUDGET_MB[quality] * 1024 ** 2,
    adapter: {
      landmarkIds, mount() {}, dispose() {}, extend() {},
      stage(tile) {
        if (stall && tile.level <= 1 && !tile.sea) {
          staged.add(tile.key);
          return link.promise;
        }
      },
      show(tile, on) { if (on) visible.add(tile); else visible.delete(tile); },
      problem(key, message) { problems.push({ key, message }); },
    },
    createPool: receive => new PoolType(6, () => {
      const worker = nodeWorker(tiles);
      workers.push(worker);
      return { ...worker, postMessage(message) {
        if (message.type === 'urban-scope') for (const key of message.keys) scopedUrban.add(key);
        if (message.type === 'load') requests.add(message.request.key);
        worker.postMessage(message);
      } };
    }, receive),
  });
  const started = performance.now();
  let firstLandMs;
  try {
    world.beginSpawn(e, n, started);
    do {
      world.update(e, n, time, performance.now());
      if ([...visible].some(tile => tile.level === 0 && !tile.sea)) firstLandMs ??= performance.now() - started;
      if (world.streamReady) break;
      await delay(10);
    } while (performance.now() - started < (baseline && stall ? 7_000 : 20_000));
    return { replay: 'stream', tiles, quality, urban: [...scopedUrban], requested: requests.size,
      firstLandMs, elapsedMs: performance.now() - started, ready: world.streamReady,
      landL0: [...visible].filter(tile => tile.level === 0 && !tile.sea).length, ...world.stats(),
      queued: world.pool.queued, staged: staged.size, firstStaged: [...staged].slice(0, 10), problems };
  } finally {
    world.close();
    await Promise.all(workers.map(worker => worker.terminate()));
  }
}

async function readBaseline(revision) {
  const names = ['world.js', 'pool.js', 'lod.js'];
  const sources = new Map(names.map(name => [new URL(`../../client/engine/${name}`, script).href,
    execFileSync('git', ['show', `${revision}:client/engine/${name}`], { encoding: 'utf8' })]));
  const suffix = '?rocha-baseline';
  const hook = registerHooks({
    resolve(specifier, context, next) {
      const result = next(specifier, context);
      return context.parentURL?.endsWith(suffix) && sources.has(result.url)
        ? { ...result, url: result.url + suffix } : result;
    },
    load(url, context, next) {
      if (!url.endsWith(suffix)) return next(url, context);
      return { format: 'module', source: sources.get(url.slice(0, -suffix.length)), shortCircuit: true };
    },
  });
  try {
    const [{ World }, { TilePool }] = await Promise.all(names.slice(0, 2).map(name =>
      import(new URL(`../../client/engine/${name}${suffix}`, script).href)));
    return { World, TilePool };
  } finally { hook.deregister(); }
}

async function compareFirstBuild(baseline, opts) {
  const median = values => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
  const worker = nodeWorker(opts.tiles);
  let active, result;
  for (const type of ['message', 'error', 'messageerror']) worker.addEventListener(type, event => active.get(type)?.(event));
  const pools = [baseline.TilePool, TilePool].map(PoolType => new PoolType(1, () => {
    const listeners = new Map();
    return {
      addEventListener(type, receive) { listeners.set(type, receive); },
      postMessage(message) { active = listeners; worker.postMessage(message); },
      terminate() {},
    };
  }, (_request, data) => result.resolve(data)));
  async function firstBuild(pool, request) {
    // The same worker keeps imports and regional shards warm for both arms.
    // With no visit scope every target is read, decoded and built from scratch.
    result = Promise.withResolvers();
    const at = performance.now();
    const timer = setTimeout(() => result.reject(new Error(`No reply for ${request.key}`)), timeoutMs);
    try {
      pool.sync(new Map([[request.key, request]]));
      const data = await result.promise;
      if (data.type !== 'tile' || data.payload.sea) throw new Error(data.message ?? `Expected land at ${request.key}`);
      return performance.now() - at;
    } finally { clearTimeout(timer); }
  }
  try {
    for (const [name, lat, lon] of [['Rocha', 37.09584517, -8.38493884], ['Ribeira', 41.14048, -8.61342],
      ['Baixa', 38.7107, -9.1432]]) {
      const [x, y] = tileOf(0, ...project(0, lon, lat));
      const request = { zone: 0, level: 0, x, y, key: `0/0/${x}/${y}`, quality: opts.quality,
        time: opts.time, landmarkIds: opts.landmarkIds, baseOnly: true };
      const before = [], after = [], ratios = [];
      for (let pair = 0; pair < 32; pair++) {
        const order = pair % 2 ? [1, 0] : [0, 1];
        const sample = [];
        for (const arm of order) sample[arm] = await firstBuild(pools[arm], request);
        if (pair < 8) continue;
        before.push(sample[0]);
        after.push(sample[1]);
        ratios.push(sample[1] / sample[0]);
      }
      console.log(JSON.stringify({ replay: 'first build', name, key: request.key, pairs: ratios.length,
        beforeMs: median(before), afterMs: median(after), pairedRatio: median(ratios) }));
    }
  } finally {
    for (const pool of pools) pool.close();
    await worker.terminate();
  }
}

async function main() {
  const tiles = process.argv[2] ?? 'data/tiles-v10';
  const [{ lat, lon, time }] = JSON.parse(await readFile(new URL('../../tools/qa/cameras/stall-w43.json', script), 'utf8'));
  const [e, n] = project(0, lon, lat);
  const landmarkIds = [...indexLandmarks(await loadLandmarkSources()).entries.keys()];
  const options = { e, n, time, tiles, quality: 'high', landmarkIds };
  const revision = process.argv.find(arg => arg.startsWith('--baseline='))?.split('=')[1];
  const baseline = revision && await readBaseline(revision);
  const stall = process.argv.includes('--stall-stage');
  if (stall && baseline) console.log(JSON.stringify({ ...await replayStream({ ...options, stall, baseline }), revision }));
  const candidate = await replayStream({ ...options, stall });
  console.log(JSON.stringify(candidate));
  if (!candidate.ready || candidate.firstLandMs === undefined) process.exitCode = 1;
  if (process.argv.includes('--fine')) {
    const results = await replayFineTiles({ ...options, roots: selectTiles(0, e, n, options.quality) });
    const land = results.filter(result => !result.sea && result.type === 'tile');
    const failures = results.filter(result => result.type !== 'tile');
    console.log(JSON.stringify({ replay: 'fine tiles', total: results.length, land: land.length,
      sea: results.filter(result => result.sea).map(result => result.key), failures,
      urban: results.filter(({ key }) => {
        const [zone, level, x, y] = key.split('/').map(Number);
        return urbanNeighbourhood({ zone, level, x, y });
      }).map(result => result.key), slowest: land.sort((a, b) => b.ms - a.ms).slice(0, 3) }));
    if (failures.length) process.exitCode = 1;
  }
  if (baseline && process.argv.includes('--benchmark')) await compareFirstBuild(baseline, options);
}

if (!isMainThread) await attachWorker(workerData.tiles);
else if (import.meta.main) await main();
