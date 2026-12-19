import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/norte/index.js';
import { adapter as THREE, bounds3, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { digest } from './w343-checks.mjs';

// Ember swarm round 61, slot 0 (Norte). Bases were recorded at High
// before this round's edits: triangles and draws per tier
// (near/middle/far), plan/vertical bounds per tier
// [minX,maxX,bottom,top,minZ,maxZ], and the registry anchor. Each
// model may grow by at most 25% of triangles per tier against its
// recorded base and must also stay inside the binding ceiling
// recorded by earlier tests (ember-r5 bases x 1.25 for Teatro
// Jordão, Batalha Centro de Cinema, Teatro Municipal Rivoli and
// Convento de São Francisco de Guimarães; Round 32 baseline x 1.25
// for Palácio da Bolsa). Draw counts, footprint bounds, registered
// height and anchor are unchanged, and each model must rebuild
// deterministically.

class Texture { dispose() {} }
const HEADLESS = { ...THREE, DataTexture: Texture, CanvasTexture: Texture };
const paint = new Proxy({}, {
  get: (_, property) => property === 'createLinearGradient'
    ? () => ({ addColorStop() {} })
    : () => {},
});

const bounds = value => [value, value, value];
const BASE = {
  'teatro-jordao': {
    anchor: [41.43885246, -8.29493817, 6.5, 18],
    triangles: [3992, 3200, 1904], draws: [7, 7, 7],
    ceil: [4225, 3235, 2185],
    bounds: bounds([-27.809, 30.762, -4.616, 18, -13.094, 13.842]),
  },
  'batalha-centro-de-cinema': {
    anchor: [41.1454565, -8.6069028, 64.93, 23],
    triangles: [3544, 2704, 1036], draws: [5, 5, 4],
    ceil: [3680, 2750, 1160],
    bounds: bounds([-21.4, 17.78, -0.32, 23, -14.69, 13.57]),
  },
  'teatro-municipal-rivoli': {
    anchor: [41.14782151, -8.60994466, 14, 20],
    triangles: [10310, 7670, 3158], draws: [6, 6, 6],
    ceil: [10577, 7937, 3692],
    bounds: bounds([-43.705, 38.579, -2.071, 20, -11.47, 11.133]),
  },
  'palacio-da-bolsa': {
    anchor: [41.1413488, -8.6158074, -86.92, 27],
    triangles: [15073, 4905, 1022], draws: [18, 18, 11],
    ceil: [15376, 5021, 1037],
    bounds: [
      [-35.47, 27.55, -3.75, 33.5, -41.67, 35.89],
      [-35.47, 27.55, -3.75, 33.5, -41.67, 35.89],
      [-35.47, 27.55, -3.75, 33.5, -41.67, 34.29],
    ],
  },
  'convento-de-sao-francisco-guimaraes': {
    anchor: [41.4407997, -8.2922073, 61.83, 27],
    triangles: [16234, 7982, 4110], draws: [6, 6, 6],
    ceil: [16692, 8147, 5032],
    bounds: bounds([-15.69, 46.33, -0.32, 27, -45.23, 81.98]),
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
  test(`ember-s0-r61 ${id}: budget, draws, footprint, height and determinism`, () => {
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

test('ember-s0-r61 cameras: five absolute-altitude poses 30-60 m from their targets', () => {
  const shots = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-norte-s0-r61.json', import.meta.url), 'utf8'));
  assert.deepEqual(shots.map(shot => shot.name),
    Object.keys(BASE).map(id => `${id}-ember-s0-r61`));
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
