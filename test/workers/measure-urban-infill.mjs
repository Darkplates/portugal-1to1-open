import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { project, tileOf } from '../../shared/geo.js';

const root = process.argv[2] ?? 'data/tiles-v8';
const baseline = process.argv[3] ?? 'b0ae6e5';
const pairs = Number(process.argv[4] ?? 20);
const batch = Number(process.argv[5] ?? 6);
const entry = new URL('../../client/workers/tile-worker.js', import.meta.url);
const dataUrl = source => 'data:text/javascript,' + encodeURIComponent(source);
const timer = dataUrl(`
export function timeStage(timings, phase, run) {
  if (!timings) return run();
  const started = performance.now(), cpu = process.threadCpuUsage();
  try { return run(); }
  finally {
    timings[phase] = (timings[phase] ?? 0) + performance.now() - started;
    const { user, system } = process.threadCpuUsage(cpu);
    timings[phase + '.cpu'] = (timings[phase + '.cpu'] ?? 0) + (user + system) / 1000;
  }
}`);

function importWorker(source) {
  return import(dataUrl(source.replace(/(['"])(\.{1,2}\/[^'"]+\.js)\1/g,
    (_, quote, path) => JSON.stringify(path === './timing.js' ? timer : new URL(path, entry).href))));
}

function worker({ listenForTiles }) {
  let handler, finish;
  listenForTiles({
    addEventListener(_type, receive) { handler = receive; },
    postMessage(data, buffers) { finish(structuredClone(data, { transfer: buffers })); },
  });
  return async request => {
    const reply = await new Promise(resolve => {
      finish = resolve;
      handler({ data: { type: 'load', id: 1, request } });
    });
    if (reply.type !== 'tile') throw new Error(reply.message ?? reply.type);
    return reply;
  };
}

const before = worker(await importWorker(execFileSync('git', ['show', `${baseline}:client/workers/tile-worker.js`],
  { encoding: 'utf8' })));
const after = worker(await importWorker(readFileSync(entry, 'utf8')));
const landmarks = (await import('../../client/landmarks/centro/registry.js')).LANDMARKS;
const landmarkIds = landmarks.map(({ id }) => id);
const camera = (lat, lon) => tileOf(0, ...project(0, lon, lat));
const controls = [
  ['Santarem', camera(39.23641, -8.685179)],
  ['Torres Novas', camera(39.47885457803373, -8.538273499345793)],
  ['Baixa', [-171, -207]],
];
const source = new Map();
let traffic;
globalThis.fetch = async (url, { signal }) => {
  signal.throwIfAborted();
  if (!source.has(url)) {
    try {
      const bytes = readFileSync(root + url.replace('/tiles', '') + '.gz');
      source.set(url, { bytes: bytes.length, body: gunzipSync(bytes) });
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      source.set(url, null);
    }
  }
  const tile = source.get(url);
  traffic.push({ url, bytes: tile?.bytes ?? 0 });
  return tile ? new Response(tile.body) : new Response(null, { status: 404 });
};

function quantile(values, q) {
  const sorted = [...values].sort((a, b) => a - b);
  return Number(sorted[Math.ceil(sorted.length * q) - 1].toFixed(3));
}

async function sample(load, request) {
  traffic = [];
  const { payload, profile: { timings } } = await load(request);
  const halo = traffic.filter(({ url }) => url !== `/tiles/${request.key}.bin`);
  return {
    wall: timings['build.infill'] + timings['build.buildings'],
    cpu: timings['build.infill.cpu'] + timings['build.buildings.cpu'],
    planWall: timings['build.infill'],
    geometryWall: timings['build.buildings'],
    haloMs: timings['prepare.infill'] ?? 0,
    haloReads: halo.length,
    haloBytes: halo.reduce((sum, { bytes }) => sum + bytes, 0),
    synthetic: payload.colliders.filter(collider => collider.synthetic).length,
  };
}

async function batchSample(load, request) {
  const first = await sample(load, request);
  const metrics = ['wall', 'cpu', 'planWall', 'geometryWall', 'haloMs'];
  for (let i = 1; i < batch; i++) {
    const next = await sample(load, request);
    for (const key of metrics) first[key] += next[key];
  }
  for (const key of metrics) first[key] /= batch;
  return first;
}

for (const [site, [x, y]] of controls) {
  const request = { zone: 0, level: 0, x, y, key: `0/0/${x}/${y}`, quality: 'high', time: 16,
    profile: true, baseOnly: true, pluginIds: ['landscape'], landmarkIds };
  if (site === 'Baixa') {
    traffic = [];
    const old = await before(request);
    const current = await after(request);
    assert.deepEqual(current.payload, old.payload);
  }
  for (let i = 0; i < 10; i++) {
    await sample(before, request);
    await sample(after, request);
  }
  const old = [], current = [];
  for (let i = 0; i < pairs; i++) {
    for (const [load, samples] of i % 2 ? [[after, current], [before, old]] : [[before, old], [after, current]]) {
      samples.push(await batchSample(load, request));
    }
  }
  const times = {};
  for (const metric of ['wall', 'cpu', 'planWall', 'geometryWall', 'haloMs']) {
    const a = old.map(s => s[metric]), b = current.map(s => s[metric]);
    times[metric] = { before: [quantile(a, .50), quantile(a, .95)], after: [quantile(b, .50), quantile(b, .95)] };
    if (metric === 'wall' || metric === 'cpu') {
      times[metric].pairedRatio = quantile(b.map((value, i) => value / a[i]), .50);
    }
  }
  const totals = {};
  for (const key of ['haloReads', 'haloBytes', 'synthetic']) totals[key] = [old[0][key], current[0][key]];
  console.log(JSON.stringify({ site, tile: request.key, pairs, batch, baseline, times, ...totals }));
}
