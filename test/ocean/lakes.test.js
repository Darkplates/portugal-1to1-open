import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { buildWater } from '../../client/ground/water.js';
import { build } from '../../client/ocean/build.js';
import { hideLakeLandmark } from '../../client/ocean/lake-landmark.js';
import { LAKE_MESH_KEY } from '../../client/ocean/lake-mesh.js';
import { lakePlaneForView, lakePlanes, lakeReflectionProfile } from '../../client/ocean/lake-planes.js';
import { DEADWOOD_KEY, MAX_DEADWOOD_PER_TILE } from '../../client/ocean/lake-shores.js';
import { LAKE_SITES } from '../../client/ocean/sites.js';
import { WATER_PROFILE as P } from '../../client/ocean/water-optics.js';
import { AREA, LC, ZONE } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';

const square = (west, south, side) => new Float32Array([
  west, south, west + side, south, west + side, south + side, west, south + side,
]);
const direction = (yaw, pitch) => [0, 0, 0, 0, 0, 0, 0, 0,
  Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];

test('lake captures choose the visible water plane and share the twin-lake mirror', () => {
  const zone = ZONE.AZORES_E;
  const azul = { id: -15927834, cls: AREA.WATER, z: 259.5, rings: [square(40, 100, 100)] };
  const verde = { id: -15927833, cls: AREA.WATER, z: 259.5, rings: [square(40, 0, 100)] };
  const pool = { ...azul, cls: AREA.SWIMMING_POOL, z: 260 };
  const river = { ...azul, id: -1, name: 'Ribeira Seca', z: 253 };
  const tile = { zone, level: 0, originX: -512, originY: 0, areas: [azul, verde, pool, river] };
  const planes = lakePlanes(tile);
  const tiles = [{ zone }, { zone, plugins: { ocean: { lakePlanes: planes } } }];
  assert.deepEqual(planes, [[259.5, P.AZUL, -472, 100, -372, 200], [259.5, P.VERDE, -472, 0, -372, 100]]);
  assert.equal(lakePlaneForView(tiles, zone, -436, 100, 310, direction(0, -0.75)), planes[0]);
  assert.equal(lakePlaneForView(tiles, zone, -436, 100, 310, direction(Math.PI, -0.75)), planes[1]);
  assert.equal(lakePlaneForView(tiles, zone, -436, 100, 250, direction(0, -0.75)), undefined);
  assert.equal(lakePlaneForView(tiles, zone, -436, 100, 650, direction(0, -0.75)), undefined);
  assert.equal(lakePlaneForView(tiles, 0, -436, 100, 310, direction(0, -0.75)), undefined);
  assert.equal(lakePlaneForView(tiles, zone, -5436, 100, 310, direction(0, -0.75)), undefined);
  assert.equal(lakePlaneForView(tiles, zone, NaN, 100, 310, direction(0, -0.75)), undefined);
  assert.equal(lakePlanes({ ...tile, level: 1 }), undefined);
  assert.equal(lakeReflectionProfile(P.VERDE), lakeReflectionProfile(P.AZUL));
  assert.notEqual(lakeReflectionProfile(P.FURNAS), lakeReflectionProfile(P.FOGO));
});

test('the Sete Cidades landmark keeps the bridge and yields both surfaces to the streamed water', () => {
  const parent = { userData: { landmark: 'lagoas-das-sete-cidades' } };
  for (const colour of ['blueLake', 'greenLake']) {
    const material = { name: `landmarks-ilhas.${colour}` }, geometry = {};
    const mesh = { parent, material, geometry, userData: { terrainSurface: true }, visible: true };
    const restore = hideLakeLandmark(mesh);
    assert.equal(mesh.visible, false);
    assert.equal(mesh.geometry, geometry);
    assert.equal(mesh.material, material);
    restore();
    assert.equal(mesh.visible, true);
  }
  const bridge = { parent, material: { name: 'bridge' }, visible: true };
  assert.equal(hideLakeLandmark(bridge), null);
  assert.equal(bridge.visible, true);
});

const readTile = (zone, x, y) => {
  const path = `data/tiles-v7/${zone}/0/${x}/${y}.bin.gz`;
  return existsSync(path) ? decodeTile(gunzipSync(readFileSync(path))) : undefined;
};
const national = existsSync('data/tiles-v7/manifest.json');

test('pumice shading is limited to the two mapped Fogo beaches', () => {
  const tile = { zone: ZONE.AZORES_E, level: 0, size: 512, originX: 0, originY: 0,
    landcover: { n: 1, cls: Uint8Array.of(LC.SAND) } };
  for (const id of [1320771591, 1370682936]) {
    const mapped = { ...tile, areas: [{ cls: AREA.BEACH, id, rings: [square(40, 100, 100)] }] };
    assert.equal(build(mapped).data.pumice, true);
    assert.equal(build({ ...mapped, zone: 0 }).data.pumice, undefined);
    assert.equal(build({ ...mapped, level: 1 }).data.pumice, undefined);
  }
  const other = { ...tile, areas: [{ cls: AREA.BEACH, id: 1416378227, rings: [square(40, 100, 100)] }] };
  assert.equal(build(other).data.pumice, undefined);
});

for (const [site, profile] of [
  ['sete-cidades-overview', P.AZUL], ['fogo', P.FOGO], ['furnas', P.FURNAS],
  ['alqueva', P.ALQUEVA], ['castelo-do-bode', P.CASTELO_DO_BODE],
]) test(`${site} v7 selects an inland mirror without rebaking`, { skip: !national && 'No v7 national bake' }, () => {
  const { zone, lat, lon, h, yaw, pitch } = LAKE_SITES[site];
  const [e, n] = project(zone, lon, lat), [x, y] = tileOf(0, e, n);
  const profiles = new Set(), tiles = [];
  for (let j = y - 2; j <= y + 2; j++) for (let i = x - 2; i <= x + 2; i++) {
    const tile = readTile(zone, i, j);
    if (!tile) continue;
    const { data } = build(tile);
    if (!data.lakePlanes) continue;
    assert.equal(data.marine, false);
    for (const mesh of buildWater(tile).filter(mesh => mesh.key === LAKE_MESH_KEY)) {
      const { array, itemSize } = mesh.attrs.aWater;
      for (let v = 2; v < array.length; v += itemSize) profiles.add(array[v]);
    }
    tiles.push({ ...tile, plugins: { ocean: data } });
  }
  const plane = lakePlaneForView(tiles, zone, e, n, h, direction(yaw, pitch));
  assert.ok(plane && lakeReflectionProfile(plane[1]) === profile);
  assert.ok(profiles.has(profile));
  if (profile === P.AZUL) {
    assert.ok(profiles.has(P.VERDE));
    assert.equal(plane[0], Math.fround(259.70));
  }
});

test('v7 Alqueva snags are stable, sparse, and in wet cells near the mapped bank', {
  skip: !national && 'No v7 national bake',
}, () => {
  const tile = readTile(0, 114, -310);
  const { meshes } = build(tile);
  assert.deepEqual(build(tile).meshes, meshes);
  assert.equal(meshes.length, 1);
  const [mesh] = meshes;
  assert.equal(mesh.key, DEADWOOD_KEY);
  const trianglesPerSnag = 24, floatsPerSnag = 48 * 3;
  assert.ok(mesh.indices.length / 3 <= trianglesPerSnag * MAX_DEADWOOD_PER_TILE);
  for (let i = 0; i < mesh.positions.length; i += floatsPerSnag) {
    const x = mesh.positions[i], y = -mesh.positions[i + 2];
    const step = tile.size / tile.landcover.n;
    assert.equal(tile.landcover.cls[Math.floor(y / step) * tile.landcover.n + Math.floor(x / step)], LC.WATER);
  }
  assert.equal(build({ ...tile, level: 1 }).meshes, undefined);
  assert.equal(build({ ...tile, areas: [] }).meshes, undefined);
});
