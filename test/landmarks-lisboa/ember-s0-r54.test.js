import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/lisboa/index.js';
import { measure } from './w342-audit.mjs';
import { SURVEYS } from './w342-r25-audit.mjs';

// Geographic High levels before the Ember s0-r54 pass, and the binding
// caps recorded by the existing tests: the Round 25 budgets for Graça,
// São Roque and São Nicolau (w342-r25.test.js; São Roque and São
// Nicolau far tiers are already at their caps and stay unchanged), and
// 125% of the Round 28 recorded bases for Necessidades and Odivelas
// (w342-r28-budget.mjs). Santuário da Peninha (rank 39) was passed
// over: it sits 14 triangles below its 2588/1296 cap in both
// w342-r24.test.js and the Round 25 audit.
const budgets = new Map([
  // [before, cap] per tier as [triangles, draws]
  ['igreja-e-miradouro-da-graca', { before: [[6444, 6], [3412, 6], [1190, 6]], cap: [[6560, 6], [3472, 6], [1220, 6]] }],
  ['igreja-de-sao-roque', { before: [[656, 5], [482, 5], [308, 5]], cap: [[718, 5], [502, 5], [308, 5]] }],
  ['palacio-das-necessidades', { before: [[8843, 5], [4813, 5], [1907, 5]], cap: [[10243, 5], [5243, 5], [2096, 5]] }],
  ['igreja-de-sao-nicolau-lisboa', { before: [[1592, 4], [534, 4]], cap: [[1664, 4], [534, 4]] }],
  ['mosteiro-de-odivelas', { before: [[16966, 5], [8710, 5], [2884, 5]], cap: [[20050, 5], [9670, 5], [3555, 5]] }],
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

for (const [id, { before, cap }] of budgets) test(id + ' stays inside its budget, draw calls and footprint', () => {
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
      const [ceilingTriangles, ceilingDraws] = cap[tier];
      const cost = measure(object);
      assert.ok(cost.triangles <= ceilingTriangles,
        id + ' tier ' + tier + ' triangles ' + cost.triangles + ' > cap ' + ceilingTriangles);
      assert.equal(cost.draws, baseDraws, id + ' tier ' + tier + ' draw calls');
      assert.equal(cost.draws, ceilingDraws, id + ' tier ' + tier + ' draw cap');
      if (tier === 0) assert.ok(cost.triangles > beforeTriangles,
        id + ' near tier gained detail ' + cost.triangles + ' <= ' + beforeTriangles);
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

test('ember-s0-r54 cameras frame each model from 30 to 60 metres', { skip: !existsSync('tools/qa/cameras/ember-lisboa-s0-r54.json') }, () => {
  const views = JSON.parse(readFileSync('tools/qa/cameras/ember-lisboa-s0-r54.json', 'utf8'));
  assert.deepEqual(views.map(view => view.name).sort(),
    [...budgets.keys()].map(id => id + '-ember-s0-r54').sort());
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
