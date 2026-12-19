import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/norte/index.js';
import { adapter as THREE, bounds3, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { digest } from './w343-checks.mjs';

// Ember swarm round 53, slot 0 (Norte). Bases were recorded at High
// before this round's edits: triangles and draws per tier
// (near/middle/far), plan/vertical bounds per tier
// [minX,maxX,bottom,top,minZ,maxZ], and the registry anchor. Each
// model may grow by at most 25% of triangles per tier against its
// recorded base and must also stay inside the binding ceiling
// recorded by earlier tests (ember-r6 bases x 1.25 for Theatro
// Circo, São Bento da Porta Aberta and Cine-Teatro de Fafe,
// ember-r7 bases x 1.25 for Carmo e Carmelitas, and the Round 32
// baselines x 1.25 for Sé de Braga). Draw counts, footprint
// bounds, registered height and anchor are unchanged, and each
// model must rebuild deterministically.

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
    triangles: [11474, 5110, 1261], draws: [21, 17, 15],
    ceil: [12737, 5502, 1336],
    bounds: bounds([-30.71, 25.95, -2.35, 31, -34.496, 36.014]),
  },
  'theatro-circo': {
    anchor: [41.5496692, -8.4226011, 151.53, 23],
    triangles: [11686, 8062, 1898], draws: [6, 6, 6],
    ceil: [13722, 9297, 2312],
    bounds: bounds([-27.81, 27.08, -0.44, 23, -19.5, 21.02]),
  },
  'basilica-de-sao-bento-da-porta-aberta': {
    anchor: [41.69022573, -8.2032726, -11, 26],
    triangles: [5278, 4274, 2742], draws: [7, 7, 7],
    ceil: [6207, 4952, 3337],
    bounds: bounds([-19.814, 20.267, -3.469, 26, -9.742, 9.054]),
  },
  'cine-teatro-de-fafe': {
    anchor: [41.44991237, -8.17110685, -4.6, 15],
    triangles: [6164, 5032, 2112], draws: [7, 7, 7],
    ceil: [6940, 5885, 2610],
    bounds: bounds([-24.223, 25.406, -3.382, 15, -10.625, 10.522]),
  },
  'carmo-carmelitas': {
    anchor: [41.1474699, -8.6162518, 1.11, 27],
    triangles: [6280, 4280, 2536], draws: [7, 7, 7],
    ceil: [7010, 4765, 3110],
    bounds: bounds([-27.73, 6.86, -1.42, 27, -19.27, 19.16]),
  },
};
// Per-tier plan bounds differ from the single recorded bounds only
// where the far tier drops the frontage layer; record them exactly.
BASE['se-de-braga'].bounds[1] = [-30.71, 25.95, -2.35, 31, -34.496, 35.855];
BASE['se-de-braga'].bounds[2] = [-30.71, 25.95, -2.35, 31, -34.38, 35.53];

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
  test(`ember-s0-r53 ${id}: budget, draws, footprint, height and determinism`, () => {
    const record = LANDMARKS.find(row => row.id === id);
    assert.ok(record, id);
    assert.deepEqual([record.lat, record.lon, record.rotationDeg, record.heightM], base.anchor, id);

    let previous = Infinity;
    for (const tier of [0, 1, 2]) {
      const a = build(id, tier), b = build(id, tier);
      try {
        const { triangles, draws } = meshStats(a);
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
  });
}

test('ember-s0-r53 cameras: five absolute-altitude poses 30-60 m from their targets', () => {
  const shots = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-norte-s0-r53.json', import.meta.url), 'utf8'));
  assert.deepEqual(shots.map(shot => shot.name),
    Object.keys(BASE).map(id => `${id}-ember-s0-r53`));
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
