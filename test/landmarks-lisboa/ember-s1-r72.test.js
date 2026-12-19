import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/lisboa/index.js';
import { measure } from './w342-audit.mjs';

// Geographic High levels before and after the Ember s1-r72 pass, with the
// binding ceilings recorded by the existing tests: the Round 25 budgets for
// the Carris shed (w342-r5.test.js, also ember-lisboa-r3), the Round 28
// polish limit for Odivelas (w342-r28-budget.mjs, also ember-s0-r54), the
// Round 25 ceilings for Arte Antiga and Ajuda (w342-r8.test.js,
// w342-r11.test.js, also ember-s0-r55 and ember-s0-r57) and the Round 25
// ceilings for Sao Bento (w342-r9.test.js, also ember-r4 and ember-s0-r57).
// Draw calls, peaks and bounding boxes are unchanged at every level.
const budgets = new Map([
  ['museu-da-carris-nucleo-ii', {
    before: [[3057, 4], [941, 4]],
    after: [[3295, 4], [941, 4]],
    cap: [[3323, 4], [1087, 4]],
    peak: [12, 12],
    box: [[45.36, 108.15], [45.36, 108.15]],
  }],
  ['mosteiro-de-odivelas', {
    before: [[17838, 5], [8742, 5], [2884, 5]],
    after: [[18182, 5], [8938, 5], [2884, 5]],
    cap: [[20050, 5], [9670, 5], [3555, 5]],
    peak: [22, 22, 22],
    box: [[134.03, 204.96], [134.03, 204.96], [134.03, 204.96]],
  }],
  ['museu-nacional-de-arte-antiga', {
    before: [[8273, 4], [2571, 4]],
    after: [[9005, 4], [2887, 4]],
    cap: [[9387, 4], [3271, 4]],
    peak: [22, 22],
    box: [[159.62, 41.14], [159.62, 41.14]],
  }],
  ['palacio-da-ajuda', {
    before: [[12954, 7], [5060, 7]],
    after: [[13668, 7], [5358, 7]],
    cap: [[13760, 7], [5830, 7]],
    peak: [27, 27],
    box: [[128.1, 113.38], [128.1, 113.38]],
  }],
  ['palacio-de-sao-bento', {
    before: [[15242, 10], [6332, 10]],
    after: [[15626, 10], [6516, 10]],
    cap: [[16150, 10], [7190, 10]],
    peak: [31, 31],
    box: [[144.81, 112.69], [144.81, 112.69]],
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
  assert.ok(record && record.osmIds.length, id);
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
      assert.ok(cost.triangles <= Math.floor(beforeTriangles * 1.25),
        id + ' tier ' + tier + ' triangles ' + cost.triangles + ' > 125% of ' + beforeTriangles);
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

test('ember-s1-r72 cameras frame each model from 30 to 60 metres', { skip: !existsSync('tools/qa/cameras/ember-lisboa-s1-r72.json') }, () => {
  const views = JSON.parse(readFileSync('tools/qa/cameras/ember-lisboa-s1-r72.json', 'utf8'));
  assert.deepEqual(views.map(view => view.name).sort(),
    [...budgets.keys()].map(id => id + '-ember-s1-r72').sort());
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
