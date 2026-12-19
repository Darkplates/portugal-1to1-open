import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { AREA, LC } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile, emptyTile } from '../../shared/tilecodec.js';
import { buildWater } from '../../client/ground/water.js';
import { groundPaintLayers } from '../../client/ground/texture.js';
import { basinClassification } from '../../client/ocean/basin-classification.js';
import { BASIN_FREEBOARD } from '../../client/ocean/basins.js';
import { BAKED_BASIN_IDS, BASIN_SEAM_DATUMS } from '../../client/ocean/basin-ids.js';
import { build, marineLandcover, SHELTERED } from '../../client/ocean/build.js';
import { lakeShoreRegime } from '../../client/ocean/lake-shores.js';
import { RIVER_REACHES, riverReachForView } from '../../client/ocean/river-reaches.js';
import { WATER_PROFILE, waterFresnel, waterProfileForFeature } from '../../client/ocean/water-optics.js';
import { surfExposure } from '../../client/ocean/surf-exposure.js';

const rect = (w, s, e, n) => Float32Array.of(w, s, e, s, e, n, w, n);
const basin = (ring, extra = {}) => ({ cls: AREA.WATER, id: 223780519, z: 8, rings: [ring], ...extra });
const basinWater = meshes => meshes.find(mesh =>
  mesh.key === 'gnd.water' && mesh.attrs.aWater.array[2] === WATER_PROFILE.BASIN);

test('basin rule honours size and proximity, decorative tags, and masonry', () => {
  const town = [rect(0, 0, 100, 100)];
  const tagged = { water: 'basin' };
  const small = [rect(15, 15, 25, 30)];
  const large = [rect(10, 10, 70, 50)];
  assert.equal(basinClassification(small, { water: 'pond' }, [town]), 'urban-untagged');
  assert.equal(basinClassification(small, tagged), undefined);
  assert.equal(basinClassification(large, tagged, [town]), undefined);
  assert.equal(basinClassification([rect(10, 10, 50, 60)], tagged, [town]), 'urban-tagged');
  assert.equal(basinClassification([rect(10, 10, 50, 60)], tagged, [town], 2001), undefined);
  assert.equal(basinClassification([rect(105, 10, 115, 30)], tagged, [town]), 'urban-tagged');
  assert.equal(basinClassification([rect(106, 10, 116, 30)], tagged, [town]), undefined);
  assert.equal(basinClassification([rect(40, 40, 60, 60)], tagged, [[...town, rect(30, 30, 70, 70)]]), undefined);
  assert.equal(basinClassification(large, { water: 'reflecting_pool' }), 'decorative');
  assert.equal(basinClassification(large, { amenity: 'fountain' }), 'decorative');
  assert.equal(basinClassification(large, { ...tagged, man_made: 'decorative_pool' }), 'decorative');
  assert.equal(basinClassification(large, { ...tagged, lining: 'concrete' }), 'masonry');
  assert.equal(basinClassification(large, { ...tagged, 'wall:material': 'brick' }), 'masonry');
  for (const basin of ['retention', 'infiltration', 'detention', 'evaporation']) {
    assert.equal(basinClassification(small, { ...tagged, basin, material: 'concrete' }, [town]), undefined);
  }
  assert.equal(basinClassification([rect(1, 1, 50, 50)], {}, [town]), undefined);
  assert.equal(basinClassification(small, { water: 'river' }, [town]), undefined);
  assert.equal(basinClassification(small, {}, [[...town, rect(17, 18, 19, 20)]]), undefined);
  assert.equal(basinClassification([rect(90, 90, 101, 101)], {}, [town]), undefined);
  assert.equal(waterProfileForFeature({ id: 223780519 }), WATER_PROFILE.BASIN);
});

test('excluded basins use the ordinary water profile and mesh for baked areas and tagged input', () => {
  const tile = emptyTile(0, 0, -2, -3);
  tile.terrain.heights.fill(8);
  const rings = [rect(10, 10, 150, 100)];
  for (const id of [291917297, 151729511]) {
    assert.ok(!BAKED_BASIN_IDS.has(id), String(id));
    for (const tags of [undefined, { water: 'basin' }, { water: 'basin', basin: 'detention', material: 'concrete' }]) {
      const area = { cls: AREA.WATER, id, z: 8, rings, tags };
      assert.equal(waterProfileForFeature(area), WATER_PROFILE.FRESH);
      tile.areas = [area];
      const meshes = buildWater({ ...tile, landcover: undefined });
      assert.deepEqual(meshes.map(mesh => mesh.key), ['gnd.water']);
      assert.equal(meshes[0].attrs.aWater.array[2], WATER_PROFILE.FRESH);
    }
  }
});

test('the basin water lies 15 cm under a granite coping and clears surrounding grade', () => {
  const tile = emptyTile(0, 0, -2, -3);
  tile.terrain.heights.fill(8);
  tile.landcover.cls = Buffer.from(tile.landcover.cls);
  tile.landcover.cls.fill(LC.PLAZA);
  tile.landcover.cls[32 * 128 + 32] = LC.WATER;
  tile.landcover.cls[8 * 128 + 8] = LC.WATER;
  const area = basin(rect(128.35, 128.3, 132, 131.8));
  tile.areas.push(area);
  const meshes = buildWater({ ...tile, landcover: undefined });
  const water = basinWater(meshes);
  const rim = meshes.find(mesh => mesh.key === 'gnd.kerb');
  assert.equal(water.indices.length, 6);
  assert.equal(rim.indices.length, 72);
  assert.ok(water.positions[1] > 8.047);
  assert.ok(Math.abs(rim.positions[1] - water.positions[1] - BASIN_FREEBOARD) < 1e-6);
  assert.equal(meshes.filter(mesh => mesh.key === 'gnd.water').length, 1);
  assert.deepEqual(groundPaintLayers(tile), []);
  assert.equal(lakeShoreRegime(area), undefined);
  const repaired = marineLandcover(tile);
  assert.equal(repaired.cls[32 * 128 + 32], LC.PLAZA);
  assert.equal(repaired.cls[8 * 128 + 8], LC.WATER);
  assert.equal(tile.landcover.cls[32 * 128 + 32], LC.WATER);
});

test('split basin fragments share a plane without a false rim along the tile cut', () => {
  const [id, centimetres] = BASIN_SEAM_DATUMS.entries().next().value;
  assert.ok(BAKED_BASIN_IDS.has(id));
  for (const [tx, localX, edge] of [[-2, 508, 512], [-1, 0, 0]]) {
    const tile = emptyTile(0, 0, tx, -3);
    tile.terrain.heights.fill(centimetres / 100 - 1);
    tile.areas.push(basin(rect(localX, 10, localX + 4, 14), { id, z: centimetres / 100 - 0.5 }));
    const meshes = buildWater({ ...tile, landcover: undefined });
    const water = basinWater(meshes);
    const rim = meshes.find(mesh => mesh.key === 'gnd.kerb');
    assert.ok(Math.abs(water.positions[1] - (centimetres / 100 + 0.095)) < 0.00005);
    assert.equal(rim.indices.length, 54);
    assert.equal(Array.from(water.positions).filter((value, i) => i % 3 === 0 && value === edge).length, 2);
  }
});

test('Coimbra selects the interior river path at both review poses', () => {
  for (const [lon, lat] of [[-8.4310, 40.2050], [-8.4335, 40.2035]]) {
    const reach = riverReachForView(0, ...project(0, lon, lat));
    assert.equal(reach.profile, WATER_PROFILE.MONDEGO);
    assert.equal(reach.name, 'Coimbra');
  }
  assert.deepEqual(RIVER_REACHES.filter(reach => reach.name !== 'Coimbra').map(reach => [reach.name, reach.width]),
    [['Ribeira', 215], ['Regua', 185], ['Santarem', 220]]);
  assert.ok(waterFresnel(Math.sin(7 * Math.PI / 180)) > 0.50);
});

function bakedAt(zone, level, e, n) {
  const [x, y] = tileOf(level, e, n);
  const path = `data/tiles-v10/${zone}/${level}/${x}/${y}.bin.gz`;
  return existsSync(path) ? decodeTile(gunzipSync(readFileSync(path))) : undefined;
}

function profileAt(tile, e, n) {
  const { data } = build(tile);
  const i = Math.floor((e - tile.originX) / tile.size * data.n);
  const j = Math.floor((n - tile.originY) / tile.size * data.n);
  return data.cells?.[(j * data.n + i) * 4];
}

test('baked harbour interiors keep shelter across tile levels and leave open coast exposed', t => {
  if (!existsSync('data/tiles-v10/manifest.json')) return t.skip('No v10 national bake');
  for (const [name, zone, e, n] of [
    ['Horta inner quay', 3, -54300, -12990], ['Horta marina', 3, -54540, -12815],
    ['Funchal', 1, -10500, -22950], ['Ponta Delgada', 4, -23300, 21038],
    ['Angra', 3, 68042, 609], ['Cascais', 0, -111870, -107595],
    ['Sines', 0, -64570, -190450], ['Nazaré', 0, -80724, -8805],
  ]) {
    for (const level of [0, 1]) assert.equal(profileAt(bakedAt(zone, level, e, n), e, n), SHELTERED, name);
  }
  for (const [zone, e, n] of [[3, -53920, -12990], [0, ...project(0, -9.478, 38.7334)]]) {
    for (const level of [0, 1]) assert.equal(profileAt(bakedAt(zone, level, e, n), e, n), 255);
  }
  const field = { wet: true, shore: 5, shelter: 1 };
  assert.equal(surfExposure(0, 0, field, () => assert.fail('A sheltered quay should not trace offshore fetch')), 0);
});

test('the national Ribeira tile replaces the mapped Cubo polygon and skips vector tint', t => {
  const e = -40290.11, n = 163621.59;
  const tile = bakedAt(0, 0, e, n);
  if (!tile) return t.skip('No v10 Ribeira tile');
  const area = tile.areas.find(area => area.id === 223780519);
  const water = basinWater(buildWater({ ...tile, landcover: undefined }));
  assert.ok(water.positions.some((value, i) => i % 3 === 0 &&
    Math.hypot(value + tile.originX - e, tile.originY - water.positions[i + 2] - n) < 3));
  assert.ok(!groundPaintLayers(tile).some(layer => layer.rings?.[0] === area.rings[0]));
  const { n: side, cls } = marineLandcover(tile);
  const cell = Math.floor((n - tile.originY) * side / tile.size) * side +
    Math.floor((e - tile.originX) * side / tile.size);
  assert.equal(cls[cell], LC.PLAZA);
});
