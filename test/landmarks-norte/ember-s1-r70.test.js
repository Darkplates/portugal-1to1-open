import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/norte/index.js';
import { adapter as THREE, bounds3, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { digest } from './w343-checks.mjs';

// Ember swarm round 70, slot 1 (Norte). Bases were recorded at High
// before this round's edits: triangles and draws per tier
// (near/middle/far), plan/vertical bounds per tier
// [minX,maxX,bottom,top,minZ,maxZ], and the registry anchor. Each
// model may grow by at most 25% of triangles per tier against its
// recorded base and must also stay inside the binding ceiling
// recorded by earlier tests (Round 32 baseline x 1.25 for Antigos
// Pacos de Viana, Round 33 baseline and W264 6400-triangle middle
// budget for Misericordia de Viana, ember-r10 bases x 1.25 for Torre
// Lidador and Palacio do Freixo, ember-r11 base x 1.25 for Hotel Dom
// Henrique). Draw counts, footprint bounds, registered height and
// anchor are unchanged, and each model rebuilds deterministically.

class Texture { dispose() {} }
const HEADLESS = { ...THREE, DataTexture: Texture, CanvasTexture: Texture };
const paint = new Proxy({}, {
  get: (_, property) => property === 'createLinearGradient'
    ? () => ({ addColorStop() {} })
    : () => {},
});

const bounds = value => [value, value, value];
const BASE = {
  'antigos-pacos-viana': {
    anchor: [41.69374435, -8.82803623, 41.588, 11.6],
    triangles: [3128, 2408, 1280], draws: [5, 5, 4],
    ceil: [3505, 2605, 1315],
    bounds: bounds([-9.341, 9.461, -0.831, 11.6, -4.371, 4.704]),
  },
  'misericordia-de-viana': {
    anchor: [41.69395387, -8.82813714, 49.068, 20],
    triangles: [9871, 6157, 1941], draws: [15, 14, 13],
    ceil: [10733, 6400, 2321],
    bounds: [
      [-7.797, 8.855, -2.468, 20, -19.055, 29.231],
      [-7.797, 8.855, -2.468, 20, -19.055, 29.231],
      [-7.797, 8.795, -2.468, 20, -19.055, 29.231],
    ],
  },
  'torre-lidador': {
    anchor: [41.23340603, -8.62202912, 0, 92],
    triangles: [18456, 11916, 6840], draws: [7, 7, 7],
    ceil: [20550, 12255, 7710],
    bounds: bounds([-9.978, 9.852, -2.426, 92, -19.857, 20.113]),
  },
  'palacio-do-freixo': {
    anchor: [41.14255353, -8.57485232, 29, 16],
    triangles: [15350, 11014, 5310], draws: [6, 6, 6],
    ceil: [16097, 11307, 6097],
    bounds: bounds([-14.467, 17.441, -7.203, 16, -14.761, 14.803]),
  },
  'hotel-dom-henrique': {
    anchor: [41.15222656, -8.6072392, 20, 57],
    triangles: [13156, 9616, 5224], draws: [6, 6, 6],
    ceil: [13730, 10370, 6440],
    bounds: bounds([-8.866, 9.627, -1.046, 57, -11.473, 13.677]),
  },
};

function build(id, tier) {
  const canvas = globalThis.OffscreenCanvas;
  globalThis.OffscreenCanvas = class { getContext() { return paint; } };
  try {
    return createLandmark(id, { THREE: HEADLESS, settings: { quality: 'high' } }, tier);
  } finally {
    if (canvas === undefined) delete globalThis.OffscreenCanvas;
    else globalThis.OffscreenCanvas= canvas;
  }
}

for (const [id, base] of Object.entries(BASE)) {
  test(`ember-s1-r70 ${id}: budget, draws, footprint, height and determinism`, () => {
    const record = LANDMARKS.find(row => row.id === id);
    assert.ok(record, id);
    assert.deepEqual([record.lat, record.lon, record.rotationDeg, record.heightM], base.anchor, id);

    for (const tier of [0, 1, 2]) {
      const a = build(id, tier), b = build(id, tier);
      try {
        const { triangles, draws } = meshStats(a);
        assert.ok(triangles <= base.triangles[tier] * 1.25,
          `${id} tier ${tier}: ${triangles} > 1.25 x ${base.triangles[tier]}`);
        assert.ok(triangles <= base.ceil[tier],
          `${id} tier ${tier}: ${triangles} > recorded ceiling ${base.ceil[tier]}`);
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

test('ember-s1-r70 cameras: five absolute-altitude poses 30-60 m from their targets', () => {
  const shots = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-norte-s1-r70.json', import.meta.url), 'utf8'));
  assert.deepEqual(shots.map(shot => shot.name),
    Object.keys(BASE).map(id => `${id}-ember-s1-r70`));
  for (const shot of shots) {
    assert.equal(shot.time, 15, shot.name);
    assert.equal(shot.date, '2026-06-21', shot.name);
    assert.ok(Number.isFinite(shot.lat) && Number.isFinite(shot.lon) && Number.isFinite(shot.h), shot.name);
    assert.ok(Number.isFinite(shot.yaw) && Number.isFinite(shot.pitch), shot.name);
    assert.ok(shot.reviewFov >= 11 && shot.reviewFov <= 67, shot.name);
    const [e, n] = project(0, shot.lon, shot.lat);
    const [x, y] = project(0, shot.target.lon, shot.target.lat);
    const distance = Math.hypot(e - x, n - y, shot.h - shot.target.h);
    assert.ok(distance >= 30 && distance <= 60, `${shot.name}: ${distance.toFixed(2)} m`);
  }
});
