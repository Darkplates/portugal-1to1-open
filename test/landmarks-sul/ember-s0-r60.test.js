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
import cameras from '../../tools/qa/cameras/ember-sul-s0-r60.json' with { type: 'json' };

// Ember swarm slot 0 round 60. The five lowest-density frameable
// models in this slot's files that still had usable headroom under
// every recorded cap (the binding ceiling is the minimum of the
// Ember R7/R8 ceilings and, for the Praça de Touros, the Round 27
// budget wired into the R24 audit, per preset and tier; the caps
// do not stack). `before` is the measured pre-R60 count, `cap`
// the binding recorded ceiling, draws unchanged throughout.
// Santa Maria de Beja, Mesquita de Mértola and Mãe Soberana gain
// near-tier detail at high detail only (their low/medium ceilings
// are the binding ones); São Mamede gains at every preset and the
// Praça de Touros, whose builder is preset-invariant, gains in
// the near tier only.
const PRESETS = ['low', 'medium', 'high', 'ultra'];
const ALL = [...PRESETS];
const HIGH = ['high', 'ultra'];
const BASE = {
  'igreja-de-santa-maria-beja': {
    heightM: 19, gain: { 0: HIGH },
    draws: { low: [18, 18, 10], medium: [18, 18, 10], high: [21, 18, 10], ultra: [21, 18, 10] },
    bounds: { minX: -17.683, maxX: 16.34, minZ: -22.82, maxZ: 20.083, top: 19 },
    before: {
      low: [2155, 2119, 1207], medium: [2239, 2203, 1207],
      high: [3550, 2203, 1207], ultra: [3718, 2203, 1207],
    },
    cap: {
      low: [2693, 2648, 1508], medium: [2798, 2753, 1508],
      high: [4438, 2753, 1508], ultra: [4648, 2753, 1508],
    },
  },
  'mesquita-igreja-de-mertola': {
    heightM: 12.5, gain: { 0: HIGH },
    draws: { low: [9, 9, 7], medium: [9, 9, 7], high: [10, 10, 8], ultra: [10, 10, 8] },
    bounds: { minX: -12.57, maxX: 12.28, minZ: -8.51, maxZ: 11.62, top: 12.5 },
    before: {
      low: [1004, 918, 290], medium: [1004, 918, 290],
      high: [1547, 1462, 834], ultra: [1547, 1462, 834],
    },
    cap: {
      low: [1255, 1147, 362], medium: [1255, 1147, 362],
      high: [1935, 1827, 1042], ultra: [1935, 1827, 1042],
    },
  },
  'praca-de-touros-de-beja': {
    heightM: 10, draws: { all: [4, 4, 3] }, gain: { 0: ALL },
    bounds: { minX: -27.186, maxX: 29.974, minZ: -28.984, maxZ: 27.766, top: 10 },
    before: { all: [8472, 5692, 684] },
    cap: { all: [8587, 5705, 855] },
  },
  'mae-soberana-loule': {
    heightM: 17, gain: { 0: HIGH },
    draws: { all: [5, 5, 4] },
    bounds: { minX: -14.36, maxX: 17.4, minZ: -22.03, maxZ: 9.73, top: 17 },
    before: {
      low: [1892, 1252, 504], medium: [2888, 1912, 792],
      high: [4215, 2792, 1176], ultra: [5543, 3672, 1560],
    },
    cap: {
      low: [2365, 1565, 630], medium: [3610, 2390, 990],
      high: [5270, 3490, 1470], ultra: [6930, 4590, 1950],
    },
  },
  'igreja-de-sao-mamede-evora': {
    heightM: 16, gain: { 0: ALL },
    draws: { low: [14, 14, 9], medium: [14, 14, 9], high: [17, 14, 9], ultra: [17, 14, 9] },
    bounds: { minX: -16.87, maxX: 23.42, minZ: -8.78, maxZ: 9.45, top: 16 },
    before: {
      low: [1943, 1908, 1132], medium: [2003, 1968, 1132],
      high: [3467, 1968, 1132], ultra: [3587, 1968, 1132],
    },
    cap: {
      low: [2430, 2385, 1415], medium: [2505, 2460, 1415],
      high: [4335, 2460, 1415], ultra: [4485, 2460, 1415],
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
  test(id + ' Ember S0 R60 budgets, draws, footprint and registered height', () => {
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

test('Ember S0 R60 cameras are absolute, clear and 30-60 m from their models', {
  skip: !existsSync('data/tiles-v10'),
}, () => {
  const reader = tileReader('data/tiles-v10'), world = createWorld(reader), trees = treeWorld(reader);
  assert.deepEqual(cameras.map(c => c.name), Object.keys(BASE).map(id => id + '-ember-s0-r60'));
  for (const camera of cameras) {
    const id = camera.name.slice(0, -'-ember-s0-r60'.length);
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
