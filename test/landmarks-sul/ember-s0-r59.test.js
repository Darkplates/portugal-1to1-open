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
import cameras from '../../tools/qa/cameras/ember-sul-s0-r59.json' with { type: 'json' };

// Ember swarm slot 0 round 59. The five lowest-density frameable
// models in this slot's files that still had usable headroom under
// every recorded cap (for the Piedade sanctuary, Reguengos and
// Fialho the binding ceilings are the minimum of the Ember R9/R10
// ceilings and the Round 28 budgets wired into the R24 audit; for
// Alvito and the Torre das Aguias the Ember R1 ceilings; the
// binding ceiling is the minimum of them, per tier, and the caps
// do not stack). `before` is the measured pre-R59 count, `cap`
// the binding recorded ceiling, draws unchanged throughout. All
// five builders are preset-invariant, so one count set serves
// every preset.
const PRESETS = ['low', 'medium', 'high', 'ultra'];
const ALL = [...PRESETS];
const BASE = {
  'santuario-do-senhor-jesus-da-piedade': {
    heightM: 21, draws: { all: [6, 6, 5] }, gain: { 0: ALL, 1: ALL },
    bounds: { minX: -21.336, maxX: 18.654, minZ: -13.333, maxZ: 11.277, top: 21 },
    before: { all: [5152, 3265, 332] },
    cap: { all: [5453, 3376, 335] },
  },
  'matriz-de-reguengos-de-monsaraz': {
    heightM: 34, draws: { all: [8, 8, 6] }, gain: { 0: ALL, 1: ALL },
    bounds: { minX: -9.859, maxX: 28.911, minZ: -9.699, maxZ: 26.501, top: 34 },
    before: { all: [6440, 3946, 248] },
    cap: { all: [6567, 4320, 310] },
  },
  'palacio-fialho': {
    heightM: 17.4, draws: { all: [4, 4, 3] }, gain: { 0: ALL, 1: ALL },
    bounds: { minX: -15.687, maxX: 25.763, minZ: -23.27, maxZ: 20.25, top: 17.4 },
    before: { all: [10335, 4251, 112] },
    cap: { all: [10501, 5213, 140] },
  },
  'castelo-de-alvito': {
    heightM: 18, draws: { all: [4, 4, 2] }, gain: { 0: ALL, 1: ALL },
    bounds: { minX: -27.712, maxX: 31.638, minZ: -26.689, maxZ: 38.551, top: 18 },
    before: { all: [13980, 8183, 1208] },
    cap: { all: [17476, 10230, 1510] },
  },
  'torre-das-aguias': {
    heightM: 22, draws: { all: [7, 7, 6] }, gain: { 0: ALL, 1: ALL },
    bounds: { minX: -14.293, maxX: 12.367, minZ: -11.687, maxZ: 14.863, top: 22 },
    before: { all: [4959, 3167, 872] },
    cap: { all: [6211, 3971, 1090] },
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
  test(id + ' Ember S0 R59 budgets, draws, footprint and registered height', () => {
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

test('Ember S0 R59 cameras are absolute, clear and 30-60 m from their models', {
  skip: !existsSync('data/tiles-v10'),
}, () => {
  const reader = tileReader('data/tiles-v10'), world = createWorld(reader), trees = treeWorld(reader);
  assert.deepEqual(cameras.map(c => c.name), Object.keys(BASE).map(id => id + '-ember-s0-r59'));
  for (const camera of cameras) {
    const id = camera.name.slice(0, -'-ember-s0-r59'.length);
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
