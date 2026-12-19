import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { THREE } from './three-fixture.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';

// Ember swarm round 72, slot 0 (ilhas). Detail pass on the five
// lowest-density built models defined in this slot's files that still
// have usable headroom under their recorded caps, replaying
// test/landmarks-ilhas/w346-r25-scan.mjs by near-tier triangles per
// footprint m2: Farol da Ribeirinha 6.92, Igreja de Sao Pedro do
// Funchal 9.83, Pacos do Concelho da Ribeira Grande 13.55, Convento
// da Esperanca 19.02 and Casas Tipicas de Santana 50.52. Lower-density
// entries in this slot's files are exact-locked by w346-r23/r24,
// natural sites, transport or monuments under 10 m2, or sit within
// token headroom of a recorded cap (Aerogare +2.3, Camara de Angra
// +3.8, Palacio de Santana +6.3, Igreja do Porto da Cruz +5.5, Palacio
// da Fonte Bela +44.3, Teatro Baltazar Dias +40.3, Octant +53, Museu
// da Baleia +34, Casa da Luz +11, Museu de Angra +22, Sao Pedro de
// Ponta Delgada +15, Igreja Inglesa +18, Sao Bento +43, Capela dos
// Milagres +22, Vila Baleira +9, Capela das Vitorias +30, Terra Nostra
// +56.5, Museu CR7 +37, Misericordia da Ribeira Grande +14.5 and the
// r55/r58 lighthouses, windmills and Santana neighbours as documented
// in rounds 70-71). Binding caps enforced here are the minima recorded
// in the existing tests: Ember S0 R55 for Farol da Ribeirinha (3140
// near), Ember S0 R56/R57 for Sao Pedro do Funchal (2566.25 low/med,
// 4601.25 high/ultra), Ember S0 R56 / w346-r28 for Pacos da Ribeira
// Grande (3838.75), Ember S0 R57 for Convento da Esperanca (3508.75
// low/med, 5683.75 high/ultra) and Ember S0 R58 for Santana (1175 low,
// 1250 medium, 1325 high/ultra). Additions are gated to the near tier,
// partition existing wall bands or crown the pedimented fronts on the
// surveyed planes, stay inside the OSM rings and reuse the existing
// material batches: draws, materials, registered peaks and local bounds
// are unchanged and no new terrain contact is introduced.
const IDS = [
  'farol-da-ribeirinha',
  'igreja-de-sao-pedro-funchal',
  'pacos-do-concelho-da-ribeira-grande',
  'convento-da-esperanca',
  'casas-de-santana',
];
const PRESETS = ['low', 'medium', 'high', 'ultra'];
// pre: near/middle/far triangles before this round; cap: binding caps;
// bounds: [minX,minY,minZ,maxX,maxY,maxZ] shared by every preset and tier.
const MODELS = {
  'farol-da-ribeirinha': {
    materials: ['dark', 'red', 'ruin', 'white'],
    peak: 8.7345,
    bounds: [-13.58, -2.14, -20.45, 13.67, 8.7345, 14.72],
    draws: [4, 4, 4],
    pre: {
      low: [2512, 910, 410], medium: [2512, 910, 410],
      high: [2512, 910, 410], ultra: [2512, 910, 410],
    },
    caps: {
      low: [3140, 1137.5, 512.5], medium: [3140, 1137.5, 512.5],
      high: [3140, 1137.5, 512.5], ultra: [3140, 1137.5, 512.5],
    },
  },
  'igreja-de-sao-pedro-funchal': {
    materials: ['basalt', 'dark', 'tile', 'white'],
    peak: 23,
    bounds: [-18.36, -1.89, -11.67, 14.76, 23, 8.19],
    draws: [4, 4, 4],
    pre: {
      low: [2053, 493, 301], medium: [2053, 493, 301],
      high: [3681, 493, 301], ultra: [3681, 493, 301],
    },
    caps: {
      low: [2566.25, 616.25, 376.25], medium: [2566.25, 616.25, 376.25],
      high: [4601.25, 616.25, 376.25], ultra: [4601.25, 616.25, 376.25],
    },
  },
  'pacos-do-concelho-da-ribeira-grande': {
    materials: ['basalt', 'dark', 'tile', 'white'],
    peak: 17.8,
    bounds: [-8.764, -3.65, -7.396, 11.6202, 17.8, 8.425],
    draws: [6, 6, 6],
    pre: {
      low: [3111, 2255, 1819], medium: [3111, 2255, 1819],
      high: [3111, 2255, 1819], ultra: [3111, 2255, 1819],
    },
    caps: {
      low: [3838.75, 2768.75, 2223.75], medium: [3838.75, 2768.75, 2223.75],
      high: [3838.75, 2768.75, 2223.75], ultra: [3838.75, 2768.75, 2223.75],
    },
  },
  'convento-da-esperanca': {
    materials: ['basalt', 'dark', 'tile', 'white'],
    peak: 18,
    bounds: [-68.41, -2.3, -61.61, 19.65, 18, 41.85],
    draws: [4, 4, 4],
    pre: {
      low: [2807, 1083, 519], medium: [2807, 1083, 519],
      high: [4547, 1083, 519], ultra: [4547, 1083, 519],
    },
    caps: {
      low: [3508.75, 1353.75, 648.75], medium: [3508.75, 1353.75, 648.75],
      high: [5683.75, 1353.75, 648.75], ultra: [5683.75, 1353.75, 648.75],
    },
  },
  'casas-de-santana': {
    materials: ['blue', 'red', 'thatch', 'white'],
    peak: 5.73,
    bounds: [-3.73, -1.76, -31.71, 73.09, 5.73, 3.36],
    draws: [20, 20, 20],
    pre: {
      low: [940, 720, 560], medium: [1000, 720, 560],
      high: [1060, 720, 560], ultra: [1060, 720, 560],
    },
    caps: {
      low: [1175, 900, 700], medium: [1250, 900, 700],
      high: [1325, 900, 700], ultra: [1325, 900, 700],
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
  test(`Ember S0 R72 ${id}: detail pass stays in budget with footprint and peak preserved`, () => {
    const model = MODELS[id];
    const [bMinX, bMinY, bMinZ, bMaxX, bMaxY, bMaxZ] = model.bounds;
    for (const quality of PRESETS) {
      for (let tier = 0; tier < 3; tier++) {
        const pre = model.pre[quality][tier];
        const cap = model.caps[quality][tier];
        const now = measureBounds(id, quality, tier);
        assert.ok(now.triangles <= pre * 1.25,
          `${quality} tier ${tier}: ${now.triangles} > 125% of ${pre}`);
        assert.ok(now.triangles <= cap,
          `${quality} tier ${tier}: ${now.triangles} > recorded cap ${cap}`);
        if (tier === 0)
          assert.ok(now.triangles >= pre, `${quality} tier ${tier}: detail pass added nothing`);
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

test('Ember S0 R72 cameras stand 30 to 60 metres from each front target', () => {
  const cameras = validateCameras(
    JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-ilhas-s0-r72.json', import.meta.url), 'utf8')),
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
