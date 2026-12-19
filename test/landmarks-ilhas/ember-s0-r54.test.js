import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { THREE } from './three-fixture.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';

// Ember swarm round 54, slot 0 (ilhas). The five lowest-density built
// models in this slot's files with substantial headroom under every
// recorded cap (replay of test/landmarks-ilhas/w346-r25-scan.mjs by
// triangles per footprint m2, near tier: Teatro Angrense 2.69, São
// Martinho do Funchal 3.16, Igreja Inglesa 4.13, Hospício da Princesa
// Dona Maria Amélia 4.63, Paços do Concelho da Praia da Vitória 6.40;
// lower entries are natural sites, exact-locked w346-r23/r24 models,
// piquinho-digest models, or models already within a few percent of
// their recorded caps). Binding caps enforced here are the minima of
// (a) 125% of the pre-edit counts measured with the CPU fixture at
// every preset and tier before any edit (embedded below as tiers; all
// four presets build identical counts for these five) and (b) the
// recorded former-count caps: w346-r27 for the Teatro Angrense and
// São Martinho, Ember r10 for the Igreja Inglesa, w346-r28 for the
// Hospício (caps, per tier; Paços da Praia da Vitória has no recorded
// former-count cap, so its cap is the 125% allowance itself).
// Additions are gated to the near tier and partition existing bands
// or segment existing proud courses in place, reusing the existing
// material batches: draws, materials and registered peaks are
// unchanged and no new terrain contact is introduced.
const IDS = [
  'teatro-angrense',
  'igreja-de-sao-martinho-funchal',
  'igreja-inglesa-do-funchal',
  'hospicio-da-princesa-dona-maria-amelia',
  'pacos-do-concelho-praia-da-vitoria',
];
const PRESETS = ['low', 'medium', 'high', 'ultra'];
// tiers: [triangles, draws, peak, minX, minY, minZ, maxX, maxY, maxZ] x3
const MODELS = {
  'teatro-angrense': {
    materials: ['accent', 'basalt', 'dark', 'white'],
    caps: [2637.5, 922.5, 312.5],
    tiers: [
      [2358, 4, 20.9, -18.778, -2.6525, -22.756, 13.825, 20.9, 19.941],
      [748, 4, 20.9, -18.778, -2.6525, -22.756, 13.825, 20.9, 19.941],
      [292, 4, 20.9, -18.778, -2.6525, -22.756, 13.825, 20.9, 19.941],
    ],
  },
  'igreja-de-sao-martinho-funchal': {
    materials: ['basalt', 'dark', 'tile', 'white'],
    caps: [4747.5, 2187.5, 372.5],
    tiers: [
      [4397, 4, 10.9, -13.871, -1.2645, -30.669, 13.973, 10.9, 29.119],
      [1773, 4, 10.9, -13.871, -1.2645, -30.669, 13.973, 10.9, 29.119],
      [321, 4, 10.9, -13.871, -1.2645, -30.669, 13.973, 10.9, 29.119],
    ],
  },
  'igreja-inglesa-do-funchal': {
    materials: ['basalt', 'dark', 'tile', 'white'],
    caps: [1902.5, 1275, 475],
    tiers: [
      [1758, 4, 6, -10.609, -1.3144, -10.06, 10.6, 6, 10.052],
      [1020, 4, 6, -10.609, -1.3144, -10.06, 10.6, 6, 10.052],
      [398, 4, 6, -10.609, -1.3144, -10.06, 10.6, 6, 10.052],
    ],
  },
  'hospicio-da-princesa-dona-maria-amelia': {
    materials: ['basalt', 'dark', 'tile', 'white'],
    caps: [5703.75, 1743.75, 588.75],
    tiers: [
      [4587, 4, 18.4, -26.982, -3.5317, -10.107, 27.112, 18.4, 10.831],
      [1419, 4, 18.4, -26.982, -3.5317, -10.107, 27.112, 18.4, 10.831],
      [495, 4, 18.4, -26.982, -3.5317, -10.107, 27.112, 18.4, 10.831],
    ],
  },
  'pacos-do-concelho-praia-da-vitoria': {
    materials: ['dark', 'tile', 'trim', 'white'],
    caps: [1932.5, 1355, 852.5],
    tiers: [
      [1546, 10, 15, -10.4168, -1.3, -14.8865, 9.1469, 15, 15.1565],
      [1084, 10, 15, -10.4168, -1.3, -14.8865, 9.1469, 15, 15.1565],
      [682, 8, 15, -10.25, -1.3, -14.72, 8.98, 15, 15.1531],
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
  test(`Ember S0 R54 ${id}: detail pass stays in budget with footprint and peak preserved`, () => {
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

test('Ember S0 R54 cameras stand 30 to 60 metres from each front target', () => {
  const cameras = validateCameras(
    JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-ilhas-s0-r54.json', import.meta.url), 'utf8')),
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
