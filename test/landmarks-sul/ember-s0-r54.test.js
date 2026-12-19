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
import cameras from '../../tools/qa/cameras/ember-sul-s0-r54.json' with { type: 'json' };

// Ember swarm slot 0 round 54. The five lowest-density frameable
// models in this slot's files that still had usable headroom under
// every recorded cap (Ember R6/R7 tests, the R51 test for se-de-faro
// and the R26 test for convento-da-conceicao-beja; the binding
// ceiling is the minimum of them, per preset and tier, and the caps
// do not stack). `before` is the measured pre-R54 count, `cap` the
// binding recorded ceiling, draws unchanged throughout.
const PRESETS = ['low', 'medium', 'high', 'ultra'];
const BASE = {
  'forte-de-sao-clemente': {
    heightM: 15, draws: { all: [7, 7, 5] }, gainTiers: [0, 1],
    bounds: { minX: -16.54, maxX: 31.76, minZ: -26.77, maxZ: 18.37, top: 8.3 },
    before: {
      low: [3420, 2070, 824], medium: [3528, 2178, 932],
      high: [3684, 2334, 1088], ultra: [3684, 2334, 1088],
    },
    cap: {
      low: [4287, 2600, 1030], medium: [4422, 2735, 1165],
      high: [4617, 2930, 1360], ultra: [4617, 2930, 1360],
    },
  },
  'se-de-faro': {
    heightM: 21, draws: { low: [8, 8, 5], medium: [8, 8, 5], high: [9, 9, 6], ultra: [9, 9, 6] },
    gainTiers: [0],
    bounds: { minX: -21.31, maxX: 18.22, minZ: -20.99, maxZ: 28.11, top: 21 },
    before: {
      low: [3325, 1420, 572], medium: [3337, 1432, 584],
      high: [4317, 2412, 1564], ultra: [4341, 2436, 1588],
    },
    cap: {
      low: [4168, 1775, 715], medium: [4183, 1790, 730],
      high: [5078, 2685, 1625], ultra: [5438, 3045, 1985],
    },
  },
  'forte-de-cacela-velha': {
    heightM: 13.5, draws: { all: [9, 9, 6] }, gainTiers: [0, 1],
    bounds: { minX: -25.3388, maxX: 27.1288, minZ: -26.5969, maxZ: 22.66, top: 7.561 },
    before: { all: [1788, 1448, 632] },
    cap: { all: [2247, 1822, 790] },
  },
  'convento-da-conceicao-beja': {
    heightM: 20, draws: { all: [8, 8, 6] }, gainTiers: [0],
    bounds: { minX: -27.46, maxX: 29.05, minZ: -30.4, maxZ: 29.8, top: 17.35 },
    before: {
      low: [1260, 1254, 1200], medium: [1893, 1254, 1200],
      high: [4317, 2403, 1200], ultra: [4317, 2403, 1200],
    },
    cap: {
      low: [1587, 1567, 1500], medium: [2125, 1567, 1500],
      high: [5073, 2463, 1500], ultra: [5073, 2463, 1500],
    },
  },
  'sao-francisco-evora': {
    heightM: 31, draws: { all: [12, 12, 12] }, gainTiers: [0, 1],
    bounds: { minX: -32.49, maxX: 56.27, minZ: -27.79, maxZ: 38.71, top: 31 },
    before: {
      low: [11278, 6679, 3386], medium: [11278, 6679, 3386],
      high: [11758, 7159, 3866], ultra: [11758, 7159, 3866],
    },
    cap: {
      low: [11578, 7520, 4232], medium: [11578, 7520, 4232],
      high: [12178, 8120, 4832], ultra: [12178, 8120, 4832],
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
  test(id + ' Ember S0 R54 budgets, draws, footprint and registered height', () => {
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

test('Ember S0 R54 cameras are absolute, clear and 30-60 m from their models', {
  skip: !existsSync('data/tiles-v10'),
}, () => {
  const reader = tileReader('data/tiles-v10'), world = createWorld(reader), trees = treeWorld(reader);
  assert.deepEqual(cameras.map(c => c.name), Object.keys(BASE).map(id => id + '-ember-s0-r54'));
  for (const camera of cameras) {
    const id = camera.name.slice(0, -'-ember-s0-r54'.length);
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
