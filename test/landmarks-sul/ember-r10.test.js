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
import cameras from '../../tools/qa/cameras/ember-sul-r10.json' with { type: 'json' };

// Recorded pre-Ember-R10 budgets (triangles and draws per preset/tier).
// The High near/middle/far bases are frozen in ember-r10-before.json.
// Santo António's near tier drops one draw (its white shell batch
// merges into the nave masonry batch); no model gains a draw.
const PRESETS = ['low', 'medium', 'high', 'ultra'];
const BASE = {
  'palacio-fialho': {
    heightM: 17.4, draws: { all: [4, 4, 3] },
    bounds: { minX: -15.687, maxX: 25.763, minZ: -23.27, maxZ: 20.25, top: 17.4 },
    triangles: { all: [8431, 4171, 112] },
  },
  'santuario-do-senhor-jesus-da-piedade': {
    heightM: 21, draws: { all: [6, 6, 5] },
    bounds: { minX: -21.336, maxX: 18.654, minZ: -13.333, maxZ: 11.277, top: 21 },
    triangles: { all: [4363, 2701, 332] },
  },
  'farol-de-alfanzina': {
    heightM: 23, draws: { all: [11, 11, 10] },
    bounds: { minX: -26.47, maxX: 26.09, minZ: -18.21, maxZ: 4.26, top: 23 },
    triangles: {
      low: [4680, 2153, 558], medium: [4680, 2153, 558],
      high: [4920, 2393, 798], ultra: [4920, 2393, 798],
    },
  },
  'igreja-de-sao-lourenco-almancil': {
    heightM: 11, draws: { low: [14, 14, 10], medium: [14, 14, 10], high: [17, 14, 10], ultra: [17, 14, 10] },
    bounds: { minX: -9.91, maxX: 8.47, minZ: -8.7, maxZ: 10.333, top: 11 },
    triangles: {
      low: [1434, 1271, 1155], medium: [1482, 1319, 1155],
      high: [2526, 1319, 1155], ultra: [2622, 1319, 1155],
    },
  },
  'igreja-de-santo-antonio-lagos': {
    heightM: 19, draws: { all: [12, 12, 9] }, drawsAfter: { all: [12, 12, 9] },
    bounds: { minX: -11.606, maxX: 11.281, minZ: -7.574, maxZ: 13.568, top: 18.3435 },
    triangles: {
      low: [1648, 1237, 854], medium: [1648, 1237, 854],
      high: [1968, 1557, 1174], ultra: [1968, 1557, 1174],
    },
  },
  'igreja-da-misericordia-de-tavira': {
    heightM: 14, draws: { low: [14, 14, 12], medium: [14, 14, 12], high: [15, 15, 13], ultra: [15, 15, 13] },
    bounds: { minX: -8.75, maxX: 10.2, minZ: -11.54, maxZ: 12.41, top: 14 },
    triangles: {
      low: [3359, 2039, 784], medium: [3431, 2111, 808],
      high: [4031, 2711, 1328], ultra: [4175, 2855, 1376],
    },
  },
  'igreja-do-carmo-faro': {
    heightM: 24, draws: { all: [16, 16, 15] },
    bounds: { minX: -22.56, maxX: 16.65, minZ: -12.97, maxZ: 9.94, top: 23.9315 },
    triangles: {
      low: [5684, 3861, 2075], medium: [5684, 3861, 2075],
      high: [6100, 4277, 2491], ultra: [6100, 4277, 2491],
    },
  },
  'torre-do-relogio-albufeira': {
    heightM: 23, draws: { all: [11, 11, 8] },
    bounds: { minX: -3.96, maxX: 27.55, minZ: -27.46, maxZ: 5.36, top: 21.53 },
    triangles: { all: [3498, 2011, 1131] },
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
  test(id + ' Ember R10 budgets, draws, footprint and registered height', () => {
    const landmark = LANDMARKS.find(row => row.id === id);
    assert.equal(landmark.heightM, base.heightM, id + ' registered heightM');
    for (const quality of PRESETS) {
      const expected = base.triangles[quality] ?? base.triangles.all;
      const expectedDraws = (base.drawsAfter?.[quality] ?? base.drawsAfter?.all ?? base.draws[quality] ?? base.draws.all);
      for (const tier of [0, 1, 2]) {
        const { triangles, draws, bounds: b } = measure(id, quality, tier);
        assert.ok(triangles <= Math.floor(expected[tier] * 1.25),
          `${id} ${quality} tier${tier} triangles ${triangles} exceeds +25% of ${expected[tier]}`);
        assert.equal(draws, expectedDraws[tier], `${id} ${quality} tier${tier} draws`);
        assert.ok(triangles > expected[0] || tier !== 0, id + ' near tier gained detail');
        if (tier === 2) assert.equal(triangles, expected[2], id + ' far tier unchanged');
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

test('Ember R10 cameras are absolute, clear and 30-60 m from their models', {
  skip: !existsSync('data/tiles-v10'),
}, () => {
  const reader = tileReader('data/tiles-v10'), world = createWorld(reader), trees = treeWorld(reader);
  assert.deepEqual(cameras.map(c => c.name), Object.keys(BASE).map(id => id + '-ember-r10'));
  for (const camera of cameras) {
    const id = camera.name.slice(0, -'-ember-r10'.length);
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
