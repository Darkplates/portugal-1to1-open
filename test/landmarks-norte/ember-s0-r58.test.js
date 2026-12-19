import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/norte/index.js';
import { adapter as THREE, bounds3, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { digest } from './w343-checks.mjs';

// Ember swarm round 58, slot 0 (Norte). Bases were recorded at High
// before this round's edits: triangles and draws per tier
// (near/middle/far), plan/vertical bounds per tier
// [minX,maxX,bottom,top,minZ,maxZ], and the registry anchor. Each
// model may grow by at most 25% of triangles per tier against its
// recorded base and must also stay inside the binding ceiling
// recorded by earlier tests (ember-r5 base x 1.25 for Mercado de
// Matosinhos and Catedral de Bragança; Round 30 baseline x 1.25
// for Mosteiro de Tibães and Mercado do Bolhão; ember-s0-r51 base
// x 1.25 for Edifício Transparente). Draw counts, footprint
// bounds, registered height and anchor are unchanged (the Tibães
// church sash offsets move the measured plan bounds by at most
// 0.075 m), and each model must rebuild deterministically.

class Texture { dispose() {} }
const HEADLESS = { ...THREE, DataTexture: Texture, CanvasTexture: Texture };
const paint = new Proxy({}, {
  get: (_, property) => property === 'createLinearGradient'
    ? () => ({ addColorStop() {} })
    : () => {},
});

const bounds = value => [value, value, value];
const BASE = {
  'mercado-municipal-de-matosinhos': {
    anchor: [41.18694832, -8.69305342, -34, 17],
    triangles: [7328, 5504, 3352], draws: [7, 7, 7],
    ceil: [7630, 5515, 3740],
    bounds: bounds([-28.542, 28.509, -4.056, 17, -48.224, 46.968]),
  },
  'catedral-de-braganca': {
    anchor: [41.80576143, -6.76246647, -26.5, 27],
    triangles: [7962, 7362, 4470], draws: [7, 7, 7],
    ceil: [8182, 7432, 5542],
    bounds: bounds([-33.717, 71.039, -5.661, 27, -41.338, 107.369]),
  },
  'mosteiro-de-tibaes': {
    anchor: [41.55546486, -8.47891597, 90.082, 29],
    triangles: [7146, 4025, 1284], draws: [23, 23, 12],
    ceil: [7530, 4033, 1590],
    bounds: [
      [-61.566, 50.875, -7.132, 29, -77.118, 47.653],
      [-61.566, 50.855, -7.132, 29, -77.118, 47.653],
      [-61.566, 50.801, -7.132, 29, -77.118, 47.548],
    ],
  },
  'mercado-do-bolhao': {
    anchor: [41.149345, -8.6071355, 21.23, 18],
    triangles: [17022, 10359, 3857], draws: [11, 11, 9],
    ceil: [17497, 10477, 4187],
    bounds: [
      [-27.755, 28.166, -0.75, 18, -72.377, 71.723],
      [-27.755, 28.166, -0.75, 18, -72.377, 71.723],
      [-27.26, 27.67, -0.75, 18, -71.88, 71.21],
    ],
  },
  'edificio-transparente': {
    anchor: [41.1714448, -8.6878192, 63.98, 18],
    triangles: [6376, 3892, 2320], draws: [4, 4, 4],
    ceil: [6575, 4190, 2720],
    bounds: bounds([-52.18, 52.19, -0.22, 18, -7.63, 7.64]),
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
  test(`ember-s0-r58 ${id}: budget, draws, footprint, height and determinism`, () => {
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

test('ember-s0-r58 cameras: five absolute-altitude poses 30-60 m from their targets', () => {
  const shots = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-norte-s0-r58.json', import.meta.url), 'utf8'));
  assert.deepEqual(shots.map(shot => shot.name),
    Object.keys(BASE).map(id => `${id}-ember-s0-r58`));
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
