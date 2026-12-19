import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/norte/index.js';
import { adapter as THREE, bounds3, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { digest } from './w343-checks.mjs';

// Ember swarm round 73, slot 0 (Norte). Bases were recorded at High
// before this round's edits: triangles and draws per tier
// (near/middle/far), plan/vertical bounds per tier
// [minX,maxX,bottom,top,minZ,maxZ], and the registry anchor. Each
// model may grow by at most 25% of triangles per tier against its
// recorded base and must also stay inside the binding ceiling
// recorded by earlier tests (ember-r7 base x 1.25 for Reitoria;
// ember-r8 base x 1.25 for Sinagoga Kadoorie; ember-s0-r56 ceilings
// for Bom Jesus de Matosinhos, Igreja dos Santos Passos and Basílica
// de São Torcato). Draw counts, footprint bounds, registered height
// and anchor are unchanged, and each model must rebuild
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
  'reitoria-universidade-porto': {
    anchor: [41.1464792, -8.6157705, -169.86, 23],
    triangles: [37010, 9262, 4158], draws: [7, 6, 6],
    ceil: [37172, 9342, 4192],
    bounds: bounds([-30.79, 30.27, -0.47, 23, -45.21, 45.29]),
  },
  'bom-jesus-de-matosinhos': {
    anchor: [41.1867474, -8.683944, -9.74, 29],
    triangles: [12118, 7290, 3026], draws: [7, 7, 7],
    ceil: [12972, 7357, 3152],
    bounds: bounds([-30.41, 30.44, -0.55, 29, -17.03, 16.63]),
  },
  'sinagoga-kadoorie': {
    anchor: [41.15590891, -8.636883, 20, 16],
    triangles: [5988, 4628, 2620], draws: [8, 8, 7],
    ceil: [6135, 4750, 2855],
    bounds: bounds([-17.694, 17.746, -0.87, 16, -7.378, 7.421]),
  },
  'igreja-dos-santos-passos': {
    anchor: [41.4407868, -8.2896242, 133.7, 35],
    triangles: [11934, 7010, 2554], draws: [7, 7, 7],
    ceil: [12322, 7127, 2922],
    bounds: bounds([-13.48, 10.51, -0.55, 35, -11.89, 32.6]),
  },
  'basilica-de-sao-torcato': {
    anchor: [41.48193886, -8.2583753, 28.8, 50],
    triangles: [22742, 17454, 10186], draws: [6, 6, 6],
    ceil: [22952, 17662, 11202],
    bounds: bounds([-18.634, 19.607, -2.773, 50, -28.629, 29.276]),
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
  test(`ember-s0-r73 ${id}: budget, draws, footprint, height and determinism`, () => {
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

test('ember-s0-r73 cameras: five absolute-altitude poses 30-60 m from their targets', () => {
  const shots = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-norte-s0-r73.json', import.meta.url), 'utf8'));
  assert.deepEqual(shots.map(shot => shot.name),
    Object.keys(BASE).map(id => `${id}-ember-s0-r73`));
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
