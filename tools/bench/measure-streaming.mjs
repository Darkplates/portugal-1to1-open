import { get, Agent } from 'node:http';
import { once } from 'node:events';
import { availableParallelism, cpus } from 'node:os';
import { resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { parseArgs, promisify } from 'node:util';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { gunzip } from 'node:zlib';
import { project } from '../../shared/geo.js';
import { timingSummary } from '../../client/engine/bench.js';
import { selectTiles, tileLeaves } from '../../client/engine/lod.js';
import { FloatingOrigin } from '../../client/engine/origin.js';
import { TilePool, workerCount } from '../../client/engine/pool.js';
import { World } from '../../client/engine/world.js';
import { PLUGIN_IDS } from '../../client/plugins.js';
import { listenForTiles } from '../../client/workers/tile-worker.js';
import { createGameServer } from '../../server/server.mjs';
import { PLACES, SCENE } from '../../test/engine/profile-routes.mjs';

const wallTime = () => performance.timeOrigin + performance.now();
const decodeGzip = promisify(gunzip);

if (!isMainThread) {
  const agent = new Agent({ keepAlive: true });
  let fetchMetrics;
  globalThis.fetch = async (path, { signal } = {}) => {
    const started = performance.now();
    const [response, compressed] = await new Promise((accept, reject) => {
      get(new URL(path, workerData.base), { agent, signal }, response => {
        const chunks = [];
        response.on('data', chunk => chunks.push(chunk));
        response.on('end', () => accept([response, Buffer.concat(chunks)]));
        response.on('error', reject);
      }).on('error', reject);
    });
    const headersAt = performance.now();
    const bytes = response.headers['content-encoding'] === 'gzip' ? await decodeGzip(compressed) : compressed;
    fetchMetrics = {
      'http.compressedBytes': compressed.byteLength,
      'http.response': headersAt - started,
      'http.inflate': performance.now() - headersAt,
    };
    return new Response(bytes, { status: response.statusCode, headers: response.headers });
  };
  // Run the real pixel and layer generation. Native canvas rasterisation and
  // ImageBitmap transfer require a browser.
  globalThis.OffscreenCanvas = class {
    constructor(width, height) { Object.assign(this, { width, height }); }
    getContext() {
      return {
        createImageData: (w, h) => ({ data: this.data = new Uint8ClampedArray(w * h * 4) }),
        putImageData() {}, setTransform() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {},
      };
    }
    transferToImageBitmap() { return { width: this.width, height: this.height, data: this.data }; }
  };
  listenForTiles({
    addEventListener(_type, handler) {
      parentPort.on('message', data => handler({ data }));
    },
    postMessage(data, buffers) {
      if (data.profile) Object.assign(data.profile.timings, fetchMetrics);
      const start = performance.now();
      parentPort.postMessage(data, buffers);
      parentPort.postMessage({ postMs: performance.now() - start });
    },
  });
} else if (process.env.NODE_TEST_CONTEXT === undefined) {
  const { values } = parseArgs({ options: {
    tiles: { type: 'string', default: 'data/tiles-v4' },
    workers: { type: 'string', default: String(workerCount(availableParallelism())) },
    runs: { type: 'string', default: '1' },
    quality: { type: 'string', default: 'ultra' },
  } });
  const workers = Number(values.workers), runs = Number(values.runs);
  if (!Number.isInteger(workers) || workers < 1 || !Number.isInteger(runs) || runs < 1 ||
      !['low', 'medium', 'high', 'ultra'].includes(values.quality)) throw new RangeError('Invalid benchmark configuration.');
  const bodySamples = [];
  const game = await createGameServer({ tiles: [resolve(values.tiles)], tileProfile: data => bodySamples.push(data) });
  try {
    game.server.listen(0, '127.0.0.1');
    await once(game.server, 'listening');
    const base = `http://127.0.0.1:${game.server.address().port}`;
    for (let run = 1; run <= runs; run++) {
      for (const place of PLACES.filter(({ id }) => id === 'ribeira' || id === 'camoes')) {
        bodySamples.length = 0;
        const result = await measure(place, values.quality, workers, base);
        console.log(JSON.stringify({ run, place, quality: values.quality, tiles: values.tiles, clock: SCENE,
          cpu: cpus()[0].model.trim(), threads: availableParallelism(), workers, ...result,
          server: { bodies: bodySamples.length, bodyMs: timingSummary(bodySamples.map(item => item.bodyMs)),
            bytes: bodySamples.reduce((sum, item) => sum + item.bytes, 0) } }));
      }
    }
  } finally { await game.close(); }
}

function upload(payload) {
  let bytes = 0, signature = 0;
  const arrays = [];
  for (const mesh of payload.meshes) {
    arrays.push(mesh.positions, mesh.normals, mesh.uvs, mesh.colors, mesh.indices);
    for (const attr of Object.values(mesh.attrs ?? {})) arrays.push(attr.array);
  }
  for (const batch of payload.instances ?? []) arrays.push(batch.matrices, batch.colors);
  arrays.push(payload.bitmap?.data);
  for (const view of arrays) {
    if (!view?.byteLength) continue;
    const staging = Buffer.copyBytesFrom(new Uint8Array(view.buffer, view.byteOffset, view.byteLength));
    bytes += staging.length;
    signature ^= staging[staging.length >> 1];
  }
  return { bytes, signature };
}

function cpuBusySince(start) {
  let total = 0, idle = 0;
  for (const [i, cpu] of cpus().entries()) {
    for (const [kind, ms] of Object.entries(cpu.times)) {
      const delta = ms - start[i].times[kind];
      total += delta;
      if (kind === 'idle') idle += delta;
    }
  }
  return total ? 100 * (1 - idle / total) : null;
}

async function measure(place, quality, count, base) {
  const [e, n] = project(0, place.lon, place.lat);
  const leaves = tileLeaves(selectTiles(0, e, n, quality)).filter(tile => tile.level === 0)
    .sort((a, b) => a.distance - b.distance);
  const nearest = leaves.slice(0, 9);
  const visible = new Set(), finished = new Set(), samples = {}, workers = [], failures = [];
  let uploaded = 0, signature = 0, received = 0, first9Ms = null, allL0Ms = null, detailedL0Ms = null;
  const add = (phase, value) => (samples[phase] ??= []).push(value);
  function stage(payload, phase) {
    const start = performance.now();
    const result = upload(payload);
    uploaded += result.bytes;
    signature ^= result.signature;
    add(phase, performance.now() - start);
  }
  const started = performance.now();
  const cpuStart = cpus();
  const world = new World({ quality, origin: new FloatingOrigin(e, n), maxBytes: 2_560 * 1024 ** 2,
    createPool: receive => new TilePool(count, () => {
      const worker = new Worker(new URL(import.meta.url), { workerData: { base } });
      workers.push(worker);
      return {
        addEventListener(type, handler) {
          worker.on(type, value => {
            if (type !== 'message') { handler(value); return; }
            if (value.postMs !== undefined) { add('transfer.post', value.postMs); return; }
            if (value.profile) {
              const { timings, bytes, sendAt } = value.profile;
              received += bytes;
              add('transfer.delivery', wallTime() - sendAt);
              for (const [phase, ms] of Object.entries(timings)) add(phase, ms);
              if (value.payload.bitmap) value.payload.bitmap.close = () => {};
            }
            handler({ data: value });
          });
        },
        postMessage(message) {
          if (message.request) message = { ...message, request: { ...message.request, profile: true } };
          worker.postMessage(message);
        },
        terminate: () => worker.terminate(),
      };
    }, receive),
    adapter: {
      pluginIds: () => PLUGIN_IDS,
      mount(tile) {
        stage(tile, 'main.stageBase');
        if (!tile.baseOnly || tile.sea) finished.add(tile.key);
      },
      show(tile, on) { if (tile) on ? visible.add(tile.key) : visible.delete(tile.key); },
      extend(tile, payload) { stage(payload, 'main.stageDetail'); finished.add(tile.key); },
      position() {}, dispose() {},
      problem(key, message) { failures.push({ key, message }); },
    },
  });
  world.beginSpawn(e, n, started);
  try {
    while (performance.now() - started < 45_000) {
      const start = performance.now();
      world.update(e, n, SCENE.hour, start);
      add('main.update', performance.now() - start);
      if (nearest.every(tile => visible.has(tile.key))) first9Ms ??= performance.now() - started;
      if (leaves.every(tile => visible.has(tile.key))) allL0Ms ??= performance.now() - started;
      if (allL0Ms !== null && leaves.every(tile => finished.has(tile.key))) {
        detailedL0Ms = performance.now() - started;
        break;
      }
      if (failures.length) throw new Error(JSON.stringify(failures));
      await wait(8);
    }
    return { first9Ms, allL0Ms, detailedL0Ms, hostBusyPercent: cpuBusySince(cpuStart),
      targetL0: leaves.length, visibleL0: leaves.filter(tile => visible.has(tile.key)).length,
      received, uploaded, signature, stats: world.stats(),
      phases: Object.fromEntries(Object.entries(samples).map(([name, values]) => [name,
        { n: values.length, total: values.reduce((sum, value) => sum + value, 0), ...timingSummary(values) }])) };
  } finally {
    world.close();
    await Promise.all(workers.map(worker => worker.terminate()));
  }
}
