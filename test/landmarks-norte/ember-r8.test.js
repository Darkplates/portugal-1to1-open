import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/norte/index.js';
import { adapter as THREE, bounds3, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { digest } from './w343-checks.mjs';

// Ember round 8 (second detail pass, Norte). Bases were recorded at
// High before the round's edits: triangles and draws per tier
// (near/middle/far), plan/vertical bounds per tier
// [minX,maxX,bottom,top,minZ,maxZ], and the registry anchor. Each
// model may grow by at most 25% of triangles per tier, must keep its
// draw counts, footprint bounds, registered height and anchor, and
// must rebuild deterministically. Livraria Lello also stays inside
// its Round 32 caps (2812/1117/425 triangles) and the W236 near
// budget (2300); Sao Francisco stays inside its Round 32 caps
// (13620/2575/595).

class Texture { dispose() {} }
const HEADLESS = { ...THREE, DataTexture: Texture, CanvasTexture: Texture };
const paint = new Proxy({}, {
  get: (_, property) => property === 'createLinearGradient'
    ? () => ({ addColorStop() {} })
    : () => {},
});

const BASE = {
  'livraria-lello': {
    anchor: [41.14688709, -8.61479247, 39.05, 15],
    triangles: [1768, 962, 414], draws: [17, 7, 7],
    cap: [2300, 1117, 425],
    bounds: [[-3.321, 2.846, -1.992, 13.761, -13.388, 12.442],
      [-3.321, 2.846, -1.992, 13.761, -13.388, 12.442],
      [-3.321, 2.846, -1.992, 13.761, -13.388, 12.442]],
  },
  'mosteiro-de-paco-de-sousa': {
    anchor: [41.16570815, -8.34437414, -13, 20],
    triangles: [16230, 12982, 5906], draws: [7, 7, 7],
    bounds: [[-26.242, 32.153, -4.695, 20, -34.538, 31.361],
      [-26.242, 32.153, -4.695, 20, -34.538, 31.361],
      [-26.242, 32.153, -4.695, 20, -34.538, 31.361]],
  },
  'bom-jesus-de-matosinhos': {
    anchor: [41.1867474, -8.683944, -9.74, 29],
    triangles: [10378, 5886, 2522], draws: [7, 7, 7],
    bounds: [[-30.41, 30.44, -0.55, 29, -17.03, 16.63],
      [-30.41, 30.44, -0.55, 29, -17.03, 16.63],
      [-30.41, 30.44, -0.55, 29, -17.03, 16.63]],
  },
  'vidago-palace-hotel': {
    anchor: [41.63285761, -7.57563187, -4, 21],
    triangles: [26584, 23076, 8264], draws: [7, 7, 6],
    bounds: [[-26.573, 11.293, -2.748, 21, -52.774, 50.364],
      [-26.573, 11.293, -2.748, 21, -52.774, 50.364],
      [-26.573, 11.293, -2.748, 21, -52.774, 50.364]],
  },
  'sinagoga-kadoorie': {
    anchor: [41.15590891, -8.636883, 20, 16],
    triangles: [4908, 3800, 2284], draws: [8, 8, 7],
    bounds: [[-17.694, 17.746, -0.87, 16, -7.378, 7.421],
      [-17.694, 17.746, -0.87, 16, -7.378, 7.421],
      [-17.694, 17.746, -0.87, 16, -7.378, 7.421]],
  },
  'congregados-porto': {
    anchor: [41.1463253, -8.6106895, 13.89, 26],
    triangles: [4880, 3428, 1652], draws: [6, 6, 6],
    bounds: [[-8.82, 9.17, -0.56, 26, -22.54, 18.82],
      [-8.82, 9.17, -0.56, 26, -22.54, 18.82],
      [-8.82, 9.17, -0.56, 26, -22.54, 18.82]],
  },
  'sao-francisco-porto': {
    anchor: [41.1409882, -8.6157147, 93.08, 25],
    triangles: [10272, 2108, 576], draws: [19, 16, 10],
    cap: [13620, 2575, 595],
    bounds: [[-19.97, 17.36, -3.85, 25, -27.37, 36.51],
      [-19.97, 17.36, -3.85, 25, -27.37, 36.51],
      [-19.97, 16.58, -3.85, 25, -26.4, 36.44]],
  },
  'santuario-da-penha': {
    anchor: [41.431794, -8.2698479, 101.98, 26],
    triangles: [4624, 3280, 928], draws: [5, 5, 5],
    bounds: [[-9.71, 9.61, -0.3, 26, -16.91, 16.81],
      [-9.71, 9.61, -0.3, 26, -16.91, 16.81],
      [-9.71, 9.61, -0.3, 26, -16.91, 16.81]],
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
  test(`ember-r8 ${id}: budget, draws, footprint, height and determinism`, () => {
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
          `${id} tier ${tier}: ${triangles} > round-32 cap ${base.cap[tier]}`);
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

test('ember-r8 cameras: eight absolute-altitude poses 30-60 m from their targets', () => {
  const shots = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-norte-r8.json', import.meta.url), 'utf8'));
  assert.deepEqual(shots.map(shot => shot.name),
    Object.keys(BASE).map(id => `${id}-ember-r8`));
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
