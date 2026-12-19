import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/lisboa/index.js';
import { measure } from './w342-audit.mjs';
import { SURVEYS } from './w342-r25-audit.mjs';

// Geographic High levels before the Ember s0-r60 pass, and the binding
// caps recorded by the existing tests: the Round 25 ceilings also
// asserted as round25Ceilings by ember-lisboa-r5 (ember-r5-budget.mjs)
// for the Azulejo museum and the Sé de Setúbal, and by ember-r6
// (ember-r6-budget.mjs) for the Museu do Oriente, the Hotel Palácio
// Estoril and the Convento de Jesus de Setúbal, applied by the Round 25
// audit (w342-r25.test.js budgets). Sé de Setúbal's far tier and the
// Convento de Jesus far tier already sit at their caps and are
// unchanged.
const budgets = new Map([
  // [before, cap] per tier as [triangles, draws]
  ['museu-nacional-do-azulejo', { before: [[6070, 4], [2344, 4]], cap: [[6422, 4], [2524, 4]] }],
  ['se-de-setubal', { before: [[2495, 5], [1527, 5], [799, 5]], cap: [[2599, 5], [1535, 5], [799, 5]] }],
  ['museu-do-oriente', { before: [[5796, 4], [2626, 4]], cap: [[6060, 4], [2768, 4]] }],
  ['hotel-palacio-estoril', { before: [[14210, 4], [4784, 4]], cap: [[14624, 4], [4944, 4]] }],
  ['convento-de-jesus-setubal', { before: [[6875, 6], [1871, 6]], cap: [[7159, 6], [1871, 6]] }],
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

test('ember-s0-r60 cameras frame each model from 30 to 60 metres', { skip: !existsSync('tools/qa/cameras/ember-lisboa-s0-r60.json') }, () => {
  const views = JSON.parse(readFileSync('tools/qa/cameras/ember-lisboa-s0-r60.json', 'utf8'));
  assert.deepEqual(views.map(view => view.name).sort(),
    [...budgets.keys()].map(id => id + '-ember-s0-r60').sort());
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
