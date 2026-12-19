import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/norte/index.js';
import { adapter as THREE, bounds3, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { digest } from './w343-checks.mjs';

// Ember round 5 (second detail pass, Norte). Bases were recorded at
// High before the round's edits: triangles and draws per tier
// (near/middle/far), plan/vertical bounds [minX,maxX,bottom,top,minZ,maxZ],
// and the registry anchor. Each model may grow by at most 25% of
// triangles per tier, must keep its draw counts, footprint bounds,
// registered height and anchor, and must rebuild deterministically.

class Texture { dispose() {} }
const HEADLESS = { ...THREE, DataTexture: Texture, CanvasTexture: Texture };
const paint = new Proxy({}, {
  get: (_, property) => property === 'createLinearGradient'
    ? () => ({ addColorStop() {} })
    : () => {},
});

const BASE = {
  'mercado-municipal-de-matosinhos': {
    anchor: [41.18694832, -8.69305342, -34, 17],
    triangles: [6104, 4412, 2992], draws: [7, 7, 7],
    bounds: [-28.542, 28.509, -4.056, 17, -48.224, 46.968],
  },
  'catedral-de-braganca': {
    anchor: [41.80576143, -6.76246647, -26.5, 27],
    triangles: [6546, 5946, 4434], draws: [7, 7, 7],
    bounds: [-33.717, 71.039, -5.661, 27, -41.338, 107.369],
  },
  'teatro-jordao': {
    anchor: [41.43885246, -8.29493817, 6.5, 18],
    triangles: [3380, 2588, 1748], draws: [7, 7, 7],
    bounds: [-27.809, 30.762, -4.616, 18, -13.094, 13.842],
  },
  'batalha-centro-de-cinema': {
    anchor: [41.1454565, -8.6069028, 64.93, 23],
    triangles: [2944, 2200, 928], draws: [5, 5, 4],
    bounds: [-21.4, 17.78, -0.32, 23, -14.69, 13.57],
  },
  'teatro-municipal-rivoli': {
    anchor: [41.14782151, -8.60994466, 14, 20],
    triangles: [8462, 6350, 2954], draws: [6, 6, 6],
    bounds: [-43.705, 38.579, -2.071, 20, -11.47, 11.133],
  },
  'mosteiro-de-arouca': {
    anchor: [40.92798123, -8.24652925, 0.085, 26.65],
    triangles: [17748, 10988, 5725], draws: [8, 8, 8],
    bounds: [-71.621, 69.96, -3.783, 26.65, -45.542, 48.505],
  },
  'museu-do-douro': {
    anchor: [41.16145647, -7.78996637, 7, 10.7],
    triangles: [6562, 4318, 3490], draws: [6, 6, 6],
    bounds: [-28.432, 36.81, -5.081, 10.7, -17.095, 17.973],
  },
  'convento-de-sao-francisco-guimaraes': {
    anchor: [41.4407997, -8.2922073, 61.83, 27],
    triangles: [13354, 6518, 4026], draws: [6, 6, 6],
    bounds: [-15.69, 46.33, -0.3, 27, -45.23, 81.98],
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
  test(`ember-r5 ${id}: budget, draws, footprint, height and determinism`, () => {
    const record = LANDMARKS.find(row => row.id === id);
    assert.ok(record, id);
    assert.deepEqual([record.lat, record.lon, record.rotationDeg, record.heightM], base.anchor, id);

    for (const tier of [0, 1, 2]) {
      const a = build(id, tier), b = build(id, tier);
      try {
        const { triangles, draws } = meshStats(a);
        assert.ok(triangles <= base.triangles[tier] * 1.25,
          `${id} tier ${tier}: ${triangles} > 1.25 x ${base.triangles[tier]}`);
        assert.ok(triangles >= base.triangles[tier], `${id} tier ${tier}: detail lost`);
        if (tier === 0) assert.ok(triangles > base.triangles[tier], `${id}: near tier gained no detail`);
        assert.equal(draws, base.draws[tier], `${id} tier ${tier}: draws ${draws} != ${base.draws[tier]}`);

        const { minX, maxX, bottom, top, minY, maxY } = bounds3(partsFor(a));
        const now = [minX, maxX, bottom, top, minY, maxY];
        for (const i of [0, 1, 4, 5])
          assert.ok(Math.abs(now[i] - base.bounds[i]) <= 0.35,
            `${id} tier ${tier} plan bound ${i}: ${now[i]} vs ${base.bounds[i]}`);
        assert.ok(Math.abs(top - base.bounds[3]) <= 0.01, `${id} tier ${tier}: top ${top} vs ${base.bounds[3]}`);
        assert.ok(Math.abs(bottom - base.bounds[2]) <= 0.05, `${id} tier ${tier}: bottom ${bottom} vs ${base.bounds[2]}`);

        assert.equal(digest(partsFor(a)), digest(partsFor(b)), `${id} tier ${tier}: rebuild differs`);
      } finally {
        disposeLandmark(a);
        disposeLandmark(b);
      }
    }
  });
}

test('ember-r5 cameras: eight absolute-altitude poses 30-60 m from their targets', () => {
  const shots = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-norte-r5.json', import.meta.url), 'utf8'));
  assert.deepEqual(shots.map(shot => shot.name),
    Object.keys(BASE).map(id => `${id}-ember-r5`));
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
