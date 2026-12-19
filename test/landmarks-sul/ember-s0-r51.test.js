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
import cameras from '../../tools/qa/cameras/ember-sul-s0-r51.json' with { type: 'json' };

// Ember swarm slot 0 round 51. The five lowest-density frameable
// models in this slot's files that still had headroom under every
// recorded cap (Round 25/26 caps and the Ember R5/R6 caps, which do
// not stack: the binding ceiling is the minimum of them, measured
// per preset and tier). `before` is the measured pre-R51 count,
// `cap` the binding recorded ceiling, `draws` unchanged throughout.
const PRESETS = ['low', 'medium', 'high', 'ultra'];
const BASE = {
  'teatro-garcia-de-resende': {
    heightM: 17, draws: { all: [6, 6, 5] },
    bounds: { minX: -18.2, maxX: 18.44, minZ: -27.33, maxZ: 29.2078, top: 17 },
    before: {
      low: [2007, 1249, 385], medium: [2007, 1249, 385],
      high: [2475, 1249, 385], ultra: [2475, 1249, 385],
    },
    cap: {
      low: [2238, 1441, 481], medium: [2238, 1441, 481],
      high: [2823, 1441, 481], ultra: [2823, 1441, 481],
    },
  },
  'teatro-pax-julia': {
    heightM: 16, draws: { all: [7, 7, 4] },
    bounds: { minX: -21.63, maxX: 21.513, minZ: -25.78, maxZ: 26.2004, top: 16 },
    before: {
      low: [1672, 1232, 374], medium: [1672, 1232, 374],
      high: [2524, 1232, 374], ultra: [2524, 1232, 374],
    },
    cap: {
      low: [1700, 1420, 467], medium: [1700, 1420, 467],
      high: [2765, 1420, 467], ultra: [2765, 1420, 467],
    },
  },
  'mercado-de-loule': {
    heightM: 15, draws: { all: [13, 13, 12] },
    bounds: { minX: -54.4, maxX: 54.7, minZ: -18.55, maxZ: 18.72, top: 15 },
    before: {
      low: [8073, 4969, 752], medium: [8073, 4969, 752],
      high: [8329, 5225, 1008], ultra: [8329, 5225, 1008],
    },
    cap: {
      low: [8943, 5811, 940], medium: [8943, 5811, 940],
      high: [9223, 6086, 1260], ultra: [9223, 6086, 1260],
    },
  },
  'se-de-faro': {
    heightM: 21,
    draws: { low: [8, 8, 5], medium: [8, 8, 5], high: [9, 9, 6], ultra: [9, 9, 6] },
    bounds: { minX: -21.31, maxX: 18.22, minZ: -20.99, maxZ: 28.11, top: 21 },
    before: {
      low: [3695, 1410, 572], medium: [3707, 1422, 584],
      high: [4317, 2402, 1564], ultra: [4341, 2426, 1588],
    },
    cap: {
      low: [4168, 1775, 715], medium: [4183, 1790, 730],
      high: [5078, 2685, 1625], ultra: [5438, 3045, 1985],
    },
  },
  'se-de-portalegre': {
    heightM: 35, draws: { all: [11, 11, 9] },
    bounds: { minX: -40.06, maxX: 29.71, minZ: -31.1, maxZ: 28.54, top: 23.442 },
    before: {
      low: [7936, 5649, 2546], medium: [7936, 5649, 2546],
      high: [8209, 5841, 2738], ultra: [8209, 5841, 2738],
    },
    cap: {
      low: [9402, 6487, 3182], medium: [9402, 6487, 3182],
      high: [9642, 6621, 3272], ultra: [9642, 6621, 3272],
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
  test(id + ' Ember S0 R51 budgets, draws, footprint and registered height', () => {
    const landmark = LANDMARKS.find(row => row.id === id);
    assert.equal(landmark.heightM, base.heightM, id + ' registered heightM');
    for (const quality of PRESETS) {
      const expectedDraws = base.draws[quality] ?? base.draws.all;
      for (const tier of [0, 1, 2]) {
        const { triangles, draws, bounds: b } = measure(id, quality, tier);
        assert.ok(triangles <= base.cap[quality][tier],
          `${id} ${quality} tier${tier} triangles ${triangles} exceeds recorded cap ${base.cap[quality][tier]}`);
        assert.equal(draws, expectedDraws[tier], `${id} ${quality} tier${tier} draws`);
        // Detail gained in the middle tier at every preset and in the
        // near tier at high detail (Pax Julia's low-preset near tier
        // had only 28 triangles of headroom and is deliberately kept).
        if (tier === 1) assert.ok(triangles > base.before[quality][tier], id + ' middle tier gained detail');
        if (tier === 0 && (quality === 'high' || quality === 'ultra'))
          assert.ok(triangles > base.before[quality][tier], id + ' near tier gained detail at high detail');
        if (tier === 2) assert.equal(triangles, base.before[quality][tier], id + ' far tier unchanged');
        if (b) {
          for (const key of ['minX', 'maxX']) {
            assert.ok(Math.abs(b[key] - base.bounds[key]) <= .25, `${id} footprint ${key}`);
          }
          assert.ok(Math.abs(b.minY - base.bounds.minZ) <= .25, id + ' footprint minZ');
          assert.ok(Math.abs(b.maxY - base.bounds.maxZ) <= .25, id + ' footprint maxZ');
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

test('Ember S0 R51 cameras are absolute, clear and 30-60 m from their models', {
  skip: !existsSync('data/tiles-v10'),
}, () => {
  const reader = tileReader('data/tiles-v10'), world = createWorld(reader), trees = treeWorld(reader);
  assert.deepEqual(cameras.map(c => c.name), Object.keys(BASE).map(id => id + '-ember-s0-r51'));
  for (const camera of cameras) {
    const id = camera.name.slice(0, -'-ember-s0-r51'.length);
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
