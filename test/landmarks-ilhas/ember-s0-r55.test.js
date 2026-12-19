import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { THREE } from './three-fixture.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';

// Ember swarm round 55, slot 0 (ilhas). The five lowest-density built
// models in this slot's files with substantial headroom under every
// recorded cap (replay of test/landmarks-ilhas/w346-r25-scan.mjs by
// triangles per footprint m2, near tier: Misericordia de Angra 4.05,
// Museu dos Baleeiros 4.14, Farol da Ribeirinha 5.74, Casa Colombo
// 6.30, Capela de Santa Catarina 7.59; lower entries are natural
// sites, exact-locked w346-r23/r24 models, radius-proxy imperios, or
// models already within a few percent of a recorded cap, and the
// Hospicio (5.33, 8% left under its w346-r28 cap after round 54) and
// the Gorreana tea fields (5.47, headroom is hedge tessellation, not
// facade) were passed over for the reasons recorded in the notes).
// Binding caps enforced here are the minima of (a) 125% of the
// pre-edit counts measured with the CPU fixture at every preset and
// tier before any edit (embedded below; the Misericordia near tier
// differs at low) and (b) the recorded caps: w346-r28 for Santa
// Catarina (1207.5/667.5/382.5). The other four have no recorded
// former-count cap tighter than (a) (Misericordia: w266's 3500 and
// w346-r17's 6000 budgets; Ribeirinha: w346-r16's 6000 decreasing
// budget), so their cap is the 125% allowance itself. Additions are
// gated to the near tier and partition existing wall bands on the
// surveyed planes or segment existing proud courses in place,
// reusing the existing material batches: draws, materials and
// registered peaks are unchanged and no new terrain contact is
// introduced.
const IDS = [
  'misericordia-de-angra',
  'museu-dos-baleeiros',
  'farol-da-ribeirinha',
  'casa-colombo',
  'capela-de-santa-catarina-funchal',
];
const PRESETS = ['low', 'medium', 'high', 'ultra'];
// bounds shared by every preset, per tier: [minX,minY,minZ,maxX,maxY,maxZ]
// triangles/draws/caps per preset: [preset] -> [tier0, tier1, tier2]
const MODELS = {
  'misericordia-de-angra': {
    materials: ['basalt', 'dark', 'tile', 'trim', 'white'],
    peak: 25,
    bounds: [
      [-13.57, -1.2, -15.2, 13.57, 25, 15.2],
      [-13.57, -1.2, -15.2, 13.57, 25, 15.2],
      [-13.57, -1.2, -15.2, 13.57, 25, 15.2],
    ],
    draws: [8, 5, 5],
    triangles: {
      low: [1620, 480, 358], medium: [1892, 614, 358],
      high: [1892, 614, 358], ultra: [1892, 614, 358],
    },
    caps: {
      low: [2025, 600, 447.5], medium: [2365, 767.5, 447.5],
      high: [2365, 767.5, 447.5], ultra: [2365, 767.5, 447.5],
    },
  },
  'museu-dos-baleeiros': {
    materials: ['dark', 'tile', 'trim', 'white'],
    peak: 8.6,
    bounds: [
      [-13.65, -1.23, -12.57, 34.86, 8.6, 16.61],
      [-13.65, -1.23, -12.57, 34.86, 8.6, 16.61],
      [-13.65, -1.23, -12.57, 34.86, 8.6, 16.61],
    ],
    draws: [4, 4, 4],
    triangles: {
      low: [1445, 421, 179], medium: [1445, 421, 179],
      high: [1445, 421, 179], ultra: [1445, 421, 179],
    },
    caps: {
      low: [1806.25, 526.25, 223.75], medium: [1806.25, 526.25, 223.75],
      high: [1806.25, 526.25, 223.75], ultra: [1806.25, 526.25, 223.75],
    },
  },
  'farol-da-ribeirinha': {
    materials: ['dark', 'red', 'ruin', 'white'],
    peak: 8.7345,
    bounds: [
      [-13.58, -2.14, -20.45, 13.67, 8.7345, 14.72],
      [-13.58, -2.14, -20.45, 13.67, 8.7345, 14.72],
      [-13.58, -2.14, -20.3978, 13.67, 8.7345, 14.72],
    ],
    draws: [4, 4, 4],
    triangles: {
      low: [2512, 910, 410], medium: [2512, 910, 410],
      high: [2512, 910, 410], ultra: [2512, 910, 410],
    },
    caps: {
      low: [3140, 1137.5, 512.5], medium: [3140, 1137.5, 512.5],
      high: [3140, 1137.5, 512.5], ultra: [3140, 1137.5, 512.5],
    },
  },
  'casa-colombo': {
    materials: ['dark', 'tile', 'trim', 'white'],
    peak: 7.3,
    bounds: [
      [-7.93, -1.3, -8.32, 7.61, 7.3, 6.98],
      [-7.93, -1.3, -8.32, 7.61, 7.3, 6.98],
      [-7.93, -1.3, -8.32, 7.61, 7.3, 6.98],
    ],
    draws: [4, 4, 4],
    triangles: {
      low: [841, 601, 161], medium: [841, 601, 161],
      high: [841, 601, 161], ultra: [841, 601, 161],
    },
    caps: {
      low: [1051.25, 751.25, 201.25], medium: [1051.25, 751.25, 201.25],
      high: [1051.25, 751.25, 201.25], ultra: [1051.25, 751.25, 201.25],
    },
  },
  'capela-de-santa-catarina-funchal': {
    materials: ['basalt', 'dark', 'tile', 'white'],
    peak: 5.59,
    bounds: [
      [-4.295, -2.5754, -10.004, 5.356, 5.59, 8.546],
      [-4.295, -2.5754, -10.004, 5.356, 5.59, 8.546],
      [-4.295, -2.5754, -10.004, 5.356, 5.59, 8.546],
    ],
    draws: [4, 4, 4],
    triangles: {
      low: [1014, 566, 330], medium: [1014, 566, 330],
      high: [1014, 566, 330], ultra: [1014, 566, 330],
    },
    caps: {
      low: [1207.5, 667.5, 382.5], medium: [1207.5, 667.5, 382.5],
      high: [1207.5, 667.5, 382.5], ultra: [1207.5, 667.5, 382.5],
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
  test(`Ember S0 R55 ${id}: detail pass stays in budget with footprint and peak preserved`, () => {
    const model = MODELS[id];
    for (const quality of PRESETS) {
      for (let tier = 0; tier < 3; tier++) {
        const tri = model.triangles[quality][tier];
        const cap = model.caps[quality][tier];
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
        assert.ok(Math.abs(now.peak - model.peak) < 0.011,
          `${quality} tier ${tier}: peak ${now.peak} vs ${model.peak}`);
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

test('Ember S0 R55 cameras stand 30 to 60 metres from each front target', () => {
  const cameras = validateCameras(
    JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-ilhas-s0-r55.json', import.meta.url), 'utf8')),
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
