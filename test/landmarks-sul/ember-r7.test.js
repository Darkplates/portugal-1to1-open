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
import cameras from '../../tools/qa/cameras/ember-sul-r7.json' with { type: 'json' };

// Recorded pre-Ember-R7 budgets (triangles and draws per preset/tier).
// The same bases are frozen for the R24 caps in ember-r7-before.json
// (High near/middle/far).
const PRESETS = ['low', 'medium', 'high', 'ultra'];
const BASE = {
  'sao-francisco-evora': {
    heightM: 31, draws: { all: [12, 12, 12] },
    bounds: { minX: -32.49, maxX: 56.27, minZ: -27.79, maxZ: 38.71, top: 31 },
    triangles: {
      low: [9263, 6016, 3386], medium: [9263, 6016, 3386],
      high: [9743, 6496, 3866], ultra: [9743, 6496, 3866],
    },
  },
  'igreja-de-santa-maria-beja': {
    heightM: 19,
    draws: { low: [18, 18, 10], medium: [18, 18, 10], high: [21, 18, 10], ultra: [21, 18, 10] },
    bounds: { minX: -17.62, maxX: 16.34, minZ: -22.82, maxZ: 20.02, top: 19 },
    triangles: {
      low: [2154, 2119, 1207], medium: [2238, 2203, 1207],
      high: [3550, 2203, 1207], ultra: [3718, 2203, 1207],
    },
  },
  'convento-da-graca-evora': {
    heightM: 19, draws: { all: [7, 7, 5] },
    bounds: { minX: -24.17, maxX: 41.51, minZ: -35.63, maxZ: 19.65, top: 19 },
    triangles: {
      low: [5789, 4181, 2265], medium: [5789, 4181, 2265],
      high: [5933, 4325, 2409], ultra: [5933, 4325, 2409],
    },
  },
  'forte-da-ponta-da-bandeira': {
    heightM: 9.5, draws: { all: [10, 10, 9] },
    bounds: { minX: -16.29, maxX: 16.26, minZ: -17.48, maxZ: 24.945, top: 9.5 },
    triangles: { all: [4077, 2289, 588] },
  },
  'igreja-de-sao-clemente-loule': {
    heightM: 23,
    draws: { low: [12, 12, 9], medium: [12, 12, 9], high: [15, 12, 9], ultra: [15, 12, 9] },
    bounds: { minX: -16.61, maxX: 22.1531, minZ: -119.6931, maxZ: 19.35, top: 23 },
    triangles: {
      low: [1870, 1835, 1199], medium: [1918, 1883, 1199],
      high: [3170, 1883, 1199], ultra: [3266, 1883, 1199],
    },
  },
  'santa-maria-da-devesa': {
    heightM: 23, draws: { all: [4, 4, 2] },
    bounds: { minX: -27.019, maxX: 31.871, minZ: -24.6475, maxZ: 23.3825, top: 23 },
    triangles: { all: [5637, 3474, 142] },
  },
  'se-catedral-de-beja': {
    heightM: 20, draws: { all: [4, 4, 3] },
    bounds: { minX: -28.8911, maxX: 26.0389, minZ: -27.47, maxZ: 16.16, top: 20 },
    triangles: { all: [4790, 2820, 62] },
  },
  'mesquita-igreja-de-mertola': {
    heightM: 12.5,
    draws: { low: [9, 9, 7], medium: [9, 9, 7], high: [10, 10, 8], ultra: [10, 10, 8] },
    bounds: { minX: -12.57, maxX: 12.28, minZ: -8.51, maxZ: 11.62, top: 12.5 },
    triangles: {
      low: [1003, 918, 290], medium: [1003, 918, 290],
      high: [1547, 1462, 834], ultra: [1547, 1462, 834],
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
  test(id + ' Ember R7 budgets, draws, footprint and registered height', () => {
    const landmark = LANDMARKS.find(row => row.id === id);
    assert.equal(landmark.heightM, base.heightM, id + ' registered heightM');
    for (const quality of PRESETS) {
      const expected = base.triangles[quality] ?? base.triangles.all;
      const expectedDraws = base.draws[quality] ?? base.draws.all;
      for (const tier of [0, 1, 2]) {
        const { triangles, draws, bounds: b } = measure(id, quality, tier);
        assert.ok(triangles <= Math.floor(expected[tier] * 1.25),
          `${id} ${quality} tier${tier} triangles ${triangles} exceeds +25% of ${expected[tier]}`);
        assert.equal(draws, expectedDraws[tier], `${id} ${quality} tier${tier} draws`);
        assert.ok(triangles > expected[0] || tier !== 0, id + ' near tier gained detail');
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

test('Ember R7 cameras are absolute, clear and 30-60 m from their models', {
  skip: !existsSync('data/tiles-v10'),
}, () => {
  const reader = tileReader('data/tiles-v10'), world = createWorld(reader), trees = treeWorld(reader);
  assert.deepEqual(cameras.map(c => c.name), Object.keys(BASE).map(id => id + '-ember-r7'));
  for (const camera of cameras) {
    const id = camera.name.slice(0, -'-ember-r7'.length);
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
      assert.ok(distance >= 30 && distance <= 60, `${id} clearance ${distance.toFixed(1)} m`);
      const shot = framing(camera, parts, frame, trees);
      assert.ok(shot.fits, `${id} framing ${JSON.stringify(shot)}`);
      console.log(`${id} ${distance.toFixed(1)} m, absolute altitude ${camera.h.toFixed(2)} m`);
    } finally { disposeLandmark(model); }
  }
});
