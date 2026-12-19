import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/norte/index.js';
import { adapter as THREE, bounds3, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { digest } from './w343-checks.mjs';

// Ember swarm round 71, slot 0 (Norte). Bases were recorded at High
// before this round's edits: triangles and draws per tier
// (near/middle/far), plan/vertical bounds per tier
// [minX,maxX,bottom,top,minZ,maxZ], and the registry anchor. Each
// model may grow by at most 25% of triangles per tier against its
// recorded base and must also stay inside the binding ceiling
// recorded by earlier tests (ember-r7 bases x 1.25 for Matriz de
// Vila do Conde, Câmara de Vila Real and Pombeiro; ember-r6 and
// ember-s0-r53 ceilings for Theatro Circo; ember-r8 base x 1.25 for
// Paço de Sousa; W264 middle budget for Câmara de Vila Real). Draw
// counts, footprint bounds, registered height and anchor are
// unchanged, and each model must rebuild deterministically.

class Texture { dispose() {} }
const HEADLESS = { ...THREE, DataTexture: Texture, CanvasTexture: Texture };
const paint = new Proxy({}, {
  get: (_, property) => property === 'createLinearGradient'
    ? () => ({ addColorStop() {} })
    : () => {},
});

const bounds = value => [value, value, value];
const BASE = {
  'matriz-vila-do-conde': {
    anchor: [41.3539136, -8.7423334, 89.64, 32],
    triangles: [8220, 5604, 3244], draws: [7, 7, 7],
    ceil: [8370, 5700, 3830],
    bounds: bounds([-16.24, 16.79, -0.55, 32, -24.91, 30.58]),
  },
  'camara-de-vila-real': {
    anchor: [41.29431978, -7.74624399, -163.722, 13.5],
    triangles: [9435, 6345, 2681], draws: [10, 10, 10],
    ceil: [9799, 6400, 2871],
    bounds: [
      [-30.132, 21.781, -1.781, 13.5, -19.853, 18.552],
      [-30.132, 21.781, -1.781, 13.5, -19.853, 18.552],
      [-29.926, 21.525, -1.781, 13.5, -19.853, 18.521],
    ],
  },
  'theatro-circo': {
    anchor: [41.5496692, -8.4226011, 151.53, 23],
    triangles: [13534, 9094, 1982], draws: [6, 6, 6],
    ceil: [13722, 9297, 2312],
    bounds: bounds([-27.81, 27.08, -0.44, 23, -19.5, 21.02]),
  },
  'mosteiro-de-santa-maria-de-pombeiro': {
    anchor: [41.38259652, -8.22544522, -16, 25],
    triangles: [19482, 14974, 8294], draws: [7, 7, 7],
    ceil: [19642, 15972, 10172],
    bounds: bounds([-60.149, 50.03, -4.304, 25, -24.711, 42.407]),
  },
  'mosteiro-de-paco-de-sousa': {
    anchor: [41.16570815, -8.34437414, -13, 20],
    triangles: [19758, 15346, 7034], draws: [7, 7, 7],
    ceil: [20287, 16227, 7382],
    bounds: bounds([-26.242, 32.153, -4.695, 20, -34.538, 31.361]),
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
  test(`ember-s0-r71 ${id}: budget, draws, footprint, height and determinism`, () => {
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

test('ember-s0-r71 cameras: five absolute-altitude poses 30-60 m from their targets', () => {
  const shots = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-norte-s0-r71.json', import.meta.url), 'utf8'));
  assert.deepEqual(shots.map(shot => shot.name),
    Object.keys(BASE).map(id => `${id}-ember-s0-r71`));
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
