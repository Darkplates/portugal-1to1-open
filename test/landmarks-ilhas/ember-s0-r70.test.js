import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { THREE } from './three-fixture.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';

// Ember swarm round 70, slot 0 (ilhas). Detail pass on the five
// lowest-density remaining models defined in this slot's files whose
// recorded caps leave enough near-tier headroom for a visible street
// pass, replaying test/landmarks-ilhas/w346-r25-scan.mjs by triangles
// per footprint m2: Teatro Micaelense 1.03, Reid's Palace 1.41,
// Assembleia Legislativa dos Acores 2.70, Igreja Matriz da Ribeira
// Grande 2.90 and Teatro Angrense 2.93. Lower-density owned models
// were passed over as already at/over their recorded budget
// (Pestana Casino Park 6213 and Savoy Palace 6939 exceed the
// w346-r2 6000-triangle near-tier starter budget), token headroom
// under sixty triangles (Centro das Artes 20, Museu da Baleia 34,
// Casa da Luz 11, Museu de Angra 22, Sao Pedro do Funchal 15,
// Inglesa 18, Sao Bento 43, Capela dos Milagres 22, Vila Baleira 9,
// Capela das Vitorias 30), exact-locked r23/r24 models, natural
// sites, monuments under 10 m2, or builders outside this slot's
// files (Quinta Vigia and Palacio de Sant'Ana in frontages.js, the
// Wave 8 southern church builder). Binding caps enforced here are the
// minima recorded in the existing tests: Ember R5 former-count caps
// for Teatro Micaelense (1447.5 near) and Reid's Palace (6058.75
// near; w346-r2 also keeps the near tier strictly below 6000),
// w346-r27 caps for the Assembleia (5271.25 near), Ribeira Grande
// (5000 near from w289.test.js, which also requires decreasing
// tiers) and Teatro Angrense (2637.5 near). Additions are gated to
// the near tier (Reid's Palace at high detail only), partition
// existing wall bands or openings in place and reuse the existing
// material batches: draws, materials, registered peaks, bounds and
// footprint are unchanged and no new terrain contact is introduced.
const IDS = [
  'teatro-micaelense',
  'reids-palace',
  'assembleia-legislativa-dos-acores',
  'igreja-matriz-da-ribeira-grande',
  'teatro-angrense',
];
const PRESETS = ['low', 'medium', 'high', 'ultra'];
const MODELS = {
  'teatro-micaelense': {
    materials: ['basalt', 'dark', 'tile', 'white'],
    peak: 15,
    bounds: [
      [-21.9, -1.949, -15.273, 21.904, 15, 15.272],
      [-21.9, -1.949, -15.273, 21.904, 15, 15.272],
      [-21.9, -1.949, -15.273, 21.904, 15, 15.272],
    ],
    draws: [4, 4, 4],
    grown: { low: false, medium: false, high: false, ultra: false },
    triangles: {
      low: [1158, 288, 110], medium: [1158, 288, 110],
      high: [1158, 288, 110], ultra: [1158, 288, 110],
    },
    caps: {
      low: [1447.5, 355, 115], medium: [1447.5, 355, 115],
      high: [1447.5, 355, 115], ultra: [1447.5, 355, 115],
    },
  },
  'reids-palace': {
    materials: ['accent', 'dark', 'tile', 'white'],
    peak: 25,
    bounds: [
      [-28.09, -17, -81.27, 25.43, 25, 73.31],
      [-28.09, -17, -81.27, 25.43, 25, 73.31],
      [-28.09, -17, -81.27, 25.43, 25, 73.31],
    ],
    draws: [4, 4, 4],
    grown: { low: false, medium: false, high: false, ultra: false },
    triangles: {
      low: [3587, 1485, 461], medium: [3587, 1485, 461],
      high: [4847, 1485, 461], ultra: [4847, 1485, 461],
    },
    caps: {
      low: [4483.75, 1856.25, 576.25], medium: [4483.75, 1856.25, 576.25],
      high: [6058.75, 1856.25, 576.25], ultra: [6058.75, 1856.25, 576.25],
    },
  },
  'assembleia-legislativa-dos-acores': {
    materials: ['accent', 'basalt', 'dark', 'white'],
    peak: 12.3,
    bounds: [
      [-49.223, -7.717, -21.551, 28.059, 12.3, 23.002],
      [-49.223, -7.717, -21.551, 28.059, 12.3, 23.002],
      [-49.223, -7.717, -21.551, 28.059, 12.3, 23.002],
    ],
    draws: [4, 4, 4],
    grown: { low: true, medium: true, high: true, ultra: true },
    triangles: {
      low: [5185, 1337, 373], medium: [5185, 1337, 373],
      high: [5185, 1337, 373], ultra: [5185, 1337, 373],
    },
    caps: {
      low: [5271.25, 1561.25, 406.25], medium: [5271.25, 1561.25, 406.25],
      high: [5271.25, 1561.25, 406.25], ultra: [5271.25, 1561.25, 406.25],
    },
  },
  'igreja-matriz-da-ribeira-grande': {
    materials: ['basalt', 'dark', 'ruin', 'tile', 'white'],
    peak: 27.09,
    bounds: [
      [-14.053, -5.375, -28.28, 17.594, 27.09, 30.472],
      [-14.053, -5.375, -28.28, 17.594, 27.09, 30.472],
      [-14.025, -5.375, -28.28, 17.594, 27.09, 30.472],
    ],
    draws: [7, 7, 7],
    grown: { low: false, medium: false, high: false, ultra: false },
    triangles: {
      low: [4803, 3603, 2743], medium: [4803, 3603, 2743],
      high: [4803, 3603, 2743], ultra: [4803, 3603, 2743],
    },
    caps: {
      low: [5000, 4398.75, 3388.75], medium: [5000, 4398.75, 3388.75],
      high: [5000, 4398.75, 3388.75], ultra: [5000, 4398.75, 3388.75],
    },
  },
  'teatro-angrense': {
    materials: ['accent', 'basalt', 'dark', 'white'],
    peak: 20.9,
    bounds: [
      [-18.778, -2.653, -22.756, 13.825, 20.9, 19.941],
      [-18.778, -2.653, -22.756, 13.825, 20.9, 19.941],
      [-18.778, -2.653, -22.756, 13.825, 20.9, 19.941],
    ],
    draws: [4, 4, 4],
    grown: { low: true, medium: true, high: true, ultra: true },
    triangles: {
      low: [2568, 748, 292], medium: [2568, 748, 292],
      high: [2568, 748, 292], ultra: [2568, 748, 292],
    },
    caps: {
      low: [2637.5, 922.5, 312.5], medium: [2637.5, 922.5, 312.5],
      high: [2637.5, 922.5, 312.5], ultra: [2637.5, 922.5, 312.5],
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
  test(`Ember S0 R70 ${id}: detail pass stays in budget with footprint and peak preserved`, () => {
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
        if (id === 'reids-palace' && tier === 0)
          assert.ok(now.triangles < 6000, `${quality} tier 0: ${now.triangles} >= w346-r2 budget`);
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

test('Ember S0 R70 cameras stand 30 to 60 metres from each front target', () => {
  const cameras = validateCameras(
    JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-ilhas-s0-r70.json', import.meta.url), 'utf8')),
    { complete: true });
  assert.deepEqual(cameras.map(c => c.name), IDS);
  for (const camera of cameras) {
    const entry = LANDMARKS.find(e => e.id === camera.name);
    assert.equal(camera.time, 15);
    assert.equal(camera.date, '2026-06-21');
    const [ae, an] = project(entry.zone, entry.lon, entry.lat);
    const [ce, cn] = project(entry.zone, camera.lon, camera.lat);
    const [te, tn] = project(entry.zone, camera.target.lon, camera.target.lat);
    const anchorDist = Math.hypot(ce - ae, cn - an);
    const targetDist = Math.hypot(te - ce, tn - cn, camera.target.h - camera.h);
    assert.ok(anchorDist >= 30, `${camera.name}: anchor distance ${anchorDist}`);
    assert.ok(targetDist >= 30 && targetDist <= 60, `${camera.name}: target distance ${targetDist}`);
  }
});
