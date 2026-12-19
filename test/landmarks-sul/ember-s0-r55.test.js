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
import cameras from '../../tools/qa/cameras/ember-sul-s0-r55.json' with { type: 'json' };

// Ember swarm slot 0 round 55. The five lowest-density frameable
// models in this slot's files that still had usable headroom under
// every recorded cap (Ember R7 ceilings, and for the Graca and the
// Devesa the Round 26/27 ceilings wired into the R24 audit; the
// binding ceiling is the minimum of them, per preset and tier, and
// the caps do not stack). `before` is the measured pre-R55 count,
// `cap` the binding recorded ceiling, draws unchanged throughout.
const PRESETS = ['low', 'medium', 'high', 'ultra'];
const ALL = [...PRESETS];
const BASE = {
  'sao-francisco-evora': {
    heightM: 31, draws: { all: [12, 12, 12] },
    gain: { 0: ['high', 'ultra'], 1: ALL },
    bounds: { minX: -32.49, maxX: 56.27, minZ: -27.79, maxZ: 38.71, top: 31 },
    before: {
      low: [11476, 6858, 3386], medium: [11476, 6858, 3386],
      high: [11956, 7338, 3866], ultra: [11956, 7338, 3866],
    },
    cap: {
      low: [11578, 7520, 4232], medium: [11578, 7520, 4232],
      high: [12178, 8120, 4832], ultra: [12178, 8120, 4832],
    },
  },
  'igreja-de-santa-maria-beja': {
    heightM: 19, gain: { 0: ALL, 1: ALL },
    draws: { low: [18, 18, 10], medium: [18, 18, 10], high: [21, 18, 10], ultra: [21, 18, 10] },
    bounds: { minX: -17.683, maxX: 16.34, minZ: -22.82, maxZ: 20.083, top: 19 },
    before: {
      low: [2154, 2118, 1207], medium: [2238, 2202, 1207],
      high: [3550, 2202, 1207], ultra: [3718, 2202, 1207],
    },
    cap: {
      low: [2693, 2648, 1508], medium: [2798, 2753, 1508],
      high: [4438, 2753, 1508], ultra: [4648, 2753, 1508],
    },
  },
  'convento-da-graca-evora': {
    heightM: 19, draws: { all: [7, 7, 5] }, gain: { 0: ALL, 1: ALL },
    bounds: { minX: -24.17, maxX: 41.51, minZ: -35.63, maxZ: 19.65, top: 19 },
    before: {
      low: [6506, 4341, 2265], medium: [6506, 4341, 2265],
      high: [6650, 4485, 2409], ultra: [6650, 4485, 2409],
    },
    cap: {
      low: [7236, 5226, 2831], medium: [7236, 5226, 2831],
      high: [6876, 4866, 2471], ultra: [6876, 4866, 2471],
    },
  },
  'forte-da-ponta-da-bandeira': {
    heightM: 9.5, draws: { all: [10, 10, 9] }, gain: { 0: ALL, 1: ALL },
    bounds: { minX: -16.29, maxX: 16.26, minZ: -17.48, maxZ: 24.945, top: 9.5 },
    before: { all: [4077, 2288, 588] },
    cap: { all: [5097, 2861, 735] },
  },
  'santa-maria-da-devesa': {
    heightM: 23, draws: { all: [4, 4, 2] }, gain: { 0: ALL, 1: ALL },
    bounds: { minX: -27.019, maxX: 31.871, minZ: -24.6475, maxZ: 23.3825, top: 23 },
    before: { all: [6450, 3769, 142] },
    cap: { all: [7046, 4261, 152] },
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
  test(id + ' Ember S0 R55 budgets, draws, footprint and registered height', () => {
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

test('Ember S0 R55 cameras are absolute, clear and 30-60 m from their models', {
  skip: !existsSync('data/tiles-v10'),
}, () => {
  const reader = tileReader('data/tiles-v10'), world = createWorld(reader), trees = treeWorld(reader);
  assert.deepEqual(cameras.map(c => c.name), Object.keys(BASE).map(id => id + '-ember-s0-r55'));
  for (const camera of cameras) {
    const id = camera.name.slice(0, -'-ember-s0-r55'.length);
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
