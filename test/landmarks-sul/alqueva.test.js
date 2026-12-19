import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { BF } from '../../shared/enums.js';
import { l2CellOf, project, tileOf } from '../../shared/geo.js';
import { decodeTile, encodeTile } from '../../shared/tilecodec.js';
import { buildAreas, buildRoads, buildTerrain, buildWater } from '../../client/ground/build.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { adjustLakeTerrain, prepare } from '../../client/ocean/build.js';
import { fallbackTerrain } from '../../client/workers/fallback.js';
import { ALQUEVA, alquevaLocalPoint, alquevaSection, alquevaStations, alquevaZonePoint,
  alquevaWaterIndices, fitAlquevaSurface } from '../../client/landmarks/sul/alqueva-site.js';
import { countTriangles, createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/sul/index.js';
import plugin from '../../client/landmarks/sul/plugin.js';
import { loadDependencies, matchLandmark } from '../../pipeline/bake/inputs.js';
import { HEADLESS_THREE } from '../landmarks/headless-three.js';
import { adapter, partsFor } from '../landmarks/elevations.mjs';
import { alquevaRays, landmarkRayMesh } from './alqueva-rays.mjs';
import { readTile, surfaceHeight } from './w263-cameras.mjs';

const ctx = { THREE: HEADLESS_THREE, settings: { quality: 'high' } };
const cameras = JSON.parse(readFileSync(new URL('./w271-cameras.json', import.meta.url), 'utf8'));

class Attribute {
  constructor(array, itemSize, normalized = false) { Object.assign(this, { array, itemSize, normalized }); }
}

function liveMesh({ key, positions, normals, indices }) {
  const geometry = {
    attributes: { position: new Attribute(positions, 3), normal: new Attribute(normals, 3) },
    index: new Attribute(indices, 1),
    getAttribute(name) { return this.attributes[name]; },
    setAttribute(name, value) { this.attributes[name] = value; },
    setIndex(value) { this.index = value; },
  };
  return { userData: { meshKey: key }, geometry };
}

function arch(root, side) {
  const mesh = root.children.find(child => child.name === side + ' arch');
  assert.ok(mesh, side + ' face missing');
  return mesh.geometry;
}

test('Alqueva retains the surveyed curved crest and a 96 m double-curvature wall at every tier', t => {
  const model = createLandmark(ALQUEVA.id, ctx);
  try {
    assert.deepEqual(model.levels.map(({ distance }) => distance), [0, 195, 570]);
    const stats = [];
    for (const [tier, { object }] of model.levels.entries()) {
      const downstream = arch(object, 'Downstream'), upstream = arch(object, 'Upstream');
      const path = alquevaStations([6, 16, 36][tier], [0]);
      const rows = [9, 5, 3][tier], top = (i) => 3 * ((i + 1) * rows - 1);
      const d = downstream.attributes.position.array, u = upstream.attributes.position.array;
      assert.equal(d.length, 3 * rows * path.length);
      const crest = path.map((station, i) => {
        const k = top(i), x = (u[k] + d[k]) / 2, z = (u[k + 2] + d[k + 2]) / 2;
        const [sx, sz] = alquevaSection(station);
        assert.ok(Math.hypot(sx - x, sz - z) < .001);
        assert.equal(d[k + 1], 154);
        assert.ok(Math.abs(Math.hypot(u[k] - d[k], u[k + 2] - d[k + 2]) - 7) < .001);
        return [x, z];
      });
      const length = crest.slice(1).reduce((sum, [x, z], i) => sum + Math.hypot(x - crest[i][0], z - crest[i][1]), 0);
      assert.ok(Math.abs(length - 458) < .002);
      const midpoint = path.indexOf(0) * rows * 3;
      assert.equal(d[midpoint + 1], 58);
      assert.ok(d[midpoint + 2] > 19);
      const [, z] = crest[path.indexOf(0)];
      const endChord = (crest[0][1] + crest.at(-1)[1]) / 2;
      assert.ok(endChord - z > 70);
      for (const [geometry, sign] of [[downstream, 1], [upstream, -1]]) {
        const vertices = geometry.attributes.position.array, indices = geometry.index.array;
        for (let i = 0; i < indices.length; i += 3) {
          const a = 3 * indices[i], b = 3 * indices[i + 1], c = 3 * indices[i + 2];
          const nz = (vertices[b] - vertices[a]) * (vertices[c + 1] - vertices[a + 1]) -
            (vertices[c] - vertices[a]) * (vertices[b + 1] - vertices[a + 1]);
          assert.ok(nz * sign > 0, 'Reversed or degenerate wall triangle');
        }
      }
      assert.ok(object.children.some(mesh => mesh.name === 'Crest road'));
      for (const mesh of object.children) {
        assert.equal(Boolean(mesh.material.vertexColors), Boolean(mesh.geometry.attributes.color));
        if (mesh.material.name.startsWith('landmarks-sul.dam')) assert.equal(mesh.material.metalness, 0);
      }
      const triangles = countTriangles(object), draws = object.children.length;
      assert.ok(triangles <= 7500 && draws <= 18);
      stats.push({ triangles, draws });
    }
    assert.ok(stats[0].triangles > stats[1].triangles && stats[1].triangles > stats[2].triangles);
    t.diagnostic(stats.map(({ triangles, draws }) => `${triangles} triangles / ${draws} draws`).join(', '));
  } finally { disposeLandmark(model); }
});

test('Alqueva terrain opens a downstream sightline and the streamed asphalt meets the crest on v10', async t => {
  const centre = readTile(0, 109, -319);
  if (!centre) return t.skip('Alqueva tiles-v10 absent');
  const tiles = new Map(), surfaces = new Map(), opts = { detail: 1, quality: 'high' };
  let lowered = 0, ribbons = 0;
  for (const x of [108, 109]) for (const y of [-319, -320]) {
    const tile = readTile(0, x, y);
    assert.ok(tile);
    tiles.set(`${x}/${y}`, tile);
    await prepare(tile);
    const meshes = [...buildTerrain(tile, opts).meshes, ...buildRoads(tile, opts), ...buildAreas(tile, opts),
      ...buildWater(tile, opts)];
    adjustLakeTerrain(tile, meshes);
    surfaces.set(tile, meshes.map(mesh => {
      const { key, positions, indices } = mesh;
      const kind = { 'gnd.terrain': 'terrain', 'gnd.bank': 'bank', 'gnd.asphalt': 'road' }[key];
      const fitted = kind ? fitAlquevaSurface(tile, positions, kind) : positions;
      const masked = key === 'gnd.water' ? alquevaWaterIndices(tile, positions, indices) : indices;
      if (key === 'gnd.terrain') for (let i = 1; i < positions.length; i += 3) {
        if (fitted[i] < positions[i]) lowered++;
      }
      ribbons += (indices.length - masked.length) / 3;
      return { key, positions, indices, fitted, masked };
    }));
  }
  assert.ok(lowered > 100 && ribbons > 0);

  function height(e, n, fitted, keys) {
    const tile = tiles.get(tileOf(0, e, n).join('/'));
    assert.ok(tile);
    return Math.max(...surfaces.get(tile).filter(({ key }) => !keys || keys.includes(key)).map(mesh =>
      surfaceHeight(fitted ? { positions: mesh.fitted, indices: mesh.masked } : mesh,
        e - tile.originX, tile.originY - n)));
  }

  const model = createLandmark(ALQUEVA.id, ctx, 1);
  try {
    const { lon, lat, h } = cameras[0];
    const [e, n] = project(0, lon, lat), [x, z] = alquevaLocalPoint(e, n);
    assert.ok(Math.hypot(x, z) > 390 && Math.hypot(x, z) < 410);
    const axis = alquevaStations(16, [0]);
    const wall = arch(model, 'Downstream').attributes.position.array;
    const bottom = 3 * 5 * axis.indexOf(0), target = 74;
    const ratio = (target - wall[bottom + 1]) / (wall[bottom + 4] - wall[bottom + 1]);
    const [endE, endN] = alquevaZonePoint(wall[bottom] + (wall[bottom + 3] - wall[bottom]) * ratio,
      wall[bottom + 2] + (wall[bottom + 5] - wall[bottom + 2]) * ratio);
    const blocks = [0, 0];
    let largest = -Infinity;
    for (let i = 1; i < 160; i++) {
      const f = i / 160, pe = endE + (e - endE) * f, pn = endN + (n - endN) * f;
      const ray = target + (h - target) * f;
      blocks[0] += Number(height(pe, pn, false) > ray);
      const limit = height(pe, pn, true) - ray;
      blocks[1] += Number(limit > 0);
      largest = Math.max(largest, limit);
    }
    assert.ok(blocks[0] >= 5, 'The fixture must exercise the old earth slope');
    assert.equal(blocks[1], 0, `Face still occluded by ${largest.toFixed(2)} m`);

    const { lon: crestLon, lat: crestLat, h: crestH } = cameras[1];
    const [crestE, crestN] = project(0, crestLon, crestLat);
    const road = height(crestE, crestN, true, ['gnd.asphalt']);
    assert.ok(Math.abs(road - 154.055) < .006);
    assert.ok(crestH - road > 1.6 && crestH - road < 1.8);
    const [airE, airN] = project(0, cameras[2].lon, cameras[2].lat);
    assert.ok(cameras[2].h - height(airE, airN, true) > 250);
    t.diagnostic(`${blocks[0]} → ${blocks[1]} obstructions on the sightline to 74 m ASL; ` +
      `closest margin ${(-largest).toFixed(2)} m; ${lowered} terrain vertices lowered, ${ribbons} ribbon triangles removed`);
  } finally { disposeLandmark(model); }
});

test('Alqueva uses the southern tile hook and restores live geometry at removal', () => {
  const tile = { zone: 0, level: 0, size: 512, originX: 109 * 512, originY: -319 * 512 };
  const [e, n] = alquevaZonePoint(0, 16);
  const x = e - tile.originX, z = tile.originY - n;
  const mesh = liveMesh({ key: 'gnd.terrain',
    positions: new Float32Array([x, 113, z, x, 93, z, x, 112, z + 4, x, 92, z + 4]),
    normals: new Float32Array([1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0]),
    indices: new Uint16Array([0, 1, 2, 1, 3, 2]),
  });
  const { geometry } = mesh;
  const { position: original, normal } = geometry.attributes, index = geometry.index;
  const key = '0/0/109/-319', group = { children: [mesh] };
  plugin.init({ THREE: { BufferAttribute: Attribute } });
  try {
    plugin.onTileAdded(key, group, { ...tile, level: 1 });
    assert.equal(geometry.attributes.position, original);
    plugin.onTileAdded(key, group, tile);
    assert.equal(geometry.attributes.position.array[1], 70);
    assert.equal(geometry.attributes.position.array[4], 50, 'Keep the depth of the terrain skirt');
    assert.equal(geometry.index, index);
    plugin.onTileAdded(key, group, tile);
    assert.equal(geometry.attributes.position.array[1], 70);
    plugin.onTileRemoved(key);
    assert.equal(geometry.attributes.position, original);
    assert.equal(geometry.attributes.normal, normal);
  } finally { plugin.dispose(); }
});

function areaOf(positions, a, b, c) {
  const u = [0, 1, 2].map(i => positions[b * 3 + i] - positions[a * 3 + i]);
  const v = [0, 1, 2].map(i => positions[c * 3 + i] - positions[a * 3 + i]);
  return Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
}

test('Alqueva streams nonzero normals and closed terrain from each verify camera', async t => {
  if (!readTile(0, 109, -319)) return t.skip('Alqueva tiles-v10 absent');
  const before = [], after = [], backdrop = [], edited = new Set();
  let editedTerrain = 0, editedRoad = 0;
  plugin.init({ THREE: { BufferAttribute: Attribute } });
  try {
    for (let x = 107; x <= 110; x++) for (let y = -321; y <= -318; y++) {
      const tile = readTile(0, x, y);
      assert.ok(tile);
      await prepare(tile);
      const terrain = buildTerrain(tile).meshes;
      const water = buildWater(tile);
      adjustLakeTerrain(tile, [...terrain, ...water]);
      const source = [...terrain, ...water, ...buildRoads(tile), ...buildAreas(tile)]
        .filter(({ key }) => ['gnd.terrain', 'gnd.asphalt', 'gnd.water', 'ocean.lake'].includes(key));
      const children = source.map(liveMesh);
      plugin.onTileAdded(`0/0/${x}/${y}`, { children }, tile);
      for (const [i, buffers] of source.entries()) {
        const { key, positions, normals, indices } = buffers;
        const { geometry } = children[i], drawnPositions = geometry.attributes.position.array;
        const drawnNormals = geometry.attributes.normal.array, drawnIndices = geometry.index.array;
        if (drawnPositions !== positions && key !== 'gnd.water') {
          assert.equal(drawnIndices, indices);
          const used = new Set(indices);
          for (const index of used) {
            const p = index * 3;
            if (drawnPositions[p + 1] === positions[p + 1]) continue;
            const length = Math.hypot(drawnNormals[p], drawnNormals[p + 1], drawnNormals[p + 2]);
            if (normals instanceof Int8Array) {
              assert.ok(drawnNormals instanceof Int8Array && Math.abs(length - 127) < 1);
              editedRoad++;
            } else {
              assert.ok(Math.abs(length - 1) < 1e-5);
              editedTerrain++;
            }
          }
          if (key === 'gnd.terrain') for (let j = 0; j < indices.length; j += 3) {
            const a = indices[j], b = indices[j + 1], c = indices[j + 2];
            if (areaOf(positions, a, b, c) > 1e-7) assert.ok(areaOf(drawnPositions, a, b, c) > 1e-7);
          }
          if (key === 'gnd.terrain') edited.add(`${x}/${y}`);
        }
        if (key === 'gnd.asphalt') continue;
        const water = key !== 'gnd.terrain';
        const { originX, originY } = tile;
        const meta = { originX, originY, kind: water ? 2 : 1, doubleSide: water };
        before.push({ ...meta, positions, indices });
        after.push({ ...meta, positions: drawnPositions, indices: drawnIndices });
      }
    }
  } finally { plugin.dispose(); }
  assert.ok(editedRoad > 100 && editedTerrain > 2000);
  t.diagnostic(`${editedRoad} packed road and ${editedTerrain} terrain normals checked on live indexed triangles`);

  // The backdrop supplies terrain past the local fixture. Within each edited
  // L0 tile, only the actual L0 faces count for coverage.
  for (const [level, x0, x1, y0, y1] of [[1, 25, 30, -82, -77], [2, 5, 7, -21, -19]]) {
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      const url = new URL(`../../data/tiles-v10/0/${level}/${x}/${y}.bin.gz`, import.meta.url);
      if (!existsSync(url)) continue;
      const tile = decodeTile(gunzipSync(readFileSync(url)));
      backdrop.push({ ...fallbackTerrain(tile), originX: tile.originX, originY: tile.originY, kind: 1 });
    }
  }
  assert.ok(backdrop.length > 0);
  const withinEdit = (e, n) => edited.has(tileOf(0, e, n).join('/'));
  for (const [index, camera] of cameras.entries()) {
    const [e, n] = project(0, camera.lon, camera.lat);
    const [x, z] = alquevaLocalPoint(e, n);
    const distance = Math.hypot(x, camera.h, z);
    const root = createLandmark(ALQUEVA.id, { ...ctx, THREE: adapter }, distance < 195 ? 0 : distance < 570 ? 1 : 2);
    try {
      const solid = partsFor(root).filter(part => part.triangles).map(landmarkRayMesh);
      const baseline = alquevaRays(camera, before);
      const local = alquevaRays(camera, [...after, ...solid]);
      const background = alquevaRays(camera, backdrop, { discard: withinEdit });
      let holes = 0, escaped = 0, dam = 0, sky = 0;
      for (let i = 0; i < local.hits.length; i++) {
        if (local.hits[i] === 3) dam++;
        if (local.hits[i]) continue;
        if (baseline.hits[i]) holes++;
        if (background.hits[i]) continue;
        if (local.belowHorizon(i)) escaped++;
        else sky++;
      }
      assert.equal(holes, 0, camera.name + ' lost local surface coverage');
      assert.equal(escaped, 0, camera.name + ' let a ray escape beneath the horizon');
      assert.ok(dam > 100, camera.name + ' missed the dam');
      if (index === cameras.length - 1) {
        const voided = alquevaRays(camera, after.filter(mesh => mesh.originX !== 109 * 512 || mesh.originY !== -319 * 512));
        assert.ok(baseline.hits.some((kind, i) => kind && !voided.hits[i]), 'Negative control missed the missing tile');
      }
      t.diagnostic(`${camera.name}: ${local.hits.length} rays, ${dam} dam hits, ${sky} sky, ${holes} local holes, ${escaped} below horizon`);
    } finally { disposeLandmark(root); }
  }
});

test('the legacy Alqueva eye camera looks downstream from the toe, away from the arch', () => {
  const shot = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/infra-w35.json', import.meta.url), 'utf8'))
    .find(({ name }) => name === 'barragem-alqueva-eye');
  const [e, n] = project(0, shot.lon, shot.lat), [x, z] = alquevaLocalPoint(e, n);
  const [crestE, crestN] = alquevaZonePoint(0, 0);
  const forward = -Math.sin(shot.yaw) * (crestE - e) + Math.cos(shot.yaw) * (crestN - n);
  assert.ok(x > -75 && x < -55 && z > 60 && z < 70);
  assert.ok(forward < 0, 'Dam unexpectedly in front of the tour camera');
});

test('Alqueva claims only the mapped powerhouse and records the crest way for the regional bake', async t => {
  const tile = readTile(0, 108, -319);
  if (!tile) return t.skip('Alqueva powerhouse tile-v10 absent');
  const record = LANDMARKS.find(({ id }) => id === ALQUEVA.id);
  assert.deepEqual(record.osmIds, [ALQUEVA.plant]);
  assert.deepEqual(record.lineIds, [ALQUEVA.line]);
  assert.equal(record.heightRef, 'sea');
  const { landmarkIndex } = await loadDependencies({ terrain: 'none' });
  assert.equal(landmarkIndex.lines.get(`0/${ALQUEVA.line}`), record.id);
  const building = tile.buildings.find(b => b.id === ALQUEVA.plant);
  const next = tile.buildings.find(b => b.id === 1422287092);
  assert.ok(building && next);
  assert.deepEqual(l2CellOf(tile.originX, tile.originY), [6, -20]);
  assert.equal(matchLandmark(landmarkIndex, 0, { id: building.id }), record.id);
  assert.equal(matchLandmark(landmarkIndex, 0, { id: next.id, centroid: [0, 0], tags: {} }), '');
  const options = { detail: 0, infillPlan: [] };
  const input = { ...tile, buildings: [building] };
  const claimed = decodeTile(encodeTile({ ...input,
    buildings: [{ ...building, landmark: record.id, flags: building.flags | BF.LANDMARK }],
  }));
  for (const fixture of [input, claimed]) {
    const original = { ...fixture,
      buildings: fixture.buildings.map(row => ({ ...row, flags: row.flags & ~BF.LANDMARK, landmark: '' })),
    };
    assert.ok(buildBuildings(original, options).length > 0);
  }
  assert.deepEqual(buildBuildings(claimed, options), []);
});
