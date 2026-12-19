import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/lisboa/index.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import { measure } from './w342-audit.mjs';
import { SURVEYS } from './w342-r25-audit.mjs';

// Geographic High levels before and after the Ember s2-r80 pass, with
// the binding caps recorded by the existing tests: the Round 28 polish
// limit for atrium-saldanha (w342-r28-budget.mjs, also ember-s0-r61);
// the Round 25 budgets for mercado-de-campo-de-ourique (w342-r25.test.js,
// also ember-r6 and ember-s0-r61); the Round 29 polish limit for
// monumental (w342-r29-budget.mjs, also applied by w342-r25.test.js);
// and the Ember round 8/Round 25 ceilings for farol-da-guia and
// palacio-de-seteais (ember-r8-budget.mjs, also w342-r17.test.js).
// Every level keeps its recorded draw count and at most 125% of the
// recorded pre-pass triangle count. Mid and far tiers are unchanged
// where recorded after counts equal before counts.
const budgets = new Map([
  ['atrium-saldanha', {
    before: [[14274, 4], [6650, 4], [2554, 4]],
    after: [[16414, 4], [6650, 4], [2554, 4]],
    cap: [[16552, 4], [8012, 4], [2822, 4]],
    peak: [44.1, 44.1, 44.1],
    box: [[95.76, 86.9], [95.76, 86.9], [95.76, 86.9]],
  }],
  ['mercado-de-campo-de-ourique', {
    before: [[6046, 7], [2356, 7]],
    after: [[6298, 7], [2356, 7]],
    cap: [[6350, 7], [2458, 7]],
    peak: [10, 10],
    box: [[53.06, 61.42], [53.06, 61.42]],
  }],
  ['monumental', {
    before: [[11964, 4], [4896, 4], [1124, 4]],
    after: [[14532, 4], [4896, 4], [1124, 4]],
    cap: [[14702, 4], [5867, 4], [1152, 4]],
    peak: [48.4, 48.4, 48.4],
    box: [[58.3, 70.46], [58.3, 70.46], [58.3, 70.46]],
  }],
  ['farol-da-guia', {
    before: [[3617, 5], [1467, 5], [695, 4]],
    after: [[3873, 5], [1467, 5], [695, 4]],
    cap: [[3899, 5], [1545, 5], [725, 4]],
    peak: [28, 28, 28],
    box: [[38.23, 30.76], [38.23, 30.76], [38.23, 30.76]],
  }],
  ['palacio-de-seteais', {
    before: [[4661, 6], [2453, 6], [1293, 6]],
    after: [[5093, 6], [2453, 6], [1293, 6]],
    cap: [[5119, 6], [2791, 6], [1459, 6]],
    peak: [15, 15, 15],
    box: [[30.84, 37.59], [30.84, 37.59], [30.84, 37.59]],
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

function contains(rings, x, z) {
  if (pointInPolygon(rings, x, z)) return true;
  return rings.some(ring => ring.some(([a, b], i) => {
    const [u, v] = ring[(i + 1) % ring.length], dx = u - a, dz = v - b;
    const t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(x - a - dx * t, z - b - dz * t) < .001;
  }));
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
    const buildings = parts.filter(p => p.type === 'b');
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
      if (afterTriangles > beforeTriangles) assert.ok(cost.triangles > beforeTriangles,
        id + ' tier ' + tier + ' gained detail ' + cost.triangles + ' <= ' + beforeTriangles);
      assert.equal(cost.draws, baseDraws, id + ' tier ' + tier + ' draw calls');
      assert.equal(cost.draws, afterDraws, id + ' tier ' + tier + ' draw calls after');
      assert.equal(cost.draws, ceilingDraws, id + ' tier ' + tier + ' draw cap');
      let top = -Infinity, minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const mesh of partsFor(object, false)) for (const tri of mesh.triangles) {
        for (const [x, y, z] of tri) {
          top = Math.max(top, y);
          minX = Math.min(minX, x); maxX = Math.max(maxX, x);
          minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
        }
        const samples = [
          ...tri.map(([x, , z]) => [x, z]),
          ...tri.map(([x, , z], i) => {
            const [u, , v] = tri[(i + 1) % 3];
            return [(x + u) / 2, (z + v) / 2];
          }),
          [0, 2].map(k => tri.reduce((sum, v) => sum + v[k] / 3, 0)),
        ];
        assert.ok(buildings.some(plan => samples.every(([x, z]) => contains(plan.points, x, z))),
          id + ' tier ' + tier + ' ' + mesh.material + ' outside footprint ' + JSON.stringify(tri));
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

test('ember-s2-r80 cameras frame each model from 30 to 60 metres', { skip: !existsSync('tools/qa/cameras/ember-lisboa-s2-r80.json') }, () => {
  const views = JSON.parse(readFileSync('tools/qa/cameras/ember-lisboa-s2-r80.json', 'utf8'));
  assert.deepEqual(views.map(view => view.name).sort(),
    [...budgets.keys()].map(id => id + '-ember-s2-r80').sort());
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
