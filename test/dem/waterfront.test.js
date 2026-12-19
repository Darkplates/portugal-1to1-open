import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import { refineTerrain } from '../../pipeline/dem/refine-terrain.mjs';
import { planRelief } from '../../pipeline/dem/relief.js';
import { CELL_SIZE, N, STEP, openTerrainStore, writeTerrainCell } from '../../pipeline/dem/terrain-store.js';
import { collectWaterfront, planWaterfront } from '../../pipeline/dem/waterfront.js';

const river = { t: 'a', id: -10, tags: { natural: 'water', water: 'river' },
  rings: [[[-300, -144], [300, -144], [300, 8], [-300, 8]]] };
const quay = { t: 'a', id: 11, tags: { area: 'yes', highway: 'pedestrian' },
  rings: [[[-160, 8], [160, 8], [160, 32], [-160, 32]]] };
const road = { t: 'l', id: 12, tags: { highway: 'residential', width: '7 m' },
  pts: [[160, 24], [-160, 24]] };
const height = y => y <= -16 ? 12 : 16 + y / 4;
const mask = y => y <= -16 ? 3 : 0;
const riverTerrain = { sample: (z, x, y) => height(y), sampleWater: (z, x, y) => mask(y) };

async function fixture(t) {
  const root = await realpath(tmpdir());
  const dir = await mkdtemp(join(root, 'terrain-waterfront-'));
  t.after(async () => {
    const actual = await realpath(dir);
    assert.equal(dirname(actual), root);
    assert.ok(actual.startsWith(join(root, 'terrain-waterfront-')));
    await rm(actual, { recursive: true, force: true });
  });
  return dir;
}

async function bucket(dir, zone, name, rows) {
  await mkdir(join(dir, String(zone)), { recursive: true });
  await writeFile(join(dir, String(zone), name + '.ndjson.gz'), gzipSync(rows.map(row => JSON.stringify(row)).join('\n')));
}

function raster(bx, by) {
  const dsm = new Float32Array(N * N), open = new Float32Array(N * N), water = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) {
    const y = by * CELL_SIZE + j * STEP;
    dsm.fill(height(y), j * N, (j + 1) * N);
    open.fill(height(y), j * N, (j + 1) * N);
    water.fill(mask(y), j * N, (j + 1) * N);
  }
  return { dsm, open, water };
}

test('A mapped quay flattens on both sides of a cell seam and has a sharp breakline above its own river level', async t => {
  const dir = await fixture(t);
  const features = join(dir, 'features'), base = join(dir, 'base'), out = join(dir, 'out');
  for (const bx of [-1, 0]) {
    for (const by of [-1, 0]) writeTerrainCell(base, 0, bx, by, raster(bx, by));
    await bucket(features, 0, bx + '_0', [river, quay]);
  }
  await writeFile(join(base, 'refinement.json'), '{"version":2}');
  const stats = await refineTerrain({ base, out, features, log() {} });
  assert.equal(stats.version, 4);
  assert.equal(stats.sourceEdition, 2);
  assert.deepEqual(stats.acceptedProfiles, {});
  assert.ok(stats.changedSamples > 0);
  assert.ok(stats.waterfront.profiles > 0);
  assert.equal(stats.waterfront.candidates, 1, 'replicas count as one feature');
  const before = openTerrainStore(base), after = openTerrainStore(out);
  const west = after.getCell(0, -1, 0), east = after.getCell(0, 0, 0);
  for (const field of ['dsm', 'open', 'water']) {
    for (let j = 0; j < N; j++) assert.equal(west[field][j * N + N - 1], east[field][j * N]);
  }
  for (const bx of [-1, 0]) {
    for (const by of [-1, 0]) {
      const old = before.getCell(0, bx, by), next = after.getCell(0, bx, by);
      assert.deepEqual(old.water, next.water);
      for (let i = 0; i < old.water.length; i++) {
        if (!old.water[i]) continue;
        assert.equal(next.dsm[i], old.dsm[i]);
        assert.equal(next.open[i], old.open[i]);
      }
    }
  }
  assert.equal(after.sample(0, 0, 16), 16);
  assert.equal(after.sample(0, 0, 32), 16);
  assert.equal(after.sample(0, 0, 0), 12, 'correct misplaced dry DEM samples below the quay');
  assert.ok(after.sample(0, 0, 48) > 16 && after.sample(0, 0, 48) < before.sample(0, 0, 48));
  assert.equal(after.sample(0, 0, 64), before.sample(0, 0, 64));
  assert.equal(after.sampleWaterfront(0, 0, 7.99, after.sample(0, 0, 7.99)), 12);
  assert.equal(after.sampleWaterfront(0, 0, 8.01, after.sample(0, 0, 8.01)), 16);
  assert.equal(after.sampleWaterfront(0, 0, -16, 15), 12, 'remove land interpolation above the mapped water');
  assert.equal(after.sampleWaterfront(0, 0, -32, 11), 11, 'wet-side sampled water stays authoritative');
  const fragment = [[-16, 8], [16, 8], [16, -32], [-16, -32]];
  assert.equal(after.waterfrontLevel(0, river.id, fragment), 12, 'polygon level is independent of the platform');
  assert.equal(after.waterfrontLevel(0, -999, fragment), undefined);
  assert.equal(after.waterfrontLevel(0, river.id, [[0, -80], [10, -80], [10, -100]]), undefined);
  assert.deepEqual(await readFile(join(base, 'refinement.json')), Buffer.from('{"version":2}'));
});

test('A setback square connects through the quay and holds its mapped elevation above the river', async t => {
  const dir = await fixture(t);
  const features = join(dir, 'features'), base = join(dir, 'base'), out = join(dir, 'out');
  const square = { t: 'a', id: 101, tags: { place: 'square', ele: '17.5 m' },
    rings: [[[48, 26], [152, 26], [152, 58], [48, 58]]] };
  const frontage = { ...road, id: 102, pts: [[40, 23], [160, 23]] };
  const grass = { ...square, id: 103, tags: { place: 'square', surface: 'grass' },
    rings: [[[195, 8], [250, 8], [250, 40], [195, 40]]] };
  await bucket(features, 0, '0_0', [river, square, frontage, grass]);
  writeTerrainCell(base, 0, 0, -1, raster(0, -1));
  writeTerrainCell(base, 0, 0, 0, raster(0, 0));
  await writeFile(join(base, 'refinement.json'), '{"version":2}');
  await refineTerrain({ base, out, features, log() {} });
  const after = openTerrainStore(out);
  const sample = (x, y) => after.sampleWaterfront(0, x, y, after.sample(0, x, y, 'open'));
  for (const y of [8.01, 20, 32, 48, 56]) assert.equal(sample(100, y), 17.5);
  for (const y of [-16, -12, -8, 0, 7.99]) {
    assert.equal(after.sampleWaterfront(0, 100, y, 22), 12);
  }
  for (const y of [7, 9, 16, 32]) assert.equal(sample(224, y), after.sample(0, 224, y, 'open'));
  assert.ok(sample(100, 92) > 17.5, 'the inland terrain rises normally beyond the square');
});

test('Canal geometry supplies a shared level when the coarse mask misses both wet and dry edges', async t => {
  const dir = await fixture(t);
  const canal = { ...river, tags: { natural: 'water', water: 'canal' },
    rings: [[[0, -5], [160, -5], [160, 10], [0, 10]]] };
  const plaza = { ...quay, tags: { 'area:highway': 'pedestrian' },
    rings: [[[16, 10], [144, 10], [144, 32], [16, 32]]] };
  const terrain = { sampleWater: () => 0, sample: (z, x, y) => y > -5 && y < 10 ? 1.5 : 4 };
  await bucket(dir, 0, '0_0', [canal, plaza]);
  const features = await collectWaterfront(dir);
  const { profiles, waters } = planWaterfront(terrain, features);
  assert.ok(profiles.length > 4);
  assert.ok(profiles.every(p => p.level === 1.5 && p.height === 4 && p.wetWidth <= 15 && p.waterId === canal.id));
  assert.equal(waters.length, 1);
});

test('Mapped slipways ramp into the river and floating piers do not make a platform', async t => {
  const dir = await fixture(t);
  const slipway = { t: 'l', id: 104, tags: { service: 'slipway', surface: 'concrete', width: '12' },
    pts: [[0, -10], [0, 24]] };
  const floating = { t: 'l', id: 105, tags: { man_made: 'pier', floating: 'yes' },
    pts: [[80, -10], [80, 24]] };
  await bucket(dir, 0, '0_0', [river, slipway, floating]);
  const features = await collectWaterfront(dir);
  assert.deepEqual(features.surfaces.map(s => s.id), [slipway.id]);
  const { profiles } = planWaterfront(riverTerrain, features);
  assert.ok(profiles.length > 0);
  assert.ok(profiles.every(p => p.edgeHeight === p.level && p.height > p.edgeHeight && p.width === 16));
});

test('A long wharf approach only corrects the first 48 m of land from the shoreline', async t => {
  const dir = await fixture(t);
  const pier = { t: 'l', id: 106, tags: { man_made: 'pier', width: '12' },
    pts: [[0, 11], [0, 74]] };
  await bucket(dir, 0, '0_0', [river, pier]);
  const terrain = { ...riverTerrain, sample: (z, x, y) => y < -16 ? 12 : 16 };
  const { profiles } = planWaterfront(terrain, await collectWaterfront(dir));
  assert.ok(profiles.length > 0);
  assert.ok(profiles.every(p => p.width === 48));
});

test('A riverside road qualifies within 25 m while bridges, crossings and inland roads do not', async t => {
  const dir = await fixture(t);
  const roads = [road, { ...road, id: 13, pts: [[-150, 34], [150, 34]] },
    { ...road, id: 14, tags: { ...road.tags, bridge: 'yes' }, pts: [[-300, 24], [300, 24]] },
    { ...road, id: 15, pts: [[245, -30], [245, 60]] }];
  await bucket(dir, 0, '0_0', [river, ...roads]);
  const features = await collectWaterfront(dir);
  assert.equal(features.surfaces.some(s => s.id === 14), false);
  const { profiles } = planWaterfront(riverTerrain, features);
  assert.ok(profiles.length > 10);
  assert.ok(profiles.every(p => p.x >= -176 && p.x <= 176 && p.y === 8 && p.level === 12 && p.height === 16));
});

test('Paved polygons, solid piers, tagged quays and harbour edges are eligible, with a nearby cliff protected', async t => {
  const dir = await fixture(t);
  const coast = { t: 'l', id: 20, tags: { natural: 'coastline' }, pts: [[-256, 8], [256, 8]] };
  const cliff = { ...coast, id: 21, tags: { natural: 'cliff', ele: '100 m', height: '90 m' },
    pts: [[-64, 8], [64, 8], [64, 16], [-64, 8]] };
  const tags = [
    { 'area:highway': 'secondary', surface: 'sett' }, { place: 'square', surface: 'granite' },
    { man_made: 'pier' }, { landuse: 'harbour' }, { leisure: 'marina' },
  ];
  const areas = tags.map((entry, i) => ({ ...quay, id: 30 + i, tags: entry }));
  const explicitQuay = { ...coast, id: 40, tags: { man_made: 'quay' } };
  const offshorePier = { ...coast, id: 41, pts: [[-30, -80], [30, -80]], tags: { man_made: 'pier' } };
  await bucket(dir, 0, '-1_0', [coast, cliff, explicitQuay, offshorePier, ...areas]);
  await bucket(dir, 0, '0_0', [coast, cliff, explicitQuay, offshorePier, ...areas]);
  await bucket(dir, 1, '0_0', [cliff]);
  const features = await collectWaterfront(dir);
  assert.deepEqual(new Set(features.surfaces.map(shape => shape.id)), new Set([30, 31, 32, 33, 34, 40, 41]));
  assert.equal(features.relief.size, 3, 'way IDs are scoped by zone');
  const line = features.relief.get('0/21');
  assert.equal(line.elevation, 100);
  assert.equal(line.drop, 90);
  assert.deepEqual(line.pts.at(-1), line.pts[0]);
  const terrain = { sample: (z, x, y) => y < -16 ? 0 : Math.abs(x) < 70 ? Math.max(0, y * 1.4) : Math.max(0, 2 + y / 16),
    sampleWater: (z, x, y) => y < -16 ? 1 : 0 };
  const relief = planRelief(terrain, [...features.relief.values()]);
  assert.ok(relief.counts.cliff > 0);
  assert.ok(relief.index.near(0, 0, 8).some(p => p.kind === 'cliff' && p.top === 100 && p.low === 10),
    'elevation fixes the crest and height specifies its drop to the toe');
  const quays = planWaterfront(terrain, features);
  assert.ok(quays.profiles.length > 0);
  assert.ok(quays.profiles.every(p => Math.abs(p.x + p.ux * p.span / 2) >= 84));
});
