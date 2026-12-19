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
import cameras from '../../tools/qa/cameras/ember-sul-r5.json' with { type: 'json' };

// Recorded pre-Ember-R5 budgets (High near/middle/far per preset where
// they differ). Draws were measured by mesh traversal at each tier.
// The same bases are frozen for the R24 caps in ember-r5-before.json.
const PRESETS = ['low', 'medium', 'high', 'ultra'];
const BASE = {
  'teatro-das-figuras': {
    heightM: 21, draws: [4, 4, 2],
    bounds: { minX: -36.5755, maxX: 33.9045, minZ: -40.2996, maxZ: 42.2004, top: 21 },
    triangles: { all: [1941, 947, 36] },
  },
  'casino-de-troia': {
    heightM: 12, draws: [3, 3, 2],
    bounds: { minX: -23.4825, maxX: 15.7375, minZ: -71.0666, maxZ: 59.1534, top: 12 },
    triangles: { all: [5110, 2400, 52] },
  },
  'teatro-garcia-de-resende': {
    heightM: 17, draws: [6, 6, 5],
    bounds: { minX: -18.2, maxX: 18.44, minZ: -27.33, maxZ: 29.2078, top: 17 },
    triangles: {
      low: [1791, 1153, 385], medium: [1791, 1153, 385],
      high: [2259, 1153, 385], ultra: [2259, 1153, 385],
    },
  },
  'teatro-pax-julia': {
    heightM: 16, draws: [7, 7, 4],
    bounds: { minX: -21.63, maxX: 21.513, minZ: -25.78, maxZ: 26.2004, top: 16 },
    triangles: {
      low: [1360, 1136, 374], medium: [1360, 1136, 374],
      high: [2212, 1136, 374], ultra: [2212, 1136, 374],
    },
  },
  'casino-de-monte-gordo': {
    heightM: 10.5, draws: [5, 4, 2],
    bounds: { minX: -17.0058, maxX: 26.8242, minZ: -17.8259, maxZ: 33.1241, top: 10.5 },
    triangles: { all: [2744, 1092, 96] },
  },
  'mercado-de-loule': {
    heightM: 15, draws: [13, 13, 12],
    bounds: { minX: -54.4, maxX: 54.7, minZ: -18.55, maxZ: 18.72, top: 15 },
    triangles: {
      low: [7155, 4649, 752], medium: [7155, 4649, 752],
      high: [7411, 4905, 1008], ultra: [7411, 4905, 1008],
    },
  },
  'convento-do-espinheiro': {
    heightM: 16, draws: [4, 4, 2],
    bounds: { minX: -51.0358, maxX: 38.5942, minZ: -71.3038, maxZ: 33.4962, top: 16 },
    triangles: { all: [6675, 3499, 202] },
  },
  'cine-teatro-curvo-semedo': {
    heightM: 15.5, draws: [4, 4, 2],
    bounds: { minX: -21.9618, maxX: 34.6882, minZ: -27.4485, maxZ: 19.6915, top: 15.5 },
    triangles: { all: [3220, 1785, 84] },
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
  test(id + ' Ember R5 budgets, draws, footprint and registered height', () => {
    const landmark = LANDMARKS.find(row => row.id === id);
    assert.equal(landmark.heightM, base.heightM, id + ' registered heightM');
    for (const quality of PRESETS) {
      const expected = base.triangles[quality] ?? base.triangles.all;
      for (const tier of [0, 1, 2]) {
        const { triangles, draws, bounds: b } = measure(id, quality, tier);
        assert.ok(triangles <= Math.floor(expected[tier] * 1.25),
          `${id} ${quality} tier${tier} triangles ${triangles} exceeds +25% of ${expected[tier]}`);
        assert.equal(draws, base.draws[tier], `${id} ${quality} tier${tier} draws`);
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

test('Ember R5 cameras are absolute, clear and 30-60 m from their models', {
  skip: !existsSync('data/tiles-v10'),
}, () => {
  const reader = tileReader('data/tiles-v10'), world = createWorld(reader), trees = treeWorld(reader);
  assert.deepEqual(cameras.map(c => c.name), Object.keys(BASE).map(id => id + '-ember-r5'));
  for (const camera of cameras) {
    const id = camera.name.slice(0, -'-ember-r5'.length);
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
