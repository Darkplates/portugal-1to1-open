import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/norte/index.js';
import { adapter as THREE, bounds3, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { digest } from './w343-checks.mjs';

// Ember swarm round 60, slot 0 (Norte). Bases were recorded at High
// before this round's edits: triangles and draws per tier
// (near/middle/far), plan/vertical bounds per tier
// [minX,maxX,bottom,top,minZ,maxZ], and the registry anchor. Each
// model may grow by at most 25% of triangles per tier against its
// recorded base and must also stay inside the binding ceiling
// recorded by earlier tests (ember-r8 base x 1.25 and Round 32
// baseline x 1.25 for São Francisco do Porto and Livraria Lello;
// ember-r9 bases x 1.25 for Câmara do Porto and Casa-Museu de
// Camilo; ember-r10 base x 1.25 for Museu dos Biscainhos).
// Draw counts, footprint bounds, registered height and anchor
// are unchanged, and each model must rebuild deterministically.

class Texture { dispose() {} }
const HEADLESS = { ...THREE, DataTexture: Texture, CanvasTexture: Texture };
const paint = new Proxy({}, {
  get: (_, property) => property === 'createLinearGradient'
    ? () => ({ addColorStop() {} })
    : () => {},
});

const bounds = value => [value, value, value];
const BASE = {
  'sao-francisco-porto': {
    anchor: [41.1409882, -8.6157147, 93.08, 25],
    triangles: [11640, 2468, 576], draws: [19, 16, 10],
    ceil: [12840, 2575, 595],
    bounds: [
      [-19.97, 17.36, -3.85, 25, -27.37, 36.51],
      [-19.97, 17.36, -3.85, 25, -27.37, 36.51],
      [-19.97, 16.58, -3.85, 25, -26.4, 36.44],
    ],
  },
  'livraria-lello': {
    anchor: [41.14688709, -8.61479247, 39.05, 15],
    triangles: [1984, 1046, 414], draws: [17, 7, 7],
    ceil: [2210, 1117, 425],
    bounds: bounds([-3.32, 2.85, -1.99, 13.76, -13.39, 12.44]),
  },
  'camara-porto': {
    anchor: [41.1500414, -8.6106754, 9.05, 70],
    triangles: [32336, 14228, 5924], draws: [7, 7, 6],
    ceil: [35305, 14770, 7090],
    bounds: bounds([-31.92, 31.99, -0.9, 70, -28.87, 22.58]),
  },
  'museu-dos-biscainhos': {
    anchor: [41.55117985, -8.42970206, -25, 15],
    triangles: [16096, 12380, 4360], draws: [6, 6, 6],
    ceil: [17330, 13225, 4700],
    bounds: bounds([-29.74, 19.76, -4.66, 15, -17.63, 18.88]),
  },
  'casa-museu-de-camilo-castelo-branco': {
    anchor: [41.39687064, -8.46353742, -15, 10],
    triangles: [3860, 3044, 1280], draws: [5, 5, 5],
    ceil: [4210, 3190, 1390],
    bounds: bounds([-10.81, 10.98, -2.01, 10, -5.42, 5.08]),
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
  test(`ember-s0-r60 ${id}: budget, draws, footprint, height and determinism`, () => {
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

test('ember-s0-r60 cameras: five absolute-altitude poses 30-60 m from their targets', () => {
  const shots = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-norte-s0-r60.json', import.meta.url), 'utf8'));
  assert.deepEqual(shots.map(shot => shot.name),
    Object.keys(BASE).map(id => `${id}-ember-s0-r60`));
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
