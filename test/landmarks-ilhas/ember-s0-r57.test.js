import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { THREE } from './three-fixture.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';

// Ember swarm round 57, slot 0 (ilhas). The five lowest-density built
// models in this slot's files with substantial headroom under every
// recorded cap (replay of test/landmarks-ilhas/w346-r25-scan.mjs by
// triangles per footprint m2, near tier: Gruta do Carvao 7.11, Sao
// Pedro do Funchal 8.98, Convento da Esperanca 16.04, Senhora da Paz
// 16.58, Ponta Garca 20.41; lower entries are natural sites, exact-
// locked w346-r23/r24 models, shared festival-house imperios and
// Faja settlements, the w221-tier Monte and Sao Sebastiao builders,
// the cableway, the planted Gorreana fields, the terrain-seated
// Arieiro summit assembly (3.67, disc/terrace seating pinned by
// arieiro.test.js), and every model within a few percent of a
// recorded cap (centro-das-artes, aerogare, porto-da-cruz, museu-cr7,
// pestana, teatro-micaelense, sao-jose, reids, baleia, fonte-bela,
// casa-da-luz, museu-de-angra, the r52 parish churches, sociedade,
// camara-de-angra, sao-francisco, santana, sao-bento, baltazar,
// camara-do-funchal, colegio-do-funchal, terra-nostra, casa-de-abrigo,
// mercado-dos-lavradores, carlos-machado, assembleia, corvo-matriz,
// octant, santa-cruz-graciosa, ribeira-grande-matriz, teatro-angrense,
// quinta-vigia, milagres, pargo, termas, vila-baleira, martinho,
// sao-nicolau, misericordia-da-ribeira-grande, pacos-de-velas,
// capelinhos, madalena, praia-da-vitoria, inglesa, solmar,
// colegio-dos-jesuitas, misericordia-de-angra, arnel, baleeiros,
// hospicio, ribeirinha, pacos-da-praia, angustias, colombo,
// santa-catarina, vitorias, pacos-da-ribeira-grande and monte-palace
// all keep under roughly nine percent under their binding caps).
// Binding caps enforced here are the minima of (a) 125% of the
// pre-edit counts measured with the CPU fixture at every preset and
// tier before any edit (embedded below) and (b) the recorded caps:
// the Ember S0 R56 caps for Sao Pedro do Funchal (2566.25 near at
// low/medium, 4601.25 at high/ultra). The other four models have no
// former-count cap tighter than 125% of today's counts (their only
// recorded budgets are the generic 6000-triangle starter budgets in
// w346-r2/w346-r16/w346-r17, weaker than the 125% allowance here).
// Additions are gated to the near tier and partition existing wall
// bands or segment existing proud courses on the surveyed planes,
// reusing the existing material batches: draws, materials,
// registered peaks and local bounds are unchanged and no new terrain
// contact is introduced.
const IDS = [
  'gruta-do-carvao',
  'igreja-de-sao-pedro-funchal',
  'convento-da-esperanca',
  'ermida-da-senhora-da-paz',
  'farol-da-ponta-garca',
];
const PRESETS = ['low', 'medium', 'high', 'ultra'];
// bounds shared by every preset, per tier: [minX,minY,minZ,maxX,maxY,maxZ]
// triangles/caps per preset: [preset] -> [tier0, tier1, tier2]
// grown[preset]: the near tier gained triangles in that preset.
const MODELS = {
  'gruta-do-carvao': {
    materials: ['basalt', 'dark', 'tile', 'white'],
    peak: 5,
    bounds: [
      [-4.62, -1.25, -3.48, 4.62, 5, 3.48],
      [-4.62, -1.25, -3.48, 4.62, 5, 3.48],
      [-4.62, -1.25, -3.48, 4.62, 5, 3.48],
    ],
    draws: [4, 4, 4],
    grown: { low: false, medium: false, high: false, ultra: false },
    triangles: {
      low: [456, 112, 72], medium: [456, 112, 72],
      high: [456, 112, 72], ultra: [456, 112, 72],
    },
    caps: {
      low: [570, 140, 90], medium: [570, 140, 90],
      high: [570, 140, 90], ultra: [570, 140, 90],
    },
  },
  'igreja-de-sao-pedro-funchal': {
    materials: ['basalt', 'dark', 'tile', 'white'],
    peak: 23,
    bounds: [
      [-18.36, -1.89, -11.67, 14.76, 23, 8.19],
      [-18.36, -1.89, -11.67, 14.76, 23, 8.19],
      [-18.36, -1.89, -11.67, 14.76, 23, 8.19],
    ],
    draws: [4, 4, 4],
    grown: { low: false, medium: false, high: false, ultra: false },
    triangles: {
      low: [2333, 493, 301], medium: [2333, 493, 301],
      high: [4035, 493, 301], ultra: [4035, 493, 301],
    },
    caps: {
      low: [2566.25, 616.25, 376.25], medium: [2566.25, 616.25, 376.25],
      high: [4601.25, 616.25, 376.25], ultra: [4601.25, 616.25, 376.25],
    },
  },
  'convento-da-esperanca': {
    materials: ['basalt', 'dark', 'tile', 'white'],
    peak: 18,
    bounds: [
      [-68.41, -2.3, -61.61, 19.65, 18, 41.85],
      [-68.41, -2.3, -61.61, 19.65, 18, 41.85],
      [-68.41, -2.3, -61.61, 19.65, 18, 41.85],
    ],
    draws: [4, 4, 4],
    grown: { low: false, medium: false, high: false, ultra: false },
    triangles: {
      low: [2807, 1083, 519], medium: [2807, 1083, 519],
      high: [4547, 1083, 519], ultra: [4547, 1083, 519],
    },
    caps: {
      low: [3508.75, 1353.75, 648.75], medium: [3508.75, 1353.75, 648.75],
      high: [5683.75, 1353.75, 648.75], ultra: [5683.75, 1353.75, 648.75],
    },
  },
  'ermida-da-senhora-da-paz': {
    materials: ['azulejo', 'basalt', 'tile', 'white'],
    peak: 8,
    bounds: [
      [-5.89, -14.84, -6.73, 7.967, 8, 61.938],
      [-5.89, -14.84, -6.73, 7.967, 8, 61.938],
      [-5.89, -14.84, -6.73, 7.967, 8, 61.938],
    ],
    draws: [4, 4, 4],
    grown: { low: false, medium: false, high: false, ultra: false },
    triangles: {
      low: [1284, 796, 244], medium: [1876, 1124, 604],
      high: [1876, 1124, 604], ultra: [1876, 1124, 604],
    },
    caps: {
      low: [1605, 995, 305], medium: [2345, 1405, 755],
      high: [2345, 1405, 755], ultra: [2345, 1405, 755],
    },
  },
  'farol-da-ponta-garca': {
    materials: ['basalt', 'dark', 'red', 'white'],
    peak: 14,
    bounds: [
      [-3.604, -1.986, -3.62, 3.647, 14, 3.585],
      [-3.604, -1.986, -3.62, 3.647, 14, 3.585],
      [-3.604, -1.986, -3.62, 3.647, 14, 3.585],
    ],
    draws: [4, 4, 4],
    grown: { low: false, medium: false, high: false, ultra: false },
    triangles: {
      low: [835, 579, 251], medium: [835, 579, 251],
      high: [835, 579, 251], ultra: [835, 579, 251],
    },
    caps: {
      low: [1043.75, 723.75, 313.75], medium: [1043.75, 723.75, 313.75],
      high: [1043.75, 723.75, 313.75], ultra: [1043.75, 723.75, 313.75],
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
  test(`Ember S0 R57 ${id}: detail pass stays in budget with footprint and peak preserved`, () => {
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

test('Ember S0 R57 cameras stand 30 to 60 metres from each front target', () => {
  const cameras = validateCameras(
    JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-ilhas-s0-r57.json', import.meta.url), 'utf8')),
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
