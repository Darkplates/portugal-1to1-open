import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { Session } from 'node:inspector/promises';
import { registerHooks } from 'node:module';
import { cpus } from 'node:os';
import { PerformanceObserver } from 'node:perf_hooks';
import { setImmediate } from 'node:timers/promises';
import { gunzipSync } from 'node:zlib';
import { prepareWaterfront } from './waterfront-source.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { mergeTileMeshes } from '../workers/merge.js';
import { sampleAllocations } from '../../test/ground/allocated-bytes.mjs';

const root = new URL('../../', import.meta.url);
const baseline = process.argv.slice(2).find(arg => !arg.startsWith('--')) ?? 'b0ae6e5';
const siteFilter = process.argv.find(arg => arg.startsWith('--site='))?.slice(7);
const flag = '?streetBaseline';
const baselineFiles = new Set(execFileSync('git', ['diff', '--name-only', '--no-renames',
  baseline, '--', 'client', 'shared'], { cwd: root, encoding: 'utf8' }).trim().split(/\r?\n/));
const sourcePath = url => url.slice(root.href.length, -flag.length);
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.endsWith(flag) && specifier.startsWith('.')) {
      const url = new URL(specifier, context.parentURL);
      if (url.href.startsWith(root.href) && url.pathname.endsWith('.js')) {
        return { url: url.href + flag, shortCircuit: true };
      }
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!url.startsWith(root.href) || !url.endsWith(flag)) return next(url, context);
    const path = sourcePath(url);
    if (!baselineFiles.has(path)) return next(url, context);
    return { format: 'module', shortCircuit: true, source: execFileSync('git', ['show', `${baseline}:${path}`],
      { cwd: root, encoding: 'utf8', maxBuffer: 8 * 1024 ** 2 }) };
  },
});
let before;
try { before = await import('./build.js' + flag); }
finally { hooks.deregister(); }
const after = await import('./build.js');

async function profile(run, tiles) {
  const session = new Session();
  session.connect();
  try {
    const builds = tiles.length;
    await session.post('Profiler.enable');
    await session.post('Profiler.setSamplingInterval', { interval: 250 });
    await session.post('Profiler.start');
    for (const tile of tiles) run(tile, false);
    const { profile } = await session.post('Profiler.stop');
    const frames = new Map(profile.nodes.map(node => [node.id, node.callFrame]));
    const selfTime = new Map();
    for (let i = 0; i < profile.samples.length; i++) {
      const { functionName, url, lineNumber } = frames.get(profile.samples[i]);
      if (url.startsWith('node:inspector')) continue;
      const where = url.startsWith(root.href) ? ` (${url.split('/').at(-1)}:${lineNumber + 1})` : '';
      const label = (functionName || '(anonymous)') + where;
      selfTime.set(label, (selfTime.get(label) ?? 0) + profile.timeDeltas[i]);
    }
    return [...selfTime].sort((a, b) => b[1] - a[1]).slice(0, 6)
      .map(([label, micros]) => [label, +(micros / builds / 1000).toFixed(3)]);
  } finally {
    session.disconnect();
  }
}

function cpuTimes() {
  let total = 0, idle = 0;
  for (const { times } of cpus()) {
    idle += times.idle;
    for (const time of Object.values(times)) total += time;
  }
  return { total, idle };
}

function meshBytes(meshes) {
  let bytes = 0;
  for (const mesh of meshes) {
    bytes += mesh.positions.byteLength + mesh.normals.byteLength + mesh.indices.byteLength;
    bytes += (mesh.uvs?.byteLength ?? 0) + (mesh.colors?.byteLength ?? 0);
    bytes += mesh.laneSurface?.byteLength ?? 0;
    for (const attr of Object.values(mesh.attrs ?? {})) bytes += attr.array.byteLength;
  }
  return bytes;
}

const percentile = (samples, p) => +samples.toSorted((a, b) => a - b)[Math.ceil(samples.length * p) - 1].toFixed(2);
const villages = process.argv.includes('--villages');
const sites = villages
  ? [['Linhares', '111/189'], ['Piódão', '51/121'], ['Monsaraz', '128/-266'], ['Ervedosa', '108/325']]
  : [['Baixa', '-171/-207'], ['Ribeira', '-79/319'], ['Setúbal', '-130/-248'],
    ['Ribeira das Naus', '-171/-208'], ['Cais do Sodré', '-172/-208'], ['Gaia', '-79/318'],
    ['Aveiro', '-87/211']];
for (const [site, path] of sites) {
  if (siteFilter && site !== siteFilter) continue;
  if (process.argv.includes('--w168') && (site === 'Setúbal' || site === 'Gaia')) continue;
  const edition = !villages && process.argv.includes('--v7') && site !== 'Baixa' ? 7 : 8;
  const bytes = gunzipSync(readFileSync(new URL(`data/tiles-v${edition}/0/0/${path}.bin.gz`, root)));
  const freshTile = () => decodeTile(bytes);
  const tile = freshTile();
  // Preparation loads regional shards by location for all of this site's tiles.
  await Promise.all([prepareWaterfront(tile), before.prepareWaterfront(tile)]);
  const variants = [before, after].map(api => {
    const samples = [], roads = [], cpu = [];
    function run(tile, record = true) {
      const opts = { level: 0, detail: 1, quality: 'high', time: 11 };
      const start = performance.now();
      const terrain = api.buildTerrain(tile, opts);
      const streetStart = performance.now();
      const street = api.buildRoads(tile, opts);
      if (record) roads.push(performance.now() - streetStart);
      const areas = api.buildAreas(tile, opts);
      const meshes = mergeTileMeshes([...terrain.meshes, ...street, ...areas]);
      if (record) samples.push(performance.now() - start);
      return meshes;
    }
    return { run, samples, roads, cpu };
  });
  const quick = process.argv.includes('--quick');
  for (let i = 0; i < (quick ? 40 : 96); i++) {
    for (const variant of i % 2 ? variants.toReversed() : variants) {
      const meshes = variant.run(freshTile());
      if (i !== 0) continue;
      variant.triangles = meshes.reduce((sum, mesh) => sum + mesh.indices.length / 3, 0);
      variant.outputBytes = meshBytes(meshes);
    }
  }
  const batches = quick ? 12 : 30;
  const batchSize = quick ? 6 : 12;
  const entries = [];
  const observer = new PerformanceObserver(list => entries.push(...list.getEntries()));
  const loadStart = cpuTimes();
  observer.observe({ entryTypes: ['gc'] });
  try {
    for (let i = 0; i < batches; i++) {
      for (const variant of i % 2 ? variants.toReversed() : variants) {
        const tiles = Array.from({ length: batchSize }, freshTile);
        const wall = performance.now(), start = process.threadCpuUsage();
        for (const fresh of tiles) variant.run(fresh, false);
        const { user, system } = process.threadCpuUsage(start);
        variant.cpu.push((user + system) / (1000 * batchSize));
        (variant.intervals ??= []).push([wall, performance.now()]);
      }
    }
    await setImmediate();
    await setImmediate();
    entries.push(...observer.takeRecords());
  } finally {
    observer.disconnect();
  }
  const loadEnd = cpuTimes();
  const load = 100 * (1 - (loadEnd.idle - loadStart.idle) / (loadEnd.total - loadStart.total));
  console.log(site, 'system CPU load', load.toFixed(1), '%');
  const summaries = variants.map(({ samples, roads, triangles, outputBytes, cpu, intervals }) => {
    const gc = entries.filter(entry => intervals.some(([from, to]) => entry.startTime >= from && entry.startTime < to));
    return { triangles, outputBytes, wall: [0.50, 0.95].map(p => percentile(samples.slice(16), p)),
      roads: [0.50, 0.95].map(p => percentile(roads.slice(16), p)),
      cpu: [0.50, 0.95].map(p => percentile(cpu, p)),
      gcMsPerBuild: +(gc.reduce((sum, entry) => sum + entry.duration, 0) / (batches * batchSize)).toFixed(3) };
  });
  console.log(site, Object.fromEntries(summaries.map((summary, i) => [
    i === 0 ? baseline : 'workspace',
    summary,
  ])));
  console.log(site, 'workspace / baseline', Object.fromEntries(['wall', 'cpu'].map(metric => [
    metric, summaries[1][metric].map((value, i) => +(value / summaries[0][metric][i]).toFixed(3)),
  ])));
  if (process.argv.includes('--profile') || process.argv.includes('--allocations')) {
    for (const [i, { run }] of variants.entries()) {
      const variant = i === 0 ? baseline : 'workspace';
      if (process.argv.includes('--profile')) {
        console.log(site, variant, 'self time, ms/first build', await profile(run, Array.from({ length: 120 }, freshTile)));
      }
      const tiles = Array.from({ length: 30 }, freshTile);
      let next = 0;
      console.log(site, variant, 'sampled V8 heap bytes/first build',
        JSON.stringify(await sampleAllocations(() => run(tiles[next++], false), tiles.length)));
    }
  }
}
