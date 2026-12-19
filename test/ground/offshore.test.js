import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { AREA, LC, TILE_SIZE } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile, emptyTile, encodeTile } from '../../shared/tilecodec.js';
import { renderLandcover } from '../../client/ground/offshore.js';
import { rasterGroundColors } from '../../client/ground/texture.js';
import { buildWater } from '../../client/ground/water.js';
import { build as buildOcean, FIELD, marineLandcover, SEA } from '../../client/ocean/build.js';

function reportedSea(tile, cell) {
  const { data } = buildOcean(tile);
  return data.kind === SEA || (data.kind === FIELD && data.cells[4 * cell] > 127);
}

test('directed coastline keeps the land side and renders flat offshore neighbours as sea', () => {
  const tile = emptyTile(0, 0, -90, 321);
  tile.landcover.cls.fill(LC.DEFAULT);
  tile.coastlines = [[256, 512, 256, 0]];
  const coast = renderLandcover(tile).cls;
  assert.equal(coast[63], LC.SEA);
  assert.equal(coast[64], LC.DEFAULT);
  assert.ok(reportedSea(tile, 63));
  assert.ok(!reportedSea(tile, 64));
  for (const x of [-93, -92, -91]) {
    const raw = emptyTile(0, 0, x, 321);
    raw.landcover.cls.fill(LC.DEFAULT);
    const neighbour = decodeTile(encodeTile(raw));
    assert.ok(renderLandcover(neighbour).cls.every(value => value === LC.SEA), `tile ${x}`);
    const reference = { ...neighbour, landcover: raw.landcover };
    reference.landcover.cls.fill(LC.SEA);
    assert.deepEqual(rasterGroundColors(neighbour, 32), rasterGroundColors(reference, 32));
    assert.equal(buildWater(neighbour)[0].indices.length, 6);
    assert.ok(reportedSea(neighbour, 0));
    assert.ok(neighbour.landcover.cls.every(value => value === LC.DEFAULT));
  }
});

test('legacy island-zone and continental tiles recover across levels using global coast coverage', () => {
  for (const [zone, lat, lon, west, south] of [
    [0, 41.1490, -8.6760, 40_000, 0],
    [0, 37.0815, -8.6690, 0, 40_000],
    [4, 37.7396, -25.6698, 0, 40_000],
  ]) {
    const [e, n] = project(zone, lon, lat);
    for (const [level] of TILE_SIZE.entries()) {
      const tile = emptyTile(zone, level, ...tileOf(level, e - west, n - south));
      tile.landcover.cls.fill(LC.DEFAULT);
      assert.equal(buildOcean(tile).data.kind, SEA, `zone ${zone}, level ${level}`);
    }
  }
});

test('a raised sandbank, mapped land, and inland water retain their own surfaces', () => {
  const tile = {
    level: 0, size: 512, hasLand: false,
    landcover: { n: 4, cls: new Uint8Array(16) },
    terrain: { n: 5, heights: new Float32Array(25) },
    areas: [{ cls: AREA.GRASS, rings: [[256, 0, 384, 0, 384, 128, 256, 128]] }],
  };
  tile.terrain.heights[0] = 1;
  tile.landcover.cls[3] = LC.WATER;
  const { cls } = renderLandcover(tile);
  assert.deepEqual([...cls.slice(0, 4)], [LC.DEFAULT, LC.SEA, LC.DEFAULT, LC.WATER]);
  assert.ok(!reportedSea(tile, 0));
  assert.ok(reportedSea(tile, 1));
  assert.ok(!reportedSea(tile, 2));
  assert.ok(!reportedSea(tile, 3));
  const inland = emptyTile(0, 0, 0, 0);
  inland.landcover.cls.fill(LC.DEFAULT);
  assert.equal(renderLandcover(inland), inland.landcover);
  assert.deepEqual(renderLandcover({ ...tile, hasLand: true }), tile.landcover);
});

for (const version of [3, 4, 5]) {
  const file = `data/tiles-v${version}/0/0/-94/-562.bin.gz`;
  test(`v${version} ground colours the submerged cliff foot without editing decoded bytes`, {
    skip: !existsSync(file) && 'The national coastal tile is unavailable',
  }, () => {
    const tile = decodeTile(gunzipSync(readFileSync(file)));
    const mappedLand = 119 * 128 + 119;
    const offshore = 119 * 128 + 110;
    const before = new Uint8Array(tile.landcover.cls);
    assert.equal(before[mappedLand], LC.ROCK);
    assert.equal(marineLandcover(tile).cls[offshore], LC.SEA);
    const pixels = rasterGroundColors(tile, 128);
    const wet = 4 * (8 * 128 + 110), dry = 4 * (8 * 128 + 119);
    assert.ok(pixels[wet + 2] > pixels[wet]);
    assert.ok(pixels[dry + 2] < pixels[dry]);
    assert.deepEqual(new Uint8Array(tile.landcover.cls), before);
  });
}
