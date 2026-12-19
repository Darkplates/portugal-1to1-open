import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { AREA, LC } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile, emptyTile } from '../../shared/tilecodec.js';
import { buildAreas } from '../../client/ground/areas.js';
import { buildTerrain, buildWater } from '../../client/ground/build.js';
import { createSolarMaterial } from '../../client/ground/solar-material.js';
import { SOLAR_TILT } from '../../client/ground/solar-panels.js';
import { prepareSolar, solarTilePlan } from '../../client/ground/solar-source.js';
import { isSolarArea, SOLAR_KEY, SOLAR_ROW } from '../../client/ground/solar-tags.js';
import { groundPaintLayers } from '../../client/ground/texture.js';
import { buildLakeMeshes } from '../../client/ocean/lake-mesh.js';
import { buildTilePayload, transferables } from '../../client/workers/tile-worker.js';

const tagged = { power: 'plant', 'plant:source': 'solar' };
const rect = (w, s, e, n) => Float32Array.of(w, s, e, s, e, n, w, n);
const solar = meshes => meshes.find(mesh => mesh.key === SOLAR_KEY);

function fixture() {
  const tile = emptyTile(0, 0, 0, 0);
  tile.landcover.cls.fill(LC.GRASS);
  tile.terrain.heights.fill(70);
  return tile;
}

function tileAt(zone, level, x, y) {
  const path = new URL(`../../data/tiles-v10/${zone}/${level}/${x}/${y}.bin.gz`, import.meta.url);
  return existsSync(path) ? decodeTile(gunzipSync(readFileSync(path))) : undefined;
}

function planArea(mesh, mode = 0) {
  let total = 0;
  const { indices, positions: p } = mesh;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.subarray(i, i + 3).map(index => index * 3);
    if (mesh.attrs.aSolar.array[a + 2] !== mode) continue;
    total += ((p[b + 2] - p[a + 2]) * (p[c] - p[a]) - (p[b] - p[a]) * (p[c + 2] - p[a + 2])) * 0.5;
  }
  return total;
}

test('solar classifications require explicit source tags and reject roof or abandoned installations', () => {
  assert.ok(isSolarArea(tagged));
  assert.ok(isSolarArea({ power: 'generator', 'generator:source': 'solar' }));
  assert.ok(isSolarArea({ landuse: 'industrial', solar: 'yes' }));
  assert.ok(!isSolarArea({ power: 'plant', 'plant:source': 'wind' }));
  assert.ok(!isSolarArea({ landuse: 'industrial', name: 'Solar' }));
  assert.ok(!isSolarArea({ ...tagged, location: 'roof' }));
  assert.ok(!isSolarArea({ ...tagged, abandoned: 'yes' }));
});

test('positive solar areas produce south-tilted strips with gaps and preserved polygon holes', () => {
  const tile = fixture();
  tile.areas.push({ id: 700, cls: AREA.INDUSTRIAL_YARD, tags: tagged, z: 70,
    rings: [rect(30, 40, 82, 92), rect(45, 50, 64, 77)] });
  const mesh = solar(buildAreas(tile));
  assert.ok(mesh);
  assert.ok(mesh.indices.length > 6);
  const { positions: p, normals, attrs: { aSolar } } = mesh;
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i], y = -p[i + 2], h = p[i + 1];
    assert.ok(x >= 30 && x <= 82 && y >= 40 && y <= 92);
    assert.ok(!(x > 45 && x < 64 && y > 50 && y < 77));
    const offset = (y - 40) % SOLAR_ROW.landPitch;
    const rowY = offset > SOLAR_ROW.landPitch - 1e-5 ? 0 : offset;
    assert.ok(rowY <= SOLAR_ROW.landWidth + 1e-5);
    assert.ok(Math.abs(h - (70.72 + rowY * Math.tan(SOLAR_TILT))) < 1e-5);
    assert.ok(normals[i + 1] > 0 && normals[i + 2] > 0);
    assert.equal(aSolar.array[i + 2], 0);
  }
  assert.ok(planArea(mesh) / (52 * 52 - 19 * 27) > 0.40);
  assert.ok(planArea(mesh) / (52 * 52 - 19 * 27) < 0.55);
});

test('an untagged lake and an unknown area class create neither panels nor a solid ground overlay', () => {
  const tile = fixture();
  tile.landcover.cls.fill(LC.WATER);
  tile.areas.push({ id: 701, cls: AREA.WATER, z: 70, rings: [rect(4, 4, 240, 240)] });
  const before = groundPaintLayers(tile);
  tile.areas.push({ id: 702, cls: 255, z: 80, rings: [rect(30, 40, 82, 92)] });
  assert.deepEqual(buildAreas(tile), []);
  assert.deepEqual(groundPaintLayers(tile), before);
});

test('solar material uses the panel attributes and box-filters far rows over real substrate', () => {
  class Material {
    constructor(params) { Object.assign(this, params); }
  }
  const material = createSolarMaterial({ THREE: { MeshStandardMaterial: Material } });
  assert.equal(material.name, SOLAR_KEY);
  assert.equal(material.roughness, 0.35);
  assert.ok(material.transparent && material.depthWrite && material.forceSinglePass);
  const shader = { vertexShader: '#include <begin_vertex>', fragmentShader: '#include <color_fragment>' };
  material.onBeforeCompile(shader);
  assert.match(shader.vertexShader, /vSolar = aSolar/);
  assert.match(shader.fragmentShader, /fwidth\(x\)/);
  assert.match(shader.fragmentShader, /diffuseColor\.a \*= mix\(1\.0, rows/);
});

test('v10 Alqueva replaces the coincident pier, keeps lake geometry, and streams a cheap parent', async t => {
  const south = tileAt(0, 0, 108, -319), north = tileAt(0, 0, 108, -318), parent = tileAt(0, 1, 27, -80);
  if (!south || !north || !parent) return t.skip('Alqueva v10 tiles unavailable');
  await Promise.all([prepareSolar(south), prepareSolar(parent)]);
  const lake = buildLakeMeshes(south).find(mesh => mesh.key === 'ocean.lake');
  const lakeHeight = lake.positions[1];
  assert.ok(Math.abs(lakeHeight - 145.7) < 1e-4);
  for (const tile of [south, north]) {
    const plan = solarTilePlan(tile);
    assert.deepEqual([...plan.suppressed].map(area => area.id).sort(), [1059227611, 810053185]);
    const mesh = solar(buildAreas(tile));
    assert.ok(mesh.indices.length > 0 && mesh.indices.length < 6000);
    assert.ok(!groundPaintLayers(tile).some(layer => [...plan.suppressed].some(area => layer.rings?.[0] === area.rings[0])));
    for (let i = 1; i < mesh.positions.length; i += 3) {
      const pontoon = mesh.attrs.aSolar.array[i + 1] === 3;
      assert.ok(mesh.positions[i] - lakeHeight >= (pontoon ? -0.031 : 0.20) && mesh.positions[i] - lakeHeight < 1);
    }
  }
  const near = solar(buildAreas(south)), far = solar(buildAreas(parent));
  assert.ok(far.indices.length < near.indices.length / 4);
  assert.ok(far.attrs.aSolar.array.includes(2));
  assert.ok(near.attrs.aSolar.array.includes(3));
  assert.ok(planArea(near) < 0.57 * 33574);
});

test('v10 footprint sidecar recovers Ourika and leaves the Lisbon, Porto and Funchal control tiles solar-free', t => {
  const cameras = [[0, 37.665, -8.194], [0, 38.7107, -9.1432], [0, 41.1405, -8.6125], [1, 32.6478, -16.9084]];
  const tiles = cameras.map(([zone, lat, lon]) => tileAt(zone, 0, ...tileOf(0, ...project(zone, lon, lat))));
  if (tiles.some(tile => !tile)) return t.skip('v10 Ourika and city controls unavailable');
  assert.ok(!tiles[0].areas.some(area => area.id === -10608606));
  const mesh = solar(buildAreas(tiles[0]));
  assert.ok(mesh.indices.length > 0 && mesh.indices.length / 3 < 5000);
  for (const tile of tiles.slice(1)) assert.equal(solar(buildAreas(tile)), undefined);
});

test('the staged tile payload transfers the park shading data at the streamed terrain grade', async () => {
  const tile = emptyTile(0, 1, 0, 0);
  tile.landcover.cls.fill(LC.GRASS);
  // The hypothetical fine DEM spike is omitted by the worker's High grid.
  tile.terrain.heights.fill(70);
  tile.terrain.heights[129 + 1] = 100;
  tile.areas.push({ id: 703, cls: AREA.INDUSTRIAL_YARD, tags: tagged, z: 70, rings: [rect(8, 8, 44, 44)] });
  const payload = await buildTilePayload({
    zone: 0, level: 1, x: 0, y: 0, key: '0/1/0/0', quality: 'high', baseOnly: true,
  }, tile, { ground: { buildAreas, buildTerrain, buildWater } });
  const mesh = solar(payload.meshes);
  assert.ok(mesh);
  assert.equal(mesh.attrs.aSolar.itemSize, 3);
  assert.ok(transferables(payload).includes(mesh.attrs.aSolar.array.buffer));
  assert.ok(mesh.positions.filter((_, i) => i % 3 === 1).every(height => height > 70 && height < 72));
});
