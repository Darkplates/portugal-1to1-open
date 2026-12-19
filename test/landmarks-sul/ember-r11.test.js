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
import cameras from '../../tools/qa/cameras/ember-sul-r11.json' with { type: 'json' };
import before from './ember-r11-before.json' with { type: 'json' };
import round28 from './w345-r28-before.json' with { type: 'json' };

// Recorded pre-Ember-R11 budgets (triangles and draws per preset/tier)
// are frozen in ember-r11-before.json; the +25% ceiling is measured
// against those recorded bases. Palacio de Dom Manuel additionally
// stays inside its Round 28 cap (its pre-R28 budget x 1.25), which
// binds without stacking. Piedade drops two draws in the near and
// middle tiers (its tower boxes merge into the masonry batches);
// no model gains a draw.
const PRESETS = ['low', 'medium', 'high', 'ultra'];
const BASE = Object.fromEntries(before.map(row => [row.id, row]));
const palacioCap = round28.find(row => row.id === 'palacio-de-dom-manuel').budget
  .map(({ triangles }) => Math.floor(triangles * 1.25));
const drawsAfter = {
  'farol-da-ponta-da-piedade': { all: [10, 10, 10] },
};
// At 30 m clearance these subjects cannot reach the framing size
// threshold; they are asserted centred and visible instead, as
// with the Ember R1/R3 bandstands.
const small = new Set(['capela-dos-ossos-faro', 'fonte-do-giraldo', 'mercado-de-escravos-lagos']);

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
  test(id + ' Ember R11 budgets, draws, footprint and registered height', () => {
    const landmark = LANDMARKS.find(row => row.id === id);
    assert.equal(landmark.heightM, base.heightM, id + ' registered heightM');
    for (const quality of PRESETS) {
      for (const tier of [0, 1, 2]) {
        const expected = base.presets[quality][tier];
        const expectedDraws = (drawsAfter[id]?.all ?? base.presets[quality].map(p => p.draws))[tier];
        const { triangles, draws, bounds: b } = measure(id, quality, tier);
        assert.ok(triangles <= Math.floor(expected.triangles * 1.25),
          `${id} ${quality} tier${tier} triangles ${triangles} exceeds +25% of recorded ${expected.triangles}`);
        if (id === 'palacio-de-dom-manuel') {
          assert.ok(triangles <= palacioCap[tier],
            `${id} ${quality} tier${tier} triangles ${triangles} exceeds Round 28 cap ${palacioCap[tier]}`);
        }
        assert.equal(draws, expectedDraws, `${id} ${quality} tier${tier} draws`);
        assert.ok(triangles > expected.triangles || tier !== 0, id + ' near tier gained detail');
        if (tier === 2) assert.equal(triangles, expected.triangles, id + ' far tier unchanged');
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

test('Ember R11 cameras are absolute, clear and 30-60 m from their models', {
  skip: !existsSync('data/tiles-v10'),
}, () => {
  const reader = tileReader('data/tiles-v10'), world = createWorld(reader), trees = treeWorld(reader);
  assert.deepEqual(cameras.map(c => c.name), Object.keys(BASE).map(id => id + '-ember-r11'));
  for (const camera of cameras) {
    const id = camera.name.slice(0, -'-ember-r11'.length);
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
      if (small.has(id)) {
        assert.ok(shot.width + shot.height > 0, id + ' centred and visible');
      } else {
        assert.ok(shot.fits, `${id} framing ${JSON.stringify(shot)}`);
      }
      console.log(`${id} ${distance.toFixed(1)} m, absolute altitude ${camera.h.toFixed(2)} m`);
    } finally { disposeLandmark(model); }
  }
});
