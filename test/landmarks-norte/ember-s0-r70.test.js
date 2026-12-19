import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/norte/index.js';
import { adapter as THREE, bounds3, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { digest } from './w343-checks.mjs';

// Ember swarm round 70, slot 0 (Norte). Bases were recorded at High
// before this round's edits: triangles and draws per tier
// (near/middle/far), plan/vertical bounds per tier
// [minX,maxX,bottom,top,minZ,maxZ], and the registry anchor. Each
// model may grow by at most 25% of triangles per tier against its
// recorded base and must also stay inside the binding ceiling
// recorded by earlier tests (ember-s0-r53 bases x 1.25 for Sé de
// Braga and Carmo e Carmelitas, ember-r7 base x 1.25 for Palácio dos
// Carrancas, ember-r8 base x 1.25 for Santuário da Penha and the
// ember-s0-r60 ceiling for São Francisco do Porto). Draw counts,
// footprint bounds, registered height and anchor are unchanged, and
// each model must rebuild deterministically.

class Texture { dispose() {} }
const HEADLESS = { ...THREE, DataTexture: Texture, CanvasTexture: Texture };
const paint = new Proxy({}, {
  get: (_, property) => property === 'createLinearGradient'
    ? () => ({ addColorStop() {} })
    : () => {},
});

const bounds = value => [value, value, value];
const BASE = {
  'se-de-braga': {
    anchor: [41.5499942, -8.4270025, 77.77, 31],
    triangles: [12110, 5386, 1261], draws: [21, 17, 15],
    ceil: [12737, 5502, 1336],
    bounds: [
      [-30.71, 25.95, -2.35, 31, -34.496, 36.014],
      [-30.71, 25.95, -2.35, 31, -34.496, 35.855],
      [-30.71, 25.95, -2.35, 31, -34.38, 35.53],
    ],
  },
  'carmo-carmelitas': {
    anchor: [41.1474699, -8.6162518, 1.11, 27],
    triangles: [6856, 4640, 2632], draws: [7, 7, 7],
    ceil: [7010, 4765, 3110],
    bounds: bounds([-27.73, 6.86, -1.42, 27, -19.27, 19.16]),
  },
  'palacio-dos-carrancas': {
    anchor: [41.1479749, -8.6214657, 9.5, 20],
    triangles: [16976, 8580, 2912], draws: [6, 6, 6],
    ceil: [17260, 9810, 3640],
    bounds: bounds([-23.63, 22.73, -0.42, 20, -43.22, 40.03]),
  },
  'santuario-da-penha': {
    anchor: [41.431794, -8.2698479, 101.98, 26],
    triangles: [5500, 3856, 976], draws: [5, 5, 5],
    ceil: [5780, 4100, 1160],
    bounds: bounds([-9.71, 9.61, -0.3, 26, -16.91, 16.81]),
  },
  'sao-francisco-porto': {
    anchor: [41.1409882, -8.6157147, 93.08, 25],
    triangles: [12408, 2468, 576], draws: [19, 16, 10],
    ceil: [12840, 2575, 595],
    bounds: [
      [-19.97, 17.36, -3.85, 25, -27.37, 36.51],
      [-19.97, 17.36, -3.85, 25, -27.37, 36.51],
      [-19.97, 16.58, -3.85, 25, -26.4, 36.44],
    ],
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
  test(`ember-s0-r70 ${id}: budget, draws, footprint, height and determinism`, () => {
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

test('ember-s0-r70 cameras: five absolute-altitude poses 30-60 m from their targets', () => {
  const shots = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-norte-s0-r70.json', import.meta.url), 'utf8'));
  assert.deepEqual(shots.map(shot => shot.name),
    Object.keys(BASE).map(id => `${id}-ember-s0-r70`));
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
