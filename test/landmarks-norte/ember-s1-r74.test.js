import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/norte/index.js';
import { adapter as THREE, bounds3, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { digest } from './w343-checks.mjs';

// Ember swarm round 74, slot 1 (Norte). Bases were recorded at High
// before this round's edits: triangles and draws per tier
// (near/middle/far), plan/vertical bounds [minX,maxX,bottom,top,minZ,maxZ]
// and the registry anchor. Each model may grow by at most 25% of
// triangles per tier against its recorded base. Draw counts, footprint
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
  'museu-de-serralves': {
    anchor: [41.1590648, -8.6593382, 77.2, 13],
    triangles: [6434, 4634, 1850], draws: [5, 5, 5],
    bounds: bounds([-85.83, 99.09, -1.45, 13, -30.33, 93.38]),
  },
  'convento-de-corpus-christi': {
    anchor: [41.1362335, -8.617641, -179, 17],
    triangles: [14116, 7060, 4016], draws: [6, 6, 6],
    bounds: bounds([-39.42, 43.31, -7.47, 17, -16.1, 48.38]),
  },
  'mosteiro-de-salzedas': {
    anchor: [41.054491, -7.7248727, 105.69, 19],
    triangles: [21900, 10560, 6324], draws: [6, 6, 6],
    bounds: bounds([-16.23, 94.21, -6.73, 19, -56.1, 44.7]),
  },
  'mosteiro-de-grijo': {
    anchor: [41.0287693, -8.5794681, 89.04, 25],
    triangles: [19794, 14406, 7266], draws: [7, 7, 7],
    bounds: bounds([-11.11, 39.92, -0.62, 25, -32.22, 30.39]),
  },
  'farol-de-leca': {
    anchor: [41.2013001, -8.7121378, 178.72, 46],
    triangles: [2536, 2304, 1136], draws: [7, 7, 7],
    bounds: bounds([-4.08, 4.09, -0.42, 46, -4.03, 4.08]),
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
  test(`ember-s1-r74 ${id}: budget, draws, footprint, height and determinism`, () => {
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
        assert.ok(triangles >= base.triangles[tier],
          `${id} tier ${tier}: detail lost (${triangles} vs ${base.triangles[tier]})`);
        assert.ok(triangles < previous, `${id} tier ${tier}: tiers not decreasing`);
        previous = triangles;
        if (tier === 0) assert.ok(triangles > base.triangles[tier],
          `${id}: near tier gained no detail (${triangles} vs ${base.triangles[tier]})`);
        assert.equal(draws, base.draws[tier], `${id} tier ${tier}: draws ${draws} != ${base.draws[tier]}`);

        const { minX, maxX, bottom, top, minY, maxY } = bounds3(partsFor(a));
        const now = [minX, maxX, bottom, top, minY, maxY];
        const expected = base.bounds[tier];
        for (const i of [0, 1, 4, 5])
          assert.ok(Math.abs(now[i] - expected[i]) <= 0.05,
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

test('ember-s1-r74 cameras: absolute-altitude poses 30-60 m from their targets', () => {
  const shots = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-norte-s1-r74.json', import.meta.url), 'utf8'));
  assert.deepEqual(shots.map(shot => shot.name),
    Object.keys(BASE).map(id => `${id}-ember-s1-r74`));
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
