import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/lisboa/index.js';
import { measure } from './w342-audit.mjs';
import { SURVEYS } from './w342-r25-audit.mjs';

// Geographic High levels before and after the Ember s2-r74 pass, with the
// binding ceilings recorded by the existing tests: the Round 25 budgets
// for palacio-foz (w342-r11.test.js, ember-r4, ember-s0-r57), the Round
// 25 ceilings for museu-nacional-do-azulejo (w342-r10.test.js, ember-r5,
// ember-s0-r60), museu-militar-de-lisboa (w342-r10.test.js, ember-r5,
// ember-s0-r59), mercado-da-ribeira (w342-r11.test.js, ember-r5,
// ember-s0-r59) and central-tejo (w342-r11.test.js, ember-r5,
// ember-s0-r59). Draw calls, peaks and bounding boxes are unchanged at
// every level.
const budgets = new Map([
  ['palacio-foz', {
    before: [[5810, 4], [1940, 4]],
    after: [[6202, 4], [1940, 4]],
    cap: [[6240, 4], [2208, 4]],
    peak: [24, 24],
    box: [[67.17, 83.44], [67.17, 83.44]],
  }],
  ['museu-nacional-do-azulejo', {
    before: [[6144, 4], [2330, 4]],
    after: [[6361, 4], [2330, 4]],
    cap: [[6422, 4], [2524, 4]],
    peak: [17, 17],
    box: [[66.48, 71.31], [66.48, 71.31]],
  }],
  ['museu-militar-de-lisboa', {
    before: [[7679, 5], [3520, 4]],
    after: [[7985, 5], [3520, 4]],
    cap: [[8158, 5], [3876, 4]],
    peak: [14, 14],
    box: [[93.45, 59.13], [93.45, 59.13]],
  }],
  ['mercado-da-ribeira', {
    before: [[11808, 8], [3636, 7]],
    after: [[12052, 8], [3636, 7]],
    cap: [[12094, 8], [3798, 7]],
    peak: [22, 22],
    box: [[88.31, 90.46], [88.31, 90.46]],
  }],
  ['central-tejo', {
    before: [[10360, 9], [3328, 9]],
    after: [[10582, 9], [3328, 9]],
    cap: [[10602, 9], [3658, 9]],
    peak: [37, 37],
    box: [[121.98, 54.52], [121.98, 54.52]],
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
      assert.ok(maxX - minX <= record.footprint.width + .05, id + ' tier ' + tier + ' footprint width');
      assert.ok(maxZ - minZ <= record.footprint.depth + .05, id + ' tier ' + tier + ' footprint depth');
    }
  } finally {
    disposeLandmark(first);
    disposeLandmark(second);
  }
});

test('ember-s2-r74 cameras frame each model from 30 to 60 metres', { skip: !existsSync('tools/qa/cameras/ember-lisboa-s2-r74.json') }, () => {
  const views = JSON.parse(readFileSync('tools/qa/cameras/ember-lisboa-s2-r74.json', 'utf8'));
  assert.deepEqual(views.map(view => view.name).sort(),
    [...budgets.keys()].map(id => id + '-ember-s2-r74').sort());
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
