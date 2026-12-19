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
import cameras from '../../tools/qa/cameras/ember-sul-s0-r58.json' with { type: 'json' };

// Ember swarm slot 0 round 58. The five lowest-density frameable
// models in this slot's files that still had usable headroom under
// every recorded cap (for Albufeira and Silves the binding
// ceilings are the Round 28 budgets wired into the R24 audit,
// capped further by the Ember R9 ceilings; for Estoi and Alvor
// the Ember R9 ceilings; for the Piedade sanctuary the Ember R10
// ceilings; the binding ceiling is the minimum of them, per
// preset and tier, and the caps do not stack). `before` is the
// measured pre-R58 count, `cap` the binding recorded ceiling,
// draws unchanged throughout.
const PRESETS = ['low', 'medium', 'high', 'ultra'];
const ALL = [...PRESETS];
const BASE = {
  'igreja-matriz-de-albufeira': {
    heightM: 28, draws: { all: [4, 4, 3] }, gain: { 0: ALL, 1: ALL },
    bounds: { minX: -18.109, maxX: 24.351, minZ: -12.506, maxZ: 12.414, top: 28 },
    before: { all: [5610, 2916, 82] },
    cap: { all: [5961, 3285, 92] },
  },
  'camara-municipal-de-silves': {
    heightM: 12.7, draws: { all: [4, 4, 2] }, gain: { 0: ALL, 1: ALL },
    bounds: { minX: -19.176, maxX: 21.314, minZ: -21.932, maxZ: 12.448, top: 12.7 },
    before: { all: [7200, 3320, 26] },
    cap: { all: [7378, 3513, 32] },
  },
  'palacio-de-estoi': {
    heightM: 17,
    draws: { low: [4, 4, 3], medium: [4, 4, 3], high: [7, 4, 3], ultra: [7, 4, 3] },
    // Middle-tier additions are gated to high detail so the
    // low-preset Wave 7 total stays inside its budget.
    gain: { 0: ALL, 1: ['high', 'ultra'] },
    bounds: { minX: -21.88, maxX: 24.53, minZ: -21.38, maxZ: 14.58, top: 13.85 },
    before: {
      low: [2093, 1635, 130], medium: [2093, 1635, 130],
      high: [5902, 1634, 130], ultra: [5902, 1634, 130],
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
  'santuario-do-senhor-jesus-da-piedade': {
    heightM: 21, draws: { all: [6, 6, 5] }, gain: { 0: ALL, 1: ALL },
    bounds: { minX: -21.336, maxX: 18.654, minZ: -13.333, maxZ: 11.277, top: 21 },
    before: { all: [4873, 2853, 332] },
    cap: { all: [5453, 3376, 415] },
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
  test(id + ' Ember S0 R58 budgets, draws, footprint and registered height', () => {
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

test('Ember S0 R58 cameras are absolute, clear and 30-60 m from their models', {
  skip: !existsSync('data/tiles-v10'),
}, () => {
  const reader = tileReader('data/tiles-v10'), world = createWorld(reader), trees = treeWorld(reader);
  assert.deepEqual(cameras.map(c => c.name), Object.keys(BASE).map(id => id + '-ember-s0-r58'));
  for (const camera of cameras) {
    const id = camera.name.slice(0, -'-ember-s0-r58'.length);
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
