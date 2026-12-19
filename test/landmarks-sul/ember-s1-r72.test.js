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
import cameras from '../../tools/qa/cameras/ember-sul-s1-r72.json' with { type: 'json' };

// Ember swarm slot 1 round 72. Two frameable models built in this slot's
// files still had usable near-tier headroom under every recorded cap;
// the binding ceiling is the tightest existing test cap (R1 + S0 R59 for
// Alvito, R1 for Belixe), per preset and tier. `before` is the measured
// pre-R72 count; near-tier additions only (far tier byte-count unchanged).
const PRESETS = ['low', 'medium', 'high', 'ultra'];
const BASE = {
  'castelo-de-alvito': {
    heightM: 18, draws: [4, 4, 2],
    bounds: { minX: -27.712, maxX: 31.638, minZ: -26.689, maxZ: 38.551, top: 18 },
    before: {
      low: [13980, 8183, 1208], medium: [13980, 8183, 1208],
      high: [13980, 8183, 1208], ultra: [13980, 8183, 1208],
    },
    cap: {
      low: [17476, 10230, 1510], medium: [17476, 10230, 1510],
      high: [17476, 10230, 1510], ultra: [17476, 10230, 1510],
    },
    gain: [0, 1],
  },
  'forte-de-santo-antonio-de-belixe': {
    heightM: 17, draws: [10, 10, 5],
    bounds: { minX: -64.435, maxX: 37.375, minZ: -29.73, maxZ: 42.57, top: 17 },
    before: {
      low: [4282, 2483, 349], medium: [4282, 2483, 349],
      high: [4282, 2483, 349], ultra: [4282, 2483, 349],
    },
    cap: {
      low: [5353, 3103, 436], medium: [5353, 3103, 436],
      high: [5353, 3103, 436], ultra: [5353, 3103, 436],
    },
    gain: [0],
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
  test(id + ' Ember S1 R72 budgets, draws, footprint and registered height', () => {
    const landmark = LANDMARKS.find(row => row.id === id);
    assert.equal(landmark.heightM, base.heightM, id + ' registered heightM');
    for (const quality of PRESETS) {
      const before = base.before[quality], cap = base.cap[quality];
      for (const tier of [0, 1, 2]) {
        const { triangles, draws, bounds: b } = measure(id, quality, tier);
        assert.ok(triangles <= cap[tier],
          `${id} ${quality} tier${tier} triangles ${triangles} exceeds recorded cap ${cap[tier]}`);
        assert.equal(draws, base.draws[tier], `${id} ${quality} tier${tier} draws`);
        if (base.gain.includes(tier)) assert.ok(triangles > before[tier], id + ' tier' + tier + ' gained detail');
        else assert.equal(triangles, before[tier], id + ' tier' + tier + ' unchanged');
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

test('Ember S1 R72 cameras are absolute, clear and 30-60 m from their models', {
  skip: !existsSync('data/tiles-v10'),
}, () => {
  const reader = tileReader('data/tiles-v10'), world = createWorld(reader), trees = treeWorld(reader);
  assert.deepEqual(cameras.map(c => c.name), Object.keys(BASE).map(id => id + '-ember-s1-r72'));
  for (const camera of cameras) {
    const id = camera.name.slice(0, -'-ember-s1-r72'.length);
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
      if (id === 'forte-de-santo-antonio-de-belixe') assert.ok(!shot.treeOccluded, id + ' clear of trees');
      console.log(`${id} ${distance.toFixed(1)} m, absolute altitude ${camera.h.toFixed(2)} m`);
    } finally { disposeLandmark(model); }
  }
});
