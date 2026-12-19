import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { THREE } from './three-fixture.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';

// Ember swarm round 60, slot 0 (ilhas). Third detail pass on the five
// lowest-density remaining models in this slot's files whose recorded
// caps still leave at least seven percent near-tier headroom (the
// threshold applied in the Norte slot-0 round 59 pass), replaying
// test/landmarks-ilhas/w346-r25-scan.mjs by triangles per footprint
// m2, near tier: Sao Nicolau 3.39, Misericordia da Ribeira Grande
// 3.59, Santa Maria Madalena 3.84, Hospicio 5.33, Pacos da Praia da
// Vitoria 7.34. Every lower-density entry is a natural site, an
// exact-locked w346-r23/r24 model, a shared festival-house imperio
// or Faja settlement, a w221-tier church, the cableway, the planted
// Gorreana fields, the terrain-seated Arieiro summit assembly, Peter
// Cafe Sport (exact probe vertices in w346-r2), or a model already
// within seven percent of its binding recorded cap. Binding caps
// enforced here are the minima recorded in the existing tests:
// Ember S0 R52 former-count budgets for Sao Nicolau (1256.25 near)
// and Madalena (3183.75 near), the Ember S0 R53 caps for the
// Misericordia da Ribeira Grande (1562.5 near, also w346-r27), the
// w346-r28 cap for the Hospicio (5703.75 near, also Ember S0 R54)
// and the Ember S0 R54 caps for the Pacos da Praia (1932.5 near).
// Additions are gated to the near tier (Sao Nicolau at high detail
// and above only, as in R52) and partition existing wall bands,
// proud courses or pilaster shafts on the surveyed planes, reusing
// the existing material batches: draws, materials, registered peaks
// and local bounds are unchanged and no new terrain contact is
// introduced.
const IDS = [
  'igreja-de-sao-nicolau',
  'igreja-da-misericordia-da-ribeira-grande',
  'igreja-de-santa-maria-madalena',
  'hospicio-da-princesa-dona-maria-amelia',
  'pacos-do-concelho-praia-da-vitoria',
];
const PRESETS = ['low', 'medium', 'high', 'ultra'];
// bounds shared by every preset, per tier: [minX,minY,minZ,maxX,maxY,maxZ]
// triangles/caps per preset: [preset] -> [tier0, tier1, tier2]
// grown[preset]: the near tier gained triangles in that preset.
const MODELS = {
  'igreja-de-sao-nicolau': {
    materials: ['dark', 'tile', 'trim', 'white'],
    peak: 17.5,
    bounds: [
      [-8.77, -1.2, -12.49, 10.86, 17.5, 14],
      [-8.77, -1.2, -12.49, 10.86, 17.5, 14],
      [-8.77, -1.2, -12.49, 10.86, 17.5, 14],
    ],
    draws: [4, 4, 4],
    grown: { low: false, medium: false, high: false, ultra: false },
    triangles: {
      low: [1005, 413, 107], medium: [1005, 413, 107],
      high: [1005, 413, 107], ultra: [1005, 413, 107],
    },
    caps: {
      low: [1256.25, 516.25, 133.75], medium: [1256.25, 516.25, 133.75],
      high: [1256.25, 516.25, 133.75], ultra: [1256.25, 516.25, 133.75],
    },
  },
  'igreja-da-misericordia-da-ribeira-grande': {
    materials: ['basalt', 'dark', 'tile', 'white'],
    peak: 12.49,
    bounds: [
      [-11.213, -2.892, -9.72, 11.551, 12.49, 9.669],
      [-11.213, -2.892, -9.72, 11.551, 12.49, 9.669],
      [-11.213, -2.892, -9.72, 11.551, 12.49, 9.669],
    ],
    draws: [5, 5, 5],
    grown: { low: false, medium: false, high: false, ultra: false },
    triangles: {
      low: [1290, 1105, 629], medium: [1290, 1105, 629],
      high: [1290, 1105, 629], ultra: [1290, 1105, 629],
    },
    caps: {
      low: [1562.5, 1331.25, 761.25], medium: [1562.5, 1331.25, 761.25],
      high: [1562.5, 1331.25, 761.25], ultra: [1562.5, 1331.25, 761.25],
    },
  },
  'igreja-de-santa-maria-madalena': {
    materials: ['dark', 'tile', 'trim', 'white'],
    peak: 25,
    bounds: [
      [-14.96, -1.15, -23.64, 15.61, 25, 21.79],
      [-14.96, -1.15, -23.64, 15.61, 25, 21.79],
      [-14.96, -1.15, -23.64, 15.61, 25, 21.79],
    ],
    draws: [4, 4, 4],
    grown: { low: false, medium: false, high: false, ultra: false },
    triangles: {
      low: [2547, 1085, 661], medium: [2547, 1085, 661],
      high: [2547, 1085, 661], ultra: [2547, 1085, 661],
    },
    caps: {
      low: [3183.75, 1356.25, 826.25], medium: [3183.75, 1356.25, 826.25],
      high: [3183.75, 1356.25, 826.25], ultra: [3183.75, 1356.25, 826.25],
    },
  },
  'hospicio-da-princesa-dona-maria-amelia': {
    materials: ['basalt', 'dark', 'tile', 'white'],
    peak: 18.4,
    bounds: [
      [-26.982, -3.532, -10.107, 27.112, 18.4, 10.831],
      [-26.982, -3.532, -10.107, 27.112, 18.4, 10.831],
      [-26.982, -3.532, -10.107, 27.112, 18.4, 10.831],
    ],
    draws: [4, 4, 4],
    grown: { low: true, medium: true, high: true, ultra: true },
    triangles: {
      low: [5279, 1419, 495], medium: [5279, 1419, 495],
      high: [5279, 1419, 495], ultra: [5279, 1419, 495],
    },
    caps: {
      low: [5703.75, 1743.75, 588.75], medium: [5703.75, 1743.75, 588.75],
      high: [5703.75, 1743.75, 588.75], ultra: [5703.75, 1743.75, 588.75],
    },
  },
  'pacos-do-concelho-praia-da-vitoria': {
    materials: ['dark', 'tile', 'trim', 'white'],
    peak: 15,
    bounds: [
      [-10.417, -1.3, -14.887, 9.147, 15, 15.156],
      [-10.417, -1.3, -14.887, 9.147, 15, 15.156],
      [-10.25, -1.3, -14.72, 8.98, 15, 15.153],
    ],
    draws: [10, 10, 8],
    grown: { low: false, medium: false, high: false, ultra: false },
    triangles: {
      low: [1546, 1084, 682], medium: [1546, 1084, 682],
      high: [1546, 1084, 682], ultra: [1546, 1084, 682],
    },
    caps: {
      low: [1932.5, 1355, 852.5], medium: [1932.5, 1355, 852.5],
      high: [1932.5, 1355, 852.5], ultra: [1932.5, 1355, 852.5],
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
  test(`Ember S0 R60 ${id}: detail pass stays in budget with footprint and peak preserved`, () => {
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

test('Ember S0 R60 cameras stand 30 to 60 metres from each front target', () => {
  const cameras = validateCameras(
    JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-ilhas-s0-r60.json', import.meta.url), 'utf8')),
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
