import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { THREE } from './three-fixture.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';

// Ember swarm round 53, slot 0 (ilhas). The five lowest-density built
// models in this slot's files with headroom for a substantial pass under
// every recorded cap (replay of test/landmarks-ilhas/w346-r25-scan.mjs by
// triangles per footprint m2: São José de Ponta Delgada 0.89, Casa da Luz
// 1.24, Paços de Velas 3.15, Misericórdia da Ribeira Grande 3.19, Colégio
// dos Jesuítas 4.00; lower entries are natural sites, exact-locked
// r23/r24 models, models already within a few percent of their caps, or
// the Matriz da Ribeira Grande, whose binding w289 tier budget of 5000
// leaves only 197 triangles of headroom). Binding caps enforced here are
// the minima of (a) 125% of the pre-edit counts measured with the CPU
// fixture at every preset and tier before any edit (embedded below as
// tiers; all four presets build identical counts for these five) and
// (b) the recorded former-count caps: w346-r25 for São José, Ember r6 for
// Casa da Luz, w346-r27 for the Misericórdia, w346-r28 for Paços de Velas
// and the Colégio (caps, per tier). Additions are gated to the near tier
// and partition existing wall bands on the surveyed plane or segment
// existing proud courses in place, reusing the existing material
// batches: draws, materials, registered peaks and local bounds are
// unchanged and no new terrain contact is introduced.
const IDS = [
  'igreja-de-sao-jose-ponta-delgada',
  'museu-da-electricidade-casa-da-luz',
  'pacos-do-concelho-de-velas',
  'igreja-da-misericordia-da-ribeira-grande',
  'igreja-do-colegio-dos-jesuitas-ponta-delgada',
];
const PRESETS = ['low', 'medium', 'high', 'ultra'];
// tiers: [triangles, draws, peak, minX, minY, minZ, maxX, maxY, maxZ] x3
const MODELS = {
  'igreja-de-sao-jose-ponta-delgada': {
    materials: ['basalt', 'dark', 'tile', 'white'],
    caps: [1935, 867.5, 217.5],
    tiers: [
      [1584, 4, 22, -17.36, -1.2414, -34.62, 27.47, 22, 27.41],
      [696, 4, 22, -17.36, -1.2414, -34.62, 27.47, 22, 27.41],
      [210, 4, 22, -17.36, -1.2414, -34.62, 27.47, 22, 27.41],
    ],
  },
  'museu-da-electricidade-casa-da-luz': {
    materials: ['basalt', 'dark', 'tile', 'white'],
    caps: [1717.5, 1310, 315],
    tiers: [
      [1508, 4, 9.35, -19.376, -1.941, -16.624, 18.643, 9.35, 17.451],
      [1048, 4, 9.35, -19.376, -1.941, -16.624, 18.643, 9.35, 17.451],
      [252, 4, 9.35, -19.376, -1.941, -16.624, 18.643, 9.35, 17.451],
    ],
  },
  'pacos-do-concelho-de-velas': {
    materials: ['basalt', 'dark', 'tile', 'white'],
    caps: [3887.5, 1627.5, 472.5],
    tiers: [
      [2540, 4, 11.85, -19.23, -2.7396, -11.609, 22.83, 11.85, 12.36],
      [1020, 4, 11.85, -19.23, -2.7396, -11.609, 22.83, 11.85, 12.36],
      [400, 4, 11.85, -19.23, -2.7396, -11.609, 22.83, 11.85, 12.36],
    ],
  },
  'igreja-da-misericordia-da-ribeira-grande': {
    materials: ['basalt', 'dark', 'tile', 'white'],
    caps: [1562.5, 1331.25, 761.25],
    tiers: [
      [1290, 5, 12.49, -11.213, -2.8917, -9.72, 11.551, 12.49, 9.6694],
      [1105, 5, 12.49, -11.213, -2.8917, -9.72, 11.551, 12.49, 9.6694],
      [629, 5, 12.49, -11.213, -2.8917, -9.72, 11.551, 12.49, 9.6694],
    ],
  },
  'igreja-do-colegio-dos-jesuitas-ponta-delgada': {
    materials: ['basalt', 'dark', 'tile', 'white'],
    caps: [2986.25, 1101.25, 766.25],
    tiers: [
      [2395, 4, 19, -12.016, -3.1127, -18.853, 13.158, 19, 16.054],
      [887, 4, 19, -12.016, -3.1127, -18.853, 13.158, 19, 16.054],
      [619, 4, 19, -12.016, -3.1127, -18.853, 13.158, 19, 16.054],
    ],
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
  test(`Ember S0 R53 ${id}: detail pass stays in budget with footprint and peak preserved`, () => {
    const model = MODELS[id];
    for (const quality of PRESETS) {
      for (let tier = 0; tier < 3; tier++) {
        const [tri, draws, peak, ...bounds] = model.tiers[tier];
        const bMin = bounds.slice(0, 3), bMax = bounds.slice(3);
        const now = measureBounds(id, quality, tier);
        assert.ok(now.triangles <= tri * 1.25,
          `${quality} tier ${tier}: ${now.triangles} > 125% of ${tri}`);
        assert.ok(now.triangles <= model.caps[tier],
          `${quality} tier ${tier}: ${now.triangles} > recorded cap ${model.caps[tier]}`);
        if (tier === 0)
          assert.ok(now.triangles >= tri, `${quality} tier ${tier}: detail pass added nothing`);
        assert.equal(now.draws, draws, `${quality} tier ${tier}: draw calls changed`);
        assert.deepEqual(now.materials, model.materials, `${quality} tier ${tier}: materials changed`);
        assert.ok(Math.abs(now.peak - peak) < 0.011,
          `${quality} tier ${tier}: peak ${now.peak} vs ${peak}`);
        const growX = Math.max(bMin[0] - now.min[0], now.max[0] - bMax[0], 0);
        const growZ = Math.max(bMin[2] - now.min[2], now.max[2] - bMax[2], 0);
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

test('Ember S0 R53 cameras stand 30 to 60 metres from each front target', () => {
  const cameras = validateCameras(
    JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-ilhas-s0-r53.json', import.meta.url), 'utf8')),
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
