import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/norte/index.js';
import { adapter as THREE, bounds3, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { digest } from './w343-checks.mjs';

// Ember round 7 (second detail pass, Norte). Bases were recorded at
// High before the round's edits: triangles and draws per tier
// (near/middle/far), plan/vertical bounds per tier
// [minX,maxX,bottom,top,minZ,maxZ], and the registry anchor. Each
// model may grow by at most 25% of triangles per tier, must keep its
// draw counts, footprint bounds, registered height and anchor, and
// must rebuild deterministically. Camara de Vila Real also stays
// inside its Round 32 caps (9799/7406/2871 triangles).

class Texture { dispose() {} }
const HEADLESS = { ...THREE, DataTexture: Texture, CanvasTexture: Texture };
const paint = new Proxy({}, {
  get: (_, property) => property === 'createLinearGradient'
    ? () => ({ addColorStop() {} })
    : () => {},
});

const BASE = {
  'casa-de-serralves': {
    anchor: [41.1596018, -8.6563574, 13.28, 14],
    triangles: [8646, 6402, 2322], draws: [4, 4, 4],
    bounds: [[-27.28, 30.49, -0.45, 14, -12.63, 16.17],
      [-27.28, 30.49, -0.45, 14, -12.63, 16.17],
      [-27.28, 30.49, -0.45, 14, -12.63, 16.17]],
  },
  'palacio-dos-carrancas': {
    anchor: [41.1479749, -8.6214657, 9.5, 20],
    triangles: [13808, 7848, 2912], draws: [6, 6, 6],
    bounds: [[-23.63, 22.73, -0.42, 20, -43.22, 40.03],
      [-23.63, 22.73, -0.42, 20, -43.22, 40.03],
      [-23.63, 22.73, -0.42, 20, -43.22, 40.03]],
  },
  'matriz-vila-do-conde': {
    anchor: [41.3539136, -8.7423334, 89.64, 32],
    triangles: [6696, 4560, 3064], draws: [7, 7, 7],
    bounds: [[-16.24, 16.79, -0.55, 32, -24.91, 30.58],
      [-16.24, 16.79, -0.55, 32, -24.91, 30.58],
      [-16.24, 16.79, -0.55, 32, -24.91, 30.58]],
  },
  'camara-de-vila-real': {
    anchor: [41.29431978, -7.74624399, -163.722, 13.5],
    triangles: [8103, 6189, 2561], draws: [10, 10, 10],
    cap: [9799, 7406, 2871],
    bounds: [[-30.132, 21.781, -1.781, 13.5, -19.853, 18.552],
      [-30.132, 21.781, -1.781, 13.5, -19.853, 18.552],
      [-29.926, 21.525, -1.781, 13.5, -19.853, 18.521]],
  },
  'carmo-carmelitas': {
    anchor: [41.1474699, -8.6162518, 1.11, 27],
    triangles: [5608, 3812, 2488], draws: [7, 7, 7],
    bounds: [[-27.73, 6.86, -1.42, 27, -19.27, 19.16],
      [-27.73, 6.86, -1.42, 27, -19.27, 19.16],
      [-27.73, 6.86, -1.42, 27, -19.27, 19.16]],
  },
  'mosteiro-de-santa-maria-de-pombeiro': {
    anchor: [41.38259652, -8.22544522, -16, 25],
    triangles: [15714, 12778, 8138], draws: [7, 7, 7],
    bounds: [[-60.149, 50.03, -4.304, 25, -24.711, 42.407],
      [-60.149, 50.03, -4.304, 25, -24.711, 42.407],
      [-60.149, 50.03, -4.304, 25, -24.711, 42.407]],
  },
  'sameiro': {
    anchor: [41.5418012, -8.3695054, 45.83, 40],
    triangles: [9474, 6030, 4044], draws: [7, 7, 7],
    bounds: [[-29.37, 22.45, -0.5, 40, -22.9, 24.67],
      [-29.37, 22.45, -0.5, 40, -22.9, 24.67],
      [-29.37, 22.45, -0.5, 40, -22.9, 24.67]],
  },
  'reitoria-universidade-porto': {
    anchor: [41.1464792, -8.6157705, -169.86, 23],
    triangles: [29738, 7474, 3354], draws: [7, 6, 6],
    bounds: [[-30.79, 30.27, -0.47, 23, -45.21, 45.29],
      [-30.79, 30.27, -0.47, 23, -45.21, 45.29],
      [-30.79, 30.27, -0.47, 23, -45.21, 45.29]],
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
  test(`ember-r7 ${id}: budget, draws, footprint, height and determinism`, () => {
    const record = LANDMARKS.find(row => row.id === id);
    assert.ok(record, id);
    assert.deepEqual([record.lat, record.lon, record.rotationDeg, record.heightM], base.anchor, id);

    for (const tier of [0, 1, 2]) {
      const a = build(id, tier), b = build(id, tier);
      try {
        const { triangles, draws } = meshStats(a);
        assert.ok(triangles <= base.triangles[tier] * 1.25,
          `${id} tier ${tier}: ${triangles} > 1.25 x ${base.triangles[tier]}`);
        if (base.cap) assert.ok(triangles <= base.cap[tier],
          `${id} tier ${tier}: ${triangles} > Round 32 cap ${base.cap[tier]}`);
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

test('ember-r7 cameras: eight absolute-altitude poses 30-60 m from their targets', () => {
  const shots = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-norte-r7.json', import.meta.url), 'utf8'));
  assert.deepEqual(shots.map(shot => shot.name),
    Object.keys(BASE).map(id => `${id}-ember-r7`));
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
