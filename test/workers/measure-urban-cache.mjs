import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { LANDMARKS } from '../../client/landmarks/centro/registry.js';
import { centreControl, controls, scopedWorker } from './urban-cache-fixture.mjs';

const root = process.argv[2] ?? 'data/tiles-v8';
const pairs = Number(process.argv[3] ?? 12);
const baseline = 'b0e746b';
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

function importVersion(path, revision) {
  const url = new URL(`../../${path}`, import.meta.url);
  const source = revision
    ? execFileSync('git', ['show', `${revision}:${path}`], { encoding: 'utf8' })
    : readFileSync(url, 'utf8');
  return import(dataUrl(source.replace(/(['"])(\.{1,2}\/[^'"]+\.js)\1/g,
    (_, quote, dependency) => JSON.stringify(dependency === './timing.js'
      ? timer : new URL(dependency, url).href))));
}

const [oldModule, newModule, oldPool, newPool] = await Promise.all([
  importVersion('client/workers/tile-worker.js', baseline), importVersion('client/workers/tile-worker.js'),
  importVersion('client/engine/pool.js', baseline), importVersion('client/engine/pool.js'),
]);
const old = scopedWorker(oldModule.listenForTiles), current = scopedWorker(newModule.listenForTiles);
const request = { quality: 'high', time: 16, profile: true, baseOnly: true, pluginIds: ['landscape'],
  landmarkIds: LANDMARKS.map(({ id }) => id) };
const source = new Map();
let traffic = [];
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

function readCounts() {
  return { reads: traffic.length, unique: new Set(traffic.map(({ url }) => url)).size,
    gzipBytes: traffic.reduce((sum, { bytes }) => sum + bytes, 0) };
}

async function visit(worker, owners) {
  traffic = [];
  const entries = [];
  for (const address of owners) {
    const reply = await worker.run({ ...address, ...request });
    assert.equal(reply.type, 'tile', reply.message);
    const { timings } = reply.profile;
    entries.push({
      wall: timings['build.infill'] + timings['build.buildings'],
      cpu: timings['build.infill.cpu'] + timings['build.buildings.cpu'],
      planHit: timings['build.infillHit'] ?? 0,
    });
  }
  return { entries, ...readCounts() };
}

async function pairedVisit(worker, neighbourhood, owners) {
  worker.retain([]);
  worker.retain([neighbourhood.key]);
  return { cold: await visit(worker, owners), warm: await visit(worker, owners) };
}

function poolTraffic({ TilePool }, { listenForTiles }, neighbourhood, owners) {
  let serial = 0;
  const slots = new Set();
  const jobs = new Map(owners.map(address => [address.key, { ...address, ...request }]));
  const finished = Promise.withResolvers();
  const createWorker = () => {
    const index = ++serial;
    let handle, receive;
    listenForTiles({
      addEventListener(_type, callback) { handle = callback; },
      postMessage(data, buffers) {
        const reply = structuredClone(data, { transfer: buffers });
        queueMicrotask(() => receive({ data: reply }));
      },
    });
    return {
      addEventListener(type, callback) { if (type === 'message') receive = callback; },
      postMessage(data) {
        if (data.type === 'load') slots.add(index);
        queueMicrotask(() => handle({ data }));
      },
      terminate() {},
    };
  };
  const scope = new Set([neighbourhood.key]);
  const pool = new TilePool(6, createWorker, (address, reply) => {
    assert.equal(reply.type, 'tile', reply.message);
    jobs.delete(address.key);
    if (!jobs.size) finished.resolve();
    else queueMicrotask(() => pool.sync(jobs, 0, scope));
  });
  traffic = [];
  pool.sync(jobs, 0, scope);
  return finished.promise.then(() => ({ slots: slots.size, ...readCounts() })).finally(() => pool.close());
}

function quantile(values, q) {
  const sorted = [...values].sort((a, b) => a - b);
  return Number(sorted[Math.ceil(sorted.length * q) - 1].toFixed(3));
}

function summary(oldVisits, currentVisits, phase, owner, metric) {
  const a = oldVisits.map(sample => sample[phase].entries[owner][metric]);
  const b = currentVisits.map(sample => sample[phase].entries[owner][metric]);
  return {
    before: [.5, .95].map(q => quantile(a, q)),
    after: [.5, .95].map(q => quantile(b, q)),
    pairedRatio: quantile(b.map((value, i) => value / a[i]), .5),
  };
}

for (const [site, x, y] of controls) {
  const { neighbourhood, owners } = centreControl(x, y);
  for (let i = 0; i < 3; i++) {
    await pairedVisit(old, neighbourhood, owners);
    await pairedVisit(current, neighbourhood, owners);
  }
  const previous = [], candidate = [];
  for (let i = 0; i < pairs; i++) {
    const order = i % 2 ? [[current, candidate], [old, previous]] : [[old, previous], [current, candidate]];
    for (const [worker, samples] of order) samples.push(await pairedVisit(worker, neighbourhood, owners));
  }
  console.log(JSON.stringify({ site, pairs, baseline,
    traffic: Object.fromEntries(['cold', 'warm'].map(phase => [phase,
      [previous[0][phase], candidate[0][phase]].map(({ reads, unique, gzipBytes, entries }) =>
        ({ reads, unique, gzipBytes, planHits: entries.reduce((sum, entry) => sum + entry.planHit, 0) }))])),
    pool: [await poolTraffic(oldPool, oldModule, neighbourhood, owners),
      await poolTraffic(newPool, newModule, neighbourhood, owners)],
    owners: owners.map(({ key }, i) => ({ key, ...Object.fromEntries(['cold', 'warm'].map(phase => [phase,
      Object.fromEntries(['wall', 'cpu'].map(metric => [metric, summary(previous, candidate, phase, i, metric)]))])) })),
  }));
}
