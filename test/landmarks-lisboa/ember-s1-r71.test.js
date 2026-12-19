import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/lisboa/index.js';
import { measure } from './w342-audit.mjs';
import { SURVEYS } from './w342-r25-audit.mjs';

// Geographic High levels before and after the Ember s1-r71 pass, with the
// binding ceilings recorded by the existing tests: the Round 26 polish
// limits (w342-r26-budget.mjs, also read by the Round 25 audit and
// w342-r26.test.js) for the two Arrabida convents, and the Round 24
// masonry baselines (w342-r24.test.js, also the Round 25 budgets) for
// Sao Jorge, Sao Juliao and Palmela. Draw calls, peaks and bounding
// boxes are unchanged at every level.
const budgets = new Map([
  ['convento-velho-da-arrabida', {
    before: [[1280, 6], [1184, 6], [1040, 4]],
    after: [[1505, 6], [1373, 6], [1205, 4]],
    cap: [[1570, 6], [1450, 6], [1270, 4]],
    peak: [12.068, 12.068, 12.068],
    box: [[288.46, 140.88], [288.46, 140.88], [288.46, 140.74]],
  }],
  ['convento-da-arrabida', {
    before: [[3048, 8], [1416, 7], [816, 5]],
    after: [[3649, 8], [1585, 7], [901, 5]],
    cap: [[3752, 8], [1712, 7], [962, 5]],
    peak: [26.454, 26.454, 26.454],
    box: [[371.86, 187.22], [371.86, 187.22], [371.86, 187.22]],
  }],
  ['castelo-de-sao-jorge', {
    before: [[6020, 4], [3184, 4], [1408, 3]],
    after: [[6254, 4], [3306, 4], [1408, 3]],
    cap: [[6372, 4], [3382, 4], [1442, 3]],
    peak: [24, 24, 24],
    box: [[296.17, 303.05], [296.17, 303.05], [296.17, 303.05]],
  }],
  ['forte-de-sao-juliao-da-barra', {
    before: [[8169, 10], [4069, 9]],
    after: [[9177, 10], [4277, 9]],
    cap: [[9601, 10], [4653, 9]],
    peak: [24, 24],
    box: [[316.58, 279.85], [316.58, 279.85]],
  }],
  ['castelo-de-palmela', {
    before: [[4979, 4], [3139, 4], [1767, 3]],
    after: [[5027, 4], [3187, 4], [1811, 3]],
    cap: [[5107, 4], [3263, 4], [1885, 3]],
    peak: [22, 22, 22],
    box: [[114.99, 333.56], [114.99, 333.56], [114.99, 333.56]],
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

for (const [id, { before, after, cap, peak, box }] of budgets) test(id + ' stays inside its budget, draw calls and footprint', () => {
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
      assert.ok(cost.triangles >= afterTriangles,
        id + ' tier ' + tier + ' triangles ' + cost.triangles + ' < recorded ' + afterTriangles);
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
      assert.ok(Math.abs(top - peak[tier]) < .01, id + ' tier ' + tier + ' peak ' + top);
      assert.ok(Math.abs((maxX - minX) - box[tier][0]) < .05, id + ' tier ' + tier + ' bbox width ' + (maxX - minX));
      assert.ok(Math.abs((maxZ - minZ) - box[tier][1]) < .05, id + ' tier ' + tier + ' bbox depth ' + (maxZ - minZ));
      assert.ok(maxX - minX <= record.footprint.width + 2, id + ' tier ' + tier + ' footprint width');
      assert.ok(maxZ - minZ <= record.footprint.depth + 2, id + ' tier ' + tier + ' footprint depth');
    }
  } finally {
    disposeLandmark(first);
    disposeLandmark(second);
  }
});

test('ember-s1-r71 cameras frame each model from 30 to 60 metres', { skip: !existsSync('tools/qa/cameras/ember-lisboa-s1-r71.json') }, () => {
  const views = JSON.parse(readFileSync('tools/qa/cameras/ember-lisboa-s1-r71.json', 'utf8'));
  assert.deepEqual(views.map(view => view.name).sort(),
    [...budgets.keys()].map(id => id + '-ember-s1-r71').sort());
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
