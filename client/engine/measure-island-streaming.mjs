import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { fork } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { availableParallelism, cpus } from 'node:os';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { createGameServer } from '../../server/server.mjs';
import { PLUGIN_IDS } from '../plugins.js';
import { timingSummary } from './bench.js';
import { tileKey } from './lod.js';
import { FloatingOrigin } from './origin.js';
import { TilePool, workerCount } from './pool.js';
import { TILE_BUDGET_MB } from './settings.js';
import { World } from './world.js';

const script = new URL(import.meta.url);
const clock = () => performance.timeOrigin + performance.now();

function payloadHash(payload) {
  const json = JSON.stringify(payload, (_key, value) => {
    if (ArrayBuffer.isView(value)) {
      const bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
      return { type: value.constructor.name, hash: createHash('sha256').update(bytes).digest('hex') };
    }
    if (Object.is(value, -0)) return { number: '-0' };
    if (typeof value === 'number' && !Number.isFinite(value)) return { number: String(value) };
    if (value === undefined) return { undefined: true };
    return value;
  });
  return createHash('sha256').update(json).digest('hex');
}

async function runWorker() {
  // Use browser-style async regional fetches and suppress the Node-only sync fallback.
  process.getBuiltinModule = undefined;
  const nativeFetch = globalThis.fetch;
  const regionalRoot = new URL('../regional/', script).href;
  globalThis.fetch = async (input, options) => {
    const path = input instanceof URL && input.href.startsWith(regionalRoot)
      ? input.href.slice(regionalRoot.length) : undefined;
    const url = new URL(path ? '/client/regional/' + path : input, workerData.base);
    if (url.origin !== workerData.base) throw new Error('The streaming replay only accepts its loopback server');
    const started = performance.now();
    const response = await nativeFetch(url, options);
    if (!path) return response;
    const text = response.ok ? await response.text() : '';
    parentPort.postMessage({ regional: { path, ms: performance.now() - started,
      bytes: Buffer.byteLength(text), status: response.status } });
    return new Response(text, { status: response.status });
  };
  // Run real bitmap pixel generation and transfer. Vector rasterisation and
  // native ImageBitmap and WebGL costs are browser-only.
  globalThis.OffscreenCanvas = class {
    constructor(width, height) { Object.assign(this, { width, height }); }
    getContext() {
      return {
        createImageData: (w, h) => ({ data: this.data = new Uint8ClampedArray(w * h * 4) }),
        putImageData() {}, setTransform() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {},
        rect() {}, clip() {},
      };
    }
    transferToImageBitmap() { return { width: this.width, height: this.height, data: this.data }; }
  };
  const { listenForTiles } = await import('../workers/tile-worker.js');
  listenForTiles({
    addEventListener(_type, handle) { parentPort.on('message', data => handle({ data })); },
    postMessage(data, buffers) { parentPort.postMessage(data, buffers); },
  });
}

export async function replayTeleport(camera, { createWorker, quality = 'high', count = 6, cadence = 30,
  timeout = 90_000, now = clock, wait = delay, mock = false, pluginIds = PLUGIN_IDS, hash = false } = {}) {
  const zone = zoneForLonLat(camera.lon, camera.lat);
  const [e, n] = project(zone, camera.lon, camera.lat);
  const occupied = tileKey(zone, 0, ...tileOf(0, e, n));
  const phases = new Map(), regional = new Map(), visible = new Set(), built = new Map(), hashes = new Map();
  const workers = [], running = new Set(), order = [];
  let cancelled = 0, loads = 0, queuePeak = 0, dispatchPeak = 0, bytes = 0;
  let firstL0Ms = null, firstLandL0Ms = null, firstVisibleL0Ms = null, firstVisibleLandMs = null, idleMs = null;
  const started = now();
  const add = (phase, value) => {
    if (!phases.has(phase)) phases.set(phase, []);
    phases.get(phase).push(value);
  };
  const recordRegion = ({ path, ms, status, bytes }) => {
    const dataset = path.split('/')[0];
    if (!regional.has(dataset)) regional.set(dataset, { paths: new Set(), calls: [], index: 0, failures: 0, bytes: 0 });
    const sample = regional.get(dataset);
    sample.paths.add(path);
    sample.calls.push(ms);
    sample.index += Number(path.endsWith('/index.json'));
    sample.failures += Number(status !== 200);
    sample.bytes += bytes;
  };
  const world = new World({ quality, mock, origin: new FloatingOrigin(e, n),
    maxBytes: TILE_BUDGET_MB[quality] * 1024 ** 2,
    createPool: receive => {
      const pool = new TilePool(count, () => {
        const worker = createWorker();
        workers.push(worker);
        const jobs = new Map();
        return {
          addEventListener(type, handler) {
            worker.addEventListener(type, event => {
              if (type !== 'message') return handler(event);
              const { data } = event;
              if (data.regional) return recordRegion(data.regional);
              const request = jobs.get(data.id);
              jobs.delete(data.id);
              running.delete(data.id);
              if (data.profile) {
                bytes += data.profile.bytes;
                add('transfer.delivery', clock() - data.profile.sendAt);
                for (const [phase, ms] of Object.entries(data.profile.timings)) add(phase, ms);
              }
              if (request && data.payload && hash) {
                const stage = request.extension ? 'extension' : data.payload.sea ? 'sea' :
                  request.baseOnly ? 'base' : 'full';
                hashes.set(data.payload.key + ':' + stage, payloadHash(data.payload));
              }
              if (data.payload?.bitmap) data.payload.bitmap.close = () => {};
              handler(event);
            });
          },
          postMessage(message) {
            if (message.type === 'cancel') cancelled++;
            if (message.type === 'load') {
              loads++;
              jobs.set(message.id, message.request);
              running.add(message.id);
              dispatchPeak = Math.max(dispatchPeak, running.size);
              if (order.length < count) order.push(message.request.key);
              message = { ...message, request: { ...message.request, profile: true } };
            }
            worker.postMessage(message);
          },
          terminate() {
            for (const id of jobs.keys()) running.delete(id);
            return worker.terminate();
          },
        };
      }, receive);
      return {
        sync(requests, buffered) {
          pool.sync(requests, buffered);
          queuePeak = Math.max(queuePeak, pool.queued ?? pool.pending - running.size);
        },
        get pending() { return pool.pending; },
        close() { pool.close(); },
      };
    },
    adapter: {
      pluginIds: () => pluginIds,
      mount(tile) {
        built.set(tile.key, Boolean(tile.sea));
        if (tile.key === occupied) {
          const elapsed = now() - started;
          firstL0Ms ??= elapsed;
          if (!tile.sea) firstLandL0Ms ??= elapsed;
        }
      },
      show(tile, on) { if (tile) on ? visible.add(tile.key) : visible.delete(tile.key); },
      extend() {}, position() {}, dispose() {},
      problem(key, message) { throw new Error(`${key}: ${message}`); },
    },
  });
  world.setZone(zone);
  world.beginSpawn(e, n, started);
  try {
    while (now() - started < timeout) {
      const tick = now();
      world.update(e, n, camera.time, tick, Infinity);
      add('main.update', now() - tick);
      if (visible.has(occupied) && built.get(occupied) === false) firstVisibleL0Ms ??= now() - started;
      if (firstVisibleLandMs === null &&
        [...visible].some(key => key.split('/')[1] === '0' && built.get(key) === false)) firstVisibleLandMs = now() - started;
      if (world.streamReady) { idleMs = now() - started; break; }
      await wait(cadence);
    }
    const stats = world.stats();
    const countLevels = keys => {
      const totals = [0, 0, 0, 0];
      for (const key of keys) totals[Number(key.split('/')[1])]++;
      return totals;
    };
    const summary = values => ({ n: values.length, total: values.reduce((sum, value) => sum + value, 0),
      ...timingSummary(values) });
    return {
      occupied, firstL0Ms, firstLandL0Ms, firstVisibleL0Ms, firstVisibleLandMs, idleMs, pending: stats.pending,
      mounted: countLevels(built.keys()), visible: countLevels(visible),
      sea: countLevels([...built].filter(([, sea]) => sea).map(([key]) => key)),
      hasVisibleLandL0: [...visible].some(key => key.split('/')[1] === '0' && built.get(key) === false),
      loads, cancelled, queuePeak, dispatchPeak, firstDispatched: order, bytes,
      phases: Object.fromEntries([...phases].map(([name, values]) => [name, summary(values)])),
      regional: Object.fromEntries([...regional].map(([name, sample]) => [name, {
        reads: summary(sample.calls), unique: sample.paths.size, indexReads: sample.index,
        failures: sample.failures, bytes: sample.bytes,
      }])),
      ...(hash && { hashes: Object.fromEntries([...hashes].sort()) }),
    };
  } finally {
    world.close();
    await Promise.all(workers.map(worker => worker.terminate()));
  }
}

function nodeWorker(base) {
  const worker = new Worker(script, { workerData: { base } });
  return {
    addEventListener(type, handle) { worker.on(type, data => handle(type === 'message' ? { data } : data)); },
    postMessage(message) { worker.postMessage(message); },
    terminate() { return worker.terminate(); },
  };
}

function burnCpu() {
  parentPort.postMessage('ready');
  let value = 0.1;
  while (true) value = Math.sin(value + 0.01);
}

async function startLoadProcess() {
  const child = fork(script, ['--load-process']);
  const exited = once(child, 'exit');
  const ready = once(child, 'message').then(([message]) => message === 'ready');
  if (!await Promise.race([ready, exited.then(() => false)])) {
    child.kill();
    throw new Error('CPU load process did not start');
  }
  return async () => {
    child.kill();
    await exited;
  };
}

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    tiles: { type: 'string', default: 'data/tiles-v8' },
    workers: { type: 'string', default: String(workerCount(availableParallelism())) },
    quality: { type: 'string', default: 'high' },
    runs: { type: 'string', default: '1' },
    cadence: { type: 'string', default: '30' },
    load: { type: 'boolean' },
    'load-process': { type: 'boolean' },
    hash: { type: 'boolean' },
  } });
  if (values['load-process']) {
    process.once('disconnect', () => process.exit());
    await Promise.all(Array.from({ length: 2 }, () => once(new Worker(script, { workerData: { load: true } }), 'message')));
    process.send('ready');
    return;
  }
  const count = Number(values.workers), runs = Number(values.runs), cadence = Number(values.cadence);
  if (!Object.hasOwn(TILE_BUDGET_MB, values.quality) || !Number.isInteger(count) || count < 1 ||
    !Number.isInteger(runs) || runs < 1 || !Number.isInteger(cadence) || cadence < 1) {
    throw new RangeError('Invalid replay configuration');
  }
  const cameras = JSON.parse(await readFile(new URL('./wave21-W146.json', script), 'utf8'));
  cameras.push({ name: 'lisbon', lat: 38.7098, lon: -9.1446, time: 12.5 },
    { name: 'cabo-girao-land', lat: 32.6542, lon: -17.005, time: 12.5 });
  const selected = positionals.length ? cameras.filter(({ name }) => positionals.includes(name)) : cameras;
  if (positionals.some(name => !cameras.some(camera => camera.name === name))) throw new Error('Unknown replay camera');
  const game = await createGameServer({ tiles: [resolve(values.tiles)] });
  let stopLoad;
  try {
    game.server.listen(0, '127.0.0.1');
    await once(game.server, 'listening');
    const base = `http://127.0.0.1:${game.server.address().port}`;
    if (values.load) stopLoad = await startLoadProcess();
    for (let run = 1; run <= runs; run++) {
      for (const camera of selected) {
        const result = await replayTeleport(camera, { createWorker: () => nodeWorker(base),
          count, cadence, quality: values.quality, hash: values.hash });
        console.log(JSON.stringify({ run, name: camera.name, quality: values.quality, tiles: values.tiles,
          cpu: cpus()[0].model.trim(), cores: availableParallelism(), workers: count, cadence,
          load: values.load ? 2 : 0, ...result }));
        if (result.idleMs === null || !result.hasVisibleLandL0) process.exitCode = 1;
      }
    }
  } finally {
    await stopLoad?.();
    await game.close();
  }
}

if (!isMainThread) {
  if (workerData.load) burnCpu();
  else await runWorker();
} else if (import.meta.main) {
  await main();
}
