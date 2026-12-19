import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/norte/index.js';
import { adapter as THREE, bounds3, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { digest } from './w343-checks.mjs';

// Ember round 9 (second detail pass, Norte). Bases were recorded at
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

const bounds = value => [value, value, value];
const BASE = {
  'casa-museu-de-camilo-castelo-branco': {
    anchor: [41.39687064, -8.46353742, -15, 10],
    triangles: [3368, 2552, 1112], draws: [5, 5, 5],
    bounds: bounds([-10.815, 10.978, -2.005, 10, -5.417, 5.079]),
  },
  'sao-miguel-do-castelo': {
    anchor: [41.4472654, -8.2909902, 66.99, 7],
    triangles: [1808, 992, 448], draws: [5, 5, 5],
    bounds: bounds([-4.57, 4.61, -0.35, 7, -11.83, 10.82]),
  },
  'palacio-da-brejoeira': {
    anchor: [42.0417751, -8.494502, 2.21, 19],
    triangles: [17042, 10050, 2386], draws: [6, 6, 6],
    bounds: bounds([-42.49, 10.46, -0.32, 19, -11.18, 41.52]),
  },
  'teatro-nacional-sao-joao': {
    anchor: [41.1445617, -8.6075383, -155.33, 25],
    triangles: [14736, 8058, 2070], draws: [7, 7, 7],
    bounds: bounds([-12.28, 12.25, -0.53, 25, -31.1, 31.01]),
  },
  'igreja-de-sao-nicolau-porto': {
    anchor: [41.140595, -8.6152464, 158.66, 18],
    triangles: [4300, 2772, 1436], draws: [6, 6, 6],
    bounds: bounds([-7.59, 7.23, -0.55, 18, -29.84, 7.86]),
  },
  'basilica-de-sao-torcato': {
    anchor: [41.48193886, -8.2583753, 28.8, 50],
    triangles: [18362, 14130, 8962], draws: [6, 6, 6],
    bounds: bounds([-18.634, 19.607, -2.773, 50, -28.629, 29.276]),
  },
  'igreja-dos-santos-passos': {
    anchor: [41.4407868, -8.2896242, 133.7, 35],
    triangles: [9858, 5702, 2338], draws: [7, 7, 7],
    bounds: bounds([-13.48, 10.51, -0.55, 35, -11.89, 32.6]),
  },
  'camara-porto': {
    anchor: [41.1500414, -8.6106754, 9.05, 70],
    triangles: [28244, 11816, 5672], draws: [7, 7, 6],
    bounds: bounds([-31.92, 31.99, -0.9, 70, -28.87, 22.58]),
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
  test(`ember-r9 ${id}: budget, draws, footprint, height and determinism`, () => {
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

test('ember-r9 cameras: eight absolute-altitude poses 30-60 m from their targets', () => {
  const shots = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-norte-r9.json', import.meta.url), 'utf8'));
  assert.deepEqual(shots.map(shot => shot.name),
    Object.keys(BASE).map(id => `${id}-ember-r9`));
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
