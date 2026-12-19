import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/norte/index.js';
import { adapter as THREE, bounds3, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { digest } from './w343-checks.mjs';

// Ember swarm round 59, slot 0 (Norte). Bases were recorded at High
// before this round's edits: triangles and draws per tier
// (near/middle/far), plan/vertical bounds per tier
// [minX,maxX,bottom,top,minZ,maxZ], and the registry anchor. Each
// model may grow by at most 25% of triangles per tier against its
// recorded base and must also stay inside the binding ceiling
// recorded by earlier tests (ember-r5 base x 1.25 for Convento de
// São Francisco de Guimarães; Round 32 baseline x 1.25 for the
// Palácio da Bolsa; ember-r7 base x 1.25 for Sameiro; ember-r8
// bases x 1.25 for São Francisco do Porto and Congregados).
// Draw counts, footprint bounds, registered height and anchor
// are unchanged, and each model must rebuild deterministically.

class Texture { dispose() {} }
const HEADLESS = { ...THREE, DataTexture: Texture, CanvasTexture: Texture };
const paint = new Proxy({}, {
  get: (_, property) => property === 'createLinearGradient'
    ? () => ({ addColorStop() {} })
    : () => {},
});

const bounds = value => [value, value, value];
const BASE = {
  'convento-de-sao-francisco-guimaraes': {
    anchor: [41.4407997, -8.2922073, 61.83, 27],
    triangles: [15286, 7982, 4110], draws: [6, 6, 6],
    ceil: [16692, 8147, 5032],
    bounds: bounds([-15.69, 46.33, -0.32, 27, -45.23, 81.98]),
  },
  'palacio-da-bolsa': {
    anchor: [41.1413488, -8.6158074, -86.92, 27],
    triangles: [14173, 4905, 1022], draws: [18, 18, 11],
    ceil: [15376, 5021, 1038],
    bounds: [
      [-35.47, 27.55, -3.75, 33.5, -41.67, 35.89],
      [-35.47, 27.55, -3.75, 33.5, -41.67, 35.89],
      [-35.47, 27.55, -3.75, 33.5, -41.67, 34.285],
    ],
  },
  'sameiro': {
    anchor: [41.5418012, -8.3695054, 45.83, 40],
    triangles: [10902, 7338, 4320], draws: [7, 7, 7],
    ceil: [11843, 7538, 5055],
    bounds: bounds([-29.37, 22.45, -0.5, 40, -22.9, 24.67]),
  },
  'sao-francisco-porto': {
    anchor: [41.1409882, -8.6157147, 93.08, 25],
    triangles: [10704, 2444, 576], draws: [19, 16, 10],
    ceil: [12840, 2575, 595],
    bounds: [
      [-19.97, 17.36, -3.85, 25, -27.37, 36.51],
      [-19.97, 17.36, -3.85, 25, -27.37, 36.51],
      [-19.97, 16.58, -3.85, 25, -26.4, 36.44],
    ],
  },
  'congregados-porto': {
    anchor: [41.1463253, -8.6106895, 13.89, 26],
    triangles: [5612, 4160, 2000], draws: [6, 6, 6],
    ceil: [6100, 4285, 2065],
    bounds: bounds([-8.82, 9.17, -0.56, 26, -22.54, 18.82]),
  },
};

function build(id, tier) {
  const canvas = globalThis.OffscreenCanvas;
  globalThis.OffscreenCanvas = class { getContext() { return paint; } };
  try {
    return createLandmark(id, { THREE: HEADLESS, settings: { quality: 'high' } }, tier);
  } finally {
    if (canvas === undefined) delete globalThis.OffscreenCanvas;
    else globalThis.OffscreenCanvas = canvas;
  }
}

for (const [id, base] of Object.entries(BASE)) {
  test(`ember-s0-r59 ${id}: budget, draws, footprint, height and determinism`, () => {
    const record = LANDMARKS.find(row => row.id === id);
    assert.ok(record, id);
    assert.deepEqual([record.lat, record.lon, record.rotationDeg, record.heightM], base.anchor, id);

    let previous = Infinity, total = 0;
    for (const tier of [0, 1, 2]) {
      const a = build(id, tier), b = build(id, tier);
      try {
        const { triangles, draws } = meshStats(a);
        total += triangles;
        assert.ok(triangles <= base.triangles[tier] * 1.25,
          `${id} tier ${tier}: ${triangles} > 1.25 x ${base.triangles[tier]}`);
        assert.ok(triangles <= base.ceil[tier],
          `${id} tier ${tier}: ${triangles} > recorded ceiling ${base.ceil[tier]}`);
        assert.ok(triangles >= base.triangles[tier], `${id} tier ${tier}: detail lost`);
        assert.ok(triangles < previous, `${id} tier ${tier}: tiers not decreasing`);
        previous = triangles;
        if (tier === 0) assert.ok(triangles > base.triangles[tier], `${id}: near tier gained no detail`);
        assert.equal(draws, base.draws[tier], `${id} tier ${tier}: draws ${draws} != ${base.draws[tier]}`);

        const { minX, maxX, bottom, top, minY, maxY } = bounds3(partsFor(a));
        const now = [minX, maxX, bottom, top, minY, maxY];
        const expected = base.bounds[tier];
        for (const i of [0, 1, 4, 5])
          assert.ok(Math.abs(now[i] - expected[i]) <= 0.35,
            `${id} tier ${tier} plan bound ${i}: ${now[i]} vs ${expected[i]}`);
        assert.ok(Math.abs(top - expected[3]) <= 0.01, `${id} tier ${tier}: top ${top} vs ${expected[3]}`);
        assert.ok(Math.abs(bottom - expected[2]) <= 0.05, `${id} tier ${tier}: bottom ${bottom} vs ${expected[2]}`);

        assert.equal(digest(partsFor(a)), digest(partsFor(b)), `${id} tier ${tier}: rebuild differs`);
      } finally {
        disposeLandmark(a);
        disposeLandmark(b);
      }
    }
    assert.ok(total <= 60000, `${id}: tier total ${total} exceeds the region building budget`);
  });
}

test('ember-s0-r59 cameras: five absolute-altitude poses 30-60 m from their targets', () => {
  const shots = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-norte-s0-r59.json', import.meta.url), 'utf8'));
  assert.deepEqual(shots.map(shot => shot.name),
    Object.keys(BASE).map(id => `${id}-ember-s0-r59`));
  for (const shot of shots) {
    assert.equal(shot.time, 15, shot.name);
    assert.equal(shot.date, '2026-06-21', shot.name);
    assert.ok(Number.isFinite(shot.lat) && Number.isFinite(shot.lon) && Number.isFinite(shot.h), shot.name);
    assert.ok(Number.isFinite(shot.yaw) && Number.isFinite(shot.pitch), shot.name);
    const [e, n] = project(0, shot.lon, shot.lat);
    const [x, y] = project(0, shot.target.lon, shot.target.lat);
    const distance = Math.hypot(e - x, n - y, shot.h - shot.target.h);
    assert.ok(distance >= 30 && distance <= 60, `${shot.name}: ${distance.toFixed(2)} m`);
  }
});
