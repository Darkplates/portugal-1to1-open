import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/lisboa/index.js';
import { measure } from './w342-audit.mjs';
import { SURVEYS } from './w342-r25-audit.mjs';

// Geographic High levels before and after the Ember s0-r71 pass, and the
// binding caps recorded by the existing tests: the Ember round 52 caps
// for the Arquivo Nacional da Torre do Tombo and the Pavilhao do
// Conhecimento, the Round 26 limits for the Arquivo (w342-r26-budget.mjs),
// the Round 27 limits for the Gulbenkian and Sao Domingos
// (w342-r27-budget.mjs), the Ember round 52 caps for the Gulbenkian and
// Sao Domingos, and the Round 28 limits for the Palacio das Necessidades
// (w342-r28-budget.mjs, also asserted by Ember round 54).
const budgets = new Map([
  ['arquivo-nacional-da-torre-do-tombo', {
    before: [[3527, 3], [1863, 3], [1423, 3]],
    after: [[4267, 3], [2361, 3], [1523, 3]],
    cap: [[4348, 3], [2458, 3], [1818, 3]],
  }],
  ['gulbenkian', {
    before: [[15030, 4], [4112, 4]],
    after: [[15516, 4], [4112, 4]],
    cap: [[15912, 4], [5307, 4]],
  }],
  ['pavilhao-do-conhecimento', {
    before: [[2259, 5], [291, 5]],
    after: [[2467, 5], [291, 5]],
    cap: [[2488, 5], [328, 5]],
  }],
  ['igreja-de-sao-domingos', {
    before: [[2088, 5], [1056, 5]],
    after: [[2454, 5], [1056, 5]],
    cap: [[2492, 5], [1317, 5]],
  }],
  ['palacio-das-necessidades', {
    before: [[8991, 5], [4849, 5], [1907, 5]],
    after: [[9451, 5], [5085, 5], [1939, 5]],
    cap: [[10243, 5], [5243, 5], [2096, 5]],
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
      assert.ok(maxX - minX <= record.footprint.width + 6, id + ' tier ' + tier + ' footprint width');
      assert.ok(maxZ - minZ <= record.footprint.depth + 6, id + ' tier ' + tier + ' footprint depth');
    }
  } finally {
    disposeLandmark(first);
    disposeLandmark(second);
  }
});

test('ember-s0-r71 cameras frame each model from 30 to 60 metres', { skip: !existsSync('tools/qa/cameras/ember-lisboa-s0-r71.json') }, () => {
  const views = JSON.parse(readFileSync('tools/qa/cameras/ember-lisboa-s0-r71.json', 'utf8'));
  assert.deepEqual(views.map(view => view.name).sort(),
    [...budgets.keys()].map(id => id + '-ember-s0-r71').sort());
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
