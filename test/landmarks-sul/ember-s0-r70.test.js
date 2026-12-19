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
import cameras from '../../tools/qa/cameras/ember-sul-s0-r70.json' with { type: 'json' };

// Ember swarm slot 0 round 70. Five lowest-density frameable models
// owned by this slot's files with usable near-tier headroom under every
// recorded cap; caps are the binding ceilings from the Ember R9/R10 and
// S0 R58/R61 tests (none stack). `before` is the measured pre-R70 count,
// `cap` the binding recorded ceiling and draws are unchanged.
const PRESETS = ['low', 'medium', 'high', 'ultra'];
const ALL = [...PRESETS];
const BASE = {
  'igreja-matriz-de-alvor': {
    heightM: 16.5, draws: { all: [12, 12, 10] }, gain: { 0: ALL },
    bounds: { minX: -17.41, maxX: 15.88, minZ: -10.59, maxZ: 10.5, top: 15.57 },
    before: {
      low: [4750, 3015, 1337], medium: [4750, 3015, 1337],
      high: [4846, 3111, 1433], ultra: [4846, 3111, 1433],
    },
    cap: {
      low: [5953, 3803, 1671], medium: [5953, 3803, 1671],
      high: [6073, 3923, 1791], ultra: [6073, 3923, 1791],
    },
  },
  'igreja-de-santo-antonio-lagos': {
    heightM: 19, draws: { all: [12, 12, 9] }, gain: { 0: ALL, 1: ALL },
    bounds: { minX: -11.606, maxX: 11.281, minZ: -7.574, maxZ: 13.568, top: 18.3435 },
    before: {
      low: [1648, 1236, 854], medium: [1648, 1236, 854],
      high: [1968, 1556, 1174], ultra: [1968, 1556, 1174],
    },
    cap: {
      low: [2061, 1546, 1067], medium: [2061, 1546, 1067],
      high: [2461, 1946, 1467], ultra: [2461, 1946, 1467],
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
  'igreja-do-carmo-faro': {
    heightM: 24, draws: { all: [16, 16, 15] }, gain: { 0: ALL, 1: ALL },
    bounds: { minX: -22.56, maxX: 16.65, minZ: -12.97, maxZ: 9.94, top: 23.9315 },
    before: {
      low: [5684, 3860, 2075], medium: [5684, 3860, 2075],
      high: [6100, 4276, 2491], ultra: [6100, 4276, 2491],
    },
    cap: {
      low: [7106, 4826, 2593], medium: [7106, 4826, 2593],
      high: [7626, 5346, 3113], ultra: [7626, 5346, 3113],
    },
  },
  'torre-do-relogio-albufeira': {
    heightM: 23, draws: { all: [11, 11, 8] }, gain: { 0: ALL },
    bounds: { minX: -3.96, maxX: 27.55, minZ: -27.46, maxZ: 5.36, top: 21.53 },
    before: {
      low: [3498, 2011, 1131], medium: [3498, 2011, 1131],
      high: [3498, 2011, 1131], ultra: [3498, 2011, 1131],
    },
    cap: {
      low: [4373, 2513, 1413], medium: [4373, 2513, 1413],
      high: [4373, 2513, 1413], ultra: [4373, 2513, 1413],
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
  test(id + ' Ember S0 R70 budgets, draws, footprint and registered height', () => {
    const landmark = LANDMARKS.find(row => row.id === id);
    assert.equal(landmark.heightM, base.heightM, id + ' registered heightM');
    for (const [pi, quality] of PRESETS.entries()) {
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
          for (const key of ['minX', 'maxX'])
            assert.ok(Math.abs(b[key] - base.bounds[key]) <= .25, `${id} footprint ${key}`);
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

test('Ember S0 R70 cameras are absolute, clear and 30-60 m from their models', {
  skip: !existsSync('data/tiles-v10'),
}, () => {
  const reader = tileReader('data/tiles-v10'), world = createWorld(reader), trees = treeWorld(reader);
  assert.deepEqual(cameras.map(c => c.name), Object.keys(BASE).map(id => id + '-ember-s0-r70'));
  for (const camera of cameras) {
    const id = camera.name.slice(0, -'-ember-s0-r70'.length);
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
