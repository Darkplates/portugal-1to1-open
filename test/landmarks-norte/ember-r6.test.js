import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/norte/index.js';
import { adapter as THREE, bounds3, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { digest } from './w343-checks.mjs';

// Ember round 6 (second detail pass, Norte). Bases were recorded at
// High before the round's edits: triangles and draws per tier
// (near/middle/far), plan/vertical bounds per tier
// [minX,maxX,bottom,top,minZ,maxZ], and the registry anchor. Each
// model may grow by at most 25% of triangles per tier, must keep its
// draw counts, footprint bounds, registered height and anchor, and
// must rebuild deterministically.

class Texture { dispose() {} }
const HEADLESS = { ...THREE, DataTexture: Texture, CanvasTexture: Texture };
const paint = new Proxy({}, {
  get: (_, property) => property === 'createLinearGradient'
    ? () => ({ addColorStop() {} })
    : () => {},
});

const BASE = {
  'mercado-do-bom-sucesso': {
    anchor: [41.1558215, -8.6291091, -167.19, 16],
    triangles: [12910, 6308, 2624], draws: [6, 6, 6],
    bounds: [[-56.937, 41.104, -0.3, 16.13, -63.957, 62.235],
      [-56.937, 41.104, -0.3, 16.13, -63.957, 62.235],
      [-56.17, 40.28, -0.3, 16.13, -63.19, 61.686]],
  },
  'mosteiro-de-tibaes': {
    anchor: [41.55546486, -8.47891597, 90.082, 29],
    triangles: [6684, 3887, 1284], draws: [23, 23, 12],
    bounds: [[-61.566, 50.875, -7.132, 29, -77.118, 47.6],
      [-61.566, 50.855, -7.132, 29, -77.118, 47.6],
      [-61.566, 50.801, -7.132, 29, -77.118, 47.548]],
  },
  'mercado-do-bolhao': {
    anchor: [41.149345, -8.6071355, 21.23, 18],
    triangles: [14214, 8751, 3761], draws: [11, 11, 9],
    bounds: [[-27.755, 28.166, -0.75, 18, -72.377, 71.723],
      [-27.755, 28.166, -0.75, 18, -72.377, 71.723],
      [-27.26, 27.67, -0.75, 18, -71.88, 71.21]],
  },
  'palacio-da-bolsa': {
    anchor: [41.1413488, -8.6158074, -86.92, 27],
    triangles: [12589, 4305, 1022], draws: [18, 18, 11],
    bounds: [[-35.47, 27.55, -3.75, 33.5, -41.67, 35.89],
      [-35.47, 27.55, -3.75, 33.5, -41.67, 35.89],
      [-35.47, 27.55, -3.75, 33.5, -41.67, 34.285]],
  },
  'se-de-braga': {
    anchor: [41.5499942, -8.4270025, 77.77, 31],
    triangles: [10286, 4498, 1165], draws: [21, 17, 15],
    bounds: [[-30.71, 25.95, -2.35, 31, -34.496, 36.014],
      [-30.71, 25.95, -2.35, 31, -34.496, 35.855],
      [-30.71, 25.95, -2.35, 31, -34.38, 35.53]],
  },
  'basilica-de-sao-bento-da-porta-aberta': {
    anchor: [41.69022573, -8.2032726, -11, 26],
    triangles: [4966, 3962, 2670], draws: [7, 7, 7],
    bounds: [[-19.814, 20.267, -3.469, 26, -9.742, 9.054],
      [-19.814, 20.267, -3.469, 26, -9.742, 9.054],
      [-19.814, 20.267, -3.469, 26, -9.742, 9.054]],
  },
  'cine-teatro-de-fafe': {
    anchor: [41.44991237, -8.17110685, -4.6, 15],
    triangles: [5552, 4708, 2088], draws: [7, 7, 7],
    bounds: [[-24.223, 25.406, -3.382, 15, -10.625, 10.522],
      [-24.223, 25.406, -3.382, 15, -10.625, 10.522],
      [-24.223, 25.406, -3.382, 15, -10.625, 10.522]],
  },
  'theatro-circo': {
    anchor: [41.5496692, -8.4226011, 151.53, 23],
    triangles: [10978, 7438, 1850], draws: [6, 6, 6],
    bounds: [[-27.81, 27.08, -0.44, 23, -19.5, 21.02],
      [-27.81, 27.08, -0.44, 23, -19.5, 21.02],
      [-27.81, 27.08, -0.44, 23, -19.5, 21.02]],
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
  test(`ember-r6 ${id}: budget, draws, footprint, height and determinism`, () => {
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
  });
}

test('ember-r6 cameras: eight absolute-altitude poses 30-60 m from their targets', () => {
  const shots = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-norte-r6.json', import.meta.url), 'utf8'));
  assert.deepEqual(shots.map(shot => shot.name),
    Object.keys(BASE).map(id => `${id}-ember-r6`));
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
