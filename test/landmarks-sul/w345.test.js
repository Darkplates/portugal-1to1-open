import test from 'node:test';
import assert from 'node:assert/strict';
import { adapter, bounds3, partsFor } from '../landmarks/elevations.mjs';
import { createLandmark, countTriangles, disposeLandmark, LANDMARKS } from '../../client/landmarks/sul/index.js';
import { layouts } from '../../client/landmarks/sul/wave8-survey.js';
import { facade } from '../../client/landmarks/sul/wave8-building.js';
import { inside } from './w345-checks.mjs';
import { templates } from './w345-audit.mjs';
import baseline from './w345-baseline.json' with { type: 'json' };
import { WAVE4_SURVEY } from '../../client/landmarks/sul/wave4-survey.js';

test('Southern detail audit covers every registered site exactly once', () => {
  assert.deepEqual(baseline.map(r => r.id).sort(), LANDMARKS.map(r => r.id).sort());
  assert.ok(baseline.every((r, i) => r.area>0 && r.density>0 && r.score>=0 && r.score<=100 &&
    (!i || r.score>=baseline[i-1].score)));
});

test('Paderne retains the curtain, tower and ruins beneath its earthen courses', () => {
  const id = 'castelo-de-paderne';
  const ctx = { THREE: adapter, settings:{quality: 'high'} };
  const model = createLandmark(id, ctx), copy = createLandmark(id, ctx);
  try {
    const [near, mid, far] = model.levels.map(l => partsFor(l.object, false));
    const [a, b, c] = model.levels.map(l => countTriangles(l.object));
    assert.ok(a>b && b>c && c<=648 && a+b+c<60000);
    const tower = WAVE4_SURVEY[id].parts.albarrana.rings[0];
    for (const [i, parts] of [near, mid, far].entries()) {
      assert.deepEqual(parts, partsFor(copy.levels[i].object, false));
      const bounds = bounds3(parts), reference = bounds3(far);
      for (const axis of ['minX', 'minY', 'maxX', 'maxY', 'bottom', 'top']) {
        assert.ok(Math.abs(bounds[axis]-reference[axis])<.05);
      }
      assert.equal(bounds.top, reference.top);
      for (const [x, z] of tower) assert.ok(parts.some(p => p.points.some(
        ([u, , v]) => Math.hypot(u-x, v-z)<.001)));
      for (const part of far) assert.ok(parts.some(p => p.material===part.material &&
        p.points.length===part.points.length && p.points.every(([x, y, z], k) => {
          const [u, h, v] = part.points[k];
          return x===u && y===h && z===v;
        })));
      assert.equal(parts.some(p => p.material.endsWith('.dark') && p.triangles.length>100), i===0);
    }
  } finally { disposeLandmark(model); disposeLandmark(copy); }
});

// A vertex on a distinguishing feature, in metres relative to the surveyed front.
// [material, across, height, depth, tolerance]
const witnesses = {
  'teatro-garcia-de-resende': ['lioz', 0, 8.32, 1.11, .25],
  'teatro-pax-julia': ['dark', 1.075, .21, -.58, .08],
  'igreja-de-sao-mamede-evora': ['lioz', 16.6, 7.8, .52, .24],
  'igreja-da-misericordia-evora': ['lioz', 0, 2.96, .47, .21],
  'igreja-de-santa-maria-beja': ['tile', 5.64, 4.57, 1.285, .04],
  'igreja-de-sao-lourenco-almancil': ['white', 0, 10.7, -13.6, .02],
  'igreja-de-sao-clemente-loule': ['lioz', 1.51, 2.2, .65, .2],
};

for (const id of templates) test(id + ' retains its shell, crown and distinctive relief', () => {
  const ctx = { THREE: adapter, settings:{quality: 'high'} };
  const root = createLandmark(id, ctx), copy = createLandmark(id, ctx);
  try {
    const main = layouts[id].parts.main, f = facade(main);
    const site = LANDMARKS.find(row => row.id === id);
    const [near, mid, far] = root.levels.map(l => countTriangles(l.object));
    assert.ok(near>mid && mid>far && countTriangles(root)<=60000);
    assert.ok(far<=baseline.find(r => r.id===id).triangles);
    const [material, u, h, v, tolerance] = witnesses[id];
    for (const [i, {object}] of root.levels.entries()) {
      const parts = partsFor(object, false);
      assert.deepEqual(parts, partsFor(copy.levels[i].object, false));
      const b = bounds3(parts);
      assert.ok(Math.abs(b.top-site.heightM)<.001 && b.bottom>=-4);
      const shell = parts.find(p => p.material.endsWith('.white') && p.points.some(q => q[1]<-.2));
      assert.ok(shell);
      const projected = p => p.points.map(([x, , z]) => [x, z]);
      const ring = main.rings[0];
      const matches = ([x, z], points) => points.some(([a, b]) => Math.hypot(a-x, b-z)<.001);
      assert.ok(ring.every(p => matches(p, projected(shell))));
      if (id.startsWith('teatro-') || id==='igreja-da-misericordia-evora') {
        assert.ok(shell.points.every(p=>inside(p,ring,true)));
      }
      else assert.ok(projected(shell).every(p => matches(p,ring)));
      for (const part of parts) for (const [x, y, z] of part.points) {
        assert.ok(Number.isFinite(x+y+z) && Math.hypot(x, z)<site.radius);
      }
      const witness = parts.some(p => p.material.endsWith('.'+material) && p.points.some(([x, y, z])=>
        Math.hypot(x-f.x-u*Math.cos(f.yaw)-v*Math.sin(f.yaw), y-h,
          z-f.z+u*Math.sin(f.yaw)-v*Math.cos(f.yaw))<tolerance));
      if (!i) assert.ok(witness, 'missing facade detail');
      if (i<2 && id.startsWith('igreja') && !id.includes('misericordia')) {
        assert.ok(parts.some(p => p.material.endsWith('.dark') && p.points.length>=72 &&
          p.points.some(q => q[1]>site.heightM-6)), 'bell');
      }
    }
  } finally { disposeLandmark(root); disposeLandmark(copy); }
});
