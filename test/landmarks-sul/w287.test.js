import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { buildBuildings } from '../../client/buildings/build.js';
import { buildRoads } from '../../client/ground/roads.js';
import { buildTerrain } from '../../client/ground/terrain.js';
import { Player } from '../../client/engine/player.js';
import { prepareCliffMount } from '../../client/landscape/cliff-job.js';
import { coastalShards } from '../../client/landscape/coastal-survey.js';
import { buildingInput } from '../../client/engine/building-input.js';
import { collectSurveyControls } from '../../client/landmarks/audit/survey-controls.mjs';
import { bearingDifference, longAxis } from '../../client/landmarks/audit/geometry.mjs';
import { createLandmark as nationalModel } from '../../client/landmarks/models.js';
import { LANDMARKS as national } from '../../client/landmarks/registry.js';
import { createLandmark, LANDMARKS, disposeLandmark } from '../../client/landmarks/sul/index.js';
import southern from '../../client/landmarks/sul/plugin.js';
import { vilaFormosaDeck, vilaFormosaId, vilaFormosaRoadIndices } from '../../client/landmarks/sul/w287-bridge.js';
import { plans } from '../../client/landmarks/sul/w287-plans.js';
import { entries as w234 } from '../../client/landmarks/sul/w234-plans.js';
import { rochaId, rochaPlateau, rochaRock } from '../../client/landmarks/sul/w287-rocha.js';
import { collectSurvey, surveySites } from '../../client/landmarks/sul/w287-survey.mjs';
import { loadDependencies, matchLandmark } from '../../pipeline/bake/inputs.js';
import { l2CellOf, project, tileOf } from '../../shared/geo.js';
import { BF } from '../../shared/enums.js';
import { adapter, bounds3, partsFor } from '../landmarks/elevations.mjs';
import { frame, readTile, surfaceHeight, tiles } from './w263-cameras.mjs';
import { localSurface, measureSightline, measureViews, models } from './w287-evidence.mjs';

const features = new URL('../../data/features-v4/', import.meta.url);
const realTiles = existsSync(new URL('manifest.json', tiles));
const ids = Object.keys(plans);

test('W287 independent survey controls put each primary model on the mapped centroid and axis', async t => {
  if (!realTiles || !existsSync(features)) return t.skip('features-v4 or tiles-v10 absent');
  const dir = fileURLToPath(features);
  assert.deepEqual(await collectSurvey(dir), plans);
  for (const { control: [id, zone, east, north], osmAxis } of await collectSurveyControls(surveySites, dir)) {
    const plan = plans[id], ring = Object.values(plan.parts)[0].rings[0];
    const entry = LANDMARKS.find(row => row.id === id);
    const position = project(zone, entry.lon, entry.lat);
    const moved = ring.map(([x, z]) => frame(id, x, z));
    const error = Math.hypot(position[0] - east, position[1] - north);
    const axisError = Math.abs(bearingDifference(osmAxis.bearing, longAxis(moved).bearing));
    assert.ok(error < 3 && axisError < 2, id);
    t.diagnostic(`${id} ${error.toFixed(4)} m, ${axisError.toFixed(4)}°: ${JSON.stringify([id, zone, east, north])}`);
  }
});

test('W287 seven decoded claims match the bake and suppress L0 replacements', async t => {
  if (!realTiles) return t.skip('tiles-v10 absent');
  const { landmarkIndex } = await loadDependencies({ terrain: 'none' });
  const opts = { detail: 0, infillPlan: [] };
  const cells = new Set();
  for (const [id, plan] of Object.entries(plans)) {
    const [e, n] = frame(id);
    const tile = readTile(0, ...tileOf(0, e, n));
    for (const osmId of plan.osmIds) {
      const source = tile.buildings.find(b => b.id === osmId);
      assert.ok(source, `${id} missing building ${osmId}`);
      assert.equal(matchLandmark(landmarkIndex, 0, { id: osmId, centroid: [e, n], tags: { name: source.name } }), id);
      const b = { ...source, landmark: id, flags: source.flags | BF.LANDMARK };
      const draw = (landmarkIds, level) =>
        buildBuildings(buildingInput({ ...tile, level, buildings: [b] }, opts, { landmarkIds }).ruralTile, opts);
      assert.equal(draw([id], 0).length, 0);
      assert.ok(draw([], 0).length && draw([id], 1).length);
      cells.add(l2CellOf(e, n).join('/'));
    }
  }
  assert.deepEqual([...cells].sort(), ['-3/-35', '2/-15', '5/-5']);
});

function depths(parts, x, y, min, max) {
  const hits = [];
  for (const { triangles } of parts) {
    for (const [[a, b, c], [d, e, f], [g, h, i]] of triangles ?? []) {
      const denominator = (d - a) * (h - b) - (e - b) * (g - a);
      if (Math.abs(denominator) < 1e-8) continue;
      const u = ((x - a) * (h - b) - (y - b) * (g - a)) / denominator;
      const v = ((d - a) * (y - b) - (e - b) * (x - a)) / denominator;
      const z = c + u * (f - c) + v * (i - c);
      if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6 && z >= min && z <= max) hits.push(z);
    }
  }
  return hits;
}

test('W287 all tiers retain the porch, spire, portal, crenels and eleven through-openings', t => {
  const counts = ids.map(() => []);
  for (const tier of [0, 1, 2]) {
    const results = ids.map((_, i) => models(i, tier));
    const [rocha, evora, flor, bridge] = results.map(({ parts }) => parts);
    for (const [i, { parts, stats }] of results.entries()) {
      assert.ok(stats.triangles < 9500 && stats.draws <= (i === 1 ? 15 : 14), ids[i]);
      assert.ok(parts.every(part => part.points.every(point => point.every(Number.isFinite))), ids[i]);
      counts[i].push(stats.triangles);
      t.diagnostic(`${ids[i]} tier ${tier}: ${stats.triangles} triangles / ${stats.draws} draws`);
    }
    for (const x of [-3.1, -.2, 2.6]) assert.deepEqual(depths(rocha, x, rochaPlateau + 1.43, -9.3, -7.65), []);
    assert.ok(depths(rocha, -.2, rochaPlateau + 2.90, -9.3, -7.65).length);
    const hex = new Set(rocha.flatMap(p => p.points.filter(([x, y, z]) => Math.hypot(x - 2.36, z - 7.30) < .41 &&
      Math.abs(y - (rochaPlateau + 5.32)) < .002).map(([x, , z]) => Math.atan2(x - 2.36, z - 7.3).toFixed(3))));
    assert.ok(hex.size >= 6, 'The six-sided spire shaft survives');
    assert.deepEqual(depths(evora, .25, 2.7, 17.4, 20.2), [], 'Entrance arch is open');
    assert.ok(depths(evora, 3, 2.7, 19.0, 20.2).length, 'The low entrance arch is bounded by the front wall');
    assert.ok(depths(evora, .25, 2.7, 16.5, 17.4).length, 'Portal is recessed inside the porch');
    assert.ok(evora.some(p => p.points.some(([x, y, z]) => x < -85 && z < 9 && y >= 15.22)), 'Cinco Quinas merlons');
    assert.ok(flor.some(p => p.points.some(([x, y, z]) => Math.abs(x) < 12 && z > 12 && y > 24.5)), 'Church merlons');
    const { archCentres, level } = vilaFormosaDeck;
    for (const x of archCentres) {
      assert.deepEqual(depths(bridge, x, 137.5, -4, 4), [], `Main arch at ${x}`);
      for (const shoulder of [-4.03, 4.03]) {
        assert.deepEqual(depths(bridge, x + shoulder, 135.2, -4, 4), [], 'Main arch springing');
      }
      assert.ok(depths(bridge, x, 139.66, -4, 4).length, 'Masonry over opening');
      assert.ok(Math.abs(localSurface(bridge, x, 0) - level) < .002, 'Level road surface');
    }
    for (const [i, x] of archCentres.slice(1).entries()) {
      assert.deepEqual(depths(bridge, (x + archCentres[i]) / 2, 137.6, -4, 4), [], 'Flood opening');
    }
  }
  for (const [near, mid, far] of counts) assert.ok(near > mid && mid > far);
  const root = createLandmark(vilaFormosaId, { THREE: adapter });
  assert.equal(root.levels.length, 3);
  assert.equal(root.children.length, 4);
  assert.ok(root.children[3].children.length, 'Deck and cutwaters are shared by all three tiers');
  disposeLandmark(root);
});

// Separate each triangle from the rectangular plan envelope on a rectangle
// axis or on the perpendicular to one of the triangle's own edges.
function intersectsEnvelope(triangle, { minX, maxX, minY, maxY }) {
  const rectangle = [[minX, minY], [minX, maxY], [maxX, maxY], [maxX, minY]];
  const axes = [[1, 0], [0, 1], ...triangle.map(([x, y], i) => {
    const [u, v] = triangle[(i + 1) % 3];
    return [v - y, x - u];
  })];
  return axes.every(([x, y]) => {
    const project = ([a, b]) => a * x + b * y;
    const a = triangle.map(project), b = rectangle.map(project);
    return Math.max(...a) >= Math.min(...b) && Math.max(...b) >= Math.min(...a);
  });
}

test('W287 Évora geometry clears the built Templo Romano envelope and public square', () => {
  const record = national.find(row => row.id === 'templo-romano-de-evora');
  const root = nationalModel(record.id, { THREE: adapter });
  const envelope = bounds3(partsFor(root));
  disposeLandmark(root);
  const [e, n] = project(0, record.lon, record.lat);
  const a = record.rotationDeg * Math.PI / 180;
  for (const tier of [0, 1, 2]) {
    for (const part of models(1, tier).parts) for (const triangle of part.triangles ?? []) {
      const transformed = triangle.map(([x, , z]) => {
        const [u, v] = frame(ids[1], x, z);
        return [(u - e) * Math.cos(a) + (n - v) * Math.sin(a),
          (n - v) * Math.cos(a) - (u - e) * Math.sin(a)];
      });
      assert.ok(!intersectsEnvelope(transformed, envelope), 'Temple envelope');
      assert.ok(!intersectsEnvelope(triangle.map(([x, , z]) => [x, z]),
        { minX: -22, maxX: 2, minY: 23, maxY: 40 }), 'Public square approach');
    }
  }
  assert.ok(!plans[ids[1]].osmIds.includes(92158127));
});

test('W287 the Rocha rock seats on the coastal tile and leaves the existing coastal models outside its envelope', t => {
  if (!realTiles) return t.skip('tiles-v10 absent');
  const [e, n] = frame(ids[0]);
  const tile = readTile(0, ...tileOf(0, e, n));
  const mesh = buildTerrain(tile, { quality: 'high' }).meshes.find(mesh => mesh.key === 'gnd.terrain');
  const { patches: [patch] } = prepareCliffMount({ tile, terrain: [mesh], overlays: [], quality: 'high' }, coastalShards(tile));
  assert.ok(patch);
  const { parts } = models(0);
  const surfaces = (x, z) => {
    const [e, n] = frame(ids[0], x, z);
    return [surfaceHeight(patch.ground, e - tile.originX, tile.originY - n), localSurface(parts, x, z)];
  };
  for (const z of [-40, -30, -22, -15, 15, 24, 35, 40]) {
    const [terrain, rock] = surfaces(z >= 35 ? -6 : -1, z);
    assert.ok(terrain < 2 && rock > 21, `Exposed crest at ${z} m`);
  }
  const [terrain, rock] = surfaces(-24, -88);
  assert.ok(terrain < 27 && rock > 23 && rock < 27, 'Neck joins the upstream plateau');
  for (const other of w234) {
    const [oe, on] = project(0, other.lon, other.lat);
    assert.ok(Math.hypot(e - oe, n - on) > other.radius + 100, other.id);
  }
});

test('W287 Rocha has small rock panels and a seated chapel in each tier', t => {
  const { parts } = plans[rochaId];
  for (const tier of [0, 1, 2]) {
    const { positions, indices, ground } = rochaRock(parts, tier);
    const point = k => positions.slice(3 * k, 3 * k + 3);
    let largest = 0;
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = indices.slice(i, i + 3).map(point);
      const [x, y, z] = b.map((v, k) => v - a[k]);
      const [p, q, r] = c.map((v, k) => v - a[k]);
      const area = Math.hypot(y * r - z * q, z * p - x * r, x * q - y * p) / 2;
      assert.ok(area > 0);
      largest = Math.max(largest, area);
    }
    // Both triangles of every original quad are bounded by the largest face.
    assert.ok(largest * 2 < 100);
    for (const [x, z] of parts.chapel.rings[0]) assert.ok(ground(x, z) > rochaPlateau - .95, `Footing ${x}/${z}`);
    t.diagnostic(`tier ${tier}: quad area ≤ ${(largest * 2).toFixed(2)} m²`);
  }
});

test('W287 the streamed Rocha crest supports walking and releases the ground on eviction', () => {
  const root = createLandmark(rochaId, { THREE: adapter });
  const [x, y] = tileOf(0, ...frame(rochaId));
  const payload = { zone: 0, level: 0, x, y };
  const terrain = { h: 1.1, water: false };
  const base = () => terrain;
  const world = { zone: 0, ground: base, collideCircle: (e, n) => ({ e, n, hit: false }) };
  const player = new Player();
  const [e, n] = frame(rochaId, 0, -22);
  const { rochaGround: sample } = root.levels[0].object.userData;
  Object.assign(player, { e, n, h: sample(0, -22), spawning: false });
  player.yaw = Math.atan2(e - frame(rochaId, 2, -22)[0], frame(rochaId, 2, -22)[1] - n);
  player.keys.add('KeyW');
  southern.init({ THREE: adapter, world, player });
  try {
    southern.onTileAdded('test', { children: [root] }, payload);
    const next = frame(rochaId, 1.4, -22);
    player.update(1, world);
    assert.ok(Math.hypot(player.e - next[0], player.n - next[1]) < 1e-6);
    assert.ok(Math.abs(player.h - sample(1.4, -22)) < 1e-6);
    assert.equal(world.ground(...frame(rochaId, 20, -22)).water, true, 'Unsupported cliff edge');
    player.h = terrain.h;
    assert.equal(world.ground(e, n), terrain, 'The low shoreline stays walkable');
    player.h = sample(0, -22);
    southern.onTileRemoved('test');
    assert.equal(world.ground(e, n), terrain);
  } finally {
    southern.dispose();
    disposeLandmark(root);
  }
  assert.equal(world.ground, base);
});

test('W287 Vila Formosa masks the decoded legacy deck and restores indices on eviction', t => {
  if (!realTiles) return t.skip('tiles-v10 absent');
  const tile = readTile(0, ...tileOf(0, ...frame(vilaFormosaId)));
  const [way] = plans[vilaFormosaId].lineIds;
  const bridge = tile.roads.find(road => road.id === way);
  assert.ok(bridge);
  const build = roadList => buildRoads({ ...tile, roads: roadList });
  const legacy = build([bridge]);
  assert.ok(legacy.length);
  for (const mesh of legacy) assert.equal(vilaFormosaRoadIndices(tile, mesh.key, mesh.positions, mesh.indices).length, 0);
  const control = build(tile.roads.filter(road => road.id !== way));
  for (const mesh of control) assert.equal(vilaFormosaRoadIndices(tile, mesh.key, mesh.positions, mesh.indices), mesh.indices);
  class Attribute {
    constructor(array, itemSize) { Object.assign(this, { array, itemSize }); }
  }
  const meshes = legacy.map(mesh => ({
    userData: { meshKey: mesh.key },
    geometry: {
      index: new Attribute(mesh.indices, 1),
      getAttribute: name => name === 'position' ? new Attribute(mesh.positions, 3) : undefined,
      setIndex(value) { this.index = value; },
    },
  }));
  const group = { children: [{ userData: { landmark: vilaFormosaId } }, ...meshes] };
  southern.init({ THREE: { BufferAttribute: Attribute } });
  try {
    southern.onTileAdded('test', group, tile);
    assert.ok(group.children.slice(1).every(o => o.geometry.index.array.length === 0));
    southern.onTileRemoved('test');
    assert.ok(group.children.slice(1).every((o, i) => o.geometry.index.array === legacy[i].indices));
  } finally { southern.dispose(); }
});

test('W287 camera points are above decoded ground and clear the site geometry and mapped crowns', t => {
  if (!realTiles) return t.skip('tiles-v10 absent');
  const views = measureViews();
  for (const { shot, h, baked, groundM, lift, enclosing, treeDistance } of views) {
    assert.ok(h - groundM >= lift - 1e-7 && enclosing === 0 && treeDistance > 5, shot.name);
    assert.ok(h >= baked + 1.7 && Math.abs(shot.pitch) < 1.1, shot.name);
  }
  const rocha = views.find(({ shot }) => shot.name === 'rocha-porch-eye');
  assert.ok(rocha.baked < 1 && Math.abs(rocha.model - rochaPlateau) < 1);
  assert.ok(views.find(({ shot }) => shot.name === 'rocha-beach-eye').baked > .5);
});

test('W287 the beach and riverbank eye poses have clear sightlines through the decoded landscape', t => {
  if (!realTiles) return t.skip('tiles-v10 absent');
  const views = measureViews();
  const find = name => views.find(({ shot }) => shot.name === name).shot;
  const beach = measureSightline(find('rocha-beach-eye'), 0);
  const chapel = beach.filter(hit => hit === 3).length;
  assert.ok(chapel >= 50, `Visible chapel: ${chapel} pixels`);
  assert.ok(beach.filter(hit => hit === 2).length > 5000, 'The same view contains the promontory');

  const hits = measureSightline(find('vila-formosa-eye'), 3);
  const bridge = hits.filter(hit => hit === 3).length;
  assert.ok(bridge > 4000, `Visible bridge: ${bridge} pixels`);
  const width = 480;
  // Just below the arch crowns, count runs of terrain/sky bounded by masonry.
  const archRow = hits.subarray(132 * width, 133 * width);
  const openings = Array.from(archRow, hit => hit === 3 ? 'M' : ' ').join('').trim().match(/ {10,}/g);
  assert.ok(openings?.length >= 5, 'The arches make gaps in the bridge silhouette');
  t.diagnostic(`Visible subject pixels at 480 × 270: chapel ${chapel}, bridge ${bridge}`);
});
