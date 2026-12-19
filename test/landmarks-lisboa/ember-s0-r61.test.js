import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/lisboa/index.js';
import { measure } from './w342-audit.mjs';
import { SURVEYS } from './w342-r25-audit.mjs';

// Geographic High levels before the Ember s0-r61 pass, and the binding
// caps recorded by the existing tests: the Round 28 polish limits
// (125% of the Round 28 beforePolish bases, w342-r28-budget.mjs, also
// applied by the Round 25 audit) for the Atrium Saldanha, and the
// Round 25 ceilings also asserted by Ember rounds 6 and 7
// (ember-r6-budget.mjs for the Museu Nacional de Etnologia, the
// Mercado de Campo de Ourique and the Paços do Concelho de Lisboa;
// ember-r7-budget.mjs for the Palácio Pimenta). The Paços far tier
// already sits at its cap and is unchanged.
const budgets = new Map([
  // [before, cap] per tier as [triangles, draws]
  ['atrium-saldanha', { before: [[13754, 4], [6858, 4], [2578, 4]], cap: [[16552, 4], [8012, 4], [2822, 4]] }],
  ['museu-nacional-de-etnologia', { before: [[8104, 4], [2222, 3]], cap: [[8544, 4], [2674, 3]] }],
  ['pacos-do-concelho-lisboa', { before: [[3870, 7], [2346, 7], [1330, 7]], cap: [[4152, 7], [2424, 7], [1330, 7]] }],
  ['mercado-de-campo-de-ourique', { before: [[5998, 7], [2374, 7]], cap: [[6350, 7], [2458, 7]] }],
  ['palacio-pimenta', { before: [[4787, 4], [1469, 4]], cap: [[4957, 4], [1577, 4]] }],
]);

// Geographic High peaks before this pass (unchanged by it). The
// Etnologia model peaks at 14.61 m against its 15 m registered height,
// as recorded by ember-r6 (ember-r6-budget.mjs basePeak).
const peaks = new Map([
  ['museu-nacional-de-etnologia', 14.61],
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
      assert.ok(Math.abs(top - (peaks.get(id) ?? record.heightM)) < .01, id + ' tier ' + tier + ' peak ' + top);
      assert.ok(maxX - minX <= record.footprint.width + 6, id + ' tier ' + tier + ' footprint width');
      assert.ok(maxZ - minZ <= record.footprint.depth + 6, id + ' tier ' + tier + ' footprint depth');
    }
  } finally {
    disposeLandmark(first);
    disposeLandmark(second);
  }
});

test('ember-s0-r61 cameras frame each model from 30 to 60 metres', { skip: !existsSync('tools/qa/cameras/ember-lisboa-s0-r61.json') }, () => {
  const views = JSON.parse(readFileSync('tools/qa/cameras/ember-lisboa-s0-r61.json', 'utf8'));
  assert.deepEqual(views.map(view => view.name).sort(),
    [...budgets.keys()].map(id => id + '-ember-s0-r61').sort());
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
