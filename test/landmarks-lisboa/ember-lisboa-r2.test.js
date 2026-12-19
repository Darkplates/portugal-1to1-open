import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/lisboa/index.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import { measure } from './w342-audit.mjs';
import { beforePolish } from './ember-lisboa-r2-budget.mjs';
import { SURVEYS } from './w342-r25-audit.mjs';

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

// Established point-feature spans (cemetery gate, Graça viewpoint rail)
// keep the same corridors as the Round 20 survey test.
function nearPath(points, x, z) {
  return points.some(([a, b], i) => {
    if (i === points.length - 1) return false;
    const [u, v] = points[i + 1], dx = u - a, dz = v - b;
    const t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(x - a - dx * t, z - b - dz * t) < .081;
  });
}

function pointFeature(id, parts, x, z) {
  if (id === 'cemiterio-dos-prazeres') {
    const gate = parts.find(p => p.role === 'gate');
    return gate && Math.abs(x - gate.at[0]) <= 7.47 && Math.abs(z - gate.at[1]) <= .85;
  }
  if (id === 'igreja-e-miradouro-da-graca') {
    const view = parts.find(p => p.role === 'view');
    if (!view) return false;
    const [a, b] = view.at;
    return nearPath([[a - 3.8, b - 13], [a - 4.8, b], [a - 2, b + 13]], x, z);
  }
  return false;
}

for (const id of beforePolish.keys()) test(id + ' stays inside its budget, draw calls and footprint', () => {
  const record = LANDMARKS.find(row => row.id === id);
  const parts = SURVEYS.get(id);
  assert.ok(record && parts, id);
  assert.deepEqual(record.osmIds, parts.filter(p => p.type === 'b').map(p => p.id), id);
  const ctx = { THREE, geographicElevation: true, settings: { quality: 'high' } };
  const first = createLandmark(id, ctx), second = createLandmark(id, ctx);
  try {
    assert.equal(digest(first), digest(second), id + ' repeated build');
    assert.equal(first.levels.length, beforePolish.get(id).length, id + ' levels');
    for (const [tier, { object }] of first.levels.entries()) {
      const [baseTriangles, baseDraws] = beforePolish.get(id)[tier];
      const cost = measure(object);
      assert.ok(cost.triangles <= Math.floor(baseTriangles * 1.25),
        id + ' tier ' + tier + ' triangles ' + cost.triangles + ' > 125% of ' + baseTriangles);
      assert.equal(cost.draws, baseDraws, id + ' tier ' + tier + ' draw calls');
      let top = -Infinity;
      for (const mesh of partsFor(object, false)) for (const tri of mesh.triangles) {
        top = Math.max(top, ...tri.map(v => v[1]));
        const samples = [
          ...tri.map(([x, , z]) => [x, z]),
          ...tri.map(([x, , z], i) => {
            const [u, , v] = tri[(i + 1) % 3];
            return [(x + u) / 2, (z + v) / 2];
          }),
          [0, 2].map(k => tri.reduce((sum, v) => sum + v[k] / 3, 0)),
        ];
        const buildings = parts.filter(p => p.type === 'b');
        assert.ok(buildings.some(plan => samples.every(([x, z]) => contains(plan.points, x, z))) ||
          samples.every(([x, z]) => pointFeature(id, parts, x, z)),
          id + ' tier ' + tier + ' ' + mesh.material + ' outside footprint ' + JSON.stringify(tri));
      }
      assert.ok(Math.abs(top - record.heightM) < .001, id + ' tier ' + tier + ' peak ' + top);
    }
  } finally {
    disposeLandmark(first);
    disposeLandmark(second);
  }
});

test('ember-lisboa-r2 cameras frame each model from 30 to 60 metres', { skip: !existsSync('tools/qa/cameras/ember-lisboa-r2.json') }, () => {
  const views = JSON.parse(readFileSync('tools/qa/cameras/ember-lisboa-r2.json', 'utf8'));
  assert.deepEqual(views.map(view => view.name).sort(),
    [...beforePolish.keys()].map(id => id + '-ember-r2').sort());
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
