import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { performance } from 'node:perf_hooks';
import { threadCpuUsage } from 'node:process';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { gunzipSync } from 'node:zlib';
import { decodeTile } from '../../shared/tilecodec.js';
import { marineLandcover } from '../ocean/build.js';
import { settledSurfaceMask } from './settled-surface.js';
import { urbanPavingCover } from './urban-cover.js';

const root = new URL('../../', import.meta.url);
const sites = [
  ['Boavista', 0, -83, 323],
  ['Braga', 0, -49, 408],
  ['Nazaré', 0, -159, -13],
  ['Glória do Ribatejo', 0, -86, -136],
];
const baseline = process.argv[2] ?? '0454a9c';
if (process.argv.includes('--islands')) sites.push(
  ['Ribeira', 0, -79, 319],
  ['Velas', 3, -36, 6],
  ['Porto Moniz', 1, -68, 3],
  ['Santa Cruz das Flores', 2, 3, -21],
);
const baselineUrl = new URL('./settled-surface.js?baseline', import.meta.url);
const source = execFileSync('git', ['show', `${baseline}:client/ground/settled-surface.js`],
  { cwd: fileURLToPath(root), encoding: 'utf8' });
const hooks = registerHooks({
  load(url, context, next) {
    if (url === baselineUrl.href) return { format: 'module', source, shortCircuit: true };
    return next(url, context);
  },
});
let baselineMask;
try { ({ settledSurfaceMask: baselineMask } = await import(baselineUrl)); }
finally { hooks.deregister(); }

const batchSize = 160;
const pairs = 24;
const quantile = (samples, p) => samples.toSorted((a, b) => a - b)[Math.ceil(samples.length * p) - 1];
const rounded = value => Math.round(value * 1000) / 1000;

function measure(build) {
  const cpu = threadCpuUsage(), wall = performance.now();
  for (let i = 0; i < batchSize; i++) build();
  const elapsed = performance.now() - wall;
  const usage = threadCpuUsage(cpu);
  return { wall: elapsed / batchSize, cpu: (usage.user + usage.system) / (1000 * batchSize) };
}

for (const [site, zone, x, y] of sites) {
  const tile = decodeTile(new Uint8Array(gunzipSync(readFileSync(new URL(`data/tiles-v8/${zone}/0/${x}/${y}.bin.gz`, root)))));
  const marine = marineLandcover(tile);
  const cover = urbanPavingCover(tile, marine) ?? marine;
  const build = [baselineMask, settledSurfaceMask].map(fn => () => fn(tile, cover, tile.size));
  const [before, after] = build.map(fn => fn());
  const enabled = [before, after].map(mask => mask?.reduce((count, value, i) => count + (i % 4 === 0 && value > 0), 0) ?? 0);
  for (const fn of build) measure(fn);
  const samples = [[], []];
  for (let i = 0; i < pairs; i++) {
    const first = i % 2, second = 1 - first;
    samples[first].push(measure(build[first]));
    samples[second].push(measure(build[second]));
  }
  const timing = Object.fromEntries(['wall', 'cpu'].map(metric => [metric, [.5, .95].map(p => {
    const [before, after] = samples.map(runs => quantile(runs.map(run => run[metric]), p));
    return { before: rounded(before), after: rounded(after), ratio: rounded(after / before) };
  })]));
  console.log(JSON.stringify({ site, baseline, enabled, identical: isDeepStrictEqual(before, after), ...timing }));
}
