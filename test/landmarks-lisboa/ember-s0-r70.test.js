import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/lisboa/index.js';
import { measure } from './w342-audit.mjs';
import { SURVEYS } from './w342-r25-audit.mjs';

// Geographic High levels before and after the Ember s0-r70 pass, with
// the binding ceilings recorded by the existing tests: the Ember round 7
// budget ceilings (ember-r7-budget.mjs, also enforced by w342-r25.test.js
// via ember-r7 and r18) for the Estrela, Carmo and Panteao, the Round 29
// polish limit (w342-r29-budget.mjs, also applied by the Round 25 audit)
// for the Trindade, and the Ember round 8 ceilings (ember-r8-budget.mjs)
// for the Casa de Santa Maria.
const budgets = new Map([
  ['basilica-da-estrela', {
    before: [[5630, 10], [2816, 9], [1484, 9]],
    after: [[5712, 10], [2892, 9], [1484, 9]],
    cap: [[5852, 10], [2940, 9], [1524, 9]],
  }],
  ['casa-de-santa-maria-cascais', {
    before: [[3382, 6], [1810, 6], [886, 6]],
    after: [[3584, 6], [1954, 6], [904, 6]],
    cap: [[3624, 6], [1976, 6], [930, 6]],
  }],
  ['convento-do-carmo', {
    before: [[9906, 11], [4930, 9]],
    after: [[10236, 11], [4956, 9]],
    cap: [[10266, 11], [4970, 9]],
  }],
  ['panteao-nacional', {
    before: [[6708, 7], [3052, 6], [1280, 5]],
    after: [[6884, 7], [3164, 6], [1280, 5]],
    cap: [[6944, 7], [3256, 6], [1280, 5]],
  }],
  ['teatro-da-trindade', {
    before: [[3549, 4], [2201, 4], [1061, 4]],
    after: [[3873, 4], [2441, 4], [1097, 4]],
    cap: [[4248, 4], [2563, 4], [1138, 4]],
  }],
]);

function digest(root) {
  const hash = createHash('sha256');
  root.traverse(o => {
    if (!o.isMesh) return;
    hash.update(o.material.name).update(o.geometry.attributes.position.array);
    if (o.instanceMatrix) hash.update(o.instanceMatrix.array);
    if (o.geometry.index?.array) hash.update(o.geometry.index.array);
  });
  return hash.digest('hex');
}

for (const [id, { before, after, cap }] of budgets) test(id + ' stays inside its budget, draw calls and footprint', () => {
  const record = LANDMARKS.find(row => row.id === id);
  const parts = SURVEYS.get(id);
  assert.ok(record && parts, id);
  const buildingIds = parts.filter(p => p.type === 'b').map(p => p.id);
  assert.ok(buildingIds.every(osmId => record.osmIds.includes(osmId)), id + ' surveyed ids registered');
  const ctx = { THREE, geographicElevation: true, settings: { quality: 'high' } };
  const first = createLandmark(id, ctx), second = createLandmark(id, ctx);
  try {
    assert.equal(digest(first), digest(second), id + ' repeated build');
    assert.equal(first.levels.length, before.length, id + ' levels');
    for (const [tier, { object }] of first.levels.entries()) {
      const [beforeTriangles, baseDraws] = before[tier];
      const [afterTriangles, afterDraws] = after[tier];
      const [ceilingTriangles, ceilingDraws] = cap[tier];
      const cost = measure(object);
      assert.ok(cost.triangles <= ceilingTriangles,
        id + ' tier ' + tier + ' triangles ' + cost.triangles + ' > cap ' + ceilingTriangles);
      assert.ok(cost.triangles <= afterTriangles,
        id + ' tier ' + tier + ' triangles ' + cost.triangles + ' > recorded ' + afterTriangles);
      assert.equal(cost.draws, baseDraws, id + ' tier ' + tier + ' draw calls');
      assert.equal(cost.draws, afterDraws, id + ' tier ' + tier + ' draw calls after');
      assert.equal(cost.draws, ceilingDraws, id + ' tier ' + tier + ' draw cap');
      if (afterTriangles > beforeTriangles) assert.ok(cost.triangles > beforeTriangles,
        id + ' tier ' + tier + ' gained detail ' + cost.triangles + ' <= ' + beforeTriangles);
      let top = -Infinity, minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const mesh of partsFor(object, false)) for (const tri of mesh.triangles) {
        for (const [x, y, z] of tri) {
          top = Math.max(top, y);
          minX = Math.min(minX, x); maxX = Math.max(maxX, x);
          minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
        }
      }
      assert.ok(Math.abs(top - record.heightM) < .01, id + ' tier ' + tier + ' peak ' + top);
      assert.ok(maxX - minX <= record.footprint.width + .5, id + ' tier ' + tier + ' footprint width');
      assert.ok(maxZ - minZ <= record.footprint.depth + .5, id + ' tier ' + tier + ' footprint depth');
    }
  } finally {
    disposeLandmark(first);
    disposeLandmark(second);
  }
});

test('ember-s0-r70 cameras frame each model from 30 to 60 metres', { skip: !existsSync('tools/qa/cameras/ember-lisboa-s0-r70.json') }, () => {
  const views = JSON.parse(readFileSync('tools/qa/cameras/ember-lisboa-s0-r70.json', 'utf8'));
  assert.deepEqual(views.map(view => view.name).sort(),
    [...budgets.keys()].map(id => id + '-ember-s0-r70').sort());
  for (const view of views) {
    assert.ok(Number.isFinite(view.lat) && Number.isFinite(view.lon) && Number.isFinite(view.h), view.name);
    assert.ok(Number.isFinite(view.yaw) && Number.isFinite(view.pitch), view.name);
    assert.equal(view.time, 15, view.name);
    assert.equal(view.date, '2026-06-21', view.name);
    assert.ok(view.target, view.name + ' target');
    const dLat = (view.target.lat - view.lat) * 111320;
    const dLon = (view.target.lon - view.lon) * 111320 * Math.cos(view.lat * Math.PI / 180);
    const distance = Math.hypot(dLat, dLon, view.target.h - view.h);
    assert.ok(distance >= 30 && distance <= 60, view.name + ' distance ' + distance.toFixed(1));
  }
});
