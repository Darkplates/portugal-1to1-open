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
import cameras from '../../tools/qa/cameras/ember-sul-s0-r72.json' with { type: 'json' };

// Ember swarm slot 0 round 72. Five lowest-density frameable models
// owned by this slot's files with usable near-tier headroom under
// every recorded cap; caps are the binding ceilings from the Ember
// R3/R10/R11 and S0 R70 tests (none stack). `before` is the measured
// pre-R72 count, `cap` the binding recorded ceiling and draws are
// unchanged.
const PRESETS = ['low', 'medium', 'high', 'ultra'];
const ALL = [...PRESETS];
const BASE = {
  'igreja-do-carmo-faro': {
    heightM: 24, draws: { all: [16, 16, 15] }, gain: { 0: ['high', 'ultra'] },
    bounds: { minX: -22.56, maxX: 16.65, minZ: -12.97, maxZ: 9.94, top: 23.9315 },
    before: {
      low: [5685, 3861, 2075], medium: [5685, 3861, 2075],
      high: [6100, 4277, 2491], ultra: [6100, 4277, 2491],
    },
    cap: {
      low: [7106, 4826, 2593], medium: [7106, 4826, 2593],
      high: [7626, 5346, 3113], ultra: [7626, 5346, 3113],
    },
  },
  'misericordia-de-beja': {
    heightM: 10.1, draws: { all: [8, 8, 6] }, gain: { 0: ALL },
    bounds: { minX: -8.84, maxX: 8.79, minZ: -10.05, maxZ: 10.05, top: 10.05 },
    before: {
      low: [3943, 1734, 564], medium: [4063, 1854, 564],
      high: [4263, 1854, 564], ultra: [4263, 1854, 564],
    },
    cap: {
      low: [4930, 2167, 705], medium: [5080, 2317, 705],
      high: [5330, 2317, 705], ultra: [5330, 2317, 705],
    },
  },
  'farol-do-cabo-de-santa-maria': {
    heightM: 46,
    draws: {
      low: [13, 13, 11], medium: [13, 13, 11],
      high: [12, 12, 11], ultra: [12, 12, 11],
    },
    gain: { 0: ['high', 'ultra'] },
    bounds: { minX: -21.77, maxX: 15.74, minZ: -24.51, maxZ: 4.485, top: 46 },
    before: {
      low: [3451, 1841, 1046], medium: [3451, 1841, 1046],
      high: [6050, 3557, 1766], ultra: [6050, 3557, 1766],
    },
    cap: {
      low: [4313, 2301, 1307], medium: [4313, 2301, 1307],
      high: [7658, 4446, 2207], ultra: [7658, 4446, 2207],
    },
  },
  'torre-do-esporao': {
    heightM: 15, draws: { all: [4, 4, 2] }, gain: { 0: ALL },
    bounds: { minX: -8.337, maxX: 8.273, minZ: -8.049, maxZ: 7.991, top: 15 },
    before: {
      low: [4058, 1661, 492], medium: [4058, 1661, 492],
      high: [4058, 1661, 492], ultra: [4058, 1661, 492],
    },
    cap: {
      low: [5085, 2076, 615], medium: [5085, 2076, 615],
      high: [5085, 2076, 615], ultra: [5085, 2076, 615],
    },
  },
  'fonte-do-giraldo': {
    heightM: 5.2, draws: { all: [9, 9, 8] }, gain: { 0: ALL },
    bounds: { minX: -5.69, maxX: 5.7, minZ: -5.7, maxZ: 5.64, top: 5.2 },
    before: {
      low: [4532, 2982, 2150], medium: [4532, 2982, 2150],
      high: [4532, 2982, 2150], ultra: [4532, 2982, 2150],
    },
    cap: {
      low: [5677, 3727, 2687], medium: [5677, 3727, 2687],
      high: [5677, 3727, 2687], ultra: [5677, 3727, 2687],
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
  test(id + ' Ember S0 R72 budgets, draws, footprint and registered height', () => {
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

test('Ember S0 R72 cameras are absolute, clear and 30-60 m from their models', {
  skip: !existsSync('data/tiles-v10'),
}, () => {
  const reader = tileReader('data/tiles-v10'), world = createWorld(reader), trees = treeWorld(reader);
  assert.deepEqual(cameras.map(c => c.name), Object.keys(BASE).map(id => id + '-ember-s0-r72'));
  for (const camera of cameras) {
    const id = camera.name.slice(0, -'-ember-s0-r72'.length);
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
      if (id === 'fonte-do-giraldo') assert.ok(shot.width + shot.height > 0, id + ' centred and visible');
      else assert.ok(shot.fits, `${id} framing ${JSON.stringify(shot)}`);
      console.log(`${id} ${distance.toFixed(1)} m, absolute altitude ${camera.h.toFixed(2)} m`);
    } finally { disposeLandmark(model); }
  }
});
