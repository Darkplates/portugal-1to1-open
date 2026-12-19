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
import cameras from '../../tools/qa/cameras/ember-sul-s0-r56.json' with { type: 'json' };

// Ember swarm slot 0 round 56. The five lowest-density frameable
// models in this slot's files that still had usable headroom under
// every recorded cap (Ember R1/R7/R8 ceilings, and for the Devesa
// and the Beja cathedral the Round 27 ceilings wired into the R24
// audit; the binding ceiling is the minimum of them, per preset
// and tier, and the caps do not stack). `before` is the measured
// pre-R56 count, `cap` the binding recorded ceiling, draws
// unchanged throughout.
const PRESETS = ['low', 'medium', 'high', 'ultra'];
const ALL = [...PRESETS];
const BASE = {
  'santa-maria-da-devesa': {
    heightM: 23, draws: { all: [4, 4, 2] }, gain: { 0: ALL, 1: ALL },
    bounds: { minX: -27.019, maxX: 31.871, minZ: -24.6475, maxZ: 23.3825, top: 23 },
    before: { all: [6716, 4118, 142] },
    cap: { all: [7046, 4261, 152] },
  },
  'se-catedral-de-beja': {
    heightM: 20, draws: { all: [4, 4, 3] }, gain: { 0: ALL, 1: ALL },
    bounds: { minX: -28.8911, maxX: 26.0389, minZ: -27.47, maxZ: 16.16, top: 20 },
    before: { all: [5700, 3186, 62] },
    cap: { all: [5987, 3525, 67] },
  },
  'forte-de-santo-antonio-da-pedra-da-gale': {
    heightM: 8.4, draws: { all: [4, 4, 3] }, gain: { 0: ALL, 1: ALL },
    bounds: { minX: -27.236, maxX: 22.764, minZ: -21.254, maxZ: 25.496, top: 8.4 },
    before: { all: [2267, 1177, 110] },
    cap: { all: [2880, 1572, 137] },
  },
  'igreja-matriz-de-portimao': {
    heightM: 19, draws: { all: [11, 11, 9] }, gain: { 0: ALL, 1: ALL },
    bounds: { minX: -18.62, maxX: 19.76, minZ: -14.49, maxZ: 12.45, top: 18.204 },
    before: {
      low: [4594, 2972, 1136], medium: [4594, 2972, 1136],
      high: [4690, 3068, 1232], ultra: [4690, 3068, 1232],
    },
    cap: {
      low: [5743, 3716, 1420], medium: [5743, 3716, 1420],
      high: [5863, 3836, 1540], ultra: [5863, 3836, 1540],
    },
  },
  'mae-soberana-loule': {
    heightM: 17, draws: { all: [5, 5, 4] }, gain: { 0: ALL, 1: ALL },
    bounds: { minX: -14.36, maxX: 17.4, minZ: -22.03, maxZ: 9.73, top: 17 },
    before: {
      low: [1891, 1251, 504], medium: [2887, 1911, 792],
      high: [4215, 2791, 1176], ultra: [5543, 3671, 1560],
    },
    cap: {
      low: [2365, 1565, 630], medium: [3610, 2390, 990],
      high: [5270, 3490, 1470], ultra: [6930, 4590, 1950],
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
  test(id + ' Ember S0 R56 budgets, draws, footprint and registered height', () => {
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

test('Ember S0 R56 cameras are absolute, clear and 30-60 m from their models', {
  skip: !existsSync('data/tiles-v10'),
}, () => {
  const reader = tileReader('data/tiles-v10'), world = createWorld(reader), trees = treeWorld(reader);
  assert.deepEqual(cameras.map(c => c.name), Object.keys(BASE).map(id => id + '-ember-s0-r56'));
  for (const camera of cameras) {
    const id = camera.name.slice(0, -'-ember-s0-r56'.length);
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
