import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { buildTerrain, terrainSampler } from '../../client/ground/terrain.js';
import { COVER } from '../../client/landscape/biomes.js';
import { build, MODEL, STRIDE } from '../../client/landscape/build.js';
import { fitSurveyShelf } from '../../client/landscape/cliff-relief.js';
import { buildCliffPatch, cliffProfileAt } from '../../client/landscape/cliffs.js';
import { modelData } from '../../client/landscape/models.js';
import { planScatter, QUALITY } from '../../client/landscape/plugin.js';
import { volcanicCoverMask } from '../../client/landscape/volcanic-cover.js';
import { LC, ZONE } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile, emptyTile } from '../../shared/tilecodec.js';

function baked(zone, x, y) {
  const file = new URL(`../../data/tiles-v10/${zone}/0/${x}/${y}.bin.gz`, import.meta.url);
  return existsSync(file) ? decodeTile(gunzipSync(readFileSync(file))) : undefined;
}

function patch(tile, profiles) {
  const terrain = buildTerrain(tile).meshes[0];
  const shards = profiles && [{ profiles, sand: [], formations: [] }];
  return { terrain, cut: buildCliffPatch(terrain, tile, 'high', undefined, shards) };
}

function poios(data) {
  return data.groups.find(g => g.model === MODEL.POIO)?.values ?? [];
}

test('survey shelves cannot extrude a gentle DEM slope and fit steep relief on both sides', () => {
  const section = { id: 'coastal', rock: 3, x: 0, y: 242, ux: 1, uy: 0, span: 512,
    a: 104, b: 104, toeA: 52, toeB: 52, shelf: true };
  const tile = emptyTile(ZONE.AZORES_C, 0, 0, 0);
  tile.landcover.cls.fill(LC.ROCK);
  const { n, heights } = tile.terrain;
  for (let j = 0; j < n; j++) heights.fill(79 + (j * 4 - 242) * 0.3, j * n, (j + 1) * n);
  const gentle = patch(tile, [section]);
  assert.equal(gentle.cut.faces.length, 0);
  assert.deepEqual(gentle.cut.ground.positions, gentle.terrain.positions);
  assert.deepEqual(gentle.cut.ground.indices, gentle.terrain.indices);

  for (let j = 0; j < n; j++) heights.fill(79 + Math.max(-12, Math.min(12, (j * 4 - 242) * 1.5)), j * n, (j + 1) * n);
  const steep = patch(tile, [section]);
  assert.ok(steep.cut.faces.some(face => face.cutTriangles > 0));
  for (const { positions } of steep.cut.faces) {
    for (let i = 1; i < positions.length; i += 3) assert.ok(positions[i] >= 67 && positions[i] <= 91);
  }
  for (let i = 0; i < 3 * n ** 2; i += 3) {
    if (steep.terrain.positions[i] === 0 || steep.terrain.positions[i] === tile.size)
      assert.equal(steep.cut.ground.positions[i + 1], steep.terrain.positions[i + 1]);
  }
});

test('the decoded Capelinhos fossil shelf has smaller supported relief and retains sea cliffs', t => {
  const tile = baked(ZONE.AZORES_C, -141, -12);
  if (!tile) return t.skip('The v10 Capelinhos tile is unavailable');
  const sample = terrainSampler(tile);
  const e = -72107.625, n = -5740.625;
  const profile = cliffProfileAt(e, n, tile.zone);
  assert.ok(profile.shelf && profile.crest - profile.toe > 20);
  const x = e - tile.originX, y = n - tile.originY;
  const fit = fitSurveyShelf({ ...profile }, x, y, tile.size, 4, sample);
  assert.equal(fit.weight, 0);
  assert.ok(fit.crest - fit.toe < 5);
  const { cut } = patch(tile);
  assert.ok(cut.faces.some(face => face.cutTriangles > 0));
  assert.ok(cut.faces.every(face => face.positions.every(Number.isFinite)));
});

test('Matas stays a quarry and receives the dry aggregate finish at both terrain resolutions', t => {
  const real = baked(ZONE.MADEIRA, 83, 46);
  if (real) {
    const data = build(real).data;
    const x = Math.floor((42909.56 - real.originX) / 4), y = Math.floor((23754.71 - real.originY) / 4);
    assert.equal(real.landcover.cls[y * 128 + x], LC.QUARRY);
    assert.equal(data.mask[(y * 128 + x) * 4 + 1], COVER.QUARRY);
    assert.ok(real.areas.some(area => area.id === 623961275));
  } else {
    t.diagnostic('The v10 quarry tile is unavailable, testing synthetic landcover');
  }
  for (const level of [0, 1]) {
    const tile = emptyTile(ZONE.MADEIRA, level, 83, 46);
    tile.landcover.cls.fill(LC.QUARRY);
    tile.landcover.cls.fill(LC.ROCK, 0, 128 * 64);
    const { data } = build(tile);
    assert.ok(data.mask.some((kind, i) => i % 4 === 1 && kind === COVER.ROCK));
    assert.equal(data.mask.at(-3), COVER.QUARRY);
    const volcanic = data.volcanicCover ?? volcanicCoverMask(tile.landcover, tile);
    assert.deepEqual([...volcanic.pixels.subarray(0, 3)], [0, 255, 0]);
    assert.deepEqual([...volcanic.pixels.subarray(-4, -1)], [0, 0, 255]);
    for (const group of data.groups) if (group.model === MODEL.BOULDER)
      for (let i = 0; i < group.values.length; i += STRIDE) assert.ok(-group.values[i + 2] < tile.size / 2);
  }
});

test('southern poios cover transverse grass slopes and exclude built, forest and steep ground', () => {
  const [x, y] = tileOf(0, ...project(ZONE.MADEIRA, -16.97, 32.66));
  const tile = emptyTile(ZONE.MADEIRA, 0, x, y);
  for (let j = 0; j < 129; j++) for (let i = 0; i < 129; i++) {
    tile.terrain.heights[j * 129 + i] = 100 + 1.8 * i + Math.max(0, i - 95) * 2.8;
  }
  for (let j = 0; j < 128; j++) {
    const end = (j + 1) * 128;
    tile.landcover.cls.fill(j < 28 ? LC.FOREST_MIXED : j < 54 ? LC.RESIDENTIAL : LC.GRASS, end - 128, end);
  }
  const { data } = build(tile);
  const rows = poios(data);
  assert.ok(rows.length / STRIDE >= 100);
  assert.equal(data.hasPoioCrops, undefined);
  for (let i = 0; i < rows.length; i += STRIDE) {
    assert.ok(-rows[i + 2] >= 54 * 4 && rows[i] < 95 * 4);
  }
  for (let i = 0; i < 128 ** 2; i++) {
    const cover = data.mask[4 * i + 1];
    if (Math.floor(i / 128) < 54 || i % 128 > 95) assert.notEqual(cover, COVER.MADEIRA_POIO);
  }
  const north = { ...tile, originX: project(ZONE.MADEIRA, -17.16, 32.84)[0],
    originY: project(ZONE.MADEIRA, -17.16, 32.84)[1] };
  assert.equal(poios(build(north).data).length, 0);
});

test('the Câmara de Lobos low view expands grass coverage within the High triangle budget', t => {
  const zone = ZONE.MADEIRA, h = 233.9;
  const [e, n] = project(zone, -16.97, 32.66), [tx, ty] = tileOf(0, e, n);
  const entries = [];
  let grass = 0, rises = 0;
  for (let y = ty - 2; y <= ty + 2; y++) for (let x = tx - 2; x <= tx + 2; x++) {
    const tile = baked(zone, x, y);
    if (!tile) continue;
    const { data } = build(tile, { quality: 'high' });
    if (!data) continue;
    entries.push(data);
    for (let i = 0; i < 128 ** 2; i++)
      if (data.mask[4 * i] === LC.GRASS && data.mask[4 * i + 1] === COVER.MADEIRA_POIO) grass++;
    const occupied = new Set(), rows = poios(data);
    for (let i = 0; i < rows.length; i += STRIDE) {
      const cell = Math.floor(-rows[i + 2] / 4) * 128 + Math.floor(rows[i] / 4);
      if (tile.landcover.cls[cell] === LC.GRASS) occupied.add(cell);
    }
    rises += occupied.size;
  }
  if (!entries.length) return t.skip('The v10 Câmara de Lobos tiles are unavailable');
  const { triangles } = planScatter(entries, { zone, e, n, h }, 'high', modelData());
  assert.ok(grass > 700 && rises > 250, `${grass} grass mask and ${rises} grass riser cells`);
  assert.ok(triangles <= QUALITY.high.budget);
  t.diagnostic(`${grass} grass mask cells, ${rises} with risers, ${triangles} High triangles`);
});
