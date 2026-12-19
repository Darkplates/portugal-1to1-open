import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { LC, AREA, ROAD, ZONE } from '../../shared/enums.js';
import { emptyTile, decodeTile } from '../../shared/tilecodec.js';
import { build, MODEL, STRIDE, TILE_INSTANCE_LIMIT } from '../../client/landscape/build.js';
import { bindUplandFrame, uplandWeights } from '../../client/landscape/azores-uplands.js';
import { BIOME } from '../../client/landscape/biomes.js';

function plateau(h, lc = LC.GRASS) {
  const tile = emptyTile(ZONE.AZORES_C, 0, -68, -40);
  tile.terrain.heights.fill(h);
  tile.landcover.cls.fill(lc);
  return tile;
}

test('Azorean pasture, heath and exposed lava follow altitude, slope and aspect', () => {
  const weights = h => uplandWeights(h, 0, 0, 0.5);
  assert.deepEqual(weights(600), { heath: 0, lava: 0 });
  assert.deepEqual(weights(1250), { heath: 1, lava: 0 });
  assert.deepEqual(weights(2200), { heath: 0, lava: 1 });
  assert.ok(uplandWeights(900, 0.15, 0.4, 0.5).heath > weights(900).heath);
  assert.ok(uplandWeights(900, 0.15, -0.5, 0.5).heath < weights(900).heath);
  assert.ok(weights(1700).lava > weights(1550).lava);
  assert.ok(uplandWeights(1700, 0, 0, 0.8).lava > weights(1700).lava);
});

test('upland scatter replaces summit scrub deterministically and respects water', () => {
  const groups = h => build(plateau(h, LC.SCRUB)).data.groups;
  const summit = groups(2180);
  assert.deepEqual(summit, groups(2180));
  assert.ok(summit.some(g => g.model === MODEL.BOULDER));
  assert.ok(!summit.some(g => g.model === MODEL.SCRUB));
  const tufts = summit.find(g => g.model === MODEL.GRASS);
  assert.ok(tufts && tufts.values.length / STRIDE < 100);
  assert.ok(groups(1300).some(g => g.model === MODEL.SCRUB));
  assert.equal(build(plateau(2180, LC.WATER)).data.groups.length, 0);
});

test('pasture tones follow parcel ids across clips and peat follows concavity', () => {
  const tile = plateau(600);
  const field = (id, x) => ({ id, cls: AREA.GRASS,
    rings: [Float32Array.of(x, 0, x + 256, 0, x + 256, 512, x, 512)] });
  tile.areas = [field(101, 0), field(102, 256)];
  const index = (x, y) => 4 * (y * 128 + x);
  const mask = build(tile).data.mask;
  const tone = mask[index(8, 8) + 3];
  assert.ok(tone > 0);
  assert.equal(tone, mask[index(58, 60) + 3]);
  assert.notEqual(tone, mask[index(78, 60) + 3]);
  tile.areas = [field(101, 256)];
  tile.originX -= 512;
  tile.terrain.heights[32 * 129 + 32] -= 8;
  tile.terrain.heights[33 * 129 + 32] -= 8;
  tile.terrain.heights[32 * 129 + 33] -= 8;
  const next = build(tile).data.mask;
  assert.equal(next[index(78, 60) + 3], tone);
  assert.equal(next[index(32, 32) + 3], 0);
  assert.ok(next[index(32, 32) + 2] > mask[index(32, 32) + 2]);
});

test('mapped pasture walls carry volumetric shelter without planting summit walls', () => {
  function models(h) {
    const tile = plateau(h);
    for (let id = 1; id <= 24; id++) tile.roads.push({ id, cls: ROAD.WALL,
      pts: Float32Array.of(20, id * 16, 48, id * 16) });
    return build(tile).data.groups.map(g => g.model);
  }
  const fields = models(420);
  assert.ok(fields.includes(MODEL.SCRUB) && fields.includes(MODEL.CRYPTOMERIA));
  assert.ok(!models(2100).includes(MODEL.CRYPTOMERIA));
});

const pico = 'data/tiles-v10/3/0/-68/-40.bin.gz';

test('base-only terrain binds the island frame without a mask and releases it on hide', () => {
  const original = [0, 0, 1, 0], lsTile = { value: original };
  const material = { terrainEffects: { landscape: { lsTile } } };
  const tile = { originX: -40960, originY: -24576, size: 8192 };
  for (const zone of [ZONE.AZORES_C, ZONE.AZORES_W, ZONE.AZORES_E]) {
    const release = bindUplandFrame(material, { ...tile, zone });
    assert.deepEqual(lsTile.value, [tile.originX, tile.originY, tile.size, BIOME.AZORES]);
    release();
    assert.equal(lsTile.value, original);
  }
  assert.equal(bindUplandFrame(material, { ...tile, zone: ZONE.MADEIRA }), undefined);
  assert.equal(bindUplandFrame(material, { ...tile, zone: ZONE.AZORES_C, sea: true }), undefined);
  assert.equal(lsTile.value, original);
});

const angle = process.env.ANGLE_DIR ?? join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
test('High far-field Pico summit and pasture differ by at least 45 RGB units on L2, base and L3', {
  skip: (process.platform !== 'win32' || !existsSync(join(angle, 'libEGL.dll')) ||
    !existsSync('data/tiles-v10/manifest.json') || !existsSync('data/tiles-v10/3/2/-5/-3.bin.gz') ||
    !existsSync('data/tiles-v10/3/3/-2/-1.bin.gz')) && 'requires native ANGLE and national v10 terrain',
}, t => {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const output = execFileSync(process.execPath, ['test/landscape/terrain-detail-angle.mjs', '--azores'],
    { env, encoding: 'utf8' });
  assert.match(output, /pico-l3 \{"pasture"/);
  t.diagnostic(output);
});

test('decoded Pico summit has finite rock scatter within the instance cap', {
  skip: !existsSync(pico) && 'v10 Pico tile unavailable',
}, () => {
  const tile = decodeTile(gunzipSync(readFileSync(pico)));
  const { groups } = build(tile).data;
  assert.ok(groups.some(g => g.model === MODEL.BOULDER));
  assert.ok(groups.every(g => g.values.every(Number.isFinite)));
  assert.ok(groups.reduce((sum, g) => sum + g.values.length / STRIDE, 0) <= TILE_INSTANCE_LIMIT);
});
