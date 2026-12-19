import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { AREA, LC, ROAD, ZONE } from '../../shared/enums.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { BIOME, COVER } from '../../client/landscape/biomes.js';
import { build, MODEL, STRIDE, TILE_INSTANCE_LIMIT } from '../../client/landscape/build.js';
import { modelData } from '../../client/landscape/models.js';
import { DRY_STONE_LOD, planScatter, QUALITY } from '../../client/landscape/plugin.js';
import { TEA } from '../../client/landscape/tea.js';
import { camelliaCrest } from '../../client/landscape/camellia.js';
import { patchTeaWallShader } from '../../client/landscape/tea-walls.js';
import { registerIslandFieldModels } from '../../client/props/field-models.js';

test('surveyed tea rows gain a smooth crest with exact, unchanged shoulders', () => {
  const a = [-1, 0.7, 0], b = [-1, 0.8, 3], c = [1, 0.8, 3], d = [1, 0.7, 0];
  const e = [-1, 0.7, 5], f = [1, 0.7, 5];
  const flat = Float32Array.of(...a, ...b, ...c, ...a, ...c, ...d, ...b, ...e, ...f, ...b, ...f, ...c);
  const { positions, normals } = camelliaCrest(flat);
  assert.equal(positions.length, flat.length * 2);
  const first = positions.subarray(0, 36), second = positions.subarray(36);
  const middle = Array.from(first.subarray(6, 9));
  assert.ok(middle[1] >= 0.8 + 0.17 && middle[1] <= 0.8 + 0.23);
  assert.deepEqual(Array.from(second.subarray(15, 18)), middle);
  assert.deepEqual(first.subarray(0, 6), flat.subarray(0, 6));
  assert.deepEqual(normals.subarray(6, 9), Float32Array.of(0, 1, 0));
  assert.notDeepEqual(normals.subarray(0, 3), normals.subarray(6, 9));
  assert.equal(camelliaCrest(Float32Array.of(0, 1, 2)), undefined);
});

test('tea boundary relief changes only the narrow wall branch of the Props field material', () => {
  class MeshStandardMaterial { constructor(options) { Object.assign(this, options); } }
  let field;
  registerIslandFieldModels({ MeshStandardMaterial }, {}, (name, _build, material) => {
    if (name === 'island-field-strip') field = material;
  });
  const shader = { uniforms: {}, vertexShader: '#include <begin_vertex>',
    fragmentShader: '#include <color_fragment>\n#include <normal_fragment_maps>' };
  field.onBeforeCompile(shader);
  const original = shader.fragmentShader;
  assert.ok(patchTeaWallShader(shader));
  assert.match(shader.fragmentShader, /if \(vFieldSize.x <= 1\.50 && abs\(lsWallDet\)/);
  const shrub = source => source.slice(source.indexOf('bool hydrangea ='), source.indexOf('#include <normal_fragment_maps>')).trimEnd();
  assert.equal(shrub(shader.fragmentShader), shrub(original));
  assert.equal(patchTeaWallShader(shader), false);
});

const catalogue = modelData();

test('street coping changes only the near wall model on High and Ultra', () => {
  const base = catalogue[MODEL.WALL_NEAR];
  for (const tier of ['low', 'medium']) {
    assert.deepEqual(modelData(tier)[MODEL.WALL_NEAR], base);
  }
  const high = modelData('high'), ultra = modelData('ultra');
  for (const models of [high, ultra]) {
    assert.equal(models.length, catalogue.length);
    assert.deepEqual(models[MODEL.WALL], catalogue[MODEL.WALL]);
    const near = models[MODEL.WALL_NEAR];
    assert.deepEqual(near.positions.subarray(0, base.positions.length), base.positions);
    assert.ok(near.tris > base.tris && near.tris < 2 * base.tris);
  }
  assert.ok(ultra[MODEL.WALL_NEAR].tris > high[MODEL.WALL_NEAR].tris);
});
const box = (w, s, e, n) => Float32Array.of(w, s, e, s, e, n, w, n);
const values = (data, model) => data.groups.filter(group => group.model === model).flatMap(group => [...group.values]);
const cover = ({ mask, side, size }, x, y) => mask[(Math.floor(y / size * side) * side + Math.floor(x / size * side)) * 4 + 1];

function fixture(zone, originX = -384, originY = 29696) {
  const size = 128, n = 33;
  return {
    mock: true, zone, originX, originY, size, level: 0,
    terrain: { n, heights: Float32Array.from({ length: n ** 2 }, (_, i) =>
      120 + (originX + (i % n) * 4) * 0.14 + (originY + Math.floor(i / n) * 4 - 29500) * 0.27) },
    landcover: { n: 128, cls: new Uint8Array(128 ** 2).fill(LC.FARMLAND) },
    areas: [], roads: [], points: [], buildings: [],
  };
}

test('dry stone has three battered courses, open joints and an irregular crest', () => {
  const { parts, positions, tris } = catalogue[MODEL.WALL_NEAR];
  const stones = [...new Set(parts)].map(part => {
    const vertices = [];
    for (let i = 0; i < parts.length; i++) if (parts[i] === part) vertices.push([...positions.subarray(3 * i, 3 * i + 3)]);
    const xs = vertices.map(p => p[0]), ys = vertices.map(p => p[1]), zs = vertices.map(p => p[2]);
    return { start: Math.min(...xs), end: Math.max(...xs), y: Math.min(...ys),
      crest: Math.max(...ys), depth: Math.max(...zs) - Math.min(...zs) };
  });
  const courses = [stones.filter(stone => stone.y < 0),
    stones.filter(stone => stone.y > 0 && stone.y < 0.5), stones.filter(stone => stone.y > 0.5)];
  assert.deepEqual(courses.map(course => course.length), [4, 5, 4]);
  assert.equal(tris, 130);
  assert.equal(catalogue[MODEL.WALL].tris, 18);
  for (const course of courses) assert.ok(course.slice(1).every((stone, i) => stone.start > course[i].end));
  assert.ok(Math.max(...courses[2].map(stone => stone.depth)) < Math.min(...courses[0].map(stone => stone.depth)));
  assert.ok(Math.max(...courses[2].map(stone => stone.crest)) - Math.min(...courses[2].map(stone => stone.crest)) > 0.06);
});

test('wall instances use regional stone and leave terrain-bound city curtains to Heritage', () => {
  const tile = fixture(ZONE.MAINLAND);
  tile.roads.push({ id: 1, cls: ROAD.WALL, pts: Float32Array.of(10, 10, 16, 10) },
    { id: 2, cls: ROAD.CITY_WALL, pts: Float32Array.of(10, 70, 16, 70) });
  for (const [biome, material] of [['AZORES', 2], ['MADEIRA', 2], ['MINHO', 0],
    ['TRAS_OS_MONTES', 0], ['BEIRAS', 1]]) {
    const walls = values(build(tile, { biome }).data, MODEL.WALL);
    assert.equal(walls.length / STRIDE, 1, biome);
    assert.equal(walls[7], material, biome);
  }
});

test('dry-stone detail replaces wall instances within the tile and scene budgets', () => {
  const tile = fixture(ZONE.MAINLAND, 0, 0);
  tile.landcover.cls.fill(LC.GRASS);
  for (let i = 0; i < 80; i++) {
    const x = 8 + Math.floor(i / 10) * 12, y = 8 + i % 10 * 12;
    tile.roads.push({ id: i + 1, cls: ROAD.WALL, pts: Float32Array.of(x, y, x + 6, y) });
  }
  const data = build(tile, { biome: 'MINHO' }).data;
  const control = { ...data, biome: BIOME.DEFAULT };
  const observer = { zone: tile.zone, e: 42, n: 51, h: terrainSampler(tile)(42, 51) + 1.7 };
  const plan = planScatter([data], observer, 'high', catalogue);
  const baseline = planScatter([control], observer, 'high', catalogue);
  assert.equal(plan.count, baseline.count);
  assert.ok(plan.groups[MODEL.WALL_NEAR].length > 0);
  assert.ok(plan.groups[MODEL.WALL].length > 0);
  assert.ok(plan.triangles <= baseline.triangles * (1 + DRY_STONE_LOD.tilePremium));
  assert.ok(plan.triangles <= QUALITY.high.budget);
  assert.equal(plan.draws, baseline.draws + 1);
  const distant = { ...observer, n: observer.n - 120 };
  assert.equal(planScatter([data], distant, 'high', catalogue).groups[MODEL.WALL_NEAR].length, 0);
});

test('tea is confined to eligible sources, parcel holes and road/building clearances', () => {
  const tile = fixture(ZONE.AZORES_E);
  tile.areas.push({ id: 228061051, cls: AREA.ORCHARD, rings: [box(2, 2, 88, 120), box(8, 8, 22, 32)] });
  tile.roads.push({ id: 21, cls: ROAD.TRACK, width: 4, pts: Float32Array.of(42, 0, 42, 128) });
  tile.buildings.push({ id: 23, ring: box(52, 48, 60, 59) });
  tile.landcover.cls.fill(LC.WATER, 70 * 128, 77 * 128);
  const { data } = build(tile);
  const hedges = values(data, MODEL.TEA_HEDGE);
  assert.ok(hedges.length / STRIDE > 40);
  assert.ok(hedges.length / STRIDE <= TEA.limit);
  assert.equal(values(data, MODEL.ORCHARD).length, 0);
  assert.equal(cover(data, 25, 50), COVER.TEA);
  assert.notEqual(cover(data, 15, 20), COVER.TEA);
  assert.notEqual(cover(data, 105, 50), COVER.TEA);
  for (let i = 0; i < hedges.length; i += STRIDE) {
    const [x, h, z, yaw, length, height, width, , , grade] = hedges.slice(i, i + STRIDE);
    const dx = Math.cos(yaw), dy = Math.sin(yaw);
    assert.ok(length <= TEA.maxLength && height > 1 && height < 1.1 && width > 1);
    assert.ok(Math.abs(0.14 * dx + (0.27 + TEA.northGrade) * dy) < 0.002, 'The axis follows terrain contours');
    assert.ok(Math.abs(h + 0.10 - terrainSampler(tile)(x, -z)) < 0.001);
    assert.ok(Math.abs(grade - (0.14 * dx + 0.27 * dy)) < 0.002);
    for (const t of [-0.5, 0, 0.5]) {
      const e = x + t * length * dx, n = -z + t * length * dy;
      assert.equal(cover(data, e, n), COVER.TEA);
      assert.ok(Math.abs(e - 42) > 2.45, 'Track clearance');
      assert.ok(e < 51 || e > 61 || n < 47 || n > 60, 'Building clearance');
    }
  }
  assert.deepEqual(values(build(tile).data, MODEL.TEA_HEDGE), hedges);
  assert.equal(values(build({ ...tile, zone: ZONE.MADEIRA }).data, MODEL.TEA_HEDGE).length, 0);
  assert.equal(cover(build(fixture(ZONE.AZORES_E)).data, 105, 50), COVER.TEA, 'Legacy farmland fallback');
});

test('contour hedge endpoints join across signed tile edges', () => {
  function crossings(tile, edge) {
    const hedges = values(build(tile).data, MODEL.TEA_HEDGE);
    const result = [];
    for (let i = 0; i < hedges.length; i += STRIDE) {
      const [x, h, z, angle, length, , , , , grade] = hedges.slice(i, i + STRIDE);
      for (const dx of [-length / 2, length / 2]) {
        if (Math.abs(x + dx * Math.cos(angle) - edge) > 0.0001) continue;
        result.push([Math.round((-z + dx * Math.sin(angle)) * 1000), Math.round((h + dx * grade) * 1000)]);
      }
    }
    return result.sort((a, b) => a[0] - b[0]);
  }
  const west = crossings(fixture(ZONE.AZORES_E), 128), east = crossings(fixture(ZONE.AZORES_E, -256), 0);
  assert.ok(west.length > 10);
  assert.deepEqual(east, west);
});

for (const [site, x, y, minimumCells, minimumHedges] of [
  // The three W248 landmark parcels are excluded, so Gorreana's generic cover falls from about 5900 to 5464 cells.
  ['Gorreana', -1, 57, 5200, 600], ['Porto Formoso', -5, 57, 900, 200],
]) {
  const path = new URL(`../../data/tiles-v10/4/0/${x}/${y}.bin.gz`, import.meta.url);
  test(`${site} supplies tea rows inside its v10 crop parcels within the worker cap`,
    { skip: !existsSync(path) && 'v10 fixture unavailable' }, () => {
      const tile = decodeTile(gunzipSync(readFileSync(path)));
      const { data } = build(tile);
      let cells = 0;
      for (let i = 1; i < data.mask.length; i += 4) {
        if (data.mask[i] !== COVER.TEA) continue;
        assert.ok([LC.ORCHARD, LC.GRASS, LC.FARMLAND].includes(data.mask[i - 1]));
        cells++;
      }
      assert.ok(cells >= minimumCells, `${cells} crop cells`);
      const hedges = values(data, MODEL.TEA_HEDGE).length / STRIDE;
      assert.ok(hedges >= minimumHedges && hedges <= TEA.limit, `${hedges} sections`);
      assert.ok(data.groups.reduce((sum, group) => sum + group.values.length / STRIDE, 0) <= TILE_INSTANCE_LIMIT);
    });
}

test('tea leaves the Gorreana landmark parcels to the landmark hedges', () => {
  const tile = fixture(ZONE.AZORES_E);
  tile.areas.push({ id: 175015442, cls: AREA.ORCHARD, rings: [box(2, 2, 88, 120)] });
  const { data } = build(tile);
  assert.equal(values(data, MODEL.TEA_HEDGE).length, 0);
  assert.notEqual(cover(data, 25, 50), COVER.TEA);
});
