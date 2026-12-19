import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { THREE } from './three-fixture.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';

// Ember swarm round 81, slot 1 (ilhas). Detail pass on the three built
// models defined in this slot's files with substantial headroom under
// every recorded cap and binding geometry digest:
// pestana-casino-park 0.79 tri/m2 (cap 5999 near from w346-r2 <6000),
// savoy-palace 0.92 (cap 5999 near from w346-r2 <6000) and
// hospicio-da-princesa-dona-maria-amelia 5.58 (cap 5703.75 near from
// w346-r28 / Ember S0 R54+R60). Other lower-density models in the slot's
// files were passed over as natural sites, exact-locked w346-r23/r24
// models, or models whose binding caps leave token headroom under 60
// triangles: terra-nostra +56, octant +53, pacos-do-concelho-de-velas
// +45, centro-das-artes +20, igreja-de-sao-martinho +20, sociedade +19,
// assembleia +18, aerogare +2. moinho-do-pico-vermelho is pinned by the
// w346-r26 ranking baseline (score 900/900) and cannot change; the
// remaining slot models are buffer-digest pinned by piquinho.test.js or
// the Ember S0/S1 suites. Additions are gated to the near tier, stay
// inside every surveyed OSM ring, keep the registered peaks and draws,
// and reuse the existing material batches.
const IDS = [
  'pestana-casino-park',
  'savoy-palace',
  'hospicio-da-princesa-dona-maria-amelia',
];
const PRESETS = ['low', 'medium', 'high', 'ultra'];
// before[preset] / caps[preset] per tier [near, middle, far].
// bounds per tier: [minX, minY, minZ, maxX, maxY, maxZ].
const MODELS = {
  'pestana-casino-park': {
    materials: ['accent', 'basalt', 'dark', 'white'],
    peak: 17.9,
    bounds: [
      [-44.387, -5.5252, -116.306, 56.663, 17.9, 87.524],
      [-44.387, -5.5252, -116.306, 56.663, 17.9, 87.524],
      [-44.387, -5.5252, -116.306, 56.663, 17.9, 87.524],
    ],
    draws: [4, 4, 4],
    before: {
      low: [5589, 2679, 1189], medium: [5589, 2679, 1189],
      high: [5589, 2679, 1189], ultra: [5589, 2679, 1189],
    },
    caps: {
      low: [5999, 3078, 1478], medium: [5999, 3078, 1478],
      high: [5999, 3078, 1478], ultra: [5999, 3078, 1478],
    },
  },
  'savoy-palace': {
    materials: ['accent', 'basalt', 'dark', 'white'],
    peak: 55,
    bounds: [
      [-112.42, -3, -55.467, 94.14, 55, 57.783],
      [-112.42, -3, -55.467, 94.14, 55, 57.783],
      [-112.42, -3, -55.467, 94.14, 55, 57.783],
    ],
    draws: [4, 4, 4],
    before: {
      low: [5903, 2943, 1607], medium: [5903, 2943, 1607],
      high: [5903, 2943, 1607], ultra: [5903, 2943, 1607],
    },
    caps: {
      low: [5999, 3138, 1918], medium: [5999, 3138, 1918],
      high: [5999, 3138, 1918], ultra: [5999, 3138, 1918],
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
    before: {
      low: [5531, 1419, 495], medium: [5531, 1419, 495],
      high: [5531, 1419, 495], ultra: [5531, 1419, 495],
    },
    caps: {
      low: [5703, 1743, 588], medium: [5703, 1743, 588],
      high: [5703, 1743, 588], ultra: [5703, 1743, 588],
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
  test(`Ember S1 R81 ${id}: detail pass stays in budget with footprint and peak preserved`, () => {
    const model = MODELS[id];
    for (const quality of PRESETS) {
      for (let tier = 0; tier < 3; tier++) {
        const tri = model.before[quality][tier];
        const cap = model.caps[quality][tier];
        const [bMinX, bMinY, bMinZ, bMaxX, bMaxY, bMaxZ] = model.bounds[tier];
        const now = measureBounds(id, quality, tier);
        assert.ok(now.triangles <= tri * 1.25,
          `${quality} tier ${tier}: ${now.triangles} > 125% of ${tri}`);
        assert.ok(now.triangles <= cap,
          `${quality} tier ${tier}: ${now.triangles} > recorded cap ${cap}`);
        if (tier === 0) assert.ok(now.triangles > tri,
          `${quality} tier ${tier}: detail pass added nothing`);
        assert.equal(now.draws, model.draws[tier],
          `${quality} tier ${tier}: draw calls changed`);
        assert.deepEqual(now.materials, model.materials,
          `${quality} tier ${tier}: materials changed`);
        assert.ok(Math.abs(now.peak - model.peak) < 0.011,
          `${quality} tier ${tier}: peak ${now.peak} vs ${model.peak}`);
        const growX = Math.max(bMinX - now.min[0], now.max[0] - bMaxX, 0);
        const growY = Math.max(bMinY - now.min[1], 0);
        const growZ = Math.max(bMinZ - now.min[2], now.max[2] - bMaxZ, 0);
        assert.ok(growX <= 0.01 && growY <= 0.01 && growZ <= 0.01,
          `${quality} tier ${tier}: footprint grew ${growX.toFixed(3)} x ${growY.toFixed(3)} x ${growZ.toFixed(3)} m`);
        const again = measureBounds(id, quality, tier);
        assert.deepEqual(
          [again.triangles, again.draws, again.min, again.max],
          [now.triangles, now.draws, now.min, now.max],
          `${quality} tier ${tier}: rebuild is not deterministic`);
      }
    }
  });
}

test('Ember S1 R81 cameras stand 30 to 60 metres from each front target', () => {
  const cameras = validateCameras(
    JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-ilhas-s1-r81.json', import.meta.url), 'utf8')),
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
