import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/lisboa/index.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import { modelFootprint } from '../../client/landmarks/audit/geometry.mjs';
import { shells, signedArea } from '../../client/landmarks/lisboa/geometry.js';
import { measure } from './w342-audit.mjs';
import { beforePolish, round25Ceilings, basePeak } from './ember-lisboa-r3-budget.mjs';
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
      const [ceilingTriangles] = round25Ceilings.get(id)[tier];
      const cost = measure(object);
      assert.ok(cost.triangles <= Math.floor(baseTriangles * 1.25),
        id + ' tier ' + tier + ' triangles ' + cost.triangles + ' > 125% of ' + baseTriangles);
      assert.ok(cost.triangles <= ceilingTriangles,
        id + ' tier ' + tier + ' triangles ' + cost.triangles + ' > Round 25 ceiling ' + ceilingTriangles);
      assert.equal(cost.draws, baseDraws, id + ' tier ' + tier + ' draw calls');
      let top = -Infinity;
      const buildings = parts.filter(p => p.type === 'b');
      if (id === 'cinema-sao-jorge') {
        // The cinema builder applies its marquee and bay boxes to the
        // surveyed front within the registered bounding allowance, as
        // in the Round 1 audit; the solid footprint itself is unchanged.
        const { box, maxH, overlap } = modelFootprint(object);
        assert.ok(box.maxX - box.minX <= record.footprint.width + 6, id + ' tier ' + tier + ' width');
        assert.ok(box.maxY - box.minY <= record.footprint.depth + 6, id + ' tier ' + tier + ' depth');
        for (const p of buildings) for (const rings of shells(p)) {
          const plan = rings.map(ring => ring.map(([x, z]) => [x, -z]));
          const area = Math.abs(plan.reduce((sum, ring) => sum + signedArea(ring), 0));
          if (area > 100) assert.ok(overlap(plan, 0, record.heightM).plan > area * .94, p.role);
        }
        top = maxH;
      } else {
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
          assert.ok(buildings.some(plan => samples.every(([x, z]) => contains(plan.points, x, z))),
            id + ' tier ' + tier + ' ' + mesh.material + ' outside footprint ' + JSON.stringify(tri));
        }
      }
      assert.ok(Math.abs(top - basePeak.get(id)) < .01, id + ' tier ' + tier + ' peak ' + top);
    }
  } finally {
    disposeLandmark(first);
    disposeLandmark(second);
  }
});

test('ember-lisboa-r3 cameras frame each model from 30 to 60 metres', { skip: !existsSync('tools/qa/cameras/ember-lisboa-r3.json') }, () => {
  const views = JSON.parse(readFileSync('tools/qa/cameras/ember-lisboa-r3.json', 'utf8'));
  assert.deepEqual(views.map(view => view.name).sort(),
    [...beforePolish.keys()].map(id => id + '-ember-r3').sort());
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
