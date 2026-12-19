import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { THREE } from './three-fixture.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';

// Ember swarm round 58, slot 0 (ilhas). The five lowest-density built
// models in this slot's files with substantial headroom under every
// recorded cap (replay of test/landmarks-ilhas/w346-r25-scan.mjs by
// triangles per footprint m2, near tier: Senhora da Paz 18.65, Moinho
// do Frade 24.43, Moinho do Pico Vermelho 35.46, Casas de Santana
// 42.50, Farol do Ilheu de Cima 58.96; lower entries are natural
// sites (Furna do Enxofre, Ponta de Sao Lourenco, Algar do Carvao),
// exact-locked w346-r23/r24 models, shared festival-house imperios
// and Faja settlements, the w221-tier Monte, Sao Sebastiao and Se de
// Angra builders, the cableway, the planted Gorreana fields, the
// terrain-seated Arieiro summit assembly (3.67, disc/terrace seating
// pinned by arieiro.test.js), Peter Cafe Sport (exact probe vertices
// in w346-r2), and every model within roughly nine percent of a
// recorded cap (centro-das-artes, aerogare, porto-da-cruz, museu-cr7,
// pestana, teatro-micaelense, sao-jose, reids, baleia, fonte-bela,
// casa-da-luz, museu-de-angra, the r52-r57 parish and civic models,
// sociedade, camara-de-angra, sao-francisco, santana-palacio,
// sao-bento, baltazar, camara-do-funchal, colegio-do-funchal,
// terra-nostra, casa-de-abrigo, mercado-dos-lavradores,
// carlos-machado, assembleia, corvo-matriz, octant,
// santa-cruz-graciosa, ribeira-grande-matriz, teatro-angrense,
// quinta-vigia, milagres, pargo, termas, vila-baleira, martinho,
// sao-nicolau, misericordia-da-ribeira-grande, pacos-de-velas,
// capelinhos, madalena, praia-da-vitoria, inglesa, solmar,
// colegio-dos-jesuitas, misericordia-de-angra, arnel, baleeiros,
// hospicio, ribeirinha, pacos-da-praia, angustias, colombo,
// santa-catarina, vitorias, pacos-da-ribeira-grande, monte-palace,
// gruta-do-carvao, sao-pedro-funchal, esperanca and garca all keep
// under roughly nine percent under their binding caps; the Matriz
// da Ribeira Grande is also capped at 5,000 triangles in
// w289.test.js, and the Misericordia da Ribeira Grande keeps only
// 7.6% under its round 53 cap). Binding caps enforced here are the
// minima of (a) 125% of the pre-edit counts measured with the CPU
// fixture at every preset and tier before any edit (embedded below)
// and (b) the recorded caps: the Ember S0 R57 caps for the Senhora
// da Paz (1605 near at low, 2345 near at medium/high/ultra, tiers
// 995/1405 and 305/755 beyond). The other four models carry only
// the generic decreasing 6000-triangle starter budgets of
// w346-r16 (Frade, Santana) and w346-r2 (Pico Vermelho, Ilheu de
// Cima), weaker than the 125% allowance here. Additions are gated
// to the near tier and partition existing wall bands, drum facets
// or sail lattices on the surveyed planes, reusing the existing
// material batches: draws, materials, registered peaks and local
// bounds are unchanged and no new terrain contact is introduced.
const IDS = [
  'ermida-da-senhora-da-paz',
  'moinho-do-frade',
  'moinho-do-pico-vermelho',
  'casas-de-santana',
  'farol-do-ilheu-de-cima',
];
const PRESETS = ['low', 'medium', 'high', 'ultra'];
// bounds shared by every preset, per tier: [minX,minY,minZ,maxX,maxY,maxZ]
// triangles/caps per preset: [preset] -> [tier0, tier1, tier2]
// grown[preset]: the near tier gained triangles in that preset.
const MODELS = {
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
      low: [1284, 796, 244], medium: [2110, 1124, 604],
      high: [2110, 1124, 604], ultra: [2110, 1124, 604],
    },
    caps: {
      low: [1605, 995, 305], medium: [2345, 1405, 755],
      high: [2345, 1405, 755], ultra: [2345, 1405, 755],
    },
  },
  'moinho-do-frade': {
    materials: ['basalt', 'dark', 'red', 'white'],
    peak: 11,
    bounds: [
      [-3.21, -0.57, -3.21, 3.12, 11, 3.14],
      [-3.21, -0.57, -3.21, 3.12, 11, 3.14],
      [-3.21, -0.57, -3.21, 3.12, 11, 3.14],
    ],
    draws: [4, 4, 4],
    grown: { low: false, medium: false, high: false, ultra: false },
    triangles: {
      low: [770, 538, 354], medium: [770, 538, 354],
      high: [770, 538, 354], ultra: [770, 538, 354],
    },
    caps: {
      low: [962.5, 672.5, 442.5], medium: [962.5, 672.5, 442.5],
      high: [962.5, 672.5, 442.5], ultra: [962.5, 672.5, 442.5],
    },
  },
  'moinho-do-pico-vermelho': {
    materials: ['basalt', 'dark', 'red', 'white'],
    peak: 5.65,
    bounds: [
      [-2.869, -0.72, -2.82, 2.884, 5.65, 2.823],
      [-2.869, -0.72, -2.82, 2.884, 5.65, 2.823],
      [-2.869, -0.72, -2.82, 2.884, 5.65, 2.823],
    ],
    draws: [4, 4, 4],
    grown: { low: false, medium: false, high: false, ultra: false },
    triangles: {
      low: [900, 412, 308], medium: [900, 412, 308],
      high: [900, 412, 308], ultra: [900, 412, 308],
    },
    caps: {
      low: [1125, 515, 385], medium: [1125, 515, 385],
      high: [1125, 515, 385], ultra: [1125, 515, 385],
    },
  },
  'casas-de-santana': {
    materials: ['blue', 'red', 'thatch', 'white'],
    peak: 5.73,
    bounds: [
      [-3.73, -1.76, -31.71, 73.09, 5.73, 3.36],
      [-3.73, -1.76, -31.71, 73.09, 5.73, 3.36],
      [-3.73, -1.76, -31.71, 73.09, 5.73, 3.36],
    ],
    draws: [20, 20, 20],
    grown: { low: false, medium: false, high: false, ultra: false },
    triangles: {
      low: [940, 720, 560], medium: [1000, 720, 560],
      high: [1060, 720, 560], ultra: [1060, 720, 560],
    },
    caps: {
      low: [1175, 900, 700], medium: [1250, 900, 700],
      high: [1325, 900, 700], ultra: [1325, 900, 700],
    },
  },
  'farol-do-ilheu-de-cima': {
    materials: ['basalt', 'dark', 'tile', 'white'],
    peak: 15,
    bounds: [
      [-14.66, -20.18, -21.89, 15.59, 15, 13.18],
      [-14.66, -20.18, -21.89, 15.59, 15, 13.18],
      [-14.66, -20.18, -21.89, 15.59, 15, 13.18],
    ],
    draws: [4, 4, 4],
    grown: { low: false, medium: false, high: false, ultra: false },
    triangles: {
      low: [1536, 548, 178], medium: [1536, 548, 178],
      high: [1536, 548, 178], ultra: [1536, 548, 178],
    },
    caps: {
      low: [1920, 685, 222.5], medium: [1920, 685, 222.5],
      high: [1920, 685, 222.5], ultra: [1920, 685, 222.5],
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
  test(`Ember S0 R58 ${id}: detail pass stays in budget with footprint and peak preserved`, () => {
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

test('Ember S0 R58 cameras stand 30 to 60 metres from each front target', () => {
  const cameras = validateCameras(
    JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-ilhas-s0-r58.json', import.meta.url), 'utf8')),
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
