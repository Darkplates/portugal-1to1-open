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
import cameras from '../../tools/qa/cameras/ember-sul-r9.json' with { type: 'json' };

// Recorded pre-Ember-R9 budgets (triangles and draws per preset/tier).
// The High near/middle/far bases are frozen in ember-r9-before.json.
const PRESETS = ['low', 'medium', 'high', 'ultra'];
const BASE = {
  'igreja-matriz-de-cacela-velha': {
    heightM: 14, draws: { all: [10, 10, 8] },
    bounds: { minX: -14.97, maxX: 12.67, minZ: -14.02, maxZ: 10.38, top: 12.686 },
    triangles: {
      low: [3590, 2467, 1165], medium: [3590, 2467, 1165],
      high: [3686, 2563, 1261], ultra: [3686, 2563, 1261],
    },
  },
  'igreja-matriz-de-albufeira': {
    heightM: 28, draws: { all: [4, 4, 3] },
    bounds: { minX: -18.109, maxX: 24.351, minZ: -12.506, maxZ: 12.414, top: 28 },
    triangles: { all: [4769, 2643, 82] },
  },
  'teatro-bernardim-ribeiro': {
    heightM: 14, draws: { all: [4, 4, 3] },
    bounds: { minX: -21.242, maxX: 11.738, minZ: -23.428, maxZ: 11.132, top: 14 },
    triangles: { all: [4034, 1828, 78] },
  },
  'camara-municipal-de-silves': {
    heightM: 12.7, draws: { all: [4, 4, 2] },
    bounds: { minX: -19.176, maxX: 21.314, minZ: -21.932, maxZ: 12.448, top: 12.7 },
    triangles: { all: [6359, 3280, 26] },
  },
  'palacio-de-estoi': {
    heightM: 17,
    draws: { low: [4, 4, 3], medium: [4, 4, 3], high: [7, 4, 3], ultra: [7, 4, 3] },
    bounds: { minX: -21.88, maxX: 24.53, minZ: -21.38, maxZ: 14.58, top: 13.85 },
    triangles: {
      low: [2093, 1635, 130], medium: [2093, 1635, 130],
      high: [5902, 1635, 130], ultra: [5902, 1635, 130],
    },
  },
  'matriz-de-reguengos-de-monsaraz': {
    heightM: 34, draws: { all: [8, 8, 6] },
    bounds: { minX: -9.859, maxX: 28.911, minZ: -9.699, maxZ: 26.501, top: 34 },
    triangles: { all: [5254, 3678, 248] },
  },
  'igreja-matriz-de-alvor': {
    heightM: 16.5, draws: { all: [12, 12, 10] },
    bounds: { minX: -17.41, maxX: 15.88, minZ: -10.59, maxZ: 10.5, top: 15.57 },
    triangles: {
      low: [4750, 3015, 1337], medium: [4750, 3015, 1337],
      high: [4846, 3111, 1433], ultra: [4846, 3111, 1433],
    },
  },
  'ermida-de-nossa-senhora-de-guadalupe': {
    heightM: 10, draws: { all: [5, 5, 3] },
    bounds: { minX: -11.17, maxX: 10.6, minZ: -7.25, maxZ: 5.72, top: 8.48 },
    triangles: { all: [1727, 1078, 118] },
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
  test(id + ' Ember R9 budgets, draws, footprint and registered height', () => {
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

test('Ember R9 cameras are absolute, clear and 30-60 m from their models', {
  skip: !existsSync('data/tiles-v10'),
}, () => {
  const reader = tileReader('data/tiles-v10'), world = createWorld(reader), trees = treeWorld(reader);
  assert.deepEqual(cameras.map(c => c.name), Object.keys(BASE).map(id => id + '-ember-r9'));
  for (const camera of cameras) {
    const id = camera.name.slice(0, -'-ember-r9'.length);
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
