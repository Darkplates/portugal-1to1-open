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
import cameras from '../../tools/qa/cameras/ember-sul-s1-r70.json' with { type: 'json' };

// Ember swarm slot 1 round 70. The five lowest-density frameable models
// built in this slot's files that still had headroom under every recorded
// cap. The binding caps are the minimum of the existing Ember swirl
// ceilings (1.25x their recorded pre-round counts) and the R23/R24 caps,
// per preset and tier; the caps do not stack. `before` is the measured
// pre-R70 count and `cap` the binding recorded ceiling. Only the near
// tier changes; middle and far tiers, draws, footprint and height are
// unchanged.
const PRESETS = ['low', 'medium', 'high', 'ultra'];
const BASE = {
  'cine-teatro-curvo-semedo': {
    heightM: 15.5, draws: [4, 4, 2],
    bounds: { minX: -21.9618, maxX: 34.6882, minZ: -27.4485, maxZ: 19.6915, top: 15.5 },
    before: {
      low: [3698, 1925, 84], medium: [3698, 1925, 84],
      high: [3698, 1925, 84], ultra: [3698, 1925, 84],
    },
    cap: {
      low: [3773, 1967, 105], medium: [3773, 1967, 105],
      high: [3773, 1967, 105], ultra: [3773, 1967, 105],
    },
  },
  'convento-do-espinheiro': {
    heightM: 16, draws: [4, 4, 2],
    bounds: { minX: -51.0358, maxX: 38.5942, minZ: -71.3038, maxZ: 33.4962, top: 16 },
    before: {
      low: [8246, 3796, 202], medium: [8246, 3796, 202],
      high: [8246, 3796, 202], ultra: [8246, 3796, 202],
    },
    cap: {
      low: [8343, 4343, 252], medium: [8343, 4343, 252],
      high: [8343, 4343, 252], ultra: [8343, 4343, 252],
    },
  },
  'santa-maria-da-devesa': {
    heightM: 23, draws: [4, 4, 2],
    bounds: { minX: -27.019, maxX: 31.871, minZ: -24.6475, maxZ: 23.3825, top: 23 },
    before: {
      low: [6956, 4195, 142], medium: [6956, 4195, 142],
      high: [6956, 4195, 142], ultra: [6956, 4195, 142],
    },
    cap: {
      low: [7046, 4261, 152], medium: [7046, 4261, 152],
      high: [7046, 4261, 152], ultra: [7046, 4261, 152],
    },
  },
  'teatro-bernardim-ribeiro': {
    heightM: 14, draws: [4, 4, 3],
    bounds: { minX: -21.242, maxX: 11.738, minZ: -23.428, maxZ: 11.132, top: 14 },
    before: {
      low: [4763, 2132, 78], medium: [4763, 2132, 78],
      high: [4763, 2132, 78], ultra: [4763, 2132, 78],
    },
    cap: {
      low: [4847, 2153, 78], medium: [4847, 2153, 78],
      high: [4847, 2153, 78], ultra: [4847, 2153, 78],
    },
  },
  'castelo-de-marvao': {
    heightM: 51, draws: [8, 8, 4],
    bounds: { minX: -69.2256, maxX: 159.6819, minZ: -32.3466, maxZ: 54.105, top: 21 },
    before: {
      low: [7856, 6301, 5434], medium: [9236, 7681, 6814],
      high: [10736, 9181, 8314], ultra: [10844, 9289, 8422],
    },
    cap: {
      low: [9820, 7876, 6792], medium: [11545, 9601, 8517],
      high: [11066, 9511, 8644], ultra: [13555, 11611, 10527],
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
  test(id + ' Ember S1 R70 budgets, draws, footprint and registered height', () => {
    const landmark = LANDMARKS.find(row => row.id === id);
    assert.equal(landmark.heightM, base.heightM, id + ' registered heightM');
    for (const quality of PRESETS) {
      const before = base.before[quality], cap = base.cap[quality];
      for (const tier of [0, 1, 2]) {
        const { triangles, draws, bounds: b } = measure(id, quality, tier);
        assert.ok(triangles <= cap[tier],
          `${id} ${quality} tier${tier} triangles ${triangles} exceeds recorded cap ${cap[tier]}`);
        assert.equal(draws, base.draws[tier], `${id} ${quality} tier${tier} draws`);
        if (tier === 0) assert.ok(triangles > before[tier], id + ' near tier gained detail');
        else assert.equal(triangles, before[tier], id + ' tier' + tier + ' unchanged');
        if (b) {
          for (const key of ['minX', 'maxX']) {
            assert.ok(Math.abs(b[key] - base.bounds[key]) <= .02, `${id} footprint ${key}`);
          }
          assert.ok(Math.abs(b.minY - base.bounds.minZ) <= .02, id + ' footprint minZ');
          assert.ok(Math.abs(b.maxY - base.bounds.maxZ) <= .02, id + ' footprint maxZ');
          assert.ok(Math.abs(b.top - base.bounds.top) <= .02, id + ' top unchanged');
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

test('Ember S1 R70 cameras are absolute, clear and 30-60 m from their models', {
  skip: !existsSync('data/tiles-v10'),
}, () => {
  const reader = tileReader('data/tiles-v10'), world = createWorld(reader), trees = treeWorld(reader);
  assert.deepEqual(cameras.map(c => c.name), Object.keys(BASE).map(id => id + '-ember-s1-r70'));
  for (const camera of cameras) {
    const id = camera.name.slice(0, -'-ember-s1-r70'.length);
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
      assert.ok(!shot.treeOccluded, `${id} clear of trees`);
      console.log(`${id} ${distance.toFixed(1)} m, absolute altitude ${camera.h.toFixed(2)} m`);
    } finally { disposeLandmark(model); }
  }
});
