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
import cameras from '../../tools/qa/cameras/ember-sul-s0-r57.json' with { type: 'json' };

// Ember swarm slot 0 round 57. The five lowest-density frameable
// models in this slot's files that still had usable headroom under
// every recorded cap (Ember R8/R9 ceilings and, for Olhao and
// Nexe, the Round 27 ceilings and, for Bernardim Ribeiro, the
// Round 28 ceilings wired into the R24 audit; the binding
// ceiling is the minimum of them, per preset and tier, and the
// caps do not stack). `before` is the measured pre-R57 count,
// `cap` the binding recorded ceiling, draws unchanged
// throughout.
const PRESETS = ['low', 'medium', 'high', 'ultra'];
const ALL = [...PRESETS];
const BASE = {
  'matriz-de-olhao': {
    heightM: 25, draws: { all: [8, 8, 6] }, gain: { 0: ALL, 1: ALL },
    bounds: { minX: -17.588, maxX: 26.082, minZ: -29.984, maxZ: 18.246, top: 25 },
    before: { all: [5593, 3014, 402] },
    cap: { all: [5832, 3287, 402] },
  },
  'matriz-de-santa-barbara-de-nexe': {
    heightM: 23, draws: { all: [9, 9, 8] }, gain: { 0: ALL, 1: ALL },
    bounds: { minX: -16.548, maxX: 11.773, minZ: -18.181, maxZ: 13.169, top: 23 },
    before: { all: [4453, 2760, 468] },
    cap: { all: [4562, 2880, 468] },
  },
  'igreja-de-sao-mamede-evora': {
    heightM: 16,
    draws: { low: [14, 14, 9], medium: [14, 14, 9], high: [17, 14, 9], ultra: [17, 14, 9] },
    gain: { 0: ALL, 1: ALL },
    bounds: { minX: -16.87, maxX: 23.42, minZ: -8.78, maxZ: 9.45, top: 16 },
    before: {
      low: [1943, 1907, 1132], medium: [2003, 1967, 1132],
      high: [3467, 1967, 1132], ultra: [3587, 1967, 1132],
    },
    cap: {
      low: [2430, 2385, 1132], medium: [2505, 2460, 1132],
      high: [4335, 2460, 1132], ultra: [4485, 2460, 1132],
    },
  },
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
  'teatro-bernardim-ribeiro': {
    heightM: 14, draws: { all: [4, 4, 3] }, gain: { 0: ALL },
    bounds: { minX: -21.242, maxX: 11.738, minZ: -23.428, maxZ: 11.132, top: 14 },
    before: { all: [4583, 2132, 78] },
    cap: { all: [4847, 2153, 78] },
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
  test(id + ' Ember S0 R57 budgets, draws, footprint and registered height', () => {
    const landmark = LANDMARKS.find(row => row.id === id);
    assert.equal(landmark.heightM, base.heightM, id + ' registered heightM');
    for (const quality of PRESETS) {
      const expectedDraws = base.draws[quality] ?? base.draws.all;
      const before = base.before[quality] ?? base.before.all;
      const cap = base.cap[quality] ?? base.cap.all;
      for (const tier of [0, 1, 2]) {
        const { triangles, draws, bounds: b } = measure(id, quality, tier);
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
    }
    const ctx = { THREE: adapter, settings: { quality: 'high' } };
    const a = createLandmark(id, ctx, 0), b = createLandmark(id, ctx, 0);
    try {
      assert.equal(digest(a), digest(b), id + ' deterministic near-tier geometry');
    } finally { disposeLandmark(a); disposeLandmark(b); }
  });
}

test('Ember S0 R57 cameras are absolute, clear and 30-60 m from their models', {
  skip: !existsSync('data/tiles-v10'),
}, () => {
  const reader = tileReader('data/tiles-v10'), world = createWorld(reader), trees = treeWorld(reader);
  assert.deepEqual(cameras.map(c => c.name), Object.keys(BASE).map(id => id + '-ember-s0-r57'));
  for (const camera of cameras) {
    const id = camera.name.slice(0, -'-ember-s0-r57'.length);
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
