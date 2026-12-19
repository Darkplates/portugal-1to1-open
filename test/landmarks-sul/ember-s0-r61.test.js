import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { LANDMARKS, countTriangles, createLandmark, disposeLandmark } from '../../client/landmarks/sul/index.js';
import { project } from '../../shared/geo.js';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { adapter, bounds3, partsFor } from '../landmarks/elevations.mjs';
import { approachDistance, placement } from './approach-distance.mjs';
import { digest } from './w345-checks.mjs';
import { withTextureAdapter } from './w345-r25-scan.mjs';
import { framing, treeWorld } from './w345-r28-framing.mjs';
import cameras from '../../tools/qa/cameras/ember-sul-s0-r61.json' with { type: 'json' };

// Ember swarm slot 0 round 61. The five lowest-density frameable
// models in this slot's files that still had usable headroom under
// every recorded cap (the binding ceiling is the minimum of the
// Ember R9/R10 ceilings and, for Cacela and Alvor, the ceilings
// recorded in the S0 R57/R58 tests, per preset and tier; the caps
// do not stack). Estoi additionally stays inside the Wave 7
// summed-tier budgets (4000/5000/9000/10000 per preset), which
// bind tighter than its per-tier ceilings at high detail, so its
// gain is gated to high detail. `before` is the measured pre-R61
// count, `cap` the binding recorded ceiling, draws unchanged.
const PRESETS = ['low', 'medium', 'high', 'ultra'];
const ALL = [...PRESETS];
const HIGH = ['high', 'ultra'];
const BASE = {
  'igreja-matriz-de-cacela-velha': {
    heightM: 14, draws: { all: [10, 10, 8] }, gain: { 0: ALL, 1: ALL },
    bounds: { minX: -14.97, maxX: 12.67, minZ: -14.02, maxZ: 10.38, top: 12.686 },
    before: {
      low: [3590, 2466, 1165], medium: [3590, 2466, 1165],
      high: [3686, 2562, 1261], ultra: [3686, 2562, 1261],
    },
    cap: {
      low: [4488, 3083, 1165], medium: [4488, 3083, 1165],
      high: [4608, 3203, 1261], ultra: [4608, 3203, 1261],
    },
  },
  'palacio-de-estoi': {
    heightM: 17,
    draws: { low: [4, 4, 3], medium: [4, 4, 3], high: [7, 4, 3], ultra: [7, 4, 3] },
    gain: { 0: HIGH },
    sumCap: [4000, 5000, 9000, 10000],
    bounds: { minX: -21.88, maxX: 24.53, minZ: -21.38, maxZ: 14.58, top: 13.85 },
    before: {
      low: [2094, 1635, 130], medium: [2094, 1635, 130],
      high: [5902, 1635, 130], ultra: [5902, 1635, 130],
    },
    cap: {
      low: [2617, 2043, 162], medium: [2617, 2043, 162],
      high: [7378, 2043, 162], ultra: [7378, 2043, 162],
    },
  },
  'igreja-matriz-de-alvor': {
    heightM: 16.5, draws: { all: [12, 12, 10] }, gain: { 0: ALL, 1: ALL },
    bounds: { minX: -17.41, maxX: 15.88, minZ: -10.59, maxZ: 10.5, top: 15.57 },
    before: {
      low: [4750, 3014, 1337], medium: [4750, 3014, 1337],
      high: [4846, 3110, 1433], ultra: [4846, 3110, 1433],
    },
    cap: {
      low: [5953, 3803, 1671], medium: [5953, 3803, 1671],
      high: [6073, 3923, 1791], ultra: [6073, 3923, 1791],
    },
  },
  'farol-de-alfanzina': {
    heightM: 23, draws: { all: [11, 11, 10] }, gain: { 0: ALL, 1: ALL },
    bounds: { minX: -26.47, maxX: 26.09, minZ: -18.21, maxZ: 4.26, top: 23 },
    before: {
      low: [4680, 2152, 558], medium: [4680, 2152, 558],
      high: [4920, 2392, 798], ultra: [4920, 2392, 798],
    },
    cap: {
      low: [5851, 2691, 697], medium: [5851, 2691, 697],
      high: [6151, 2991, 997], ultra: [6151, 2991, 997],
    },
  },
  'igreja-da-misericordia-de-tavira': {
    heightM: 14,
    draws: { low: [14, 14, 12], medium: [14, 14, 12], high: [15, 15, 13], ultra: [15, 15, 13] },
    gain: { 0: ALL, 1: ALL },
    bounds: { minX: -8.75, maxX: 10.2, minZ: -11.54, maxZ: 12.41, top: 14 },
    before: {
      low: [3359, 2038, 784], medium: [3431, 2110, 808],
      high: [4031, 2710, 1328], ultra: [4175, 2854, 1376],
    },
    cap: {
      low: [4200, 2548, 980], medium: [4290, 2638, 1010],
      high: [5040, 3388, 1660], ultra: [5220, 3568, 1720],
    },
  },
};

function measure(id, quality, tier) {
  return withTextureAdapter(THREE => {
    const root = createLandmark(id, { THREE, settings: { quality } }, tier);
    try {
      let draws = 0;
      root.traverse(mesh => { if (mesh.isMesh) draws++; });
      const bounds = quality === 'high' && tier === 0 ? bounds3(partsFor(root, false)) : null;
      return { triangles: countTriangles(root), draws, bounds };
    } finally { disposeLandmark(root); }
  });
}

for (const [id, base] of Object.entries(BASE)) {
  test(id + ' Ember S0 R61 budgets, draws, footprint and registered height', () => {
    const landmark = LANDMARKS.find(row => row.id === id);
    assert.equal(landmark.heightM, base.heightM, id + ' registered heightM');
    for (const [pi, quality] of PRESETS.entries()) {
      const expectedDraws = base.draws[quality] ?? base.draws.all;
      const before = base.before[quality] ?? base.before.all;
      const cap = base.cap[quality] ?? base.cap.all;
      let summed = 0;
      for (const tier of [0, 1, 2]) {
        const { triangles, draws, bounds: b } = measure(id, quality, tier);
        summed += triangles;
        assert.ok(triangles <= cap[tier],
          `${id} ${quality} tier${tier} triangles ${triangles} exceeds recorded cap ${cap[tier]}`);
        assert.equal(draws, expectedDraws[tier], `${id} ${quality} tier${tier} draws`);
        if ((base.gain[tier] ?? []).includes(quality))
          assert.ok(triangles > before[tier], id + ' tier' + tier + ' gained detail');
        else
          assert.equal(triangles, before[tier], id + ' tier' + tier + ' unchanged');
        if (b) {
          for (const key of ['minX', 'maxX']) {
            assert.ok(Math.abs(b[key] - base.bounds[key]) <= .2, `${id} footprint ${key}`);
          }
          assert.ok(Math.abs(b.minY - base.bounds.minZ) <= .2, id + ' footprint minZ');
          assert.ok(Math.abs(b.maxY - base.bounds.maxZ) <= .2, id + ' footprint maxZ');
          assert.ok(Math.abs(b.top - base.bounds.top) <= .05, id + ' top unchanged');
        }
      }
      if (base.sumCap)
        assert.ok(summed <= base.sumCap[pi],
          `${id} ${quality} summed tiers ${summed} exceeds Wave 7 budget ${base.sumCap[pi]}`);
    }
    const ctx = { THREE: adapter, settings: { quality: 'high' } };
    const a = createLandmark(id, ctx, 0), b = createLandmark(id, ctx, 0);
    try {
      assert.equal(digest(a), digest(b), id + ' deterministic near-tier geometry');
    } finally { disposeLandmark(a); disposeLandmark(b); }
  });
}

test('Ember S0 R61 cameras are absolute, clear and 30-60 m from their models', {
  skip: !existsSync('data/tiles-v10'),
}, () => {
  const reader = tileReader('data/tiles-v10'), world = createWorld(reader), trees = treeWorld(reader);
  assert.deepEqual(cameras.map(c => c.name), Object.keys(BASE).map(id => id + '-ember-s0-r61'));
  for (const camera of cameras) {
    const id = camera.name.slice(0, -'-ember-s0-r61'.length);
    assert.equal(camera.time, 15, id + ' time');
    assert.equal(camera.date, '2026-06-21', id + ' date');
    assert.ok(Number.isFinite(camera.h) && camera.h > 0, id + ' absolute h');
    const site = LANDMARKS.find(row => row.id === id);
    const frame = placement(site, world);
    assert.equal(checkPose(world, camera).before.bad, false, id + ' pose');
    const model = createLandmark(id, { THREE: adapter, settings: { quality: 'high' } }, 0);
    try {
      const parts = partsFor(model, false);
      const [ce, cn] = project(0, camera.lon, camera.lat);
      const distance = approachDistance(parts, ...frame.local(ce, cn));
      assert.ok(distance >= 30 && distance <= 60, `${id} clearance ${distance.toFixed(1)} m`);
      const shot = framing(camera, parts, frame, trees);
      assert.ok(shot.fits, `${id} framing ${JSON.stringify(shot)}`);
      console.log(`${id} ${distance.toFixed(1)} m, absolute altitude ${camera.h.toFixed(2)} m`);
    } finally { disposeLandmark(model); }
  }
});
