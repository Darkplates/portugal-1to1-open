import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { THREE } from './three-fixture.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';

// Ember swarm round 71, slot 1 (ilhas). Detail pass on five built models
// defined in this slot's files with the lowest current LOD0 density and
// usable headroom under every recorded cap:
// igreja-matriz-de-sao-jorge-madeira 1.76 tri/m2, convento-de-sao-francisco-
// vila-do-porto 2.08, camara-municipal-do-funchal 2.25, torre-solmar 4.64
// and igreja-do-colegio-dos-jesuitas-ponta-delgada 4.78. Lower entries in
// the slot's files were passed over as exact-locked r23/r24 models, natural
// sites, transport, over-budget models, digest-pinned Mercado dos Lavradores,
// or models whose caps leave token headroom under sixty triangles
// (Sao Jose de Ponta Delgada +57, Sao Bento +43). Binding caps enforced here
// are the minima of 125% of the pre-edit near-tier counts embedded below and
// the recorded caps: w346-r52 for Sao Jorge, Ember r7 for the Vila do Porto
// convent and Funchal hall, Ember r10 / w346-r27 for Torre Solmar, and
// Ember S0 R53 for the Jesuit church. Additions are gated to the near tier
// (Sao Jorge at high/ultra plus the tympanum oculus at every preset; the
// others at tier 0) and partition surveyed planes or extend existing
// courses, reusing the existing material batches.
const IDS = [
  'igreja-matriz-de-sao-jorge-madeira',
  'convento-de-sao-francisco-vila-do-porto',
  'camara-municipal-do-funchal',
  'torre-solmar',
  'igreja-do-colegio-dos-jesuitas-ponta-delgada',
];
const PRESETS = ['low', 'medium', 'high', 'ultra'];
// before[preset] / caps[preset] are per tier [near, middle, far].
// bounds per tier: [minX, minY, minZ, maxX, maxY, maxZ].
const MODELS = {
  'igreja-matriz-de-sao-jorge-madeira': {
    materials: ['basalt', 'dark', 'tile', 'white'],
    peak: 24,
    bounds: [
      [-14.9, -1.2, -19.98, 12.55, 24, 23.82],
      [-14.9, -1.2, -19.98, 12.55, 24, 23.82],
      [-14.9, -1.2, -19.98, 12.55, 24, 23.82],
    ],
    draws: [4, 4, 4],
    before: {
      low: [1077, 655, 161], medium: [1077, 655, 161],
      high: [1355, 665, 161], ultra: [1355, 665, 161],
    },
    caps: {
      low: [1346.25, 818.75, 201.25], medium: [1346.25, 818.75, 201.25],
      high: [1693.75, 831.25, 201.25], ultra: [1693.75, 831.25, 201.25],
    },
  },
  'convento-de-sao-francisco-vila-do-porto': {
    materials: ['dark', 'tile', 'trim', 'white'],
    peak: 20,
    bounds: [
      [-25.1084, -1.3, -28.7279, 24.4584, 20, 27.9118],
      [-25.1084, -1.3, -28.7279, 24.4584, 20, 27.9118],
      [-24.92, -1.3, -28.54, 24.27, 20, 27.9118],
    ],
    draws: [9, 9, 7],
    before: {
      low: [1774, 1028, 370], medium: [1774, 1028, 370],
      high: [1774, 1028, 370], ultra: [1774, 1028, 370],
    },
    caps: {
      low: [2217.5, 1285, 462.5], medium: [2217.5, 1285, 462.5],
      high: [2217.5, 1285, 462.5], ultra: [2217.5, 1285, 462.5],
    },
  },
  'camara-municipal-do-funchal': {
    materials: ['dark', 'tile', 'trim', 'white'],
    peak: 21,
    bounds: [
      [-28.2931, -1.3, -27.153, 28.1931, 21, 26.8731],
      [-28.2931, -1.3, -27.153, 28.1931, 21, 26.8731],
      [-28.1, -1.3, -26.96, 28.0865, 21, 26.8731],
    ],
    draws: [6, 6, 5],
    before: {
      low: [3096, 1414, 232], medium: [3096, 1414, 232],
      high: [3096, 1414, 232], ultra: [3096, 1414, 232],
    },
    caps: {
      low: [3870, 1767.5, 290], medium: [3870, 1767.5, 290],
      high: [3870, 1767.5, 290], ultra: [3870, 1767.5, 290],
    },
  },
  'torre-solmar': {
    materials: ['basalt', 'dark', 'white'],
    peak: 137,
    bounds: [
      [-20.822, -1.1025, -13.864, 19.768, 137, 16.322],
      [-20.822, -1.1025, -13.864, 19.768, 137, 16.322],
      [-20.822, -1.1025, -13.864, 19.768, 137, 16.322],
    ],
    draws: [3, 3, 3],
    before: {
      low: [3255, 2031, 369], medium: [3255, 2031, 369],
      high: [3255, 2031, 369], ultra: [3255, 2031, 369],
    },
    caps: {
      low: [3408.75, 2463.75, 416.25], medium: [3408.75, 2463.75, 416.25],
      high: [3408.75, 2463.75, 416.25], ultra: [3408.75, 2463.75, 416.25],
    },
  },
  'igreja-do-colegio-dos-jesuitas-ponta-delgada': {
    materials: ['basalt', 'dark', 'tile', 'white'],
    peak: 19,
    bounds: [
      [-12.016, -3.1127, -18.853, 13.158, 19, 16.054],
      [-12.016, -3.1127, -18.853, 13.158, 19, 16.054],
      [-12.016, -3.1127, -18.853, 13.158, 19, 16.054],
    ],
    draws: [4, 4, 4],
    before: {
      low: [2865, 887, 619], medium: [2865, 887, 619],
      high: [2865, 887, 619], ultra: [2865, 887, 619],
    },
    caps: {
      low: [2986.25, 1101.25, 766.25], medium: [2986.25, 1101.25, 766.25],
      high: [2986.25, 1101.25, 766.25], ultra: [2986.25, 1101.25, 766.25],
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
  test(`Ember S1 R71 ${id}: detail pass stays in budget with footprint and peak preserved`, () => {
    const model = MODELS[id];
    for (const quality of PRESETS) {
      for (let tier = 0; tier < 3; tier++) {
        const before = model.before[quality][tier];
        const cap = model.caps[quality][tier];
        const [bMinX, bMinY, bMinZ, bMaxX, bMaxY, bMaxZ] = model.bounds[tier];
        const now = measureBounds(id, quality, tier);
        assert.ok(now.triangles <= before * 1.25,
          `${quality} tier ${tier}: ${now.triangles} > 125% of ${before}`);
        assert.ok(now.triangles <= cap,
          `${quality} tier ${tier}: ${now.triangles} > recorded cap ${cap}`);
        if (tier === 0)
          assert.ok(now.triangles >= before, `${quality} tier ${tier}: detail pass added nothing`);
        assert.equal(now.draws, model.draws[tier], `${quality} tier ${tier}: draw calls changed`);
        assert.deepEqual(now.materials, model.materials, `${quality} tier ${tier}: materials changed`);
        assert.ok(Math.abs(now.peak - model.peak) < 0.011,
          `${quality} tier ${tier}: peak ${now.peak} vs ${model.peak}`);
        const growX = Math.max(bMinX - now.min[0], now.max[0] - bMaxX, 0);
        const growZ = Math.max(bMinZ - now.min[2], now.max[2] - bMaxZ, 0);
        assert.ok(growX <= 0.01 && growZ <= 0.01,
          `${quality} tier ${tier}: footprint grew ${growX.toFixed(3)} x ${growZ.toFixed(3)} m`);
        assert.ok(now.min[1] >= bMinY - 0.011 && now.max[1] <= bMaxY + 0.011,
          `${quality} tier ${tier}: vertical bounds changed`);
        const again = measureBounds(id, quality, tier);
        assert.deepEqual(
          [again.triangles, again.draws, again.min, again.max],
          [now.triangles, now.draws, now.min, now.max],
          `${quality} tier ${tier}: rebuild is not deterministic`);
      }
    }
  });
}

test('Ember S1 R71 cameras stand 30 to 60 metres from each front target', () => {
  const cameras = validateCameras(
    JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-ilhas-s1-r71.json', import.meta.url), 'utf8')),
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
