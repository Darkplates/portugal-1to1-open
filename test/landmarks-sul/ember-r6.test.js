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
import cameras from '../../tools/qa/cameras/ember-sul-r6.json' with { type: 'json' };

// Recorded pre-Ember-R6 budgets (triangles and draws per preset/tier).
// The same bases are frozen for the R24 caps in ember-r6-before.json
// (High near/middle/far).
const PRESETS = ['low', 'medium', 'high', 'ultra'];
const BASE = {
  'forte-de-sao-clemente': {
    heightM: 15, draws: { all: [7, 7, 5] },
    bounds: { minX: -16.54, maxX: 31.76, minZ: -26.77, maxZ: 18.37, top: 8.3 },
    triangles: {
      low: [3420, 2080, 824], medium: [3528, 2188, 932],
      high: [3684, 2344, 1088], ultra: [3684, 2344, 1088],
    },
  },
  'convento-das-bernardas': {
    heightM: 11, draws: { all: [4, 4, 2] },
    bounds: { minX: -32.6257, maxX: 52.7343, minZ: -40.245, maxZ: 67.255, top: 11 },
    triangles: { all: [6049, 3223, 80] },
  },
  'igreja-da-misericordia-evora': {
    heightM: 12,
    draws: { low: [9, 9, 7], medium: [9, 9, 7], high: [12, 9, 7], ultra: [12, 9, 7] },
    bounds: { minX: -7.08, maxX: 7.11, minZ: -13.86, maxZ: 14.5228, top: 12 },
    triangles: {
      low: [556, 510, 332], medium: [556, 510, 332],
      high: [960, 510, 332], ultra: [960, 510, 332],
    },
  },
  'camara-municipal-de-evora': {
    heightM: 15.2, draws: { all: [4, 4, 2] },
    bounds: { minX: -27.3178, maxX: 18.3322, minZ: -24.0684, maxZ: 22.2616, top: 15.2 },
    triangles: { all: [3209, 1775, 42] },
  },
  'se-de-faro': {
    heightM: 21,
    draws: { low: [8, 8, 5], medium: [8, 8, 5], high: [9, 9, 6], ultra: [9, 9, 6] },
    bounds: { minX: -21.31, maxX: 18.22, minZ: -20.99, maxZ: 28.11, top: 21 },
    triangles: {
      low: [3325, 1420, 572], medium: [3337, 1432, 584],
      high: [4317, 2412, 1564], ultra: [4341, 2436, 1588],
    },
  },
  'convento-da-conceicao-beja': {
    heightM: 20, draws: { all: [8, 8, 6] },
    bounds: { minX: -27.46, maxX: 29.05, minZ: -30.4, maxZ: 29.8, top: 17.35 },
    triangles: {
      low: [1260, 1254, 1200], medium: [1700, 1254, 1200],
      high: [4059, 2227, 1200], ultra: [4059, 2227, 1200],
    },
  },
  'se-de-portalegre': {
    heightM: 35, draws: { all: [11, 11, 9] },
    bounds: { minX: -40.06, maxX: 29.71, minZ: -31.1, maxZ: 28.54, top: 23.442 },
    triangles: {
      low: [7522, 5190, 2546], medium: [7522, 5190, 2546],
      high: [7714, 5382, 2738], ultra: [7714, 5382, 2738],
    },
  },
  'forte-de-cacela-velha': {
    heightM: 13.5, draws: { all: [9, 9, 6] },
    bounds: { minX: -25.3388, maxX: 27.1288, minZ: -26.5969, maxZ: 22.66, top: 7.561 },
    triangles: { all: [1788, 1458, 632] },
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
  test(id + ' Ember R6 budgets, draws, footprint and registered height', () => {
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

test('Ember R6 cameras are absolute, clear and 30-60 m from their models', {
  skip: !existsSync('data/tiles-v10'),
}, () => {
  const reader = tileReader('data/tiles-v10'), world = createWorld(reader), trees = treeWorld(reader);
  assert.deepEqual(cameras.map(c => c.name), Object.keys(BASE).map(id => id + '-ember-r6'));
  for (const camera of cameras) {
    const id = camera.name.slice(0, -'-ember-r6'.length);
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
