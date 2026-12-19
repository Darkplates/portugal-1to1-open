import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { bounds } from '../../pipeline/bake/geometry.js';
import { indexLandmarkRegistries, matchLandmark } from '../../pipeline/bake/inputs.js';
import { createLandmark, disposeLandmark, getLandmarkParts, LANDMARKS } from '../../client/landmarks/centro/index.js';
import { collectSurveyControls } from '../../client/landmarks/audit/survey-controls.mjs';
import { bearingDifference, longAxis } from '../../client/landmarks/audit/geometry.mjs';
import { collectW288Survey, surveySites } from '../../client/landmarks/centro/w288-survey.mjs';
import { W288_SURVEY } from '../../client/landmarks/centro/w288-data.js';
import { tileSurvey } from '../../client/landmarks/centro/w237-survey.mjs';
import { buildBuildings } from '../../client/buildings/build.js';
import { buildTerrain } from '../../client/ground/build.js';
import { decodeTile, encodeTile } from '../../shared/tilecodec.js';
import { project } from '../../shared/geo.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { adapter as THREE, measurePlan, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { BF } from '../../shared/enums.js';
import { replayCameras, withClaims } from './w288-cameras.mjs';
import { meshHeight } from '../ground/lane-fixtures.mjs';
import { MOUNT_THREE, mountOnTerrain } from './w288-mount.mjs';

const centum = 'torre-de-centum-cellas', pinhel = 'castelo-de-pinhel';
const dornes = 'torre-de-dornes', mendo = 'castelo-mendo';
const fixture = ['data/features-v4/0', 'data/tiles-v10/0/0'].some(path => !existsSync(path));
const skip = fixture && 'The W288 features-v4 or tiles-v10 fixtures are absent';
const build = (id, tier, groundZ) => createLandmark(id, { THREE, settings: { quality: 'high' }, groundZ }, tier);
const sub = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function hits(triangles, from, direction, max) {
  return triangles.some(([a, b, c]) => {
    const ab = sub(b, a), ac = sub(c, a), p = cross(direction, ac), det = dot(ab, p);
    if (Math.abs(det) < 1e-8) return false;
    const t = sub(from, a), u = dot(t, p) / det;
    if (u < -1e-7 || u > 1 + 1e-7) return false;
    const q = cross(t, ab), v = dot(q, direction) / det, distance = dot(ac, q) / det;
    return v >= -1e-7 && u + v <= 1 + 1e-7 && distance > 0 && distance < max;
  });
}

function facadeRay(tris, a, b, t, y, distance = 2.2, reverse = false) {
  const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
  const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz), sign = reverse ? -1 : 1;
  const inward = [dz / length * sign, 0, -dx / length * sign];
  return hits(tris, [x - inward[0] * distance / 2, y, z - inward[2] * distance / 2], inward, distance);
}

function meshOf(id, tier, verify) {
  const model = build(id, tier);
  try {
    const parts = partsFor(model), triangles = parts.flatMap(part => part.triangles);
    return verify(triangles, parts);
  } finally { disposeLandmark(model); }
}

for (const id of Object.keys(W288_SURVEY)) {
  test(id + ' has three priced tiers and valid explicit meshes', t => {
    const model = build(id, undefined, W288_SURVEY[id].groundM + 2.5);
    try {
      assert.equal(model.userData.landmark, id);
      assert.deepEqual(model.levels.map(({ object }) => object.visible), [true, false, false]);
      assert.ok(model.levels[1].distance > 100 && model.levels[2].distance > model.levels[1].distance);
      assert.equal(model.children[0].position.y, -2.5);
      const common = model.children.filter(child => !model.levels.some(level => level.object === child))
        .map(meshStats).reduce((sum, stats) =>
          ({ triangles: sum.triangles + stats.triangles, draws: sum.draws + stats.draws }), { triangles: 0, draws: 0 });
      const stats = model.levels.map(({ object }) => {
        const selected = meshStats(object);
        return [common.triangles + selected.triangles, common.draws + selected.draws];
      });
      assert.ok(stats[0][0] <= 18000 && stats[0][1] <= 25);
      assert.ok(stats[0][0] > stats[1][0] && stats[1][0] > stats[2][0]);
      model.traverse(child => {
        if (!child.isMesh) return;
        const { position, normal, uv } = child.geometry.attributes;
        assert.ok(position.array.every(Number.isFinite));
        if (normal) assert.equal(normal.count, position.count);
        if (uv) assert.equal(uv.count, position.count);
      });
      for (const [tier, expected] of stats.entries()) {
        const selected = build(id, tier);
        try {
          const { triangles, draws } = meshStats(selected);
          assert.deepEqual([triangles, draws], expected);
        } finally { disposeLandmark(selected); }
      }
      t.diagnostic(JSON.stringify(stats));
    } finally { disposeLandmark(model); }
  });
}

test('Centum Cellas has openings in all four elevations, a broken crown and a roofless court', () => {
  const ring = W288_SURVEY[centum].parts[0].rings[0];
  const elevations = [
    { door: .50, window: .50, crownGap: .51, jamb: .40 },
    { door: .50, window: .50, crownGap: .51, jamb: .34 },
    { door: .53, window: .51, crownGap: .51, jamb: .40 },
    { door: .50, window: .50, upperWindow: .50, jamb: .35 },
  ];
  for (const tier of [0, 1, 2]) meshOf(centum, tier, triangles => {
    for (const [i, { door, window, crownGap, upperWindow, jamb }] of elevations.entries()) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      for (const [t, y] of [[door, 1.45], [window, 5.3], [crownGap ?? upperWindow, 9.65]]) {
        assert.equal(facadeRay(triangles, a, b, t, y, 3.5), false, `Face ${i} opening is infilled at ${y}`);
      }
      assert.equal(facadeRay(triangles, a, b, jamb, 3.72, 3.5), true);
      assert.equal(facadeRay(triangles, a, b, .08, 10.75, 3.5), true, 'Missing upper jamb masonry');
      assert.equal(facadeRay(triangles, a, b, crownGap ?? upperWindow, 10.85, 3.5), upperWindow !== undefined,
        'Three faces have open-ended breaks and the southwest openings keep their lintels');
    }
    assert.equal(hits(triangles, [0, 19, 0], [0, -1, 0], 18), false, 'Unexpected roof or floor cap');
    assert.ok(triangles.some(face => face.every(([x, y]) => x > 33 && y < 1.6)), 'Missing outlying villa walls');
  });
});

test('Pinhel retains the south Manueline opening and projecting balcony and the separate clock tower', () => {
  const [keep, prison, clock] = W288_SURVEY[pinhel].parts;
  const [a, b] = keep.rings[0];
  meshOf(pinhel, 0, (triangles, parts) => {
    assert.equal(facadeRay(triangles, a, b, .52, 10.1, 4), false);
    assert.equal(facadeRay(triangles, a, b, .25, 10.1, 4), true);
    assert.ok(parts.some(part => part.points.every(([x, y, z]) => x > -6 && x < -1 &&
      z > 3 && z < 6.3 && y > 8.75 && y < 9.55)), 'Missing projected balcony');
    for (const [tower, minHeight] of [[prison, 15], [clock, 19]]) {
      const [x, z] = tower.at;
      assert.ok(hits(triangles, [x, tower.y + 24, z], [0, -1, 0], 24 - minHeight), 'Missing tower ' + tower.ref);
    }
  });
});

test('Dornes has a five-plane tower and distinct church roof and adro', t => {
  const site = W288_SURVEY[dornes], [tower, church] = site.parts;
  meshOf(dornes, 0, (triangles, parts) => {
    const ring = tower.rings[0].filter((_, i) => i !== 1);
    const wall = parts.find(part => part.material === 'landmarks-centro.schist' && part.instance === undefined);
    const planes = new Set();
    for (const triangle of wall.triangles) {
      if (!triangle.every(([x, y, z]) => Math.abs(x) < 6 && y <= 17.36 && y >= tower.foot - .01 && Math.abs(z) < 8)) continue;
      if (!(triangle.some(p => p[1] >= 16) && triangle.some(p => p[1] < 6))) continue;
      const normal = cross(sub(triangle[1], triangle[0]), sub(triangle[2], triangle[0]));
      for (const [i, [x, z]] of ring.entries()) {
        const [u, v] = ring[(i + 1) % ring.length], d = Math.hypot(u - x, v - z);
        const outward = [(z - v) / d, 0, (u - x) / d];
        if (dot(normal, outward) > 0 && triangle.every(([a, , b]) => Math.abs(dot([a - x, 0, b - z], outward)) < 1e-4)) {
          planes.add(i);
        }
      }
    }
    assert.equal(planes.size, 5);
    assert.ok(hits(triangles, [church.at[0], 13, church.at[1]], [0, -1, 0], 9));
    assert.ok(hits(triangles, [10, 4, 0], [0, -1, 0], 5.5), 'Missing square paving over the local grade');
    assert.ok(parts.some(part => part.material === 'landmark.tile'));
    t.diagnostic('All five mapped exterior planes retain full-height masonry');
  });
});

test('the streamed Dornes paving sits 15 mm above the rendered v10 terrain facets', { skip }, async t => {
  const site = W288_SURVEY[dornes], [e, n] = site.origin;
  const tile = await tileSurvey().tileAt(site.origin);
  const { meshes } = buildTerrain(tile, { level: 0, quality: 'high' });
  const terrain = meshes.find(mesh => mesh.key === 'gnd.terrain');
  const originX = e - tile.originX, originZ = tile.originY - n;
  const model = createLandmark(dornes, { THREE: MOUNT_THREE, groundZ: site.groundM });
  model.position.set(originX, site.groundM, originZ);
  const unmount = mountOnTerrain(model, `0/0/${tile.x}/${tile.y}`, terrain);
  const mesh = model.children.find(child => child.name === 'Dornes adro');
  const positions = mesh.geometry.attributes.position.array;
  assert.ok(positions.length > 9);
  let max = 0;
  for (let i = 0; i < positions.length; i += 9) {
    const [x, y, z] = [0, 1, 2].map(axis => (positions[i + axis] + positions[i + 3 + axis] + positions[i + 6 + axis]) / 3);
    const actual = meshHeight([terrain], x + originX, -z - originZ);
    max = Math.max(max, Math.abs(site.groundM + y - actual - .015));
  }
  assert.ok(max < .001, 'Paving is separated from the rendered terrain plane');
  unmount();
  disposeLandmark(model);
  t.diagnostic(`${positions.length / 9} clipped triangles, maximum plane error ${(max * 1000).toFixed(3)} mm`);
});

test('Castelo Mendo has a clear arch on the mapped axis, flanking towers, two berrões and a seven-metre pillory', t => {
  const site = W288_SURVEY[mendo], [, column, northern] = site.parts;
  const [, , y] = site.entrances[0].at;
  meshOf(mendo, 0, (triangles, parts) => {
    const a = site.paths.find(path => path.ref === 625681958).points.find(([x, z]) => x === 39.83 && z === -210.15);
    const b = site.paths.find(path => path.ref === 625681944).points.find(([x, z]) => x === 45.52 && z === -208.97);
    const gateTop = triangles.filter(face => face.every(([x, v, z]) => x > 38 && x < 47 && z > -212 &&
      z < -207 && Math.abs(v - y - 6.7) < .02)).flat();
    const measured = longAxis(gateTop.map(([x, , z]) => [x, -z])).bearing;
    const expected = longAxis([a, b].map(([x, z]) => [x, -z])).bearing;
    const error = Math.abs(bearingDifference(expected, measured));
    const footprint = bounds(gateTop.map(([x, , z]) => [x, z]));
    const centroid = [(footprint.minX + footprint.maxX) / 2, (footprint.minY + footprint.maxY) / 2];
    const offset = Math.hypot(...sub(centroid, site.entrances[0].at));
    assert.ok(error < 2 && offset < 3, 'Mapped gate axis and centre differ from model');
    t.diagnostic(`Porta da Vila: ${offset.toFixed(3)} m and ${error.toFixed(3)}°`);
    assert.equal(facadeRay(triangles, a, b, .50, y + 1.7, 3.2, true), false);
    assert.equal(facadeRay(triangles, a, b, .50, y + 5.2, 3.2, true), true);
    for (const [x, z] of [northern.at, [47, -207]]) {
      assert.ok(hits(triangles, [x, y + 12, z], [0, -1, 0], 7), 'Missing gate tower');
    }
    const boars = parts.filter(part => part.material === 'landmark.granite' && part.instance !== undefined &&
      part.points.every(([x, v, z]) => x > 39 && x < 49 && z < -210 && z > -214 && Math.abs(v - y) < 1));
    assert.ok(boars.some(part => part.points.every(([x]) => x < 42.7)));
    assert.ok(boars.some(part => part.points.every(([x]) => x > 42.7)));
    const [x, z] = column.at;
    const top = Math.max(...parts.flatMap(part => part.points.filter(p => Math.hypot(p[0] - x, p[2] - z) < .6)
      .map(p => p[1])));
    assert.ok(Math.abs(top - column.y - 7) < .06, 'Pillory height ' + (top - column.y));
    const [kx, kz, grade] = site.paths.find(path => path.ref === 625689147).points[3];
    assert.ok(hits(triangles, [kx, grade + 3, kz], [0, -1, 0], 2.2), 'Missing summit wall remnant');
  });
});

test('OSM and v10 replay give independent placement rows and round-trip all twelve exact building claims', { skip }, async t => {
  assert.deepEqual(await collectW288Survey(), W288_SURVEY);
  const controls = await collectSurveyControls(surveySites, 'data/features-v4');
  const registry = indexLandmarkRegistries([LANDMARKS]);
  const { tileAt } = tileSurvey(), cellRows = [];
  for (const { site: { id }, control, centre, osmAxis, buildingCells } of controls) {
    const record = LANDMARKS.find(row => row.id === id), site = W288_SURVEY[id];
    assert.ok(Math.hypot(...sub(project(0, record.lon, record.lat), centre)) < .01);
    const parts = getLandmarkParts(id);
    assert.equal(parts.length, 3);
    const seen = new Set();
    for (const part of parts) {
      const range = bounds(part.rings[0]);
      const tile = await tileAt([site.origin[0] + (range.minX + range.maxX) / 2,
        site.origin[1] - (range.minY + range.maxY) / 2]);
      const original = tile.buildings.find(b => b.id === part.id);
      assert.ok(original, String(part.id));
      assert.equal(matchLandmark(registry, 0, { id: part.id, centroid: centre, tags: {} }), id);
      assert.equal(decodeTile(encodeTile(withClaims(tile, id))).buildings.find(b => b.id === part.id).landmark, id);
      seen.add(tile);
    }
    for (const published of seen) {
      // The published tile may already carry the claims; compare against the generic rows.
      const tile = { ...published, buildings: published.buildings.map(b => b.landmark === id
        ? { ...b, flags: b.flags & ~BF.LANDMARK, landmark: undefined } : b) };
      const replaced = withClaims(tile, id);
      const before = buildBuildings(tile, { detail: 1, level: 0 }).reduce((n, mesh) => n + mesh.indices.length, 0);
      const after = buildBuildings(replaced, { detail: 1, level: 0, landmarkIds: [id] })
        .reduce((n, mesh) => n + mesh.indices.length, 0);
      assert.ok(before > after, 'Activated claims must remove the generic meshes for ' + id);
    }
    if (osmAxis) {
      const [primary] = parts, ring = primary.rings[0], boundsXZ = bounds(ring);
      const topTriangles = meshOf(id, 2, triangles => triangles.filter(face => face.every(([x, y, z]) =>
        x >= boundsXZ.minX - .34 && x <= boundsXZ.maxX + .34 && z >= boundsXZ.minY - .34 &&
        z <= boundsXZ.maxY + .34 && y >= (id === dornes ? 16 : id === pinhel ? 18 : 10.7))));
      const [surveyRing] = primary.rings.map(r => r.map(([x, z]) => [x, -z]));
      const measurement = measurePlan([{ triangles: topTriangles, points: topTriangles.flat() }], [surveyRing]);
      const modelAxis = longAxis(topTriangles.flat().map(([x, , z]) => [x, -z]));
      const error = Math.abs(bearingDifference(osmAxis.bearing, modelAxis.bearing));
      assert.ok(measurement.centroidErrorM < 3, `${id} centroid error ${measurement.centroidErrorM}`);
      assert.ok(error < 2, `${id} axis error ${error}`);
      t.diagnostic(`${id} model: ${measurement.centroidErrorM.toFixed(3)} m and ${error.toFixed(3)}°`);
    }
    cellRows.push([control, Object.fromEntries(buildingCells)]);
  }
  t.diagnostic(JSON.stringify(cellRows));
});

test('checked-in cameras have a clear eye position and see the landmarks over v10 geometry', { skip }, async t => {
  const cameras = JSON.parse(await readFile(new URL('./w288-cameras.json', import.meta.url)));
  validateCameras(cameras, { complete: true });
  const reports = await replayCameras();
  assert.deepEqual(cameras, reports.map(r => r.camera));
  for (const { camera, geometryGap, crownGap, landmarkPixels, centralHits } of reports) {
    assert.ok(geometryGap >= (camera.eye === 1.7 ? 1.68 : 40), camera.name + ' sits inside geometry');
    assert.ok(crownGap === null || crownGap > .75, camera.name + ' sits inside a crown');
    assert.ok(landmarkPixels > 450 && centralHits > 25, camera.name + ' misses its subject');
    t.diagnostic(`${camera.name}: ${geometryGap} m vertical clearance, ${landmarkPixels} visible CPU pixels`);
  }
});
