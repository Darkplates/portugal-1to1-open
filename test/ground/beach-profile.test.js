import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import test from 'node:test';
import { LC } from '../../shared/enums.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { beachProfile, beachTerrain } from '../../client/ground/beach-profile.js';
import { hasNonSandSource } from '../../client/ground/beach-materials.js';
import { COAST_LAND, COAST_SEA } from '../../client/ground/coastline.js';
import { coastForTile, prepareCoast } from '../../client/ground/coast-source.js';
import { renderLandcover } from '../../client/ground/offshore.js';
import { terrainFacetSampler } from '../../client/ground/terrain.js';
import { SHELTERED } from '../../client/ocean/build.js';
import { coastalFeatures } from '../../client/landscape/coastal-survey.js';
import { buildBeachPatch, marinhaSurface } from '../../client/landscape/marinha.js';
import { makeCoastalReader, renderCoastalView } from './coastal-visibility.mjs';

const cameras = JSON.parse(readFileSync('tools/qa/cameras/polish-w354-r14.json'));
const files = (x, y) => 'data/tiles-v10/0/0/' + x + '/' + y + '.bin.gz';
const requireBake = { skip: !existsSync(files(-93, 327)) && 'The v10 coastal bake is unavailable' };
const local = (tile, e, n) => [e - tile.originX, n - tile.originY];
const elevation = (tile, e, n) => terrainFacetSampler(tile)(...local(tile, e, n), [0, 0]);
const cell = (tile, e, n) => {
  const [x, y] = local(tile, e, n), index = v => Math.max(0, Math.min(127, Math.floor(v / 4)));
  return 128 * index(y) + index(x);
};
const readTile = async (x, y) => {
  const raw = decodeTile(gunzipSync(readFileSync(files(x, y))));
  await prepareCoast(raw);
  return raw;
};

test('seven coastal cameras keep Matosinhos at the original absolute poses', () => {
  validateCameras(cameras, { complete: true });
  assert.equal(cameras.length, 7);
  const old = JSON.parse(readFileSync('tools/qa/cameras/polish-w354-r13.json')).filter(c => c.name.includes('matosinhos'));
  assert.deepEqual(cameras.slice(0, 3).map(c => ({ ...c, name: c.name.replace('r14', 'r13') })), old);
  assert.ok(cameras.every(c => Number.isFinite(c.h) && c.eye === undefined));
});

test('the mapped beach continuation preserves both native seams and the neighbouring basin', requireBake, async () => {
  const [sw, se, nw, dock] = await Promise.all([readTile(-93, 327), readTile(-92, 327), readTile(-93, 328), readTile(-94, 328)]);
  const read = makeCoastalReader();
  for (const [e, n, a, b] of [[-47104, 167848, sw, se], [-47188, 167936, sw, nw]]) {
    const heights = [], original = [];
    for (const tile of [a, b]) {
      original.push(tile.landcover.cls[cell(tile, e, n)]);
      assert.equal(renderLandcover(tile).cls[cell(tile, e, n)], LC.SAND);
      assert.equal(coastForTile(tile, { raw: true }).index.side(e, n), COAST_LAND);
      assert.equal(beachProfile(tile)?.mode, 'basin-transition');
      const [x, y] = local(tile, e, n), i = Math.round(x / 4), j = Math.round(y / 4);
      const { payload, meshes } = await read(tile.originX / 512, tile.originY / 512, 0);
      assert.ok(payload.plugins.ocean);
      const sand = payload.meshes.find(mesh => mesh.key === 'gnd.sand');
      const { beachAt } = coastalFeatures(payload), marinha = marinhaSurface(payload);
      const coastSurface = { beachAt: (east, north, padding) =>
        marinha?.beachAt(east, north, padding) || beachAt(east, north, padding) };
      assert.equal(buildBeachPatch(sand, payload, coastSurface), undefined, 'The Landscape mount retains the graded sand');
      const h = meshes.find(mesh => mesh.key === 'gnd.terrain').positions[3 * (j * 129 + i) + 1];
      assert.ok(h > 1.4 && h < 1.8, 'The mounted terrain includes the dry grade on the shared vertex');
      heights.push(h);
      assert.ok(Math.abs(h - elevation(beachTerrain(tile), e, n)) <= 0.02);
    }
    assert.ok(original.includes(LC.SEA), 'At least one baked cell falsely marked the continuous beach as sea');
    assert.ok(original.every(type => type === LC.SEA || type === LC.SAND));
    assert.ok(Math.abs(heights[0] - heights[1]) <= 0.02, 'The actual worker keeps the same height on shared edges');
  }
  const port = await read(-94, 328, 0);
  const grip = cell(dock, -47900, 168230);
  assert.equal(dock.landcover.cls[grip], LC.SEA);
  assert.equal(renderLandcover(dock).cls[grip], LC.SEA);
  assert.equal(port.payload.plugins.ocean.cells[grip * 4], SHELTERED);
  assert.equal(elevation(beachTerrain(dock), -47900, 168230), elevation(dock, -47900, 168230));
});

test('the real coast page and sand drape let the tide reach the graded Matosinhos shore', requireBake, async () => {
  const read = makeCoastalReader();
  const camera = cameras[0];
  const high = await renderCoastalView(camera, read);
  const low = await renderCoastalView({ ...camera, time: 20 }, read);
  const layer = (view, x, y) => view.surfaceKeys[view.hits[y * view.width + x]];
  for (const view of [high, low]) {
    assert.equal(layer(view, 373, 207), 'sand', 'Former inland water triangle is a continuous beach');
    assert.equal(layer(view, 160, 240), 'sea', 'The open Atlantic remains visible');
    assert.ok(view.heights[207 * view.width + 373] > 1.2, 'The mounted sand keeps its profile');
  }
  let exposed = 0;
  for (let y = 181; y <= 340; y++) for (let x = 170; x <= 285; x++) {
    if (layer(high, x, y) === 'sea' && ['sand', 'terrainSand', 'land'].includes(layer(low, x, y))) exposed++;
  }
  assert.ok(exposed > 250, 'The shoreline retreats with tide instead of stopping at a fixed dry raster edge');

  const tile = await readTile(-92, 327);
  const [east, north] = [-47099, 167651];
  const shore = coastForTile(tile, { raw: true }).index;
  const coast = coastForTile(tile).index;
  assert.equal(shore.side(east, north), COAST_LAND, 'The survey itself remains fixed');
  assert.equal(coast.side(east, north), COAST_SEA, 'The render coast admits water to the shore profile');
});

test('the coastal profile preserves mapped shingle after PTT1 drops the surface tag', {
  skip: !existsSync('data/tiles-v10/1/0/-19/-45.bin.gz') && 'The v10 Funchal tile is unavailable',
}, async () => {
  const tile = decodeTile(gunzipSync(readFileSync('data/tiles-v10/1/0/-19/-45.bin.gz')));
  await prepareCoast(tile);
  for (const id of [164921949, 454234814]) {
    assert.ok(tile.areas.some(area => area.id === id));
    assert.ok(hasNonSandSource(tile.zone, id));
  }
  assert.equal(beachProfile(tile), undefined);
  assert.strictEqual(beachTerrain(tile), tile);
});
