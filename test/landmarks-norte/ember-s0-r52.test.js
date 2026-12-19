import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/norte/index.js';
import { adapter as THREE, bounds3, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { digest } from './w343-checks.mjs';

// Ember swarm round 52, slot 0 (Norte). Bases were recorded at High
// before this round's edits: triangles and draws per tier
// (near/middle/far), plan/vertical bounds per tier
// [minX,maxX,bottom,top,minY,maxY], and the registry anchor. Each
// model may grow by at most 25% of triangles per tier and must also
// stay inside the binding ceiling recorded by earlier tests
// (Round 30 baselines x 1.25 for the two markets and Sé de Braga via
// Round 32, ember-r5 bases x 1.25 for São Francisco de Guimarães,
// and the w286 20 000-triangle near-tier envelope for Arouca).
// Draw counts, footprint bounds, registered height and
// anchor are unchanged, and each model must rebuild deterministically.

class Texture { dispose() {} }
const HEADLESS = { ...THREE, DataTexture: Texture, CanvasTexture: Texture };
const paint = new Proxy({}, {
  get: (_, property) => property === 'createLinearGradient'
    ? () => ({ addColorStop() {} })
    : () => {},
});

const bounds = value => [value, value, value];
const BASE = {
  'mercado-do-bom-sucesso': {
    anchor: [41.1558215, -8.6291091, -167.19, 16],
    triangles: [14644, 7356, 2624], draws: [6, 6, 6],
    ceil: [15875, 7745, 3185],
    bounds: bounds([-56.937, 41.104, -0.3, 16.13, -63.957, 62.235]),
  },
  'mercado-do-bolhao': {
    anchor: [41.149345, -8.6071355, 21.23, 18],
    triangles: [15606, 9903, 3857], draws: [11, 11, 9],
    ceil: [17497, 10477, 4187],
    bounds: bounds([-27.755, 28.166, -0.75, 18, -72.377, 71.723]),
  },
  'mosteiro-de-arouca': {
    anchor: [40.92798123, -8.24652925, 0.085, 26.65],
    triangles: [19824, 11564, 6025], draws: [8, 8, 8],
    ceil: [20000, 13735, 7156],
    bounds: bounds([-71.621, 69.96, -3.783, 26.65, -45.542, 48.505]),
  },
  'convento-de-sao-francisco-guimaraes': {
    anchor: [41.4407997, -8.2922073, 61.83, 27],
    triangles: [14350, 7514, 4110], draws: [6, 6, 6],
    ceil: [16692, 8147, 5032],
    bounds: bounds([-15.69, 46.33, -0.32, 27, -45.23, 81.98]),
  },
  'se-de-braga': {
    anchor: [41.5499942, -8.4270025, 77.77, 31],
    triangles: [10826, 4930, 1261], draws: [21, 17, 15],
    ceil: [12737, 5502, 1336],
    bounds: bounds([-30.71, 25.95, -2.35, 31, -34.496, 36.014]),
  },
};
// Per-tier plan bounds differ from the single recorded bounds only
// where the far tier drops the frontage layer; record them exactly.
BASE['mercado-do-bom-sucesso'].bounds[2] = [-56.17, 40.28, -0.3, 16.13, -63.19, 61.686];
BASE['mercado-do-bolhao'].bounds[2] = [-27.26, 27.67, -0.75, 18, -71.88, 71.21];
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
  test(`ember-s0-r52 ${id}: budget, draws, footprint, height and determinism`, () => {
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

test('ember-s0-r52 cameras: five absolute-altitude poses 30-60 m from their targets', () => {
  const shots = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-norte-s0-r52.json', import.meta.url), 'utf8'));
  assert.deepEqual(shots.map(shot => shot.name),
    Object.keys(BASE).map(id => `${id}-ember-s0-r52`));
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
