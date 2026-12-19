import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { cpus } from 'node:os';
import * as buildings from '../../client/buildings/build.js';
import * as ground from '../../client/ground/build.js';
import * as props from '../../client/props/build.js';
import { propsOnlyTile, tileAdapterContext } from '../engine/tile-adapter-fixture.mjs';
import { yardFixture } from '../props/yard-fixtures.mjs';

const baseline = '0454a9c';
const pairs = Number(process.argv[2] ?? 24);
const batchSize = Number(process.argv[3] ?? 12);
assert.ok(Number.isInteger(pairs) && pairs > 0);
assert.ok(Number.isInteger(batchSize) && batchSize > 0);

const dataUrl = source => `data:text/javascript,${encodeURIComponent(source)}`;
const timing = dataUrl(`
export function timeStage(timings, phase, run) {
  if (!timings || phase !== 'build.props') return run();
  const cpu = process.threadCpuUsage(), start = performance.now();
  try { return run(); }
  finally {
    timings.wall = performance.now() - start;
    const elapsed = process.threadCpuUsage(cpu);
    timings.cpu = (elapsed.user + elapsed.system) / 1000;
  }
}`);

async function load(path, ref) {
  const url = new URL(`../../${path}`, import.meta.url);
  const source = ref ? execFileSync('git', ['show', `${ref}:${path}`], { encoding: 'utf8' }) : readFileSync(url, 'utf8');
  return import(dataUrl(source.replace(/(['"])(\.{1,2}\/[^'"]+\.js)\1/g,
    (_, _quote, dependency) => JSON.stringify(dependency === './timing.js' ? timing : new URL(dependency, url).href))));
}

function cpuSnapshot() {
  return cpus().reduce(({ idle, total }, { times }) => ({ idle: idle + times.idle,
    total: total + Object.values(times).reduce((a, b) => a + b, 0) }), { idle: 0, total: 0 });
}

function percentile(samples, q) {
  return samples.toSorted((a, b) => a - b)[Math.ceil(samples.length * q) - 1];
}

function summarize(before, after, phase, clock) {
  const value = sample => (phase === 'staged' ? sample.base[clock] + sample.extension[clock] : sample[phase][clock]) / batchSize;
  const a = before.map(value), b = after.map(value);
  const ratios = b.flatMap((v, i) => a[i] > 0 ? [v / a[i]] : []);
  const round = v => Number(v.toFixed(3));
  return { before: [.5, .95].map(q => round(percentile(a, q))), after: [.5, .95].map(q => round(percentile(b, q))),
    pairedRatio: ratios.length ? round(percentile(ratios, .5)) : null, definedPairs: ratios.length };
}

const modules = { buildings, ground, props };
const [before, after] = await Promise.all([load('client/workers/tile-worker.js', baseline), load('client/workers/tile-worker.js')]);
const [oldRenderer, newRenderer] = await Promise.all([load('client/engine/render.js', baseline), load('client/engine/render.js')]);

for (const site of ['Glória do Ribatejo', 'Santarém']) {
  const { tile, opts } = yardFixture(site);
  const { zone, level, x, y } = tile;
  const request = { zone, level, x, y, key: `${zone}/${level}/${x}/${y}`, quality: 'high', time: 16,
    pluginIds: [], neighbours: opts.neighbours };
  const stages = { full: request, base: { ...request, baseOnly: true }, extension: { ...request, extension: true } };
  // Both workers receive the same resolved plan. The props timings exclude planning and geometry emission.
  const plan = () => opts.infillPlan;
  async function run(worker, count) {
    const timings = {}, payloads = {};
    for (const [phase, phaseRequest] of Object.entries(stages)) {
      const total = timings[phase] = { wall: 0, cpu: 0 };
      for (let i = 0; i < count; i++) {
        const cost = {};
        payloads[phase] = await worker.buildTilePayload(phaseRequest, tile, modules, undefined, cost, undefined, plan);
        total.wall += cost.wall ?? 0;
        total.cpu += cost.cpu ?? 0;
      }
    }
    return { timings, payloads };
  }

  async function countDraws(renderer, payloads) {
    const adapter = await renderer.createTileAdapter(tileAdapterContext(), true);
    const origin = { e: tile.originX, n: tile.originY };
    const full = propsOnlyTile(payloads.full), base = propsOnlyTile(payloads.base), extension = propsOnlyTile(payloads.extension);
    adapter.mount(full, origin);
    adapter.mount(base, origin);
    await adapter.stage(extension, origin, true);
    const fullDraws = full.node.children.length, baseDraws = base.node.children.length;
    const separateDraws = baseDraws + extension.node.children.length;
    adapter.extend(base, extension.payload, extension);
    const staged = base.node.children.length;
    assert.equal(staged, fullDraws);
    adapter.dispose(base);
    adapter.dispose(full);
    adapter.close();
    return { full: fullDraws, base: baseDraws, staged, separate: separateDraws };
  }

  await run(before, 12);
  await run(after, 12);
  const samples = { before: [], after: [] }, snapshots = {};
  const start = cpuSnapshot();
  for (let i = 0; i < pairs; i++) {
    for (const [label, worker] of (i % 2 ? [['after', after], ['before', before]] : [['before', before], ['after', after]])) {
      const { timings, payloads } = await run(worker, batchSize);
      samples[label].push(timings);
      snapshots[label] = payloads;
    }
  }
  const end = cpuSnapshot();
  const hostLoadPercent = (1 - (end.idle - start.idle) / (end.total - start.total)) * 100;
  const timings = Object.fromEntries([...Object.keys(stages), 'staged'].map(phase => [phase,
    Object.fromEntries(['wall', 'cpu'].map(clock => [clock, summarize(samples.before, samples.after, phase, clock)]))]));
  const oldDraws = await countDraws(oldRenderer, snapshots.before), newDraws = await countDraws(newRenderer, snapshots.after);
  const drawRatio = newDraws.staged / oldDraws.staged;
  console.log(JSON.stringify({ site, key: request.key, pairs, batchSize, hostLoadPercent, timings,
    draws: { before: oldDraws, after: newDraws, ratio: drawRatio } }, null, 2));
}
