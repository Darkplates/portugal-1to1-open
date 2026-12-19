import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/norte/index.js';
import { adapter as THREE, bounds3, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { digest } from './w343-checks.mjs';

// Ember swarm round 71, slot 1 (Norte). Bases were recorded at High
// before this round's edits: triangles and draws per tier
// (near/middle/far), plan/vertical bounds [minX,maxX,bottom,top,minZ,maxZ]
// and the registry anchor. Each model may grow by at most 25% of
// triangles per tier against its recorded base and must also stay
// inside the binding ceilings recorded by earlier tests (ember-r9
// base x 1.25 for Brejoeira, ember-r9/ember-s0-r56 for Sao Joao,
// ember-r10 base x 1.25 for Avelas, ember-s0-r57/ember-r10 for
// Santa Luzia, ember-r11 for Congregados Braga). Draw counts, footprint
// bounds, registered height and anchor are unchanged, and each model
// rebuilds deterministically.

class Texture { dispose() {} }
const HEADLESS = { ...THREE, DataTexture: Texture, CanvasTexture: Texture };
const paint = new Proxy({}, {
  get: (_, property) => property === 'createLinearGradient'
    ? () => ({ addColorStop() {} })
    : () => {},
});

const bounds = value => [value, value, value];
const BASE = {
  'palacio-da-brejoeira': {
    anchor: [42.0417751, -8.494502, 2.21, 19],
    triangles: [20738, 12282, 2578], draws: [6, 6, 6],
    ceil: [21302, 12562, 2982],
    bounds: bounds([-42.49, 10.46, -0.32, 19, -11.18, 41.52]),
  },
  'teatro-nacional-sao-joao': {
    anchor: [41.1445617, -8.6075383, -155.33, 25],
    triangles: [18108, 9774, 2322], draws: [7, 7, 7],
    ceil: [18420, 10072, 2587],
    bounds: bounds([-12.28, 12.25, -0.53, 25, -31.1, 31.01]),
  },
  'igreja-de-castro-de-avelas': {
    anchor: [41.798966, -6.8045443, 56.02, 6],
    triangles: [8719, 7263, 4763], draws: [8, 8, 8],
    ceil: [9353, 7533, 5383],
    bounds: bounds([-9.98, 11.54, -0.29, 6, -9.65, 14.23]),
  },
  'santa-luzia-viana': {
    anchor: [41.7015457, -8.8351285, -34, 41],
    triangles: [19254, 12586, 3652], draws: [6, 6, 6],
    ceil: [19672, 12897, 3905],
    bounds: bounds([-14.58, 14.23, -0.56, 41, -19.11, 15.57]),
  },
  'congregados-braga': {
    anchor: [41.5510143, -8.4213075, -7.61, 31],
    triangles: [13140, 7600, 3548], draws: [7, 7, 7],
    ceil: [13395, 8270, 4240],
    bounds: bounds([-12.66, 12.49, -0.59, 31, -16.42, 21.35]),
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
  test(`ember-s1-r71 ${id}: budget, draws, footprint, height and determinism`, () => {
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
        assert.ok(triangles > base.triangles[tier],
          `${id} tier ${tier}: no new detail (${triangles} vs ${base.triangles[tier]})`);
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

test('ember-s1-r71 cameras: five absolute-altitude poses 30-60 m from their targets', () => {
  const shots = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-norte-s1-r71.json', import.meta.url), 'utf8'));
  assert.deepEqual(shots.map(shot => shot.name),
    Object.keys(BASE).map(id => `${id}-ember-s1-r71`));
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
