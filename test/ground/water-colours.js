import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { AREA, ZONE } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { buildWater } from '../../client/ground/water.js';
import { LAKE_WATER_TYPE } from '../../client/ocean/lake-mesh.js';
import { build as buildOcean } from '../../client/ocean/build.js';
import { isLakeProfile, isReservoirFeature, tidalWaterAt, WATER_F0, WATER_PROFILE as P, waterFresnel, waterPigments,
  waterProfileForFeature } from '../../client/ocean/water-optics.js';

test('named and unnamed baked features select regional pigments and preserve swimming pools', () => {
  for (const [feature, profile] of [
    [{ name: 'Rio Douro' }, P.DOURO],
    [{ name: 'Estuário do Tejo' }, P.TAGUS],
    [{ id: -19605559, name: '' }, P.MONDEGO],
    [{ name: 'Albufeira de Alqueva' }, P.ALQUEVA],
    [{ name: 'Fonte do Cubo' }, P.FRESH],
    [{ name: null }, P.FRESH],
  ]) {
    assert.equal(waterProfileForFeature(feature), profile);
    assert.equal(waterProfileForFeature(feature, true), P.POOL);
  }
  const [douro] = waterPigments(P.DOURO), [tagus] = waterPigments(P.TAGUS);
  const [mondego] = waterPigments(P.MONDEGO), [reservoir] = waterPigments(P.RESERVOIR);
  const [pool] = waterPigments(P.POOL);
  assert.ok(douro[1] > douro[0] && douro[0] > douro[2]);
  assert.ok(tagus[1] > tagus[2] && tagus[2] > tagus[0]);
  assert.ok(mondego[1] > Math.max(douro[1], tagus[1]));
  assert.ok(reservoir[2] > reservoir[1] && reservoir[1] > reservoir[0]);
  assert.ok(pool[2] > reservoir[2] * 3);
});

test('named lake IDs and normalized names select body-specific palettes', () => {
  for (const [id, name, profile] of [
    [-15927834, 'Lagoa Azul das Sete Cidades', P.AZUL], [-15927833, 'Lagoa Verde', P.VERDE],
    [26794042, 'Lagoa do Fogo', P.FOGO], [26794074, 'Lagoa das Furnas', P.FURNAS],
    [129385566, '  LAGOA DO CAPITÃO  ', P.CAPITAO], [-8988700, 'Albufeira de Alqueva', P.ALQUEVA],
    [-12244426, 'Albufeira de Castelo do Bode', P.CASTELO_DO_BODE], [-16196443, 'Barragem do Alto Lindoso', P.ALTO_LINDOSO],
  ]) {
    assert.equal(waterProfileForFeature({ id }), profile);
    assert.equal(waterProfileForFeature({ name }), profile);
    assert.equal(waterProfileForFeature({ id, name: 'Rio Douro' }), profile);
    assert.equal(isLakeProfile(profile), true);
  }
  assert.equal(waterProfileForFeature({ id: 183631998 }), P.FOGO);
});

test('other water bodies use crater, reservoir and river defaults', () => {
  assert.equal(waterProfileForFeature({ tags: { water: 'lake' } }), P.CRATER);
  assert.equal(waterProfileForFeature({ id: 0, zone: ZONE.AZORES_E, z: 300 }), P.CRATER);
  assert.equal(waterProfileForFeature({ name: 'Lagoa de Óbidos', zone: 0, z: 0 }), P.FRESH);
  assert.equal(waterProfileForFeature({ tags: { water: 'reservoir' } }), P.RESERVOIR);
  assert.equal(waterProfileForFeature({ name: 'Ribeira Seca', zone: ZONE.AZORES_E, z: 300 }), P.FRESH);
  assert.equal(isLakeProfile(P.FRESH), false);
  assert.equal(isLakeProfile(P.POOL), false);
});

test('the Azul and Verde pigments differ by at least 70° across the depth profile', () => {
  // Hue of linear RGB, measured on the six-sector RGB colour wheel.
  const hue = ([r, g, b]) => {
    const max = Math.max(r, g, b), delta = max - Math.min(r, g, b);
    return (360 + 60 * (max === r ? (g - b) / delta : max === g ? 2 + (b - r) / delta : 4 + (r - g) / delta)) % 360;
  };
  for (let i = 0; i < 2; i++) {
    const blue = hue(waterPigments(P.AZUL)[i]), green = hue(waterPigments(P.VERDE)[i]);
    const delta = Math.abs(blue - green);
    assert.ok(blue > 195 && blue < 245 && green > 80 && green < 145);
    assert.ok(Math.min(delta, 360 - delta) >= 70, `Azul ${blue}°, Verde ${green}°`);
  }
});

test('air-water Fresnel is monotone from normal incidence and stays in the physical range', () => {
  assert.equal(waterFresnel(1), WATER_F0);
  assert.ok(Math.abs(WATER_F0 - 0.02) < 0.0005);
  assert.equal(waterFresnel(-1), 1);
  assert.equal(waterFresnel(2), WATER_F0);
  for (let i = 1; i < 100; i++) {
    const reflectance = waterFresnel(i / 100);
    assert.ok(reflectance >= WATER_F0 && reflectance <= waterFresnel((i - 1) / 100));
  }
});

test('main-stem Douro reservoirs use the river pigment and stay inland', () => {
  for (const feature of [
    { id: -18334925 }, { id: -3688753 }, { id: -3688749 },
    { name: 'Albufeira da Régua' }, { name: 'Albufeira de Bagaúste' },
    { name: 'Albufeira da Valeira' }, { name: 'Albufeira do Pocinho' }, { name: 'Embalse de Aldeadávila' },
  ]) {
    assert.equal(waterProfileForFeature(feature), P.DOURO);
    assert.ok(isReservoirFeature(feature));
  }
  assert.equal(waterProfileForFeature({ name: 'Albufeira do Pinhão' }), P.RESERVOIR);
  assert.equal(waterProfileForFeature({ name: 'Albufeira de Foz Tua' }), P.RESERVOIR);
  assert.ok(!isReservoirFeature({ name: 'Rio Douro' }));
});

for (const version of ['v3', 'v4', 'v5', 'v6']) {
  const path = `data/tiles-${version}/0/0/96/329.bin.gz`;
  test(`${version} Pinhão mesh colours the mapped Régua impoundment as Douro water`, {
    skip: !existsSync(path) && 'The national Pinhão tile is unavailable',
  }, () => {
    const tile = decodeTile(gunzipSync(readFileSync(path)));
    const dam = tile.areas.find(area => area.cls === AREA.WATER && area.id === -18334925);
    assert.ok(dam);
    const [mesh] = buildWater({ ...tile, landcover: undefined, areas: [dam], roads: [] });
    const { array, itemSize } = mesh.attrs.aWater;
    assert.ok(array.length > 0);
    for (let i = 0; i < array.length; i += itemSize) {
      assert.equal(array[i + 1], LAKE_WATER_TYPE);
      assert.equal(array[i + 2], P.DOURO);
    }
    assert.ok(!buildOcean(tile).data.marine);
  });
}

test('tidal colour is continuous off the Douro mouth and covers the north bank of the Tagus', () => {
  const [e, n] = project(0, -8.695, 41.141);
  assert.equal(tidalWaterAt(0, e, n).weight, 0);
  for (let x = e; x < e + 5500; x += 10) {
    const weight = tidalWaterAt(0, x, n).weight;
    assert.ok(weight >= 0 && weight <= 1);
    assert.ok(Math.abs(weight - tidalWaterAt(0, x + 10, n).weight) < 0.035);
  }
  assert.equal(tidalWaterAt(0, ...project(0, -8.66345, 41.13975)).weight, 1);
  assert.equal(tidalWaterAt(0, ...project(0, -9.1424, 38.7043)).profile, P.TAGUS);
  assert.ok(tidalWaterAt(0, ...project(0, -9.1424, 38.7043)).weight > 0.95);
  assert.deepEqual(tidalWaterAt(1, e, n), { profile: P.FRESH, weight: 0 });
});

for (const [name, lat, lon, profile] of [
  ['Douro', 41.1388, -8.6125, P.DOURO],
  ['Mondego', 40.20558, -8.4311, P.MONDEGO],
  ['Alqueva', 38.2291, -7.5005, P.ALQUEVA],
]) {
  const [e, n] = project(0, lon, lat);
  const [x, y] = tileOf(0, e, n);
  const path = `data/tiles-v3/0/0/${x}/${y}.bin.gz`;
  test(`v3 ${name} water carries its transient pigment without rebaking`, {
    skip: !existsSync(path) && 'The national coastal tile is unavailable',
  }, () => {
    const tile = decodeTile(gunzipSync(readFileSync(path)));
    const mesh = buildWater(tile).find(candidate => {
      const { array, itemSize } = candidate.attrs.aWater;
      for (let i = 2; i < array.length; i += itemSize) if (array[i] === profile) return true;
      return false;
    });
    const { array, itemSize } = mesh.attrs.aWater;
    assert.equal(itemSize, 3);
    let matching = 0, elevated = 0;
    for (let i = 0; i < array.length; i += itemSize) {
      if (array[i + 1] !== (profile === P.ALQUEVA ? LAKE_WATER_TYPE : 1) || array[i + 2] !== profile) continue;
      matching++;
      if (mesh.positions[i + 1] > 2.5) elevated++;
    }
    assert.ok(matching > 0);
    if (profile === P.DOURO) assert.ok(elevated > 0);
    const { data } = buildOcean(tile);
    const cell = Math.floor((n - tile.originY) / 4) * 128 + Math.floor((e - tile.originX) / 4);
    assert.equal(data.cells[cell * 4] > 127, profile === P.DOURO);
  });
}
