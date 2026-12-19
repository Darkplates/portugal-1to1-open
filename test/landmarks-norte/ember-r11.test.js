import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/norte/index.js';
import { adapter as THREE, bounds3, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { digest } from './w343-checks.mjs';

// Ember round 11 (second detail pass, Norte). Bases were recorded at
// High before the round's edits: triangles and draws per tier
// (near/middle/far), plan/vertical bounds per tier
// [minX,maxX,bottom,top,minY,maxY], and the registry anchor. Each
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

const bounds = value => [value, value, value];
const BASE = {
  'congregados-braga': {
    anchor: [41.5510143, -8.4213075, -7.61, 31],
    triangles: [10716, 6616, 3392], draws: [7, 7, 7],
    bounds: bounds([-12.66, 12.49, -0.59, 31, -16.42, 21.35]),
  },
  'capela-das-almas': {
    anchor: [41.149821, -8.605557, 105.82, 20],
    triangles: [4050, 2770, 1330], draws: [6, 6, 6],
    bounds: bounds([-8.15, 4.75, -0.52, 20, -13.88, 11.9]),
  },
  'santuario-de-nossa-senhora-da-graca': {
    anchor: [41.41648839, -7.91579904, -31, 17],
    triangles: [3944, 3324, 2152], draws: [6, 6, 5],
    bounds: bounds([-12.818, 12.477, -2.264, 17, -5.441, 5.48]),
  },
  'igreja-romanica-cedofeita': {
    anchor: [41.155789, -8.6216853, 72.01, 12],
    triangles: [5182, 3328, 2540], draws: [5, 5, 5],
    bounds: bounds([-5.76, 5.92, -0.47, 12, -13.9, 12.18]),
  },
  'hotel-dom-henrique': {
    anchor: [41.15222656, -8.6072392, 20, 57],
    triangles: [10984, 8296, 5152], draws: [6, 6, 6],
    bounds: bounds([-8.866, 9.627, -1.046, 57, -11.473, 13.677]),
  },
  'capela-de-sao-frutuoso': {
    anchor: [41.560288, -8.4388214, -19.97, 10],
    triangles: [3030, 2502, 1974], draws: [4, 4, 4],
    bounds: bounds([-4.58, 6.9, -0.4, 10, -6.91, 6.41]),
  },
  'perola-do-bolhao': {
    anchor: [41.1483334, -8.6067053, -157.5, 12],
    triangles: [3422, 2678, 462], draws: [6, 6, 6],
    bounds: bounds([-3.32, 3.43, -0.53, 12, -5.65, 5.71]),
  },
  'domus-municipalis': {
    anchor: [41.8034749, -6.7491637, 3.66, 9],
    triangles: [4821, 2304, 1860], draws: [5, 5, 5],
    bounds: bounds([-7.99, 8.2, -0.4, 9, -5.67, 5.12]),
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
  test(`ember-r11 ${id}: budget, draws, footprint, height and determinism`, () => {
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

test('ember-r11 cameras: eight absolute-altitude poses 30-60 m from their targets', () => {
  const shots = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-norte-r11.json', import.meta.url), 'utf8'));
  assert.deepEqual(shots.map(shot => shot.name),
    Object.keys(BASE).map(id => `${id}-ember-r11`));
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
