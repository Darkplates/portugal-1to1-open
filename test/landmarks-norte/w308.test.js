import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { project, tileOf, unproject } from '../../shared/geo.js';
import { buildTerrain, terrainFacetSampler } from '../../client/ground/terrain.js';
import { build as buildLandscape, MODEL, STRIDE } from '../../client/landscape/build.js';
import {
  applyRemediosClearance, createLandmark, disposeLandmark, LANDMARKS,
} from '../../client/landmarks/norte/index.js';
import {
  REMEDIOS_ID, remediosAxis, remediosClearsTree, remediosLocal,
  remediosSections, remediosStations, remediosStepCounts, remediosViewDistance, remediosWorld,
} from '../../client/landmarks/norte/sets.js';
import { PLACEMENTS } from '../../client/landmarks/norte/placements.js';
import { tileReader } from '../../client/landmarks/norte/w236-survey.mjs';
import { buildProps } from '../../client/props/build.js';
import { TREE_MODELS } from '../../client/props/catalog.js';
import { adapter as THREE, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { rasterDamView } from './w274-rays.mjs';
import { surfaceHeight } from './w274-scene.mjs';

const high = { THREE, settings: { quality: 'high' } };
const haveTiles = existsSync('data/tiles-v10/manifest.json');
const read = tileReader();
const placement = PLACEMENTS[REMEDIOS_ID];
const modelIds = new Set(Object.values(TREE_MODELS));
const forestIds = new Set([MODEL.TALL_TREE, MODEL.PINE, MODEL.EUCALYPTUS, MODEL.CRYPTOMERIA,
  MODEL.TREE_FERN, MODEL.CANOPY, MODEL.CANOPY_DETAIL, MODEL.OAK, MODEL.CYPRESS, MODEL.CHESTNUT_NEAR]);
class Attribute {
  constructor(array, itemSize, normalized = false) { Object.assign(this, { array, itemSize, normalized }); }
}
const tileThree = { BufferAttribute: Attribute, InstancedBufferAttribute: Attribute };
const round = n => Number(n.toFixed(3));

function terrainAt(e, n) {
  const tile = read.tile(e, n);
  return terrainFacetSampler(tile)(e - tile.originX, n - tile.originY, [0, 0]);
}

function terrainMesh(tile) {
  const { positions, indices, normals } = buildTerrain(tile).meshes[0];
  const attributes = { position: new Attribute(positions, 3), normal: new Attribute(normals, 3) };
  return { userData: { meshKey: 'gnd.terrain' },
    geometry: {
      index: { array: indices },
      getAttribute: name => attributes[name],
      setAttribute: (name, value) => { attributes[name] = value; },
    } };
}

test('Remédios emits each riser at its LOD and stays within the regional triangle budget', t => {
  const origin = project(0, placement.lon, placement.lat);
  const groundZ = 561;
  for (const [tier, expected] of [686, 343, 171].entries()) {
    const root = createLandmark(REMEDIOS_ID, { ...high, e: origin[0], n: origin[1], groundZ }, tier);
    try {
      const { triangles, draws } = meshStats(root);
      assert.ok(triangles <= [26_000, 18_000, 10_000][tier], String(triangles));
      assert.ok(draws <= 12, String(draws));
      const positions = root.children.find(mesh => !mesh.isInstancedMesh &&
        mesh.material.name.endsWith('.granite')).geometry.attributes.position.array;
      const risers = new Set();
      let firstRiserFloor;
      for (let i = 0; i < positions.length; i += 9) {
        const [ax, ay, az, bx, by, bz, cx, cy, cz] = positions.subarray(i, i + 9);
        if (az === bz && bz === cz && ay === by && cy > ay && bx - ax > 4 && bx === cx) {
          risers.add(az);
          firstRiserFloor ??= ay;
        }
      }
      assert.equal(risers.size, expected);
      assert.equal(remediosStepCounts(2, tier).reduce((a, b) => a + b, 0), expected);
      const renderedFloor = firstRiserFloor + root.children[0].position.y + groundZ;
      assert.ok(Math.abs(renderedFloor - remediosStations[0].h) < .00001);
      t.diagnostic(`tier ${tier}: ${expected} risers, ${triangles} triangles, ${draws} draws`);
    } finally { disposeLandmark(root); }
  }
  const [e, n] = remediosWorld(remediosAxis(237), 237);
  const mounted = createLandmark(REMEDIOS_ID, { ...high, e: origin[0], n: origin[1], groundZ,
    origin: { e, n }, camera: { position: { x: 0, y: 506.08, z: 0 } } });
  try {
    assert.ok(mounted.levels[0].object.visible);
    assert.equal(mounted.levels[0].object.children.length, 1);
    assert.equal(mounted.levels[1].object.children.length, 0);
    assert.equal(mounted.levels[2].object.children.length, 0);
  } finally { disposeLandmark(mounted); }
});

test('all Remédios elevations fit the decoded v10 terrain and the clearance seats the corridor', {
  skip: !haveTiles && 'v10 tiles are unavailable',
}, t => {
  const tested = new Map();
  const samples = [];
  let worstStationError = 0, maxCut = 0, maxBurial = 0, minClearance = Infinity, probes = 0;
  for (const station of remediosStations) {
    const [e, n] = remediosWorld(station.x, station.z);
    const ground = terrainAt(e, n);
    worstStationError = Math.max(worstStationError, Math.abs(station.h - ground));
    if (station.ornament) samples.push([station.z, round(ground), station.h]);
  }
  assert.ok(worstStationError < .30, String(worstStationError));
  const counts = remediosStepCounts(2);
  for (const [i, section] of remediosSections.entries()) {
    const { from, to, low, high, halfA, halfB } = section;
    for (let z = from - .25; z > to; z -= 1) {
      const along = (from - z) / (from - to);
      const count = counts[i];
      const tread = low + (high - low) * (count ? Math.ceil(along * count) / count : along);
      const half = halfA + (halfB - halfA) * along;
      for (const ratio of [-.85, 0, .85]) {
        const [e, n] = remediosWorld(remediosAxis(z) + ratio * half, z);
        const tile = read.tile(e, n);
        if (!tested.has(tile)) {
          const mesh = terrainMesh(tile), releases = [];
          const before = mesh.geometry.getAttribute('position').array;
          applyRemediosClearance(tileThree, { children: [mesh] }, tile, releases);
          const after = mesh.geometry.getAttribute('position').array;
          for (let j = 1; j < before.length; j += 3) maxCut = Math.max(maxCut, before[j] - after[j]);
          tested.set(tile, { positions: after, indices: mesh.geometry.index.array });
          for (const release of releases) release();
          assert.equal(mesh.geometry.getAttribute('position').array, before);
        }
        const height = surfaceHeight(tested.get(tile), e - tile.originX, tile.originY - n);
        assert.ok(Number.isFinite(height));
        probes++;
        if (z < 261 && z > -225) minClearance = Math.min(minClearance, tread - height);
        maxBurial = Math.max(maxBurial, height - tread);
      }
    }
  }
  t.diagnostic(JSON.stringify({ samples, probes, worstStationError, maxCut, maxBurial, minClearance }));
  assert.ok(maxBurial < .50, String(maxBurial));
  assert.ok(minClearance > -.12, String(minClearance));
});

test('the existing tile hook clears the actual Props tree instances and restores their batches on release', {
  skip: !haveTiles && 'v10 tiles are unavailable',
}, t => {
  const tiles = new Set(remediosStations.map(({ x, z }) => read.tile(...remediosWorld(x, z))));
  let removed = 0, avenue = 0, landscape = 0;
  for (const tile of tiles) {
    const { instances } = buildProps(tile);
    const trees = instances.filter(batch => modelIds.has(batch.model)).map(({ model, matrices }) => ({
      userData: { meshKey: 'prop.' + model },
      count: matrices.length / 16, isInstancedMesh: true, instanceMatrix: new Attribute(matrices, 16), dispose() {},
    }));
    const before = trees.map(mesh => [mesh.count, mesh.instanceMatrix]);
    const releases = [];
    applyRemediosClearance(tileThree, { children: trees }, tile, releases);
    for (const [i, tree] of trees.entries()) {
      removed += before[i][0] - tree.count;
      avenue += tree.count;
      const { array } = tree.instanceMatrix;
      for (let j = 0; j < tree.count * 16; j += 16) {
        assert.ok(!remediosClearsTree(0, tile.originX + array[j + 12], tile.originY - array[j + 14], 2.5));
      }
    }
    for (const release of releases) release();
    assert.deepEqual(trees.map(mesh => [mesh.count, mesh.instanceMatrix]), before);
    for (const { model, values } of buildLandscape(tile).data?.groups ?? []) {
      if (!forestIds.has(model)) continue;
      for (let i = 0; i < values.length; i += STRIDE) {
        if (remediosClearsTree(0, tile.originX + values[i], tile.originY - values[i + 2], 2.5)) landscape++;
      }
    }
  }
  const exterior = remediosWorld(remediosAxis(-40) + 24, -40);
  assert.ok(!remediosClearsTree(0, ...exterior, 2.5));
  assert.ok(!remediosClearsTree(1, ...remediosWorld(remediosAxis(0), 0), 2.5));
  assert.ok(removed > 0 && avenue > removed, JSON.stringify({ removed, avenue }));
  assert.equal(landscape, 0, 'Landscape candidates would need the same clearance');
  t.diagnostic(JSON.stringify({ removed, retained: avenue, landscapeCandidatesInside: landscape }));
});

test('the staircase remains in view at the aerials and at eye height on its approach', {
  skip: !haveTiles && 'v10 tiles are unavailable',
}, t => {
  const { cameras } = JSON.parse(readFileSync('tools/qa/cameras/tour-w47.json', 'utf8'));
  const heights = new Map([
    ['lamego-stairs-air', 626], ['remedios-stairs-air', 552], ['remedios-side-w', 707], ['remedios-side-e', 628],
  ]);
  const [lon, lat] = unproject(0, ...remediosWorld(-3.18, 237));
  const views = cameras.filter(camera => heights.has(camera.name))
    .map(camera => ({ ...camera, h: heights.get(camera.name) }));
  views.push({ name: 'remedios-stairs-eye-aligned', lon, lat, h: 506.08, yaw: 2.2, pitch: .13 });
  const [anchorE, anchorN] = project(0, placement.lon, placement.lat);
  for (const [name, x] of [['west', 430], ['east', -430]]) {
    const [e, n] = remediosWorld(x, 30);
    const [lon, lat] = unproject(0, e, n);
    const h = terrainAt(e, n) + 120;
    const yaw = Math.atan2(e - anchorE, anchorN - n);
    const pitch = Math.atan2(564 - h, Math.hypot(anchorE - e, anchorN - n));
    views.push({ name: 'remedios-flank-' + name, lon, lat, h, yaw, pitch });
  }
  const [minX, minY] = tileOf(0, ...remediosWorld(0, -231.35));
  const [maxX, maxY] = tileOf(0, ...remediosWorld(0, 267.3));
  const groundMeshes = new Map();
  const tiers = [];
  for (let tier = 0; tier < 3; tier++) {
    const root = createLandmark(REMEDIOS_ID, high, tier);
    try {
      const positions = [];
      for (const { triangles } of partsFor(root)) for (const triangle of triangles ?? []) {
        for (const [x, y, z] of triangle) {
          const [e, n] = remediosWorld(x, z);
          positions.push(e - anchorE, placement.groundM + y, anchorN - n);
        }
      }
      tiers.push({ positions, originX: anchorE, originY: anchorN, kind: 2 });
    } finally { disposeLandmark(root); }
  }
  for (const camera of views) {
    const [e, n] = project(0, camera.lon, camera.lat);
    const [tx, ty] = tileOf(0, e, n), terrain = [];
    for (let x = Math.min(minX, tx); x <= Math.max(maxX, tx); x++) {
      for (let y = Math.min(minY, ty); y <= Math.max(maxY, ty); y++) {
        const key = x + '/' + y;
        if (!groundMeshes.has(key)) {
          const tile = read.tile(x * 512, y * 512);
          const mesh = terrainMesh(tile);
          applyRemediosClearance(tileThree, { children: [mesh] }, tile, []);
          groundMeshes.set(key, { positions: mesh.geometry.getAttribute('position').array,
            indices: mesh.geometry.index.array, originX: tile.originX, originY: tile.originY, kind: 1 });
        }
        terrain.push(groundMeshes.get(key));
      }
    }
    const range = remediosViewDistance(placement.groundM)(e - anchorE, camera.h - placement.groundM, anchorN - n);
    const tier = range < 175 ? 0 : range < 440 ? 1 : 2;
    const { hits } = rasterDamView(camera, [...terrain, tiers[tier]], 320, 180);
    const visiblePixels = hits.reduce((count, kind) => count + (kind === 2), 0);
    t.diagnostic(JSON.stringify({ name: camera.name, lat: camera.lat, lon: camera.lon,
      h: camera.h, yaw: camera.yaw, pitch: camera.pitch, visiblePixels, tier }));
    // The W47 west view looks across the back of the hill. Keep it as an
    // occlusion control and use the two flank views for the full ascent.
    if (!camera.name.startsWith('remedios-side-')) assert.ok(visiblePixels >= 75, camera.name);
  }
});

test('the v10 retaining and sports-centre buildings stay outside the stair footprint', {
  skip: !haveTiles && 'v10 tiles are unavailable',
}, t => {
  const records = new Map();
  for (const station of remediosStations) {
    const tile = read.tile(...remediosWorld(station.x, station.z));
    for (const building of tile.buildings) records.set(building.id, { building, tile });
  }
  for (const id of [895250826, 1030461700, 980867048, 980867049]) {
    const { building, tile } = records.get(id);
    const ring = building.ring;
    let minOffset = Infinity, maxOffset = -Infinity;
    for (let i = 0; i < ring.length; i += 2) {
      const [x, z] = remediosLocal(tile.originX + ring[i], tile.originY + ring[i + 1]);
      minOffset = Math.min(minOffset, x - remediosAxis(z));
      maxOffset = Math.max(maxOffset, x - remediosAxis(z));
      assert.ok(!remediosClearsTree(0, tile.originX + ring[i], tile.originY + ring[i + 1], -1.2));
    }
    t.diagnostic(id + ': cross-axis range ' + round(minOffset) + ' to ' + round(maxOffset) + ' m');
  }
});

test('the twin-towered sanctuary keeps its mesh and surveyed placement', () => {
  const record = LANDMARKS.find(record => record.id === 'santuario-dos-remedios');
  const church = createLandmark(record.id, high);
  try {
    assert.deepEqual([record.lat, record.lon, record.rotationDeg, record.buildingIds],
      [41.0916678, -7.8166449, -125.78, [894651857]]);
    const hash = createHash('sha256').update(JSON.stringify(partsFor(church).map(part => part.points))).digest('hex');
    assert.equal(hash, '0c8e68cbd68da5c2696c312c58dd8a171015f461f276c79c158506349afbdffd');
  } finally { disposeLandmark(church); }
});
