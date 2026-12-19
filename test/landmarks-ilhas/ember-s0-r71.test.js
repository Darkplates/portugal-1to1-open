import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { THREE } from './three-fixture.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';

// Ember swarm round 71, slot 0 (ilhas). Detail pass on the five
// lowest-density built models defined in this slot's files that still
// have usable headroom under their recorded caps, replaying
// test/landmarks-ilhas/w346-r25-scan.mjs by near-tier triangles per
// footprint m2: Museu Carlos Machado 2.60, Quinta Vigia 3.18, Termas do
// Carapacho 3.29, Igreja de Sao Martinho 3.36 and Pacos do Concelho de
// Velas 3.75. Lower-density entries in this slot's files are locked by
// the w346-r23/r24 fixtures, sit at their recorded cap, or retain only
// token headroom (Aerogare 2.3 triangles, Camara de Angra 3.8, Palacio
// de Santana 6.3, Igreja do Porto da Cruz 5.5, Palacio da Fonte Bela
// 44.3, Teatro Baltazar Dias 40.3, Octant 53). Binding caps enforced
// here are the minima recorded in the existing tests: w346-r26 for
// Museu Carlos Machado (5532.5 near), Ember R5 for Quinta Vigia
// (1967.5 high/ultra near), Ember R10 for Termas do Carapacho (4552.5),
// Ember R10 / w346-r27 for Sao Martinho (4747.5) and w346-r28 / Ember
// S0 R53 for Velas (3175 = 125% of the pre-r53 count). Additions are
// gated to the near tier (Quinta Vigia at high detail only), partition
// existing wall bands or crown the frontispieces on the surveyed
// planes, and reuse the existing material batches: draws, materials,
// registered peaks and local bounds are unchanged and no new terrain
// contact is introduced.
const IDS = [
  'museu-carlos-machado-santo-andre',
  'quinta-vigia',
  'termas-do-carapacho',
  'igreja-de-sao-martinho-funchal',
  'pacos-do-concelho-de-velas',
];
const PRESETS = ['low', 'medium', 'high', 'ultra'];
// triangles/caps per preset: [tier0, tier1, tier2].
// bounds: [minX,minY,minZ,maxX,maxY,maxZ] shared by every preset and tier.
const MODELS = {
  'museu-carlos-machado-santo-andre': {
    materials: ['basalt', 'dark', 'tile', 'white'],
    peak: 11.85,
    bounds: [-33.077, -3.977, -43.022, 22.892, 11.85, 27.979],
    draws: [4, 4, 4],
    grown: { low: false, medium: false, high: false, ultra: false },
    triangles: {
      low: [4858, 2814, 674], medium: [4858, 2814, 674],
      high: [4858, 2814, 674], ultra: [4858, 2814, 674],
    },
    caps: {
      low: [5532.5, 3322.5, 735], medium: [5532.5, 3322.5, 735],
      high: [5532.5, 3322.5, 735], ultra: [5532.5, 3322.5, 735],
    },
  },
  'quinta-vigia': {
    materials: ['accent', 'dark', 'tile', 'white'],
    peak: 10,
    bounds: [-10.72, -9.11, -17.28, 9.32, 10, 121.77],
    draws: [4, 4, 4],
    grown: { low: false, medium: false, high: false, ultra: false },
    triangles: {
      low: [1018, 394, 286], medium: [1018, 394, 286],
      high: [1574, 394, 286], ultra: [1574, 394, 286],
    },
    caps: {
      low: [1272.5, 492.5, 357.5], medium: [1272.5, 492.5, 357.5],
      high: [1967.5, 492.5, 357.5], ultra: [1967.5, 492.5, 357.5],
    },
  },
  'termas-do-carapacho': {
    materials: ['basalt', 'dark', 'tile', 'white'],
    peak: 11.29,
    bounds: [-25.595, -4.828, -12.964, 25.601, 11.29, 12.96],
    draws: [4, 4, 4],
    grown: { low: false, medium: false, high: false, ultra: false },
    triangles: {
      low: [3642, 1594, 180], medium: [3642, 1594, 180],
      high: [3642, 1594, 180], ultra: [3642, 1594, 180],
    },
    caps: {
      low: [4552.5, 1992.5, 225], medium: [4552.5, 1992.5, 225],
      high: [4552.5, 1992.5, 225], ultra: [4552.5, 1992.5, 225],
    },
  },
  'igreja-de-sao-martinho-funchal': {
    materials: ['basalt', 'dark', 'tile', 'white'],
    peak: 10.9,
    bounds: [-13.871, -1.265, -30.669, 13.973, 10.9, 29.119],
    draws: [4, 4, 4],
    grown: { low: true, medium: true, high: true, ultra: true },
    triangles: {
      low: [4675, 1773, 321], medium: [4675, 1773, 321],
      high: [4675, 1773, 321], ultra: [4675, 1773, 321],
    },
    caps: {
      low: [4747.5, 2187.5, 372.5], medium: [4747.5, 2187.5, 372.5],
      high: [4747.5, 2187.5, 372.5], ultra: [4747.5, 2187.5, 372.5],
    },
  },
  'pacos-do-concelho-de-velas': {
    materials: ['basalt', 'dark', 'tile', 'white'],
    peak: 11.85,
    bounds: [-19.23, -2.74, -11.609, 22.83, 11.85, 12.36],
    draws: [4, 4, 4],
    grown: { low: true, medium: true, high: true, ultra: true },
    triangles: {
      low: [3018, 1020, 400], medium: [3018, 1020, 400],
      high: [3018, 1020, 400], ultra: [3018, 1020, 400],
    },
    caps: {
      low: [3175, 1627.5, 472.5], medium: [3175, 1627.5, 472.5],
      high: [3175, 1627.5, 472.5], ultra: [3175, 1627.5, 472.5],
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
  test(`Ember S0 R71 ${id}: detail pass stays in budget with footprint and peak preserved`, () => {
    const model = MODELS[id];
    const [bMinX, bMinY, bMinZ, bMaxX, bMaxY, bMaxZ] = model.bounds;
    for (const quality of PRESETS) {
      for (let tier = 0; tier < 3; tier++) {
        const tri = model.triangles[quality][tier];
        const cap = model.caps[quality][tier];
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

test('Ember S0 R71 cameras stand 30 to 60 metres from each front target', () => {
  const cameras = validateCameras(
    JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-ilhas-s0-r71.json', import.meta.url), 'utf8')),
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
