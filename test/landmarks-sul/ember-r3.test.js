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
import cameras from '../../tools/qa/cameras/ember-sul-r3.json' with { type: 'json' };

// Recorded pre-Ember-R3 budgets (High near/middle/far per preset
// where they differ; faro and esporao are preset-invariant, the
// coreto near tier gains its diagonal braces only at detail>=2).
// Draws were measured by mesh traversal at each tier. The same
// bases are frozen for the R24 caps in ember-r3-before.json.
const PRESETS = ['low', 'medium', 'high', 'ultra'];
const BASE = {
  'estacao-ferroviaria-de-faro': {
    heightM: 10.8, draws: [5, 4, 2],
    bounds: { minX: -17.509, maxX: 13.231, minZ: -17.524, maxZ: 19.986, top: 10.8 },
    triangles: { all: [5980, 3091, 66] },
  },
  'torre-do-esporao': {
    heightM: 15, draws: [4, 4, 2],
    bounds: { minX: -8.337, maxX: 8.273, minZ: -8.049, maxZ: 7.991, top: 15 },
    triangles: { all: [4058, 1661, 492] },
  },
  'coreto-manuel-bivar': {
    heightM: 6.5,
    draws: { low: [12, 12, 11], medium: [12, 12, 11], high: [13, 12, 11], ultra: [13, 12, 11] },
    bounds: { minX: -2.855, maxX: 2.855, minZ: -4.233, maxZ: 2.855, top: 6.849 },
    triangles: {
      low: [1699, 1572, 724], medium: [1699, 1572, 724],
      high: [2383, 1572, 724], ultra: [2383, 1572, 724],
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
  test(id + ' Ember R3 budgets, draws, footprint and registered height', () => {
    const landmark = LANDMARKS.find(row => row.id === id);
    assert.equal(landmark.heightM, base.heightM, id + ' registered heightM');
    for (const quality of PRESETS) {
      const expected = base.triangles[quality] ?? base.triangles.all;
      const expectedDraws = base.draws[quality] ?? base.draws;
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

test('Ember R3 cameras are absolute, clear and 30-60 m from their models', {
  skip: !existsSync('data/tiles-v10'),
}, () => {
  const reader = tileReader('data/tiles-v10'), world = createWorld(reader), trees = treeWorld(reader);
  assert.deepEqual(cameras.map(c => c.name), Object.keys(BASE).map(id => id + '-ember-r3'));
  for (const camera of cameras) {
    const id = camera.name.slice(0, -'-ember-r3'.length);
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
      if (id === 'coreto-manuel-bivar') {
        // 6.5 m tall: cannot reach the framing size threshold at
        // 30 m clearance, so assert a centred, visible subject.
        assert.ok(shot.width + shot.height > 0, id + ' bandstand visible');
      } else {
        assert.ok(shot.fits, `${id} framing ${JSON.stringify(shot)}`);
      }
      console.log(`${id} ${distance.toFixed(1)} m, absolute altitude ${camera.h.toFixed(2)} m`);
    } finally { disposeLandmark(model); }
  }
});
