import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { THREE } from './three-fixture.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';

// Ember swarm round 70, slot 1 (ilhas). Detail pass on the five
// lowest-density built models in this slot's files that retain enough
// cap headroom for a street-visible pass, replaying
// test/landmarks-ilhas/w346-r25-scan.mjs by triangles per footprint
// m2: Aerogare Civil das Lajes 0.35, Sociedade Amor da Patria 1.95,
// Camara de Angra 2.01, Palacio de Santana 2.11 and Teatro Municipal
// Baltazar Dias 2.23. Lower entries in the slot's files are natural
// sites, exact-locked w346-r23/r24 models, radius/yard-proxy imperios,
// the planted Gorreana fields, probe-locked assemblies or models whose
// recorded caps leave only token headroom (Igreja do Porto da Cruz +5
// triangles, Palacio da Fonte Bela +44, Octant +53, Santa Catarina
// +59, Sao Martinho +72). Binding caps enforced here are the minima of
// (a) 125% of the pre-edit counts at every preset and tier (embedded
// below as triangles) and (b) the recorded former-count caps: Ember r6
// and w346-r26 for the aerogare and sociedade, Ember r7 for the Camara
// de Angra, and Ember r5 for the Palacio de Santana and Teatro
// Baltazar Dias (caps, per tier). Additions are gated to the near tier
// (Camara de Angra at medium detail and above; Palacio and Teatro at
// high detail and above) and partition existing wall or frieze bands
// on the surveyed plane or extend existing arches, reusing the existing
// material batches: draws, materials, registered peaks and local
// bounds are unchanged and no new terrain contact is introduced.
const IDS = [
  'aerogare-civil-das-lajes',
  'sociedade-amor-da-patria',
  'camara-de-angra',
  'palacio-de-santana',
  'teatro-baltazar-dias',
];
const PRESETS = ['low', 'medium', 'high', 'ultra'];
// triangles[preset] and caps[preset] are [tier0, tier1, tier2].
// bounds: [minX,minY,minZ,maxX,maxY,maxZ] shared by every preset and tier.
const MODELS = {
  'aerogare-civil-das-lajes': {
    materials: ['accent', 'basalt', 'dark', 'white'],
    peak: 13.16,
    bounds: [-65.759, -4.716, -90.385, 73.321, 13.16, 69.18],
    draws: [4, 4, 4],
    grown: { low: true, medium: true, high: true, ultra: true },
    triangles: {
      low: [3044, 1392, 400], medium: [3044, 1392, 400],
      high: [3044, 1392, 400], ultra: [3044, 1392, 400],
    },
    caps: {
      low: [3156.25, 1606.25, 448.75], medium: [3156.25, 1606.25, 448.75],
      high: [3156.25, 1606.25, 448.75], ultra: [3156.25, 1606.25, 448.75],
    },
  },
  'sociedade-amor-da-patria': {
    materials: ['accent', 'basalt', 'dark', 'white'],
    peak: 20.1,
    bounds: [-21.642, -2.371, -23.055, 23.789, 20.1, 21.245],
    draws: [4, 4, 4],
    grown: { low: true, medium: true, high: true, ultra: true },
    triangles: {
      low: [3563, 1143, 383], medium: [3563, 1143, 383],
      high: [3563, 1143, 383], ultra: [3563, 1143, 383],
    },
    caps: {
      low: [3693.75, 1303.75, 403.75], medium: [3693.75, 1303.75, 403.75],
      high: [3693.75, 1303.75, 403.75], ultra: [3693.75, 1303.75, 403.75],
    },
  },
  'camara-de-angra': {
    materials: ['dark', 'tile', 'trim', 'white'],
    peak: 16,
    bounds: [-11.04, -0.4, -22.62, 10.7, 16, 21.03],
    draws: [4, 4, 4],
    grown: { low: false, medium: false, high: false, ultra: false },
    triangles: {
      low: [603, 295, 183], medium: [1471, 631, 183],
      high: [1471, 631, 183], ultra: [1471, 631, 183],
    },
    caps: {
      low: [753.75, 368.75, 228.75], medium: [1838.75, 788.75, 228.75],
      high: [1838.75, 788.75, 228.75], ultra: [1838.75, 788.75, 228.75],
    },
  },
  'palacio-de-santana': {
    materials: ['accent', 'dark', 'tile', 'white'],
    peak: 15,
    bounds: [-23.53, -2.07, -16.73, 27.07, 15, 14.51],
    draws: [4, 4, 4],
    grown: { low: false, medium: false, high: false, ultra: false },
    triangles: {
      low: [1359, 501, 303], medium: [1359, 501, 303],
      high: [2121, 501, 303], ultra: [2121, 501, 303],
    },
    caps: {
      low: [1698.75, 626.25, 378.75], medium: [1698.75, 626.25, 378.75],
      high: [2651.25, 626.25, 378.75], ultra: [2651.25, 626.25, 378.75],
    },
  },
  'teatro-baltazar-dias': {
    materials: ['dark', 'tile', 'trim', 'white'],
    peak: 16,
    bounds: [-18.02, -1.2, -22.12, 18.06, 16, 22.53],
    draws: [4, 4, 4],
    grown: { low: false, medium: false, high: false, ultra: false },
    triangles: {
      low: [1407, 621, 273], medium: [1407, 621, 273],
      high: [2993, 621, 273], ultra: [2993, 621, 273],
    },
    caps: {
      low: [1758.75, 776.25, 341.25], medium: [1758.75, 776.25, 341.25],
      high: [3741.25, 776.25, 341.25], ultra: [3741.25, 776.25, 341.25],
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
  test(`Ember S1 R70 ${id}: detail pass stays in budget with footprint and peak preserved`, () => {
    const model = MODELS[id];
    for (const quality of PRESETS) {
      for (let tier = 0; tier < 3; tier++) {
        const tri = model.triangles[quality][tier];
        const cap = model.caps[quality][tier];
        const [bMinX, bMinY, bMinZ, bMaxX, bMaxY, bMaxZ] = model.bounds;
        const now = measureBounds(id, quality, tier);
        assert.ok(now.triangles <= tri * 1.25,
          `${quality} tier ${tier}: ${now.triangles} > 125% of ${tri}`);
        assert.ok(now.triangles <= cap,
          `${quality} tier ${tier}: ${now.triangles} > recorded cap ${cap}`);
        if (tier === 0 && model.grown[quality])
          assert.ok(now.triangles > tri, `${quality} tier ${tier}: detail pass added nothing`);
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

test('Ember S1 R70 cameras stand 30 to 60 metres from each front target', () => {
  const cameras = validateCameras(
    JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-ilhas-s1-r70.json', import.meta.url), 'utf8')),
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
