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
import cameras from '../../tools/qa/cameras/ember-sul-r8.json' with { type: 'json' };

// Recorded pre-Ember-R8 budgets (triangles and draws per preset/tier).
// The High near/middle/far bases are frozen in ember-r8-before.json.
const PRESETS = ['low', 'medium', 'high', 'ultra'];
const BASE = {
  'museu-da-tapecaria-de-portalegre': {
    heightM: 10, draws: { all: [4, 4, 2] },
    bounds: { minX: -17.236, maxX: 15.674, minZ: -19.431, maxZ: 12.859, top: 10 },
    triangles: { all: [2263, 1003, 38] },
  },
  'praca-de-touros-de-beja': {
    heightM: 10, draws: { all: [4, 4, 3] },
    bounds: { minX: -27.186, maxX: 29.974, minZ: -28.984, maxZ: 27.766, top: 10 },
    triangles: { all: [7734, 5196, 684] },
  },
  'igreja-matriz-de-portimao': {
    heightM: 19, draws: { all: [11, 11, 9] },
    bounds: { minX: -18.62, maxX: 19.76, minZ: -14.49, maxZ: 12.45, top: 18.204 },
    triangles: {
      low: [4594, 2973, 1136], medium: [4594, 2973, 1136],
      high: [4690, 3069, 1232], ultra: [4690, 3069, 1232],
    },
  },
  'sao-sebastiao-de-lagos': {
    heightM: 22.5, draws: { all: [7, 7, 6] },
    bounds: { minX: -23.772, maxX: 17.108, minZ: -10.618, maxZ: 16.252, top: 22.5 },
    triangles: { all: [3808, 2192, 346] },
  },
  'mae-soberana-loule': {
    heightM: 17, draws: { all: [5, 5, 4] },
    bounds: { minX: -14.36, maxX: 17.4, minZ: -22.03, maxZ: 9.73, top: 17 },
    triangles: {
      low: [1891, 1252, 504], medium: [2887, 1912, 792],
      high: [4215, 2792, 1176], ultra: [5543, 3672, 1560],
    },
  },
  'matriz-de-olhao': {
    heightM: 25, draws: { all: [8, 8, 6] },
    bounds: { minX: -17.588, maxX: 26.082, minZ: -29.984, maxZ: 18.246, top: 25 },
    triangles: { all: [4666, 2630, 402] },
  },
  'matriz-de-santa-barbara-de-nexe': {
    heightM: 23, draws: { all: [9, 9, 8] },
    bounds: { minX: -16.548, maxX: 11.773, minZ: -18.181, maxZ: 13.169, top: 23 },
    triangles: { all: [3730, 2436, 468] },
  },
  'igreja-de-sao-mamede-evora': {
    heightM: 16,
    draws: { low: [14, 14, 9], medium: [14, 14, 9], high: [17, 14, 9], ultra: [17, 14, 9] },
    bounds: { minX: -16.87, maxX: 23.42, minZ: -8.78, maxZ: 9.45, top: 16 },
    triangles: {
      low: [1943, 1908, 1132], medium: [2003, 1968, 1132],
      high: [3467, 1968, 1132], ultra: [3587, 1968, 1132],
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
  test(id + ' Ember R8 budgets, draws, footprint and registered height', () => {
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

test('Ember R8 cameras are absolute, clear and 30-60 m from their models', {
  skip: !existsSync('data/tiles-v10'),
}, () => {
  const reader = tileReader('data/tiles-v10'), world = createWorld(reader), trees = treeWorld(reader);
  assert.deepEqual(cameras.map(c => c.name), Object.keys(BASE).map(id => id + '-ember-r8'));
  for (const camera of cameras) {
    const id = camera.name.slice(0, -'-ember-r8'.length);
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
