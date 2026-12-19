import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { THREE } from './three-fixture.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';

// Ember swarm round 61, slot 0 (ilhas). Detail pass on the five
// lowest-density remaining models in this slot's files whose recorded
// caps still leave at least six percent near-tier headroom, replaying
// test/landmarks-ilhas/w346-r25-scan.mjs by triangles per footprint
// m2, near tier: Museu CR7 0.74, Santissimo Salvador (Horta) 1.57,
// Colegio do Funchal 2.33, Terra Nostra Garden Hotel 2.36, Monte
// Palace 17.95 (the next eligible model, Farol do Ilheu de Cima at
// 69.32 tri/m2, is left for a later round). Every lower-density entry
// is a natural site, an exact-locked w346-r23/r24 model, a shared
// festival-house imperio or Faja settlement, a w221-tier church, the
// cableway, the planted Gorreana fields, the terrain-seated Arieiro
// summit assembly, Peter Cafe Sport (exact probe vertices in
// w346-r2), a monument under 10 m2, or a model already within six
// percent of its binding recorded cap (including token headroom
// under roughly 100 triangles on the Centro das Artes Casa das
// Mudas, Camara de Angra and Casa de Abrigo do Pico Ruivo). Binding
// caps enforced here are the minima recorded in the existing tests:
// for CR7 the Ember R5 former-count budgets (1681.25 low / 2486.25
// medium and above near) against the w346-r25 budgets (2130 medium
// near, 1102.5 middle, 600 far), the Ember S0 R52 former-count
// budgets for Santissimo Salvador (1877.5 low/medium and 2287.5
// high/ultra near), the Ember R7 former-count budgets for the
// Colegio (1752.5 near) and Terra Nostra (5952.5 near from w346-r26,
// also under the 6000 starter budget in w346-r2), and the Ember R1 /
// S0 R56 caps for Monte Palace (7256.25 near). Additions are gated
// to the near tier (CR7 window pitch at high detail and above;
// Santissimo Salvador at high detail and above, as in R52) and
// partition existing wall bands, sign strips or proud courses on
// the surveyed planes, reusing the existing material batches:
// draws, materials, registered peaks and local bounds are unchanged
// and no new terrain contact is introduced.
const IDS = [
  'museu-cr7',
  'igreja-do-santissimo-salvador-horta',
  'igreja-do-colegio-do-funchal',
  'terra-nostra-garden-hotel',
  'monte-palace',
];
const PRESETS = ['low', 'medium', 'high', 'ultra'];
// bounds shared by every preset, per tier: [minX,minY,minZ,maxX,maxY,maxZ]
// triangles/caps per preset: [preset] -> [tier0, tier1, tier2]
// grown[preset]: the near tier gained triangles in that preset.
const MODELS = {
  'museu-cr7': {
    materials: ['basalt', 'dark', 'red', 'white'],
    peak: 14,
    bounds: [
      [-20.12, -6.003, -65.33, 19.32, 14, 64.79],
      [-20.12, -6.003, -65.33, 19.32, 14, 64.79],
      [-20.12, -6.003, -65.33, 19.32, 14, 64.79],
    ],
    draws: [4, 4, 4],
    grown: { low: false, medium: false, high: false, ultra: false },
    triangles: {
      low: [1345, 867, 557], medium: [1989, 1087, 557],
      high: [1989, 1087, 557], ultra: [1989, 1087, 557],
    },
    caps: {
      low: [1681.25, 1102.5, 600], medium: [2130, 1102.5, 600],
      high: [2486.25, 1102.5, 600], ultra: [2486.25, 1102.5, 600],
    },
  },
  'igreja-do-santissimo-salvador-horta': {
    materials: ['basalt', 'dark', 'tile', 'white'],
    peak: 25,
    bounds: [
      [-21.56, -1.2, -26.7, 21.6, 25, 26.95],
      [-21.56, -1.2, -26.7, 21.6, 25, 26.95],
      [-21.56, -1.2, -26.7, 21.6, 25, 26.95],
    ],
    draws: [4, 4, 4],
    grown: { low: false, medium: false, high: false, ultra: false },
    triangles: {
      low: [1502, 824, 224], medium: [1502, 824, 224],
      high: [1830, 864, 224], ultra: [1830, 864, 224],
    },
    caps: {
      low: [1877.5, 1030, 280], medium: [1877.5, 1030, 280],
      high: [2287.5, 1080, 280], ultra: [2287.5, 1080, 280],
    },
  },
  'igreja-do-colegio-do-funchal': {
    materials: ['dark', 'tile', 'trim', 'white'],
    peak: 23,
    bounds: [
      [-13.52, -1.2, -17.6, 13.52, 23, 17.59],
      [-13.52, -1.2, -17.6, 13.52, 23, 17.59],
      [-13.52, -1.2, -17.6, 13.52, 23, 17.59],
    ],
    draws: [4, 4, 4],
    grown: { low: false, medium: false, high: false, ultra: false },
    triangles: {
      low: [1402, 690, 180], medium: [1402, 690, 180],
      high: [1402, 690, 180], ultra: [1402, 690, 180],
    },
    caps: {
      low: [1752.5, 862.5, 225], medium: [1752.5, 862.5, 225],
      high: [1752.5, 862.5, 225], ultra: [1752.5, 862.5, 225],
    },
  },
  'terra-nostra-garden-hotel': {
    materials: ['accent', 'basalt', 'dark', 'white'],
    peak: 9.03,
    bounds: [
      [-58.369, -2.107, -29.943, 48.714, 9.03, 44.932],
      [-58.369, -2.107, -29.943, 48.714, 9.03, 44.932],
      [-58.369, -2.107, -29.943, 48.714, 9.03, 44.932],
    ],
    draws: [4, 4, 4],
    grown: { low: true, medium: true, high: true, ultra: true },
    triangles: {
      low: [5580, 1544, 686], medium: [5580, 1544, 686],
      high: [5580, 1544, 686], ultra: [5580, 1544, 686],
    },
    caps: {
      low: [5952.5, 1842.5, 837.5], medium: [5952.5, 1842.5, 837.5],
      high: [5952.5, 1842.5, 837.5], ultra: [5952.5, 1842.5, 837.5],
    },
  },
  'monte-palace': {
    materials: ['azulejo', 'basalt', 'dark', 'red', 'tile', 'water', 'white'],
    peak: [46.205, 46.205, 46.22],
    bounds: [
      [-12.557, -4.203, -114.593, 151.736, 46.205, 8.61],
      [-12.557, -4.203, -114.593, 151.736, 46.205, 8.61],
      [-12.557, -4.203, -114.593, 151.736, 46.22, 8.61],
    ],
    draws: [15, 15, 13],
    grown: { low: false, medium: false, high: false, ultra: false },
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
  test(`Ember S0 R61 ${id}: detail pass stays in budget with footprint and peak preserved`, () => {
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
        if (tier === 0 && model.grown[quality])
          assert.ok(now.triangles > tri, `${quality} tier ${tier}: detail pass added nothing`);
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

test('Ember S0 R61 cameras stand 30 to 60 metres from each front target', () => {
  const cameras = validateCameras(
    JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-ilhas-s0-r61.json', import.meta.url), 'utf8')),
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
