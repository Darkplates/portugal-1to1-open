import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/norte/index.js';
import { adapter as THREE, bounds3, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { digest } from './w343-checks.mjs';

// Ember swarm round 72, slot 0 (Norte). Bases were recorded at High
// before this round's edits: triangles and draws per tier
// (near/middle/far), plan/vertical bounds per tier
// [minX,maxX,bottom,top,minZ,maxZ], and the registry anchor. Each
// model may grow by at most 25% of triangles per tier against its
// recorded base and must also stay inside the binding ceiling
// recorded by earlier tests (ember-r7 base x 1.25 for Casa de
// Serralves; ember-r10 base x 1.25 for Palácio de Mateus; ember-r11
// base x 1.25 for Capela das Almas; ember-s0-r57 and ember-s1-r71
// ceilings for Santa Luzia and Igreja Românica de Cedofeita). Draw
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
  'casa-de-serralves': {
    anchor: [41.1596018, -8.6563574, 13.28, 14],
    triangles: [10470, 7482, 2634], draws: [4, 4, 4],
    ceil: [10807, 8002, 2902],
    bounds: bounds([-27.28, 30.49, -0.45, 14, -12.63, 16.17]),
  },
  'palacio-de-mateus': {
    anchor: [41.2968288, -7.7124454, 114.34, 19],
    triangles: [25910, 11924, 2588], draws: [6, 6, 6],
    ceil: [26807, 12775, 2890],
    bounds: bounds([-16.33, 16.61, -0.7, 19, -26.82, 32.81]),
  },
  'capela-das-almas': {
    anchor: [41.149821, -8.605557, 105.82, 20],
    triangles: [4830, 3226, 1438], draws: [6, 6, 6],
    ceil: [5062, 3462, 1662],
    bounds: bounds([-8.15, 4.75, -0.52, 20, -13.88, 11.9]),
  },
  'santa-luzia-viana': {
    anchor: [41.7015457, -8.8351285, -34, 41],
    triangles: [19488, 12820, 3892], draws: [6, 6, 6],
    ceil: [19672, 12897, 3905],
    bounds: bounds([-14.58, 14.23, -0.56, 41, -19.11, 15.57]),
  },
  'igreja-romanica-cedofeita': {
    anchor: [41.155789, -8.6216853, 72.01, 12],
    triangles: [6178, 4144, 3140], draws: [5, 5, 5],
    ceil: [6477, 4160, 3175],
    bounds: bounds([-5.76, 5.92, -0.47, 12, -13.9, 12.18]),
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
  test(`ember-s0-r72 ${id}: budget, draws, footprint, height and determinism`, () => {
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

test('ember-s0-r72 cameras: five absolute-altitude poses 30-60 m from their targets', () => {
  const shots = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-norte-s0-r72.json', import.meta.url), 'utf8'));
  assert.deepEqual(shots.map(shot => shot.name),
    Object.keys(BASE).map(id => `${id}-ember-s0-r72`));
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
