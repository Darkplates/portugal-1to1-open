import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/norte/index.js';
import { adapter as THREE, bounds3, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { digest } from './w343-checks.mjs';

// Ember round 10 (second detail pass, Norte). Bases were recorded at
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
  'museu-dos-biscainhos': {
    anchor: [41.55117985, -8.42970206, -25, 15],
    triangles: [13864, 10580, 3760], draws: [6, 6, 6],
    bounds: bounds([-29.741, 19.765, -4.657, 15, -17.631, 18.88]),
  },
  'palacio-de-mateus': {
    anchor: [41.2968288, -7.7124454, 114.34, 19],
    triangles: [21446, 10220, 2312], draws: [6, 6, 6],
    bounds: bounds([-16.33, 16.61, -0.7, 19, -26.82, 32.81]),
  },
  'igreja-de-castro-de-avelas': {
    anchor: [41.798966, -6.8045443, 56.02, 6],
    triangles: [7483, 6027, 4307], draws: [8, 8, 8],
    bounds: bounds([-9.98, 11.54, -0.29, 6, -9.65, 14.23]),
  },
  'palacio-do-freixo': {
    anchor: [41.14255353, -8.57485232, 29, 16],
    triangles: [12878, 9046, 4878], draws: [6, 6, 6],
    bounds: bounds([-14.467, 17.441, -7.203, 16, -14.761, 14.803]),
  },
  'cafe-majestic': {
    anchor: [41.1471496, -8.6065517, 111.11, 15],
    triangles: [3464, 2366, 466], draws: [7, 7, 7],
    bounds: bounds([-3.88, 5.13, -0.53, 15, -13.83, 12.46]),
  },
  'torre-lidador': {
    anchor: [41.23340603, -8.62202912, 0, 92],
    triangles: [16440, 9804, 6168], draws: [7, 7, 7],
    bounds: bounds([-9.978, 9.852, -2.426, 92, -19.857, 20.113]),
  },
  'santa-luzia-viana': {
    anchor: [41.7015457, -8.8351285, -34, 41],
    triangles: [15738, 10318, 3124], draws: [6, 6, 6],
    bounds: bounds([-14.58, 14.23, -0.56, 41, -19.11, 15.57]),
  },
  'antigos-pacos-guimaraes': {
    anchor: [41.44315596, -8.29302201, -5.624, 11.5],
    triangles: [5030, 3866, 1836], draws: [8, 8, 4],
    bounds: bounds([-11.337, 10.519, -0.48, 11.5, -6.625, 6.868]),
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
  test(`ember-r10 ${id}: budget, draws, footprint, height and determinism`, () => {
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

test('ember-r10 cameras: eight absolute-altitude poses 30-60 m from their targets', () => {
  const shots = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-norte-r10.json', import.meta.url), 'utf8'));
  assert.deepEqual(shots.map(shot => shot.name),
    Object.keys(BASE).map(id => `${id}-ember-r10`));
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
