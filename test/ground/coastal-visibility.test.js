import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { AREA, LC } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { coastForTile, prepareCoast } from '../../client/ground/coast-source.js';
import { COAST_SEA } from '../../client/ground/coastline.js';
import { renderLandcover } from '../../client/ground/offshore.js';
import { sampleVectorShore } from '../../client/ocean/coast-vector.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { cameras, makeCoastalReader, renderCoastalView } from './coastal-visibility.mjs';

const file = 'data/tiles-v10/0/0/-116/-483.bin.gz';
const requireBake = { skip: !existsSync(file) && 'The v10 coastal bake is unavailable' };
const sand = new Set(['sand', 'platformSand', 'terrainSand']);
const layer = (view, x, y) => view.surfaceKeys[view.hits[y * view.width + x]];
const metrePoints = [
  [-8.799646780080417, 37.44313839762981, LC.SAND],
  [-8.799741232989783, 37.44265470431695, LC.SAND],
  [-8.800089659371583, 37.44240341529154, LC.WATER],
];

test('the eight coastal poses preserve absolute camera elevations', () => {
  validateCameras(cameras, { complete: true });
  assert.equal(cameras.length, 8);
  assert.deepEqual(cameras.map(camera => camera.h), [300, 290, 280, 275, 22, 11, 18, 10]);
  assert.ok(cameras.every(camera => camera.eye === undefined));
  const previous = JSON.parse(readFileSync('tools/qa/cameras/polish-w354-r12.json'));
  assert.deepEqual({ ...cameras[0], name: 'r12-odeceixe' }, previous.find(c => c.name === 'r12-odeceixe'));
});

test('precise marine sand and water repair preserves the source and protects raised sand and enclosed water', requireBake, async () => {
  const tile = decodeTile(gunzipSync(readFileSync(file)));
  assert.equal(await prepareCoast(tile), true);
  const shore = coastForTile(tile, { raw: true });
  const { n, cls } = tile.landcover;
  const before = cls.slice();
  const cellSize = tile.size / n;
  const toCell = (x, y) => Math.floor(y / cellSize) * n + Math.floor(x / cellSize);
  const repaired = renderLandcover(tile).cls;
  const { payload } = await makeCoastalReader()(-116, -483, 0);
  const ocean = payload.plugins.ocean;
  for (const [lon, lat, original] of metrePoints) {
    const [east, north] = project(0, lon, lat);
    const x = east - tile.originX, y = north - tile.originY;
    const i = toCell(x, y);
    assert.equal(shore.index.side(east, north), COAST_SEA);
    assert.equal(cls[i], original);
    assert.equal(repaired[i], LC.SEA);
    assert.ok(sampleVectorShore(ocean.shore, ocean.n, x / tile.size, y / tile.size) > 46);
    assert.equal(ocean.cells[i * 4], 255, 'The changed cell provides real Ocean occupancy');
    const elevated = { ...tile, terrain: { ...tile.terrain, heights: new Float32Array(tile.terrain.n ** 2).fill(3) } };
    assert.equal(renderLandcover(elevated).cls[i], original);
    const pool = { cls: AREA.SWIMMING_POOL, rings: [[x - 5, y - 5, x + 5, y - 5, x + 5, y + 5, x - 5, y + 5]] };
    assert.equal(renderLandcover({ ...tile, areas: [...tile.areas, pool] }).cls[i], original);
  }
  assert.deepEqual(cls, before, 'The decoded cover remains unchanged');
});

test('the streamed scene occludes the offshore Odeceixe tongue at flood and ebb while the dry beach stays', requireBake, async () => {
  const read = makeCoastalReader();
  for (const time of [15, 20]) {
    const view = await renderCoastalView({ ...cameras[0], time }, read);
    for (const [x, y] of [[115, 84], [123, 96], [145, 108], [145, 126], [209, 146]]) {
      assert.equal(layer(view, x, y), 'sea', 'Former tongue pixel ' + x + '/' + y + ' at tide ' + view.tide);
    }
    const edge = 155 * view.width + 223;
    assert.equal(layer(view, 223, 155), time === 20 ? 'land' : 'sea');
    assert.equal(view.seaRejected[edge], 0, 'The coast mask admits sea at the margin');
    if (time === 20) {
      assert.ok(view.heights[edge] > view.tide && view.heights[edge] < view.tide + 0.15,
        'A thin exposed bed margin at ebb retains its dark terrain pigment');
    }
    assert.ok(sand.has(layer(view, 231, 77)), 'Praia de Odeceixe-Mar remains visible');
    assert.ok(view.metrics['dry.platformSand'] > 8300, 'Dry mapped beach retained');
  }
});

test('the other aerial views recover nearshore water and keep their backed dry sand', requireBake, async () => {
  const read = makeCoastalReader();
  const probes = [
    ['r13-matosinhos', [190, 327], [429, 209], 5.5],
    ['r13-figueira', [445, 138], [419, 333], 4.5],
    ['r13-nazare', [443, 217], [498, 322], 14],
  ];
  for (const [name, wet, dry, dryElevation] of probes) {
    const view = await renderCoastalView(cameras.find(camera => camera.name === name), read);
    assert.equal(layer(view, ...wet), 'sea', name + ' submerged coastal fringe');
    assert.ok(sand.has(layer(view, ...dry)), name + ' visible dry sand');
    assert.ok(view.heights[dry[1] * view.width + dry[0]] > dryElevation, name + ' dry shore elevation');
  }
});
