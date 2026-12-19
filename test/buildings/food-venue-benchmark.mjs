import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { gunzipSync } from 'node:zlib';
import { buildBuildings } from '../../client/buildings/build.js';
import { FOOD_VENUE_FINISH } from '../../client/buildings/food-venues.js';
import { BF, PT } from '../../shared/enums.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { sizes } from './fixture.js';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);

const root = new URL('../../', import.meta.url);
const baseline = process.argv[2] ?? '96db9dc';
const tilesDir = process.argv[3] ?? 'data/tiles-v8';
const sites = [['Ribeira', -79, 319], ['Baixa', -171, -207]];
const buildPath = 'client/buildings/build.js';
const beforeURL = new URL(`${buildPath}?food-venue-baseline`, root).href;
const source = execFileSync('git', ['show', `${baseline}:${buildPath}`], { cwd: root, encoding: 'utf8' });
const hooks = registerHooks({ load(url, context, next) {
  if (url === beforeURL) return { format: 'module', source, shortCircuit: true };
  return next(url, context);
} });
const { buildBuildings: before } = await import(beforeURL).finally(() => hooks.deregister());

const options = { detail: 1, quality: 'high' };
const pairs = 20;
const batchSize = 12;

function quantile(values, p) {
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * p) - 1];
}

function timed(build, tile) {
  const cpu = process.threadCpuUsage();
  const start = performance.now();
  for (let i = 0; i < batchSize; i++) build(tile, options);
  const wall = (performance.now() - start) / batchSize;
  const { user, system } = process.threadCpuUsage(cpu);
  return { wall, cpu: (user + system) / (1000 * batchSize) };
}

for (const [site, x, y] of sites) {
  const path = `${tilesDir}/0/0/${x}/${y}.bin.gz`;
  if (!existsSync(path)) {
    console.log(`SKIP: ${path} is unavailable`);
    continue;
  }
  const tile = decodeTile(gunzipSync(readFileSync(path)));
  const tagged = new Set(), taggedShops = new Set(), facades = [];
  const candidate = buildBuildings(tile, { ...options, onGeometry(building, key, firstIndex) {
    if (key === 'bld.facade' || key === 'bld.glass') facades.push({ building, key, firstIndex });
  } });
  const counts = sizes(candidate);
  for (const { building, key, firstIndex } of facades) {
    const mesh = candidate.find(mesh => mesh.key === key);
    const finish = mesh.attrs.aAppearance.array[mesh.indices[firstIndex] * 4 + 1];
    if (finish & FOOD_VENUE_FINISH) {
      tagged.add(building.id);
      if (building.flags & BF.HAS_SHOPS) taggedShops.add(building.id);
    }
  }
  for (const mesh of candidate) {
    const appearance = mesh.attrs?.aAppearance?.array;
    if (appearance) for (let i = 1; i < appearance.length; i += 4) appearance[i] &= ~FOOD_VENUE_FINISH;
  }
  assert.deepEqual(candidate, before(tile, options));

  for (let i = 0; i < 6; i++) {
    timed(before, tile);
    timed(buildBuildings, tile);
  }
  const old = [], next = [];
  for (let i = 0; i < pairs; i++) {
    if (i % 2 === 0) {
      old.push(timed(before, tile));
      next.push(timed(buildBuildings, tile));
    } else {
      next.push(timed(buildBuildings, tile));
      old.push(timed(before, tile));
    }
  }
  const timings = Object.fromEntries(['wall', 'cpu'].map(clock => {
    const a = old.map(times => times[clock]), b = next.map(times => times[clock]);
    const ratios = b.flatMap((time, i) => a[i] > 0 ? [time / a[i]] : []);
    return [clock, { before: [quantile(a, .5), quantile(a, .95)], after: [quantile(b, .5), quantile(b, .95)],
      ratio: quantile(ratios, .5) }];
  }));
  console.log(JSON.stringify({ site, baseline, tile: [0, 0, x, y], buildings: tile.buildings.length,
    foodPoints: tile.points.filter(point => point.kind === PT.POI_FOOD).length,
    tagged: tagged.size, taggedShops: taggedShops.size, counts, pairs, batchSize, timings }));
}
