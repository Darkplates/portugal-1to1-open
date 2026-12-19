import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { LC } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { build, MODEL, styleRuralBuildings } from '../../client/landscape/build.js';
import { COVER } from '../../client/landscape/biomes.js';
import { contains } from '../../client/landscape/fields.js';
import { modelData } from '../../client/landscape/models.js';
import { planScatter } from '../../client/landscape/plugin.js';
import { measurePairedRound, percentile, total, withArchivedRevision } from '../shared/paired-timing.mjs';

const bake = new URL('../../data/tiles-v10/', import.meta.url);
const views = [
  ['comporta-reference', 38.380, -8.780, 60, 1.94, -0.07, 15],
  ['comporta', 38.374, -8.791, 60, 0.86, -0.31, 15],
  ['pinhao', 41.188, -7.539, 60, -0.34, -0.24, 15],
  ['pinhao-allee', 41.19291, -7.53668, 1.7, -0.87, -0.02, 15],
  ['pitoes-das-junias', 41.840, -7.948, 60, -0.97, -0.22, 14],
  ['pitoes-eira', 41.840743, -7.94659, 1.7, -1.02, -0.04, 14],
  ['sao-jacinto', 40.680, -8.735, 60, 1.72, -0.09, 15],
  ['sao-jacinto-boardwalk', 40.66915, -8.74505, 1.7, 2.67, -0.12, 15],
];
const models = ['GRANARY', 'EIRA', 'CYPRESS', 'BOARDWALK', 'ICE_PLANT'];
const current = { build, modelData, planScatter, styleRuralBuildings, MODEL };
const opts = { quality: 'high' };

function read(x, y) {
  const file = new URL(`0/0/${x}/${y}.bin.gz`, bake);
  return existsSync(file) && gunzipSync(readFileSync(file));
}

function measure(api, tiles, observer) {
  const entries = tiles.map(tile => api.build(tile, opts).data).filter(Boolean);
  const catalogue = api.modelData();
  const draws = api.planScatter(entries, observer, opts.quality, catalogue);
  const counts = Object.fromEntries(models.map(name => [name, draws.groups[api.MODEL[name]]?.length ?? 0]));
  for (const { values, i } of draws.groups[api.MODEL.CROP]) counts.riceStands =
    (counts.riceStands ?? 0) + Number(values[i + 7] === COVER.RICE);
  let rice = 0, farmland = 0, finishes = 0;
  for (const { mask } of entries) for (let i = 0; i < mask.length; i += 4) {
    if (mask[i] !== LC.FARMLAND) continue;
    farmland++;
    rice += Number(mask[i + 1] === COVER.RICE);
  }
  for (const tile of tiles) {
    const styled = api.styleRuralBuildings(tile);
    finishes += styled.buildings.filter((b, i) => b.facadeColor !== tile.buildings[i]?.facadeColor).length;
  }
  return { draws: draws.draws, triangles: draws.triangles, ...counts, rice, farmland, finishes };
}

function prepare([name, lat, lon, above, yaw, pitch, time]) {
  const [e, n] = project(0, lon, lat), [tx, ty] = tileOf(0, e, n);
  const bytes = read(tx, ty);
  assert.ok(bytes, `Missing v10 camera tile ${tx}/${ty}`);
  const centre = decodeTile(bytes), x = e - centre.originX, y = n - centre.originY;
  const sample = terrainSampler(centre), ground = sample(x, y);
  const slope = Math.hypot((sample(x + 4, y) - sample(x - 4, y)) / 8,
    (sample(x, y + 4) - sample(x, y - 4)) / 8);
  const { n: side, cls } = centre.landcover;
  const code = cls[Math.floor(y * side / centre.size) * side + Math.floor(x * side / centre.size)];
  assert.ok(code !== LC.WATER && code !== LC.SEA && slope < 0.5);
  const tiles = [];
  for (let cy = ty - 2; cy <= ty + 2; cy++) for (let cx = tx - 2; cx <= tx + 2; cx++) {
    const bytes = read(cx, cy);
    if (!bytes) continue;
    const tile = decodeTile(bytes);
    assert.ok(!tile.buildings.some(b => contains([b.ring, ...b.holes], e - tile.originX, n - tile.originY)),
      `${name} intersects a footprint`);
    tiles.push(tile);
  }
  const camera = { name, lat, lon, h: +(ground + above).toFixed(3), yaw, pitch, time,
    wait: 35, mode: 'fly', date: '2026-06-21', weather: 'clear_nortada' };
  return { camera, ground: +ground.toFixed(3), code, slope: +slope.toFixed(3),
    observer: { zone: 0, e, n, h: camera.h }, tiles, bytes };
}

const control = [
  ['ribeira', 41.1407, -8.6133], ['cais-do-sodre', 38.7062, -9.1451],
  ['aveiro', 40.6415, -8.6538],
];
async function timeBuild(name, bytes, baseline) {
  const run = api => ({ freshTile: () => decodeTile(bytes), run: tile => api.build(tile, opts) });
  const variants = [run(baseline), run(current)];
  for (const { run, freshTile } of variants) for (let i = 0; i < 10; i++) run(freshTile());
  const samples = variants.map(() => ({ cpu: [], wall: [] }));
  await measurePairedRound(variants, samples, { batchSize: 8, pairCount: 9 });
  const timings = samples.map(({ cpu, wall }) => ({
    cpu: [percentile(cpu, 0.50), percentile(cpu, 0.95)], wall: [percentile(wall, 0.50), percentile(wall, 0.95)],
  }));
  console.log(name, JSON.stringify({ timings, cpuRatio: total(samples[1].cpu) / total(samples[0].cpu),
    wallRatio: timings[1].wall[0] / timings[0].wall[0] }));
}

const revision = process.argv[2] ?? 'HEAD';
await withArchivedRevision(revision, 'portugal-rural-baseline-', async root => {
  const [build, models, plugin] = await Promise.all(['build', 'models', 'plugin']
    .map(name => import(new URL(`client/landscape/${name}.js`, root))));
  const baseline = { ...build, ...models, ...plugin };
  const positions = views.map(prepare);
  for (const { camera, ground, code, slope, observer, tiles } of positions) {
    console.log(JSON.stringify({ camera, ground, cover: Object.keys(LC).find(key => LC[key] === code), slope,
      baseline: measure(baseline, tiles, observer), current: measure(current, tiles, observer) }));
  }
  if (process.argv.includes('--cpu')) {
    for (const { camera, bytes } of positions) await timeBuild(camera.name, bytes, baseline);
    for (const [name, lat, lon] of control) {
      const bytes = read(...tileOf(0, ...project(0, lon, lat)));
      if (bytes) await timeBuild(name, bytes, baseline);
    }
  }
});
