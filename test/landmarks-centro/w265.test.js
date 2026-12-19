import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { buildWater } from '../../client/ground/water.js';
import { containsPoint } from '../../client/buildings/polygon.js';
import { indexLandmarks } from '../../client/engine/landmarks.js';
import { tileKey } from '../../client/engine/lod.js';
import { createLandmark, disposeLandmark, getLandmarkParts, LANDMARKS } from '../../client/landmarks/centro/index.js';
import { rossioMuralMipmaps } from '../../client/landmarks/centro/w265-mural.js';
import { W265_SURVEY } from '../../client/landmarks/centro/w265-data.js';
import { collectW265Survey, surveySites } from '../../client/landmarks/centro/w265-survey.mjs';
import { tileSurvey } from '../../client/landmarks/centro/w237-survey.mjs';
import { collectSurveyControls } from '../../client/landmarks/audit/survey-controls.mjs';
import { bearingDifference, longAxis } from '../../client/landmarks/audit/geometry.mjs';
import { bounds, pointInPolygon } from '../../pipeline/bake/geometry.js';
import { indexLandmarkRegistries, matchLandmark } from '../../pipeline/bake/inputs.js';
import { BF } from '../../shared/enums.js';
import { tileOf } from '../../shared/geo.js';
import { meshHeight } from '../ground/lane-fixtures.mjs';
import { adapter as THREE, measurePlan, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { cameraProbes, zonePoint } from './w265-cameras.mjs';

const hall = 'pacos-do-concelho-viseu';
const wall = 'painel-de-azulejos-do-rossio-viseu';
const arcades = 'balcoes-da-praca-rodrigues-lobo';
const cais = 'cais-dos-moliceiros-aveiro';
const tomar = 'praca-da-republica-tomar';
const church = 'igreja-sao-joao-baptista-tomar';
const features = 'data/features-v4';
const missingTiles = !existsSync('data/tiles-v10/0/0') && 'v10 tiles are absent';
const find = id => LANDMARKS.find(record => record.id === id);
const make = (id, tier, ctx) => createLandmark(id, { THREE, settings: { quality: 'high' }, ...ctx }, tier);
const pairs = ring => Array.from({ length: ring.length / 2 }, (_, i) => [ring[i * 2], ring[i * 2 + 1]]);
const sub = (a, b) => a.map((value, i) => value - b[i]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function firstHit(parts, eye, aim) {
  const delta = sub(aim, eye);
  const length = Math.hypot(...delta), dir = delta.map(value => value / length);
  let nearest = Infinity, material;
  for (const part of parts) for (const [a, b, c] of part.triangles ?? []) {
    const ab = sub(b, a), ac = sub(c, a), p = cross(dir, ac), det = dot(ab, p);
    if (det <= 1e-8) continue;
    const offset = sub(eye, a), u = dot(offset, p) / det;
    if (u < 0 || u > 1) continue;
    const q = cross(offset, ab), v = dot(dir, q) / det;
    if (v < 0 || u + v > 1) continue;
    const distance = dot(ac, q) / det;
    if (distance > 0 && distance < nearest) {
      nearest = distance;
      material = part.material;
    }
  }
  return { material, nearest };
}

test('survey replays from local sources and matches the L0 mount and exact building claims', {
  skip: missingTiles || !existsSync(features + '/0') && 'features-v4 is absent',
}, async t => {
  assert.deepEqual(await collectW265Survey(), W265_SURVEY);
  const controls = await collectSurveyControls(surveySites, features);
  const { entries, byTile } = indexLandmarks([{ LANDMARKS, createLandmark }]);
  const claimIndex = indexLandmarkRegistries([LANDMARKS]);
  const { tileAt } = tileSurvey();
  const pendingCells = new Set(), models = [];
  for (const [id, site] of Object.entries(W265_SURVEY)) {
    const record = entries.get(id), { e, n } = record;
    const [ce, cn] = controls.find(({ site }) => site.id === id).anchor;
    assert.ok(Math.hypot(e - ce, n - cn) < .02, id);
    assert.ok(byTile.get(tileKey(0, 0, ...tileOf(0, e, n))).includes(record), id);
    assert.equal((await tileAt([e, n])).level, 0);
    for (const part of site.parts ?? []) {
      const { minX, minY, maxX, maxY } = bounds(part.rings[0].map(point => zonePoint(site, ...point)));
      const centre = [(minX + maxX) / 2, (minY + maxY) / 2];
      const osmId = Number(part.ref.slice(2));
      const tile = await tileAt(centre);
      const building = tile.buildings.find(building => building.id === osmId);
      assert.ok(building, part.ref);
      assert.equal(matchLandmark(claimIndex, 0, { id: osmId, centroid: centre, tags: {} }), id);
      if (building.landmark !== id || !(building.flags & BF.LANDMARK)) pendingCells.add(part.cell.join('/'));
      models.push([id, osmId, building.landmark || 'generic']);
    }
  }
  assert.ok([...pendingCells].every(cell => ['2/13', '-8/1'].includes(cell)));
  t.diagnostic(JSON.stringify({ claims: models, pendingCells: [...pendingCells] }));
});

for (const id of [hall, wall, arcades, cais]) {
  test(id + ' has three decreasing detail tiers and finite batched geometry', t => {
    const root = make(id);
    try {
      assert.ok(root.isLOD);
      assert.deepEqual(root.levels.map(({ object }) => object.visible), [true, false, false]);
      assert.ok(root.levels[1].distance > 100 && root.levels[2].distance > root.levels[1].distance);
      const results = [0, 1, 2].map(tier => {
        const model = make(id, tier);
        const stats = meshStats(model);
        model.traverse(mesh => {
          if (!mesh.isMesh) return;
          const { position, uv, color } = mesh.geometry.attributes;
          assert.ok(position.array.length > 0 && position.array.every(Number.isFinite));
          if (uv) assert.equal(uv.count, position.count);
          if (mesh.material.vertexColors) assert.equal(color.count, position.count);
        });
        disposeLandmark(model);
        return stats;
      });
      assert.ok(results[0].triangles < 26_000 && results[0].draws <= 28);
      assert.ok(results[0].triangles > results[1].triangles && results[1].triangles > results[2].triangles);
      t.diagnostic(JSON.stringify(results));
    } finally { disposeLandmark(root); }
  });
}

for (const id of [hall, arcades]) {
  test(id + ' roofs retain the OSM plan centroid and axis', t => {
    const root = make(id, 0);
    const roof = partsFor(root).filter(part => part.material === 'landmark.tile');
    const rows = W265_SURVEY[id].parts.map(part => {
      const rings = part.rings.map(ring => ring.map(([x, z]) => [x, -z]));
      const matching = roof.flatMap(part => part.triangles).filter(triangle => {
        const mean = axis => triangle.reduce((sum, point) => sum + point[axis] / 3, 0);
        return pointInPolygon(rings, mean(0), -mean(2));
      });
      const plan = measurePlan([{ points: matching.flat(), triangles: matching }], rings);
      const axis = longAxis(matching.flat().map(([x, , z]) => [x, -z]));
      const expected = longAxis(rings[0]);
      assert.ok(plan.iou > .95 && plan.centroidErrorM < .40, part.ref);
      const bearingError = Math.abs(bearingDifference(axis.bearing, expected.bearing));
      assert.ok(bearingError < 2, part.ref);
      return [part.ref, plan.iou, plan.centroidErrorM, bearingError];
    });
    t.diagnostic(JSON.stringify(rows));
    disposeLandmark(root);
  });
}

test('the mural has four distinct painted scenes, a complete mip chain and an uninterrupted face', () => {
  const levels = rossioMuralMipmaps();
  assert.deepEqual(levels.map(({ width, height }) => [width, height]), Array.from({ length: 11 },
    (_, i) => [1024 >> i, Math.max(1, 128 >> i)]));
  const { data } = levels[0];
  const rows = Array.from({ length: 4 }, (_, i) => Buffer.from(data.slice((43 * 1024 + i * 256) * 4,
    (43 * 1024 + (i + 1) * 256) * 4)).toString('base64'));
  assert.equal(new Set(rows).size, 4);
  const root = make(wall, 0), paint = partsFor(root).find(part => part.material === 'landmarks-centro.rossio-mural');
  assert.equal(paint.triangles.length, (W265_SURVEY[wall].wall.length - 1) * 2);
  disposeLandmark(root);
});

test('the five berths fit the rendered Canal Central and place the prow well above the water', {
  skip: missingTiles,
}, async t => {
  const site = W265_SURVEY[cais], { tileAt } = tileSurvey();
  const cache = new Map(), diagnostics = [];
  const root = make(cais, 0);
  const paint = partsFor(root).filter(part => part.material === 'landmarks-centro.paint');
  for (const [bx, level, bz, yaw] of site.berths) {
    const a = yaw * Math.PI / 180;
    const local = (x, z) => [bx + x * Math.cos(a) - z * Math.sin(a), bz + x * Math.sin(a) + z * Math.cos(a)];
    for (const [distance, beam] of [[-7.3, .15], [-5, .82], [0, 1.28], [5, .87], [7.6, .15]]) {
      for (const side of [-1, 1]) {
        const [e, n] = zonePoint(site, ...local(distance, beam * side));
        const tile = await tileAt([e, n]);
        const [x, y] = [e - tile.originX, n - tile.originY];
        const area = tile.areas.find(area => area.id === 299011612);
        assert.ok(area && containsPoint(pairs(area.rings[0]), x, y), 'inside the mapped canal');
        if (!cache.has(tile)) cache.set(tile, buildWater(tile));
        assert.ok(Math.abs(meshHeight(cache.get(tile), x, y) - level) < .015, 'hull is at the rendered waterline');
      }
    }
    const [px, pz] = local(7.27, .045);
    const tip = paint.flatMap(part => part.points).find(([x, y, z]) =>
      Math.abs(px - x) + Math.abs(pz - z) < .006 && y > level + 2.8);
    assert.ok(tip, 'the prow curls inward above its widest point');
    diagnostics.push([level, +(tip[1] - level).toFixed(2)]);
  }
  assert.equal(diagnostics.length, 5);
  disposeLandmark(root);
  t.diagnostic(JSON.stringify(diagnostics));
});

test('Tomar retains its exact claims and uses framed glass, fine limestone UVs and open belfry stages', () => {
  assert.deepEqual(find(tomar).osmIds, [130669186]);
  assert.deepEqual(find(church).osmIds, [-18593779, 1353709657]);
  const square = make(tomar), bell = make(church);
  const plinth = getLandmarkParts(tomar).find(part => part.role === 'gualdim-pais');
  let faceCount = 0, paneFaces = 0;
  square.traverse(mesh => {
    const { position, uv, color } = mesh.geometry?.attributes ?? {};
    if (!mesh.isInstancedMesh && mesh.material?.name === 'landmark.dark' && color?.array.some(value => value > 1.5)) {
      paneFaces += position.count / 3;
    }
    if (mesh.isInstancedMesh || mesh.material?.name !== 'landmark.lioz') return;
    for (let i = 0; i < position.count; i += 3) {
      if ([0, 1, 2].every(j => Math.hypot(position.getX(i + j) - plinth.x,
        position.getZ(i + j) - plinth.z) < 1.6 && position.getY(i + j) < plinth.y + 2.81)) {
        assert.ok([0, 1, 2].some(j => uv.getY(i + j) > 3));
        faceCount++;
      }
    }
  });
  assert.equal(faceCount, 8);
  assert.ok(paneFaces >= 50);
  const bellParts = partsFor(bell);
  assert.ok(bellParts.some(part => part.points.some(([, y]) => y >= 34)));
  const upper = bellParts.flatMap(part => part.triangles ?? []).filter(points =>
    points.every(([, y]) => y > 18 && y < 25.2));
  assert.ok(upper.length > 90, 'open arched upper drum has its own structure');
  disposeLandmark(square);
  disposeLandmark(bell);
});

test('eye cameras are over rendered ground, clear of mapped buildings and within 60 m', { skip: missingTiles }, async t => {
  const rows = [];
  const sites = [hall, wall, arcades, tomar, tomar, church, cais, cais];
  for (const [i, { point, target, targetH, tile, ground, range, camera }] of (await cameraProbes()).entries()) {
    assert.ok(camera.h - ground >= 1.72 && range >= 3 && range <= 60, camera.name);
    const p = [point[0] - tile.originX, point[1] - tile.originY];
    let distance = Infinity;
    for (const { ring } of tile.buildings) {
      assert.ok(!containsPoint(pairs(ring), ...p), camera.name);
      for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
        const dx = ring[i] - ring[j], dy = ring[i + 1] - ring[j + 1];
        const x = p[0] - ring[j], y = p[1] - ring[j + 1];
        const length2 = dx * dx + dy * dy;
        const along = length2 ? Math.max(0, Math.min(1, (x * dx + y * dy) / length2)) : 0;
        distance = Math.min(distance, Math.hypot(x - dx * along, y - dy * along));
      }
    }
    assert.ok(distance >= 3, camera.name + ' is too close to a mapped building');
    const id = sites[i], record = find(id);
    const [e, n] = zonePoint(record, 0, 0);
    const root = make(id, 0);
    root.rotation.y = -record.rotationDeg * Math.PI / 180;
    root.position.y = record.heightRef === 'sea' ? 0 : await tileSurvey().ground([e, n]);
    const parts = partsFor(root);
    const eye = [point[0] - e, camera.h, n - point[1]];
    const aim = [target[0] - e, targetH, n - target[1]];
    const hit = firstHit(parts, eye, aim);
    assert.ok(hit.nearest >= 3 && hit.nearest <= 60, camera.name + ' must face the landmark');
    if (id === wall) assert.equal(hit.material, 'landmarks-centro.rossio-mural');
    if (id === cais) assert.equal(hit.material, 'landmarks-centro.paint', JSON.stringify([camera.name, hit]));
    rows.push([camera.name, +range.toFixed(2), +distance.toFixed(2), +hit.nearest.toFixed(2), hit.material]);
    disposeLandmark(root);
  }
  t.diagnostic(JSON.stringify(rows));
});
