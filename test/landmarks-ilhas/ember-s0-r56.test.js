import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { THREE } from './three-fixture.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';

// Ember swarm round 56, slot 0 (ilhas). The five lowest-density built
// models in this slot's files with substantial headroom under every
// recorded cap (replay of test/landmarks-ilhas/w346-r25-scan.mjs by
// triangles per footprint m2, near tier: Angustias 7.04, Sao Pedro do
// Funchal 8.19, Pacos da Ribeira Grande 11.30, Vitorias 11.61, Monte
// Palace 15.68; lower entries are natural sites, exact-locked
// w346-r23/r24 models, models already within a few percent of a
// recorded cap (Hospicio 5.33 tri/m2 keeps 8.0% under its w346-r28
// cap, Pacos da Praia 7.34 keeps 8.9% under its round 54 cap), the
// Gorreana tea fields (5.47, envelope area is the planted fields, not
// the factory front dressed in round 1), Peter Cafe Sport (6.87,
// exact probe vertices pinned in w346-r2), the Ermida da Mae de Deus
// (6.36, exact-locked by the w346-r23 digest baseline), the shared
// festival-house imperios (ring includes the yard ranges, per-id
// probes in w346-r2), the Igreja do Monte (10.20, w221 tier builder
// with IoU/front-sill/clock/stair assertions in churches.test.js),
// the Fajã settlements (shared house builders), the cableway
// (transport), and the models polished in rounds 52-55, which now sit
// within a few percent of their caps). Binding caps enforced here are
// the minima of (a) 125% of the pre-edit counts measured with the CPU
// fixture at every preset and tier before any edit (embedded below)
// and (b) the recorded caps: w346-r28 for the Angustias (6753.75 near,
// with the w346-r2 starter budget of 6000 tighter still) and the Pacos
// da Ribeira Grande (3838.75 near), Ember r1 for the Vitorias
// (3448.75 near) and the Monte Palace (7256.25 near). Sao Pedro do
// Funchal has no recorded former-count cap, so its cap is the 125%
// allowance itself. Additions are gated to the near tier and
// partition existing wall bands on the surveyed planes or segment
// existing proud courses in place, reusing the existing material
// batches: draws, materials, registered peaks and local bounds are
// unchanged and no new terrain contact is introduced.
const IDS = [
  'igreja-das-angustias-horta',
  'igreja-de-sao-pedro-funchal',
  'pacos-do-concelho-da-ribeira-grande',
  'capela-de-nossa-senhora-das-vitorias',
  'monte-palace',
];
const PRESETS = ['low', 'medium', 'high', 'ultra'];
// bounds shared by every preset, per tier: [minX,minY,minZ,maxX,maxY,maxZ]
// triangles/draws/caps per preset: [preset] -> [tier0, tier1, tier2]
const MODELS = {
  'igreja-das-angustias-horta': {
    materials: ['basalt', 'dark', 'tile', 'white'],
    peak: 10.9,
    bounds: [
      [-12.787, -2.381, -23.711, 11.854, 10.9, 19.734],
      [-12.787, -2.381, -23.711, 11.854, 10.9, 19.734],
      [-12.787, -2.381, -23.711, 11.854, 10.9, 19.734],
    ],
    draws: [4, 4, 4],
    triangles: {
      low: [5483, 2531, 567], medium: [5483, 2531, 567],
      high: [5483, 2531, 567], ultra: [5483, 2531, 567],
    },
    caps: {
      low: [6000, 3073.75, 623.75], medium: [6000, 3073.75, 623.75],
      high: [6000, 3073.75, 623.75], ultra: [6000, 3073.75, 623.75],
    },
  },
  'igreja-de-sao-pedro-funchal': {
    materials: ['basalt', 'dark', 'tile', 'white'],
    peak: 23,
    bounds: [
      [-18.36, -1.89, -11.67, 14.76, 23, 8.19],
      [-18.36, -1.89, -11.67, 14.76, 23, 8.19],
      [-18.36, -1.89, -11.67, 14.76, 23, 8.19],
    ],
    draws: [4, 4, 4],
    triangles: {
      low: [2053, 493, 301], medium: [2053, 493, 301],
      high: [3681, 493, 301], ultra: [3681, 493, 301],
    },
    caps: {
      low: [2566.25, 616.25, 376.25], medium: [2566.25, 616.25, 376.25],
      high: [4601.25, 616.25, 376.25], ultra: [4601.25, 616.25, 376.25],
    },
  },
  'pacos-do-concelho-da-ribeira-grande': {
    materials: ['basalt', 'dark', 'tile', 'white'],
    peak: 17.8,
    bounds: [
      [-8.764, -3.65, -7.396, 11.6202, 17.8, 8.425],
      [-8.764, -3.65, -7.396, 11.6202, 17.8, 8.425],
      [-8.764, -3.65, -7.396, 11.52, 17.8, 8.425],
    ],
    draws: [6, 6, 6],
    triangles: {
      low: [3111, 2255, 1819], medium: [3111, 2255, 1819],
      high: [3111, 2255, 1819], ultra: [3111, 2255, 1819],
    },
    caps: {
      low: [3838.75, 2768.75, 2223.75], medium: [3838.75, 2768.75, 2223.75],
      high: [3838.75, 2768.75, 2223.75], ultra: [3838.75, 2768.75, 2223.75],
    },
  },
  'capela-de-nossa-senhora-das-vitorias': {
    materials: ['basalt', 'dark', 'iron', 'white'],
    peak: 24,
    bounds: [
      [-7.021, -4.78, -9.125, 6.936, 24, 12.189],
      [-7.021, -4.78, -9.125, 6.936, 24, 12.189],
      [-6.906, -4.78, -9.01, 6.821, 24, 12.189],
    ],
    draws: [7, 7, 7],
    triangles: {
      low: [2759, 2027, 1087], medium: [2759, 2027, 1087],
      high: [2759, 2027, 1087], ultra: [2759, 2027, 1087],
    },
    caps: {
      low: [3448.75, 2533.75, 1358.75], medium: [3448.75, 2533.75, 1358.75],
      high: [3448.75, 2533.75, 1358.75], ultra: [3448.75, 2533.75, 1358.75],
    },
  },
  'monte-palace': {
    materials: ['azulejo', 'basalt', 'dark', 'red', 'tile', 'water', 'white'],
    peak: [46.2049, 46.2049, 46.22],
    bounds: [
      [-12.557, -4.203, -114.5928, 151.7365, 46.2049, 8.61],
      [-12.557, -4.203, -114.5928, 151.7364, 46.2049, 8.61],
      [-12.557, -4.203, -114.5925, 151.7361, 46.22, 8.61],
    ],
    draws: [15, 15, 13],
    triangles: {
      low: [5805, 3369, 1689], medium: [5805, 3369, 1689],
      high: [5805, 3369, 1689], ultra: [5805, 3369, 1689],
    },
    caps: {
      low: [7256.25, 4211.25, 2111.25], medium: [7256.25, 4211.25, 2111.25],
      high: [7256.25, 4211.25, 2111.25], ultra: [7256.25, 4211.25, 2111.25],
    },
  },
};

function measureBounds(id, quality, tier) {
  const built = createLandmark(id, { THREE, settings: { quality } }, tier);
  try {
    let triangles = 0, draws = 0;
    const slots = new Set();
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    const visit = (object, stack) => {
      object.updateMatrix?.();
      const m = object.matrix?.elements;
      const next = m ? [m, ...stack] : stack;
      if (object.isMesh) {
        const { geometry, material } = object;
        if (material.visible !== false) {
          const count = geometry.index?.count ?? geometry.attributes.position.count;
          triangles += count / 3 * (object.isInstancedMesh ? object.count : 1);
          draws += Array.isArray(material) ? geometry.groups.length : 1;
          slots.add(String(material.name).split('.').at(-1));
          const pos = geometry.attributes.position;
          const instances = object.isInstancedMesh ? object.count : 1;
          for (let inst = 0; inst < instances; inst++) {
            const mats = object.isInstancedMesh
              ? [object.instanceMatrix.array.subarray(inst * 16, inst * 16 + 16), ...next] : next;
            for (let i = 0; i < pos.array.length; i += 3) {
              let [x, y, z] = [pos.array[i], pos.array[i + 1], pos.array[i + 2]];
              for (const mm of mats) [x, y, z] = [
                mm[0] * x + mm[4] * y + mm[8] * z + mm[12],
                mm[1] * x + mm[5] * y + mm[9] * z + mm[13],
                mm[2] * x + mm[6] * y + mm[10] * z + mm[14],
              ];
              min[0] = Math.min(min[0], x); max[0] = Math.max(max[0], x);
              min[1] = Math.min(min[1], y); max[1] = Math.max(max[1], y);
              min[2] = Math.min(min[2], z); max[2] = Math.max(max[2], z);
            }
          }
        } else return;
      }
      for (const child of object.children) visit(child, next);
    };
    visit(built, []);
    return { triangles, draws, materials: [...slots].sort(), min, max, peak: max[1] };
  } finally { disposeLandmark(built); }
}

for (const id of IDS) {
  test(`Ember S0 R56 ${id}: detail pass stays in budget with footprint and peak preserved`, () => {
    const model = MODELS[id];
    for (const quality of PRESETS) {
      for (let tier = 0; tier < 3; tier++) {
        const tri = model.triangles[quality][tier];
        const cap = model.caps[quality][tier];
        const peak = Array.isArray(model.peak) ? model.peak[tier] : model.peak;
        const [bMinX, bMinY, bMinZ, bMaxX, bMaxY, bMaxZ] = model.bounds[tier];
        const now = measureBounds(id, quality, tier);
        assert.ok(now.triangles <= tri * 1.25,
          `${quality} tier ${tier}: ${now.triangles} > 125% of ${tri}`);
        assert.ok(now.triangles <= cap,
          `${quality} tier ${tier}: ${now.triangles} > recorded cap ${cap}`);
        if (tier === 0)
          assert.ok(now.triangles >= tri, `${quality} tier ${tier}: detail pass added nothing`);
        assert.equal(now.draws, model.draws[tier], `${quality} tier ${tier}: draw calls changed`);
        assert.deepEqual(now.materials, model.materials, `${quality} tier ${tier}: materials changed`);
        assert.ok(Math.abs(now.peak - peak) < 0.011,
          `${quality} tier ${tier}: peak ${now.peak} vs ${peak}`);
        const growX = Math.max(bMinX - now.min[0], now.max[0] - bMaxX, 0);
        const growZ = Math.max(bMinZ - now.min[2], now.max[2] - bMaxZ, 0);
        assert.ok(growX <= 0.01 && growZ <= 0.01,
          `${quality} tier ${tier}: footprint grew ${growX.toFixed(3)} x ${growZ.toFixed(3)} m`);
        const again = measureBounds(id, quality, tier);
        assert.deepEqual(
          [again.triangles, again.draws, again.min, again.max],
          [now.triangles, now.draws, now.min, now.max],
          `${quality} tier ${tier}: rebuild is not deterministic`);
      }
    }
  });
}

test('Ember S0 R56 cameras stand 30 to 60 metres from each front target', () => {
  const cameras = validateCameras(
    JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-ilhas-s0-r56.json', import.meta.url), 'utf8')),
    { complete: true });
  assert.deepEqual(cameras.map(c => c.name), IDS);
  for (const camera of cameras) {
    const entry = LANDMARKS.find(e => e.id === camera.name);
    assert.equal(camera.time, 15);
    assert.equal(camera.date, '2026-06-21');
    assert.ok(camera.h > entry.groundM, `${camera.name}: camera height is absolute`);
    const [ae, an] = project(entry.zone, entry.lon, entry.lat);
    const [ce, cn] = project(entry.zone, camera.lon, camera.lat);
    const [te, tn] = project(entry.zone, camera.target.lon, camera.target.lat);
    const anchorDist = Math.hypot(ce - ae, cn - an);
    const targetDist = Math.hypot(te - ce, tn - cn, camera.target.h - camera.h);
    assert.ok(anchorDist >= 30, `${camera.name}: anchor distance ${anchorDist}`);
    assert.ok(targetDist >= 30 && targetDist <= 60, `${camera.name}: target distance ${targetDist}`);
  }
});
