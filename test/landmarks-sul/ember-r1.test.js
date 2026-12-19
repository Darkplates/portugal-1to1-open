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
import cameras from '../../tools/qa/cameras/ember-sul-r1.json' with { type: 'json' };

// Recorded pre-Ember budgets (High near/middle/far per preset; most
// builders are preset-invariant except the bridge subdivisions and the
// garden hedge). Draws were measured by mesh traversal at each tier.
const PRESETS = ['low', 'medium', 'high', 'ultra'];
const BASE = {
  'ponte-antiga-de-tavira': {
    heightM: 7.4, draws: [4, 4, 4],
    bounds: { minX: -50.23, maxX: 42.71, minZ: -5.708, maxZ: 5.98, top: 6.88 },
    triangles: { low: [1588, 1028, 664], medium: [1868, 1028, 664], high: [2148, 1028, 664], ultra: [2428, 1028, 664] },
  },
  'forte-de-almadena': {
    heightM: 4.5, draws: [2, 2, 1],
    bounds: { minX: -15.113, maxX: 17.007, minZ: -11.015, maxZ: 11.435, top: 4.5 },
    triangles: { all: [831, 388, 142] },
  },
  'forte-de-santo-antonio-da-pedra-da-gale': {
    heightM: 8.4, draws: [4, 4, 3],
    bounds: { minX: -27.236, maxX: 22.764, minZ: -21.254, maxZ: 25.496, top: 8.4 },
    triangles: { all: [2267, 1258, 110] },
  },
  'forte-de-santo-antonio-de-belixe': {
    heightM: 17, draws: [10, 10, 5],
    bounds: { minX: -64.435, maxX: 37.375, minZ: -29.73, maxZ: 42.57, top: 17 },
    triangles: { all: [4282, 2483, 349] },
  },
  'jardim-do-coreto-tavira': {
    heightM: 7.3, draws: [13, 13, 12],
    bounds: { minX: -83.075, maxX: 204.377, minZ: -7.05, maxZ: 106.6, top: 7.342 },
    triangles: { low: [5152, 3206, 1204], medium: [5152, 3206, 1204], high: [6756, 3206, 1204], ultra: [6756, 3206, 1204] },
  },
  'farol-do-cabo-de-sines': {
    heightM: 28, draws: [9, 9, 6],
    bounds: { minX: -12.358, maxX: 12.522, minZ: -13.389, maxZ: 13.781, top: 28 },
    triangles: { all: [3454, 2302, 388] },
  },
  'castelo-de-alvito': {
    heightM: 18, draws: [4, 4, 2],
    bounds: { minX: -27.712, maxX: 31.638, minZ: -26.689, maxZ: 38.551, top: 18 },
    triangles: { all: [13980, 8184, 1208] },
  },
  'torre-das-aguias': {
    heightM: 22, draws: [7, 7, 6],
    bounds: { minX: -14.293, maxX: 12.367, minZ: -11.687, maxZ: 14.863, top: 22 },
    triangles: { all: [4959, 3177, 872] },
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
  test(id + ' Ember R1 budgets, draws, footprint and registered height', () => {
    const landmark = LANDMARKS.find(row => row.id === id);
    assert.equal(landmark.heightM, base.heightM, id + ' registered heightM');
    for (const quality of PRESETS) {
      const expected = base.triangles[quality] ?? base.triangles.all;
      for (const tier of [0, 1, 2]) {
        const { triangles, draws, bounds: b } = measure(id, quality, tier);
        assert.ok(triangles <= Math.floor(expected[tier] * 1.25),
          `${id} ${quality} tier${tier} triangles ${triangles} exceeds +25% of ${expected[tier]}`);
        assert.equal(draws, base.draws[tier], `${id} ${quality} tier${tier} draws`);
        if (tier === 0) assert.ok(triangles > expected[0], id + ' near tier gained detail');
        if (tier === 2) assert.equal(triangles, expected[2], id + ' far tier unchanged');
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

test('Ember R1 cameras are absolute, clear and 30-80 m from their models', {
  skip: !existsSync('data/tiles-v10'),
}, () => {
  const reader = tileReader('data/tiles-v10'), world = createWorld(reader), trees = treeWorld(reader);
  assert.deepEqual(cameras.map(c => c.name), Object.keys(BASE).map(id => id + '-ember-r1'));
  for (const camera of cameras) {
    const id = camera.name.slice(0, -'-ember-r1'.length);
    assert.equal(camera.time, 15, id + ' time');
    assert.equal(camera.date, '2026-06-21', id + ' date');
    assert.ok(Number.isFinite(camera.h) && camera.h > 0, id + ' absolute h');
    const site = LANDMARKS.find(row => row.id === id);
    const frame = placement(site, world);
    const [e, n] = project(0, camera.lon, camera.lat);
    assert.equal(checkPose(world, camera).before.bad, false, id + ' pose');
    const model = createLandmark(id, { THREE: adapter, settings: { quality: 'high' } }, 0);
    try {
      const parts = partsFor(model, false);
      const distance = approachDistance(parts, ...frame.local(e, n));
      assert.ok(distance >= 30 && distance <= 80, `${id} clearance ${distance.toFixed(1)} m`);
      if (id === 'jardim-do-coreto-tavira') {
        const subject = parts.filter(part => part.points?.length &&
          part.points.every(([x, , z]) => Math.hypot(x, z) < 15));
        const shot = framing(camera, subject, frame, trees);
        assert.ok(shot.width + shot.height > 0, id + ' bandstand visible');
      } else {
        const shot = framing(camera, parts, frame, trees);
        assert.ok(shot.fits, `${id} framing ${JSON.stringify(shot)}`);
      }
      console.log(`${id} ${distance.toFixed(1)} m, absolute altitude ${camera.h.toFixed(2)} m`);
    } finally { disposeLandmark(model); }
  }
});
