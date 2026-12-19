import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { serialize } from 'node:v8';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { gunzipSync } from 'node:zlib';
import { LANDMARKS } from '../../client/landmarks/centro/registry.js';
import { centreControl, controls } from './urban-cache-fixture.mjs';

const baseline = 'd693230';
const dataUrl = text => 'data:text/javascript,' + encodeURIComponent(text);
const clock = dataUrl(`
export function timeStage(timings, phase, run) {
  if (!timings) return run();
  const start = performance.now(), cpu = process.threadCpuUsage();
  try { return run(); }
  finally {
    timings[phase] = (timings[phase] ?? 0) + performance.now() - start;
    const elapsed = process.threadCpuUsage(cpu);
    const key = phase + '.cpu';
    timings[key] = (timings[key] ?? 0) + (elapsed.user + elapsed.system) / 1000;
  }
}`);

function moduleUrl(path, content, replacements = {}) {
  const url = new URL(`../../${path}`, import.meta.url);
  return dataUrl((content ?? readFileSync(url, 'utf8')).replace(/(['"])(\.{1,2}\/[^'"]+\.js)\1/g,
    (_, _quote, dependency) => JSON.stringify(replacements[dependency] ?? new URL(dependency, url).href)));
}

function gitSource(path) {
  return execFileSync('git', ['show', `${baseline}:${path}`], { encoding: 'utf8' });
}

const poolPath = 'client/engine/pool.js';
const workerPath = 'client/workers/tile-worker.js';
const cachePath = 'client/workers/urban-cache.js';
const infillPath = 'client/buildings/infill.js';
const urbanPath = 'client/buildings/urban-infill.js';
const clearancePath = 'client/buildings/infill-clearance.js';

async function runWorker() {
  const { root, sources } = workerData;
  const oldClearance = moduleUrl(clearancePath, sources[clearancePath]);
  const oldUrban = moduleUrl(urbanPath, sources[urbanPath], { './infill-clearance.js': oldClearance });
  const oldInfill = moduleUrl(infillPath, sources[infillPath], {
    './urban-infill.js': oldUrban, './infill-clearance.js': oldClearance,
  });
  const [before, after] = await Promise.all([
    import(moduleUrl(workerPath, sources[workerPath], {
      './timing.js': clock, '../buildings/infill.js': oldInfill, './urban-cache.js': moduleUrl(cachePath, sources[cachePath]),
    })),
    import(moduleUrl(workerPath, undefined, { './timing.js': clock })),
  ]);
  const cache = new Map();
  globalThis.fetch = async (url, { signal }) => {
    signal.throwIfAborted();
    if (!cache.has(url)) {
      try {
        cache.set(url, gunzipSync(readFileSync(root + url.replace('/tiles', '') + '.gz')));
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        cache.set(url, null);
      }
    }
    const bytes = cache.get(url);
    return bytes ? new Response(bytes) : new Response(null, { status: 404 });
  };
  const handlers = {};
  for (const [variant, module] of Object.entries({ before, after })) {
    module.listenForTiles({
      addEventListener(_type, receive) { handlers[variant] = receive; },
      postMessage(data, buffers) { parentPort.postMessage(data, buffers); },
    });
  }
  parentPort.on('message', ({ variant, data }) => handlers[variant]({ data }));
  parentPort.postMessage({ type: 'ready' });
}

function cpuSnapshot() {
  return cpus().reduce(({ idle, total }, { times }) => ({
    idle: idle + times.idle, total: total + Object.values(times).reduce((a, b) => a + b, 0),
  }), { idle: 0, total: 0 });
}

function quantile(values, q) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * q) - 1];
}

const round = value => Math.round(value * 1000) / 1000;
function summarize(before, after, read) {
  const a = before.map(read), b = after.map(read);
  const ratios = b.flatMap((value, i) => a[i] > 0 ? [value / a[i]] : []);
  return { before: [.5, .95].map(q => round(quantile(a, q))),
    after: [.5, .95].map(q => round(quantile(b, q))),
    pairedRatio: ratios.length ? round(quantile(ratios, .5)) : null };
}

async function benchmark() {
  const root = process.argv[2] ?? 'data/tiles-v8';
  const pairs = Number(process.argv[3] ?? 24);
  const paths = [workerPath, cachePath, infillPath, urbanPath, clearancePath];
  const sources = Object.fromEntries(paths.map(path => [path, gitSource(path)]));
  const { TilePool: OldPool } = await import(moduleUrl(poolPath, gitSource(poolPath)));
  const { TilePool: CurrentPool } = await import('../../client/engine/pool.js');
  const threads = Array.from({ length: 6 }, () => new Worker(new URL(import.meta.url), { workerData: { root, sources } }));
  const hashes = new Map();
  const request = { quality: 'high', time: 16, profile: true, baseOnly: true, pluginIds: ['ocean', 'landscape'],
    landmarkIds: LANDMARKS.map(({ id }) => id) };

  async function visit(variant, neighbourhood, owners, verify = false) {
    const jobs = new Map(owners.map(address => [address.key, { ...address, ...request }]));
    const finished = Promise.withResolvers();
    const entries = new Map();
    const scope = new Set([neighbourhood.key]);
    let slot = 0, runs = 0, bytes = 0, end, published;
    const start = performance.now();
    const pool = new (variant === 'before' ? OldPool : CurrentPool)(threads.length, () => {
      const thread = threads[slot++];
      let listener, error;
      return {
        addEventListener(type, receive) {
          if (type === 'message') {
            listener = data => {
              if (data.type === 'urban-plan' && data.owners) {
                published = performance.now() - start;
                bytes = serialize(data).length;
              }
              receive({ data });
            };
            thread.on('message', listener);
          } else {
            error = finished.reject;
            thread.on('error', error);
          }
        },
        postMessage(data) { thread.postMessage({ variant, data }); },
        terminate() {
          thread.off('message', listener);
          thread.off('error', error);
        },
      };
    }, (address, reply) => {
      try {
        assert.equal(reply.type, 'tile', reply.message);
        const { timings } = reply.profile;
        const wall = timings['build.infill'] + timings['build.buildings'];
        const cpu = timings['build.infill.cpu'] + timings['build.buildings.cpu'];
        const arrival = performance.now() - start;
        entries.set(address.key, { wall, cpu, arrival });
        if (!timings['build.infillShared'] && !timings['build.infillHit']) runs++;
        if (verify) {
          const value = reply.payload;
          if (variant === 'before') hashes.set(address.key, value);
          else assert.deepEqual(value, hashes.get(address.key), address.key);
        }
        jobs.delete(address.key);
        if (jobs.size === 0) {
          end = arrival;
          finished.resolve();
        }
      } catch (error) { finished.reject(error); }
    });
    try {
      pool.sync(jobs, 0, scope);
      await finished.promise;
      return { entries, runs, end, bytes, published };
    } finally {
      pool.sync(new Map());
      pool.close();
    }
  }

  try {
    await Promise.all(threads.map(thread => once(thread, 'message')));
    for (const [site, x, y] of controls) {
      const { neighbourhood, owners } = centreControl(x, y);
      for (let i = 0; i < 8; i++) {
        await visit('before', neighbourhood, owners, i === 0);
        await visit('after', neighbourhood, owners, i === 0);
      }
      const load = cpuSnapshot();
      const samples = { before: [], after: [] };
      for (let i = 0; i < pairs; i++) {
        const order = [...owners.slice(i % owners.length), ...owners.slice(0, i % owners.length)];
        for (const variant of i % 2 ? ['after', 'before'] : ['before', 'after']) {
          samples[variant].push(await visit(variant, neighbourhood, order));
        }
      }
      const end = cpuSnapshot();
      const { before, after } = samples;
      console.log(JSON.stringify({ site, pairs, baseline,
        hostCpuLoad: round(1 - (end.idle - load.idle) / (end.total - load.total)),
        owners: owners.map(({ key }) => ({ key, ...Object.fromEntries(['wall', 'cpu', 'arrival'].map(metric =>
          [metric, summarize(before, after, sample => sample.entries.get(key)[metric])])) })),
        centre: summarize(before, after, sample => sample.end),
        runs: [before, after].map(samples => [...new Set(samples.map(sample => sample.runs))]),
        planBytes: round(quantile(after.map(sample => sample.bytes), .5)),
        planReady: [.5, .95].map(q => round(quantile(after.map(sample => sample.published), q))),
      }));
    }
  } finally { await Promise.all(threads.map(thread => thread.terminate())); }
}

if (isMainThread) await benchmark();
else await runWorker();
