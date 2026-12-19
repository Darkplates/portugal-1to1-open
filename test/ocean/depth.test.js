import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { LC, TILE_SIZE } from '../../shared/enums.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { createCoastAtlas } from '../../client/ocean/atlas.js';
import { build, FIELD, lowerSeaFloor, SHELTERED, TIDAL } from '../../client/ocean/build.js';
import { opticalDepth, seaTransmission } from '../../client/ocean/depth.js';
import { fozSeaTerms } from '../../client/ocean/tools/foz-probe.mjs';

class Texture {
  addLayerUpdate() {}
  dispose() {}
}
const atlasTypes = { DataTexture: Texture, DataArrayTexture: Texture, Vector2: class { set() {} } };

function fixture(n, classAt, x = -2, y = -1, level = 0) {
  const size = TILE_SIZE[level];
  const cls = Uint8Array.from({ length: n * n }, (_, i) => classAt(i % n, Math.floor(i / n)));
  return { zone: 0, level, x, y, originX: x * size, originY: y * size, size, landcover: { n, cls } };
}

test('a zero-elevation marine DEM leaves a deep optical column offshore', () => {
  const { data } = build(fixture(128, () => LC.SEA));
  const seabed = new Float32Array([128, 0, -128]);
  const lowered = lowerSeaFloor(seabed, data, 512);
  assert.equal(seabed[1], 0);
  assert.equal(lowered[1], -65);
  const depth = opticalDepth(200, 0.045, 1);
  assert.ok(depth > 59);
  assert.ok(seaTransmission(depth).every(channel => channel < 0.001));
  assert.equal(opticalDepth(230, 0.045, 1), 65);
  assert.deepEqual(seaTransmission(65), [0, 0, 0]);
  assert.deepEqual(seaTransmission(65, 1), [0, 0, 0]);
  const date = new Date('2026-12-04T13:00:00Z');
  const ray = [-200, 0, 0, 1];
  const deep = fozSeaTerms(ray, date, false, 65).color;
  const actual = fozSeaTerms(ray, date, false, depth).color;
  assert.ok(actual.every((channel, i) => Math.abs(channel - deep[i]) < 0.0001));
});

test('the synthetic beach grades continuously from visible sand to deep water', () => {
  const slope = 0.045;
  assert.ok(seaTransmission(opticalDepth(0, slope, 1)).every(channel => channel > 0.98));
  assert.ok(opticalDepth(20, slope, 1) < 1);
  for (let distance = 1; distance <= 260; distance++) {
    const before = opticalDepth(distance - 1, slope, 1);
    const after = opticalDepth(distance, slope, 1);
    assert.ok(after >= before && after - before < 0.8);
  }
});

test('the shallow marine shelf retains a restrained spectral tint', () => {
  const [red, green, blue] = seaTransmission(4);
  const oldGreenBlue = (Math.exp(-0.145 * 4) + Math.exp(-0.12 * 4)) / 2;
  const oldCyanExcess = oldGreenBlue - red;
  assert.ok(red < green && green < blue);
  assert.ok((green + blue) / 2 - red < 0.4 * oldCyanExcess);
  assert.ok(green > 0.4);
});

test('surface depth and beach weights stay continuous across tile and LOD edges', () => {
  const atlas = createCoastAtlas(atlasTypes);
  function add(tile) { atlas.set(`${tile.level}/${tile.x}/${tile.y}`, { ...tile, plugins: { ocean: build(tile).data } }); }
  // The beach begins about 60 m from the page edge and crosses the y seam.
  for (const y of [-2, -1]) {
    add(fixture(128, () => LC.SEA, -2, y));
    add(fixture(128, x => x < 15 ? LC.SEA : LC.SAND, -1, y));
  }
  atlas.update(0, -512, -512);
  function close(e, n, dx, dy) {
    const a = atlas.sampleSurface(e - dx, n - dy), b = atlas.sampleSurface(e + dx, n + dy);
    for (const key of ['shore', 'slope', 'beach']) assert.ok(Math.abs(a[key] - b[key]) < 0.02, key);
    assert.ok(Math.abs(opticalDepth(a.shore, a.slope, a.beach) - opticalDepth(b.shore, b.slope, b.beach)) < 0.02);
  }
  close(-512, -720, 0.0001, 0);
  close(-512, -512, 0.0001, 0.0001);
  close(-472, -512, 0, 0.0001);
  assert.ok(atlas.sampleSurface(-512, -720).shore < 65);
  atlas.delete('0/-2/-2');
  atlas.delete('0/-2/-1');
  // The submerged parent now supplies the western side of the fine boundary.
  add(fixture(128, () => LC.SEA, -1, -1, 1));
  atlas.update(0, -512, -512);
  close(-512, -720, 0.0001, 0);
  close(-512, -512, 0.0001, 0.0001);
  atlas.delete('1/-1/-1');
  atlas.update(0, -512, -512);
  close(-512, -720, 0.0001, 0);
  assert.equal(opticalDepth(atlas.sampleSurface(-1400, -720).shore, 0.12, 0), 65);
  atlas.dispose();
});

test('offshore optical profiles blend across an atlas edge into deep open water', () => {
  const atlas = createCoastAtlas(atlasTypes);
  const tile = fixture(1, () => LC.SEA, 0, 0);
  for (const [occupancy, profile] of [[TIDAL, -1], [SHELTERED, 1]]) {
    const data = { kind: FIELD, n: 1, cells: Uint8Array.of(occupancy, 255, 15, 0), marine: true };
    atlas.set('0/0/0/0', { ...tile, plugins: { ocean: data } });
    atlas.update(0, 80, 256);
    const near = atlas.sampleSurface(0.01, 256);
    const far = atlas.sampleSurface(-0.01, 256);
    assert.ok(Math.abs(near.profile - far.profile) < 0.002);
    assert.equal(atlas.sampleSurface(16, 256).profile, profile);
    assert.equal(atlas.sampleSurface(-16, 256).profile, 0);
    assert.equal(atlas.sample(-16, 256).wet, true);
    for (const { shore, slope, beach } of [near, far]) {
      assert.equal(opticalDepth(shore, slope, beach), 65);
    }
  }
  atlas.dispose();
});

test('only submerged coast-connected rock and default cells join the exposed sea', () => {
  const tile = fixture(8, (x, y) => x === 0 ? LC.SEA : x === 1 ? LC.DEFAULT :
    x === 2 ? LC.ROCK : x === 3 ? LC.SAND : y === 0 ? LC.DEFAULT : LC.GRASS);
  tile.terrain = { n: 9, heights: Float32Array.from({ length: 81 }, (_, i) =>
    i === 9 * 5 + 2 ? 0.5 : -1) };
  const { data } = build(tile);
  const wet = (x, y) => data.cells[(y * 8 + x) * 4] === 255;
  assert.equal(wet(1, 1), true);
  assert.equal(wet(2, 1), true);
  assert.equal(wet(2, 4), false);
  assert.equal(wet(3, 0), false);
  assert.equal(wet(4, 0), false);
});

for (const version of ['v3', 'v4']) {
  const path = `data/tiles-${version}/0/0/-94/-562.bin.gz`;
  test(`${version} Ponta da Piedade covers submerged rock below the down-looking camera`, {
    skip: !existsSync(path) && 'The national coastal tile is unavailable',
  }, () => {
    const tile = decodeTile(gunzipSync(readFileSync(path)));
    const { data } = build(tile);
    // At 260 m grid south of the brief's teleport point, directly under the eye.
    const index = 119 * tile.landcover.n + 119;
    assert.equal(tile.landcover.cls[index], LC.ROCK);
    assert.equal(data.cells[index * 4], 255);
  });
}
