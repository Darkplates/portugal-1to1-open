import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { meshRay } from '../../client/ground/audit-pavement.mjs';
import { buildAreas, buildRoads, buildTerrain, buildWater, prepareWaterfront } from '../../client/ground/build.js';
import { PAVING_MOTIF, selectPavingPattern } from '../../client/ground/paving.js';
import { pavingRegion, PAVING } from '../../client/ground/styles.js';
import { groundPaintLayers } from '../../client/ground/texture.js';
import { contains } from '../../client/ground/water-footprint.js';
import { build as buildOcean, filterLegacyWater, SHELTERED, TIDAL } from '../../client/ocean/build.js';
import { AREA, LC, STYLE, ZONE } from '../../shared/enums.js';
import { decodeTile, emptyTile } from '../../shared/tilecodec.js';

const rect = (x, y, u, v) => [x, y, u, y, u, v, x, v];
const tileAt = (x, y) => {
  const file = new URL(`../../data/tiles-v10/0/0/${x}/${y}.bin.gz`, import.meta.url);
  return existsSync(file) && decodeTile(gunzipSync(readFileSync(file)));
};

test('mainland plaza families follow style and Lisbon retains its own pattern', () => {
  const plaza = { cls: AREA.PLAZA, rings: [rect(0, 0, 40, 35)] };
  for (const [style, expected] of [
    [STYLE.ALENTEJO_WHITE, PAVING_MOTIF.SOUTHERN_SQUARE], [STYLE.ALGARVE, PAVING_MOTIF.SOUTHERN_SQUARE],
    [STYLE.CENTRO_LITORAL, PAVING_MOTIF.GRANITE_ROWS], [STYLE.MINHO_GRANITE, PAVING_MOTIF.GRANITE_FANS],
  ]) assert.equal(selectPavingPattern(ZONE.MAINLAND, plaza, { style, lisbon: false, calcada: PAVING.DIAGONAL }), expected);
  assert.equal(selectPavingPattern(ZONE.MAINLAND, plaza, { lisbon: true, calcada: PAVING.DIAGONAL }), PAVING_MOTIF.PLAIN);
  assert.equal(selectPavingPattern(ZONE.AZORES_E, plaza, { lisbon: false, calcada: PAVING.BASALT }), PAVING_MOTIF.DIAGONAL_BANDS);
});

for (const [x, y, id, motif] of [
  [-130, -248, -17787144, PAVING_MOTIF.BOCAGE], [164, -170, 1157887866, PAVING_MOTIF.ELVAS],
  [-87, 211, -15917864, PAVING_MOTIF.AVEIRO_BRIDGE], [-86, 211, -15917864, PAVING_MOTIF.AVEIRO_BRIDGE],
  [-114, 439, 1097840527, PAVING_MOTIF.VIANA], [-113, 439, 1097840527, PAVING_MOTIF.VIANA],
  [-113, 16, 782556006, PAVING_MOTIF.GRANITE_ROWS], [46, -359, 65057189, PAVING_MOTIF.SOUTHERN_SQUARE],
  [107, 34, 551287241, PAVING_MOTIF.GRANITE_ROWS],
]) {
  test(`v10 named paving ${id} on tile ${x}/${y}`, t => {
    const tile = tileAt(x, y);
    if (!tile) return t.skip('No v10 fixture');
    const area = tile.areas.find(area => area.id === id);
    assert.ok(area);
    const [mesh] = buildAreas({ ...tile, areas: [area] });
    assert.equal(mesh.key, 'gnd.calcada');
    assert.ok(mesh.attrs.aGroundStyle.array.every(style => style === motif));
    if (motif >= PAVING_MOTIF.BOCAGE) assert.notEqual(selectPavingPattern(0, { ...area, id: 1 }, pavingRegion(tile)), motif);
  });
}

function finalPolygonPaint(layers, x, y) {
  return layers.findLast(layer => layer.rings && contains(layer, x, y));
}

test('paved vector coverage clears sand and keeps the planted hole and unpaved edges', () => {
  const tile = emptyTile(0, 0, 10, 10);
  tile.landcover.cls.fill(LC.SAND);
  tile.areas = [
    { cls: AREA.SAND, rings: [rect(20, 20, 100, 100)] },
    { cls: AREA.PLAZA, rings: [rect(40, 40, 80, 80), rect(49, 49, 61, 61)] },
    { cls: AREA.GARDEN, rings: [rect(49, 49, 61, 61)] },
  ];
  const layers = groundPaintLayers(tile);
  const meshes = buildAreas(tile);
  const sand = meshRay(meshes.filter(mesh => mesh.key === 'gnd.sand'), tile.size);
  assert.ok(Number.isFinite(sand(32, 32)));
  assert.ok(Number.isFinite(sand(52, 52)));
  assert.equal(sand(63, 63), -Infinity);
  assert.equal(finalPolygonPaint(layers, 48.99, 55)?.color, '#c5c2b5');
  assert.equal(finalPolygonPaint(layers, 49.01, 55)?.color, '#869454');
  assert.ok(finalPolygonPaint(layers, 48.99, 55)?.opaque && finalPolygonPaint(layers, 49.01, 55)?.opaque);
});

for (const [site, x, y, areaId] of [
  ['Bocage', -130, -248, -17787144], ['Faro quay and Jardim Manuel Bívar', 34, -576, 299132925],
  ['Castelo Branco, Largo da Devesa', 107, 34, 551287241], ['Guarda, Sé', 142, 189, 822688006],
]) {
  test(`v10 ${site} vector hardscape is opaque at all paved samples`, t => {
    const tile = tileAt(x, y);
    if (!tile) return t.skip('No v10 fixture');
    const paved = tile.areas.find(area => area.id === areaId);
    assert.ok(paved);
    const layers = groundPaintLayers(tile);
    let count = 0;
    for (let y = 0.5; y < 512; y += 2) for (let x = 0.5; x < 512; x += 2) {
      if (!contains(paved, x, y)) continue;
      const top = finalPolygonPaint(layers, x, y);
      assert.ok(top?.opaque && top.color !== '#869454' && top.color !== '#82935b' && top.color !== '#d2b37f');
      count++;
    }
    assert.ok(count > 40);
    t.diagnostic(`0 green or sand samples in ${count} vector-covered positions`);
  });
}

test('Travessa da Fonte follows the low doorfronts and keeps the adjoining hill', async t => {
  const tile = tileAt(83, -551);
  if (!tile) return t.skip('No v10 fixture');
  await prepareWaterfront(tile);
  const opts = { detail: 1, quality: 'high' };
  const before = meshRay(buildTerrain({ ...tile, roads: tile.roads.filter(road => road.id !== 224176987) }, {}).meshes, tile.size);
  const after = meshRay(buildTerrain(tile, opts).meshes, tile.size);
  const paving = buildRoads(tile, opts).filter(mesh => mesh.key === 'gnd.calcada' || mesh.key === 'gnd.sett');
  const pavement = meshRay(paving, tile.size);
  const at = (ray, east, north) => ray(east - tile.originX, north - tile.originY);
  const high = [42868, -282047];
  const reduction = at(before, ...high) - at(after, ...high);
  assert.ok(reduction > 1.5);
  assert.equal(at(after, 42889, -282106), at(before, 42889, -282106));
  for (const [id, east, north] of [[525861948, 42892, -282051.1], [525861947, 42898.1, -282056.4]]) {
    const threshold = tile.buildings.find(building => building.id === id).groundZ;
    const surface = Math.max(at(pavement, east, north), at(after, east, north));
    assert.ok(Math.abs(surface - threshold) < 0.25, `${id}: pavement ${surface}, threshold ${threshold}`);
    t.diagnostic(`${id}: paving ${surface.toFixed(3)} m ASL, storefront datum ${threshold.toFixed(3)} m`);
  }
  t.diagnostic(`shoulder reduction ${reduction.toFixed(3)} m`);
});

test('Faro uses a single tidal datum across the marina tile seam', async t => {
  let sheltered = 0, tidal = 0;
  for (const y of [-576, -575]) {
    const tile = tileAt(34, y);
    if (!tile) return t.skip('No v10 fixture');
    await prepareWaterfront(tile);
    const { data } = buildOcean(tile);
    const fallback = buildWater({ ...tile, landcover: undefined });
    assert.ok(fallback.length);
    assert.ok(fallback.every(mesh => mesh.positions.every((p, i) => i % 3 !== 1 || p < 0.1)));
    const legacy = meshRay(filterLegacyWater(fallback, data, tile.size), tile.size);
    const marina = tile.areas.find(area => area.id === 450048112);
    const terrain = meshRay(buildTerrain(tile).meshes, tile.size);
    for (let j = 0; j < data.n; j++) for (let i = 0; i < data.n; i++) {
      const x = (i + 0.5) * 4, y = (j + 0.5) * 4;
      const profile = data.cells[(j * data.n + i) * 4];
      if (profile === TIDAL) tidal++;
      if (!contains(marina, x, y)) continue;
      assert.equal(profile, SHELTERED);
      assert.ok(terrain(x, y) <= -1.09, `terrain inside wet basin at ${x},${y}`);
      // The mesh filter can retain a triangle straddling a raster edge.
      // Such a fragment still lies at the tidal datum and is clipped by the atlas in GLSL.
      assert.ok(legacy(x, y) < 0.1);
      sheltered++;
    }
  }
  assert.ok(sheltered > 1800 && tidal > 1000);
  t.diagnostic(`${sheltered} sheltered marina samples and ${tidal} tidal ria samples`);
});
