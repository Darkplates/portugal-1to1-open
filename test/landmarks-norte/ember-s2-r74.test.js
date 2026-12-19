import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/norte/index.js';
import { adapter as THREE, bounds3, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { digest } from './w343-checks.mjs';

// Ember swarm round 74, slot 2 (Norte). Bases were recorded at High
// before this round's edits: triangles and draws per tier
// (near/middle/far), plan/vertical bounds [minX,maxX,bottom,top,minZ,maxZ],
// and the registry anchor. Each model may grow by at most 25% of
// triangles per tier against its recorded base and must also stay inside
// the binding ceilings recorded by earlier tests: ember-s0-r73 for Bom
// Jesus de Matosinhos, ember-r9 base x 1.25 for Igreja de Sao Nicolau,
// ember-s0-r60 and ember-r9 base x 1.25 for Camara do Porto, ember-s0-r60
// and ember-r10 base x 1.25 for Museu dos Biscainhos, and ember-s1-r70
// and ember-r10 base x 1.25 for Torre Lidador. Draw counts, footprint
// bounds, registered height and anchor are unchanged, each model stays
// inside the region 60 000-triangle tier aggregate, and each rebuilds
// deterministically.

class Texture { dispose() {} }
const HEADLESS = { ...THREE, DataTexture: Texture, CanvasTexture: Texture };
const paint = new Proxy({}, {
  get: (_, property) => property === 'createLinearGradient'
    ? () => ({ addColorStop() {} })
    : () => {},
});

const bounds = value => [value, value, value];
const BASE = {
  'bom-jesus-de-matosinhos': {
    anchor: [41.1867474, -8.683944, -9.74, 29],
    triangles: [12766, 7338, 3146], draws: [7, 7, 7],
    ceil: [12972, 7357, 3152],
    bounds: bounds([-30.41, 30.44, -0.55, 29, -17.03, 16.63]),
  },
  'igreja-de-sao-nicolau-porto': {
    anchor: [41.140595, -8.6152464, 158.66, 18],
    triangles: [5284, 3372, 1520], draws: [6, 6, 6],
    ceil: [5375, 3465, 1795],
    bounds: bounds([-7.59, 7.23, -0.55, 18, -29.84, 7.86]),
  },
  'camara-porto': {
    anchor: [41.1500414, -8.6106754, 9.05, 70],
    triangles: [34892, 14372, 5924], draws: [7, 7, 6],
    ceil: [35305, 14770, 7090],
    bounds: bounds([-31.92, 31.99, -0.9, 70, -28.87, 22.58]),
  },
  'museu-dos-biscainhos': {
    anchor: [41.55117985, -8.42970206, -25, 15],
    triangles: [17236, 12992, 4660], draws: [6, 6, 6],
    ceil: [17330, 13225, 4700],
    bounds: bounds([-29.741, 19.765, -4.657, 15, -17.631, 18.88]),
  },
  'torre-lidador': {
    anchor: [41.23340603, -8.62202912, 0, 92],
    triangles: [20112, 12252, 7560], draws: [7, 7, 7],
    ceil: [20550, 12255, 7710],
    bounds: bounds([-9.978, 9.852, -2.426, 92, -19.857, 20.113]),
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
  test(`ember-s2-r74 ${id}: budget, draws, footprint, height and determinism`, () => {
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
        assert.ok(triangles >= base.triangles[tier], `${id} tier ${tier}: detail lost (${triangles} vs ${base.triangles[tier]})`);
        if (tier === 0) assert.ok(triangles > base.triangles[tier],
          `${id}: near tier gained no detail (${triangles} vs ${base.triangles[tier]})`);
        assert.ok(triangles < previous, `${id} tier ${tier}: tiers not decreasing`);
        previous = triangles;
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

test('ember-s2-r74 cameras: five absolute-altitude poses 30-60 m from their targets', () => {
  const shots = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-norte-s2-r74.json', import.meta.url), 'utf8'));
  validateCameras(shots, { complete: true });
  assert.deepEqual(shots.map(shot => shot.name),
    Object.keys(BASE).map(id => `${id}-ember-s2-r74`));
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
