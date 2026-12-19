import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { LC } from '../../shared/enums.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { BIOME, COVER } from '../../client/landscape/biomes.js';
import { build, MODEL } from '../../client/landscape/build.js';
import { contains } from '../../client/landscape/fields.js';
import { modelData } from '../../client/landscape/models.js';
import { DRY_STONE_LOD, planScatter } from '../../client/landscape/plugin.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { measurePairedRound, percentile, total, withArchivedRevision } from '../shared/paired-timing.mjs';

const poses = [
  ['biscoitos-basalt-eye', 38.79517872, -27.25770349, 1.7, -2.37, -0.22],
  ['soajo-granite-eye', 41.87272585, -8.26107339, 1.7, 3.02, -0.18],
  ['pitoes-granite-eye', 41.84109586, -7.94985969, 1.7, 2.02, -0.20],
  ['madeira-basalt-eye', 32.67906798, -17.10416772, 1.7, -0.23, -0.19],
  ['gorreana-tea-eye', 37.81802210, -25.40302253, 1.7, 1.13, -0.17],
  ['gorreana-tea-aerial', 37.816, -25.402, 60, 2.92, -0.52],
  ['porto-formoso-tea-eye', 37.81678039, -25.42430198, 1.7, 0.045, -0.17],
];
const waterfront = [
  ['Ribeira', -79, 319], ['Ribeira das Naus', -171, -208], ['Cais do Sodré', -172, -208],
  ['Gaia', -79, 318], ['Aveiro', -87, 211],
];
const opts = { quality: 'high' };

function read(zone, x, y) {
  const file = new URL(`../../data/tiles-v10/${zone}/0/${x}/${y}.bin.gz`, import.meta.url);
  return existsSync(file) && gunzipSync(readFileSync(file));
}

function prepare([name, lat, lon, above, yaw, pitch]) {
  const zone = zoneForLonLat(lon, lat), [e, n] = project(zone, lon, lat), [tx, ty] = tileOf(0, e, n);
  const bytes = read(zone, tx, ty);
  assert.ok(bytes, `Missing v10 camera tile ${zone}/${tx}/${ty}`);
  const centre = decodeTile(bytes), x = e - centre.originX, y = n - centre.originY;
  const sample = terrainSampler(centre), ground = sample(x, y);
  const slope = Math.hypot((sample(x + 4, y) - sample(x - 4, y)) / 8,
    (sample(x, y + 4) - sample(x, y - 4)) / 8);
  const { n: side, cls } = centre.landcover;
  const code = cls[Math.floor(y * side / centre.size) * side + Math.floor(x * side / centre.size)];
  assert.ok(code !== LC.WATER && code !== LC.SEA && slope < 0.40, `${name} lift needs open ground`);
  const tiles = [];
  for (let cy = ty - 2; cy <= ty + 2; cy++) for (let cx = tx - 2; cx <= tx + 2; cx++) {
    const bytes = read(zone, cx, cy);
    if (!bytes) continue;
    const tile = decodeTile(bytes);
    assert.ok(!tile.buildings.some(b => contains([b.ring, ...b.holes], e - tile.originX, n - tile.originY)),
      `${name} intersects a footprint`);
    tiles.push(tile);
  }
  const camera = { name, lat, lon, h: +(ground + above).toFixed(3), yaw, pitch, time: 14, wait: 35,
    mode: 'fly', date: '2026-06-21', weather: 'clear_nortada' };
  return { camera, ground: +ground.toFixed(3), slope: +slope.toFixed(3),
    cover: Object.keys(LC).find(key => LC[key] === code), observer: { zone, e, n, h: camera.h }, tiles, bytes };
}

function summarise(plan, api) {
  const { triangles, draws, count } = plan;
  const instances = name => plan.groups[api.MODEL[name]]?.length ?? 0;
  return { draws, triangles, count, walls: instances('WALL'), nearWalls: instances('WALL_NEAR'), tea: instances('TEA_HEDGE') };
}

function tileTriangles(plan, entries, catalogue) {
  const owners = new Map(), triangles = new Map();
  for (const entry of entries) for (const group of entry.groups) owners.set(group.values, entry);
  for (const [model, group] of plan.groups.entries()) for (const item of group) {
    const entry = owners.get(item.values);
    triangles.set(entry, (triangles.get(entry) ?? 0) + catalogue[model].tris);
  }
  return triangles;
}

function compare(current, baseline, tiles, observer) {
  const entries = tiles.map(tile => current.build(tile, opts).data).filter(Boolean);
  const before = baseline.planScatter(tiles.map(tile => baseline.build(tile, opts).data).filter(Boolean),
    observer, opts.quality, baseline.catalogue);
  const after = planScatter(entries, observer, opts.quality, current.catalogue);
  const plain = planScatter(entries.map(entry => ({ ...entry, biome: BIOME.DEFAULT })), observer, opts.quality, current.catalogue);
  const plainTriangles = tileTriangles(plain, entries, current.catalogue);
  let maxWallPremium = 0, teaCells = 0;
  for (const [tile, triangles] of tileTriangles(after, entries, current.catalogue)) {
    const base = plainTriangles.get(tile) ?? 0;
    if (base > 0) maxWallPremium = Math.max(maxWallPremium, (triangles - base) / base);
  }
  assert.ok(maxWallPremium <= DRY_STONE_LOD.tilePremium + 1e-8);
  for (const { mask } of entries) for (let i = 1; i < mask.length; i += 4) teaCells += Number(mask[i] === COVER.TEA);
  return { before: summarise(before, baseline), after: summarise(after, current), teaCells, maxWallPremium };
}

async function timeBuild(name, bytes, baseline) {
  const run = api => ({ freshTile: () => decodeTile(bytes), run: tile => api.build(tile, opts) });
  const variants = [run(baseline), run({ build })];
  for (const { run, freshTile } of variants) for (let i = 0; i < 12; i++) run(freshTile());
  const samples = variants.map(() => ({ cpu: [], wall: [] }));
  await measurePairedRound(variants, samples, { batchSize: 8, pairCount: 9 });
  const timings = samples.map(({ cpu, wall }) => ({
    cpu: [percentile(cpu, 0.50), percentile(cpu, 0.95)], wall: [percentile(wall, 0.50), percentile(wall, 0.95)],
  }));
  console.log(name, JSON.stringify({ timings, cpuRatio: total(samples[1].cpu) / total(samples[0].cpu),
    wallRatio: timings[1].wall[0] / timings[0].wall[0] }));
}

const revision = process.argv[2] ?? 'HEAD';
await withArchivedRevision(revision, 'portugal-field-baseline-', async root => {
  const modules = await Promise.all(['build', 'models', 'plugin'].map(file =>
    import(new URL(`client/landscape/${file}.js`, root))));
  const baseline = Object.assign({}, ...modules);
  baseline.catalogue = baseline.modelData();
  const current = { build, MODEL, catalogue: modelData() };
  const views = poses.map(prepare);
  validateCameras(views.map(view => view.camera), { complete: true });
  for (const { camera, ground, slope, cover, tiles, observer } of views) {
    console.log(JSON.stringify({ camera, ground, slope, cover, ...compare(current, baseline, tiles, observer) }));
  }
  if (process.argv.includes('--cpu')) {
    for (const { camera, bytes } of views) await timeBuild(camera.name, bytes, baseline);
    for (const [name, x, y] of waterfront) {
      const bytes = read(0, x, y);
      assert.ok(bytes, `Missing v10 waterfront tile for ${name}`);
      await timeBuild(name, bytes, baseline);
    }
  }
});
