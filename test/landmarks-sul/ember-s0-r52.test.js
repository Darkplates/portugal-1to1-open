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
import cameras from '../../tools/qa/cameras/ember-sul-s0-r52.json' with { type: 'json' };

// Ember swarm slot 0 round 52. The five lowest-density frameable
// models in this slot's files that still had usable headroom under
// every recorded cap (Round 25/26 caps and the Ember R5/R6 caps,
// which do not stack: the binding ceiling is the minimum of them,
// measured per preset and tier). `before` is the measured pre-R52
// count, `cap` the binding recorded ceiling, draws unchanged.
const PRESETS = ['low', 'medium', 'high', 'ultra'];
const BASE = {
  'casino-de-troia': {
    heightM: 12, draws: { all: [3, 3, 2] }, gainTiers: [0, 1],
    bounds: { minX: -23.4825, maxX: 15.7375, minZ: -71.0666, maxZ: 59.1534, top: 12 },
    before: { all: [5530, 2790, 52] },
    cap: { all: [5662, 3000, 65] },
  },
  'teatro-garcia-de-resende': {
    heightM: 17, draws: { all: [6, 6, 5] }, gainTiers: [0, 1],
    bounds: { minX: -18.2, maxX: 18.44, minZ: -27.33, maxZ: 29.2078, top: 17 },
    before: {
      low: [2067, 1309, 385], medium: [2067, 1309, 385],
      high: [2643, 1309, 385], ultra: [2643, 1309, 385],
    },
    cap: {
      low: [2238, 1441, 481], medium: [2238, 1441, 481],
      high: [2823, 1441, 481], ultra: [2823, 1441, 481],
    },
  },
  'casino-de-monte-gordo': {
    heightM: 10.5, draws: { all: [5, 4, 2] }, gainTiers: [0],
    bounds: { minX: -17.0058, maxX: 26.8242, minZ: -17.8259, maxZ: 33.1241, top: 10.5 },
    before: { all: [3134, 1202, 96] },
    cap: { all: [3421, 1206, 120] },
  },
  'mercado-de-loule': {
    heightM: 15, draws: { all: [13, 13, 12] }, gainTiers: [0, 1],
    bounds: { minX: -54.4, maxX: 54.7, minZ: -18.55, maxZ: 18.72, top: 15 },
    before: {
      low: [8589, 5351, 752], medium: [8589, 5351, 752],
      high: [8845, 5607, 1008], ultra: [8845, 5607, 1008],
    },
    cap: {
      low: [8943, 5811, 940], medium: [8943, 5811, 940],
      high: [9223, 6086, 1260], ultra: [9223, 6086, 1260],
    },
  },
  'convento-das-bernardas': {
    heightM: 11, draws: { all: [4, 4, 2] }, gainTiers: [0, 1],
    bounds: { minX: -32.6257, maxX: 52.7343, minZ: -40.245, maxZ: 67.255, top: 11 },
    before: { all: [7435, 3625, 80] },
    cap: { all: [7561, 3921, 100] },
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
  test(id + ' Ember S0 R52 budgets, draws, footprint and registered height', () => {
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
        if (base.gainTiers.includes(tier))
          assert.ok(triangles > before[tier], id + ' tier' + tier + ' gained detail');
        else
          assert.equal(triangles, before[tier], id + ' tier' + tier + ' unchanged');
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

test('Ember S0 R52 cameras are absolute, clear and 30-60 m from their models', {
  skip: !existsSync('data/tiles-v10'),
}, () => {
  const reader = tileReader('data/tiles-v10'), world = createWorld(reader), trees = treeWorld(reader);
  assert.deepEqual(cameras.map(c => c.name), Object.keys(BASE).map(id => id + '-ember-s0-r52'));
  for (const camera of cameras) {
    const id = camera.name.slice(0, -'-ember-s0-r52'.length);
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
