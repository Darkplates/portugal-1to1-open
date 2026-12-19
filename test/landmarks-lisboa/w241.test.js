import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/lisboa/index.js';
import plugin from '../../client/landmarks/lisboa/plugin.js';
import { SURVEY } from '../../client/landmarks/lisboa/survey-data.js';
import { W241_PLAN } from '../../client/landmarks/lisboa/w241-data.js';
import { surveySites, surveyFrame, collectW241Features } from '../../client/landmarks/lisboa/w241-survey.mjs';
import { tileGround } from '../../client/landmarks/lisboa/w233-survey.mjs';
import { selectTiles, tileLeaves } from '../../client/engine/lod.js';
import { normalizeRings, pointInPolygon, polygonMetrics, bounds } from '../../pipeline/bake/geometry.js';
import { ownerOfBuilding } from '../../pipeline/bake/features.js';
import { indexLandmarkRegistries, matchLandmark } from '../../pipeline/bake/inputs.js';
import { project, tileOf } from '../../shared/geo.js';
import { BF, LC } from '../../shared/enums.js';
import { buildCameras, tileAt } from './w241-evidence.mjs';
import { adapter as THREE, measurePlan, meshStats, partsFor } from '../landmarks/elevations.mjs';

const [sintra, monserrate, capuchos, mafra, ericeira] = surveySites.map(site => site.id);
const realData = existsSync('data/features-v4/0') && existsSync('data/tiles-v10/manifest.json');
const context = id => ({ THREE, settings: { quality: 'high' }, groundZ: W241_PLAN[id]?.groundM ?? 0 });

function axisError(parts, ring) {
  const [a, b] = ring.map((point, i) => [ring.at(i - 1), point])
    .sort(([[ax, az], [bx, bz]], [[cx, cz], [dx, dz]]) =>
      Math.hypot(dx - cx, dz - cz) - Math.hypot(bx - ax, bz - az))[0];
  const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const lengths = [0, 0];
  const edges = new Set();
  for (const part of parts) for (const face of part.triangles ?? []) for (const [i, p] of face.entries()) {
    const q = face.at(i - 1), dx = q[0] - p[0], dz = q[2] - p[2];
    if (Math.hypot(dx, dz) < .02 || Math.abs(q[1] - p[1]) > 1e-5) continue;
    const distance = r => Math.abs((r[0] - a[0]) * Math.sin(angle) - (r[2] - a[1]) * Math.cos(angle));
    if (distance(p) > .015 || distance(q) > .015) continue;
    const key = [p.slice().map(x => x.toFixed(3)).join(','), q.slice().map(x => x.toFixed(3)).join(',')].sort().join('/');
    if (edges.has(key)) continue;
    edges.add(key);
    lengths[0] += Math.hypot(dx, dz);
    lengths[1] += Math.hypot(dx, dz) * Math.asin(Math.abs(Math.sin(Math.atan2(dz, dx) - angle)));
  }
  assert.ok(lengths[0] > Math.hypot(b[0] - a[0], b[1] - a[1]) * .85);
  return lengths[1] / lengths[0] * 180 / Math.PI;
}

for (const id of [sintra, monserrate]) {
  test(`${id} has three bounded tiers and keeps the OSM placement`, t => {
    const model = createLandmark(id, context(id));
    try {
      assert.deepEqual(model.levels.map(({ object, hysteresis }) => [object.visible, hysteresis]), [[true, 0], [false, .1], [false, .1]]);
      const costs = model.levels.map(({ object }) => meshStats(object));
      for (const [i, budget] of [15_000, 8_000, 4_000].entries()) {
        assert.ok(costs[i].triangles < budget && costs[i].draws <= 16, JSON.stringify(costs));
        if (i) assert.ok(costs[i].triangles < costs[i - 1].triangles);
      }
      const points = SURVEY[id][3][0].points;
      const rings = [...points, ...SURVEY[id][3].slice(1).flatMap(part => part.points)];
      const reference = id === sintra
        ? points.filter(ring => !rings.slice(points.length).some(other =>
          other.length === ring.length && ring.every(([x, z]) => other.some(([e, n]) => x === e && z === n))))
        : [...points];
      // The portico projects from the existing primary outline. Measure the
      // entire deliberate ensemble against its two mapped ground plans.
      if (id === monserrate) reference.push(W241_PLAN[id].parts[4].points[0]);
      const near = partsFor(model);
      const plan = measurePlan(near, reference.map(ring => ring.map(([x, z]) => [x, -z])));
      const angle = axisError(near, points[0]);
      assert.ok(plan.centroidErrorM < 3 && plan.iou > .95, JSON.stringify(plan));
      assert.ok(angle < 2, `Facade axis error ${angle}°`);
      t.diagnostic(JSON.stringify({ costs, angle, plan }));
    } finally { disposeLandmark(model); }
  });
}

test('Sintra keeps both 33 m chimney crowns and the square elevation details', () => {
  for (const tier of [0, 1, 2]) {
    const root = createLandmark(sintra, context(sintra), tier);
    try {
      const parts = partsFor(root);
      const [palace, ...chimneys] = SURVEY[sintra][3];
      const flues = parts.filter(p => p.material === 'landmark.white' && p.points.some(([, y]) => y > 32));
      assert.equal(flues.length, 2);
      assert.ok(chimneys.every(({ at: [x, z] }) => flues.some(part => part.points
        .some(([e, y, n]) => y > 32.97 && y < 33.02 && Math.hypot(e - x, n - z) < .9))));
      const roof = parts.filter(p => p.material === 'landmark.tile').flatMap(p => p.points);
      assert.ok(roof.some(([x, y, z]) => x > -14 && x < 9 && z > 19 && z <= 30 && y > 17.5));
      assert.ok(roof.some(([x, y, z]) => x < -27 && z < -33 && y > 15));
      if (tier === 2) continue;
      const dark = parts.filter(p => p.material === 'landmark.dark').flatMap(p => p.triangles);
      const front = palace.points[0][67][1];
      for (const x of [-12.2, -8.13, -4.06, 0]) {
        assert.ok(dark.some(face => face.every(([e, y, z]) =>
          Math.abs(e - x) < 1.8 && y < 3.5 && z > front && z < front + .3)), 'square arcade opening');
      }
      assert.ok(dark.filter(face => face.some(([x, y, z]) => x > 30 && y > 8 && z > 20)).length > 8);
    } finally { disposeLandmark(root); }
  }
});

test('Monserrate has three terracotta crowns on the mapped towers and an open lawn-side arcade', () => {
  const [centre, east, west, , portico] = W241_PLAN[monserrate].parts;
  for (const tier of [0, 1, 2]) {
    const root = createLandmark(monserrate, context(monserrate), tier);
    try {
      const parts = partsFor(root);
      const roofs = parts.filter(p => p.material === 'landmark.tile').flatMap(p => p.points);
      for (const [part, height] of [[centre, 19.13], [east, 13.95], [west, 14.11]]) {
        assert.ok(roofs.some(([x, y, z]) => Math.abs(y - height) < .005 && Math.hypot(x - part.at[0], z - part.at[1]) < .02));
      }
      assert.ok(parts.some(p => p.material === 'landmark.lioz' && p.instance !== undefined &&
        p.points.some(([x, y, z]) => Math.abs(x - portico.at[0]) < 7 && z < -11.8 && y < 2)));
    } finally { disposeLandmark(root); }
  }
});

test('the Sintra parent tile supplies one far root until the anchor L0 is visible', () => {
  const { anchor } = surveyFrame(sintra);
  const [parentX, parentY] = tileOf(1, ...anchor);
  const farKey = `0/1/${parentX}/${parentY}`, nearKey = '0/0/' + tileOf(0, ...anchor).join('/');
  const parent = new THREE.Group(), child = new THREE.Group();
  const payload = { zone: 0, level: 1, originX: parentX * 2048, originY: parentY * 2048, size: 2048 };
  plugin.init(context(sintra));
  try {
    plugin.onTileAdded(farKey, parent, payload);
    const [model] = parent.children;
    assert.ok(model.visible);
    assert.equal(model.userData.landmark, sintra);
    assert.equal(model.position.y, W241_PLAN[sintra].groundM);
    assert.ok(!model.levels);
    plugin.onTileAdded(nearKey, child, { ...payload, level: 0 });
    assert.equal(model.visible, false);
    plugin.onTileRemoved(nearKey);
    assert.equal(model.visible, true);
    plugin.onTileAdded(farKey, parent, payload);
    assert.equal(parent.children.length, 1);
    assert.notEqual(parent.children[0], model);
    assert.ok(model.children.every(mesh => mesh.geometry.disposed));
    plugin.onTileRemoved(farKey);
    assert.equal(parent.children.length, 0);
  } finally { plugin.dispose(); }
});

test('the five source controls, v10 lawn and camera grades validate against the local data', {
  skip: !realData && 'Requires the features-v4 and tiles-v10 fixtures',
}, async t => {
  const features = await collectW241Features(), ground = tileGround();
  for (const { id, refs } of surveySites) {
    const { anchor, zone } = surveyFrame(id);
    const source = features.get(refs[0]);
    // Ericeira's church relation contains disconnected pieces. Its historic
    // anchor uses the principal shell, as in the original regional survey.
    const rings = id === ericeira ? [source.rings[0]] : normalizeRings(source.rings);
    const centre = polygonMetrics(rings).centroid;
    assert.ok(Math.hypot(centre[0] - anchor[0], centre[1] - anchor[1]) < 3, id);
    if (id === monserrate) {
      const lawn = W241_PLAN[id].parts.at(-1), counts = { park: 0, total: 0 };
      for (let z = -145; z <= -12; z += 2) for (let x = -73; x <= 29; x += 2) {
        if (!pointInPolygon(lawn.points, x, z)) continue;
        const point = zone([x, z]), tile = await tileAt(point);
        const i = Math.floor((point[0] - tile.originX) / 4), j = Math.floor((point[1] - tile.originY) / 4);
        counts.total++;
        if (tile.landcover.cls[j * tile.landcover.n + i] === LC.PARK) counts.park++;
      }
      assert.ok(counts.park / counts.total > .99);
      t.diagnostic(`Monserrate lawn PARK coverage ${counts.park}/${counts.total}`);
    }
  }
  const cameras = await buildCameras();
  for (const pose of cameras) {
    const point = project(0, pose.lon, pose.lat);
    const highestTerrain = await ground(point);
    assert.ok(pose.h - highestTerrain >= 1.698, `${pose.name}: terrain clearance`);
    const tile = await tileAt(point);
    for (const building of tile.buildings) {
      if (pose.h > building.groundZ + building.height || pose.h < building.baseZ) continue;
      const rings = [building.ring, ...building.holes].map(ring => Array.from({ length: ring.length / 2 },
        (_, i) => [ring[2 * i] + tile.originX, ring[2 * i + 1] + tile.originY]));
      assert.ok(!pointInPolygon(rings, ...point), `${pose.name}: baked building ${building.id}`);
    }
  }
  const camera = cameras.find(pose => pose.name === 'sintra-palace-from-pena');
  const observer = project(0, camera.lon, camera.lat);
  const palace = surveyFrame(sintra), [x, y] = tileOf(1, ...palace.anchor);
  assert.ok(tileLeaves(selectTiles(0, ...observer, 'high')).some(tile => tile.key === `0/1/${x}/${y}`));
  for (const { at } of SURVEY[sintra][3].slice(1)) {
    const crown = palace.zone(at);
    for (let i = 1; i < 120; i++) {
      const f = i / 120, point = observer.map((v, j) => v + (crown[j] - v) * f);
      const ray = camera.h + f * (W241_PLAN[sintra].groundM + 33 - camera.h);
      assert.ok(ray > await ground(point), `Terrain obstructs the Pena sightline at ${i}/120`);
    }
  }
  const part = features.get('b/760409018'), box = bounds(part.rings[0]);
  assert.deepEqual(ownerOfBuilding({ box }, 2), [-14, -12]);
  const tile = await tileAt([(box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2]);
  // Cell 0/-14/-12 was rebaked for W241, so the portico now carries the landmark claim.
  assert.equal(tile.buildings.find(b => b.id === part.id).flags & BF.LANDMARK, BF.LANDMARK);
  assert.deepEqual(LANDMARKS.filter(record => record.osmIds.includes(part.id)).map(r => r.id), [monserrate]);
  assert.equal(matchLandmark(indexLandmarkRegistries([LANDMARKS]), 0,
    { id: part.id, centroid: polygonMetrics(part.rings).centroid, tags: part.tags }), monserrate);
});

test('Capuchos, Mafra and Ericeira keep their existing low friary, towers and coastal ensemble', () => {
  for (const [id, cost] of [[capuchos, 3887], [mafra, 11946], [ericeira, 8844]]) {
    const root = createLandmark(id, context(id));
    try {
      assert.ok(meshStats(root).triangles <= cost);
      if (id !== mafra) continue;
      const geometry = partsFor(root).flatMap(part => part.points);
      for (const target of SURVEY[mafra][3].filter(part => part.role === 'bell' || part.role === 'dome')) {
        assert.ok(geometry.some(([x, y, z]) => y >= 64 && Math.hypot(x - target.at[0], z - target.at[1]) < 1));
      }
      const front = geometry.filter(([, , z]) => z > 93).map(([x]) => x);
      assert.ok(Math.max(...front) - Math.min(...front) > 219);
    } finally { disposeLandmark(root); }
  }
});
