import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { THREE } from './three-fixture.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';

// Ember swarm round 81, slot 2 (ilhas). Detail pass on the three
// eligible built models in this slot's files with the lowest current
// LOD0 density and usable headroom: Museu Carlos Machado 2.33 tri/m2,
// Igreja das Angustias 7.04 and Capela de Santa Catarina 7.54. Lower
// entries in this slot's files are pinned by exact geometry fixtures
// (piquinho revised digests for non-w346 layouts, w346-r23/r24 exact
// budgets), by the Round 26 ranking fixture (palacio-da-fonte-bela,
// igreja-do-porto-da-cruz, termas-do-carapacho), or retain only token
// headroom. Binding caps enforced here are the minima of 125% of the
// pre-edit counts embedded below and the recorded caps: w346-r26 /
// Ember R8 / Ember S0 R71 for Museu Carlos Machado (5532.5 near),
// w346-r28, Ember S0 R56 and the w346-r2 6000 near-tier budget for
// Igreja das Angustias (6000 near, strict < 6000), and w346-r28 / Ember
// S0 R55 for Capela de Santa Catarina (1207.5 near). Additions are gated to the near tier
// (tier 0) and partition the surveyed wall plane or recess inside it:
// draws, materials, registered peaks and local bounds are unchanged
// and no new terrain contact is introduced.
const IDS = [
  'museu-carlos-machado-santo-andre',
  'igreja-das-angustias-horta',
  'capela-de-santa-catarina-funchal',
];
const PRESETS = ['low', 'medium', 'high', 'ultra'];
// before/caps per preset: [tier0, tier1, tier2].
// bounds per tier: [minX, minY, minZ, maxX, maxY, maxZ].
const MODELS = {
  'museu-carlos-machado-santo-andre': {
    materials: ['basalt', 'dark', 'tile', 'white'],
    peak: 11.85,
    bounds: [
      [-33.077, -3.9774, -43.022, 22.892, 11.85, 27.979],
      [-33.077, -3.9774, -43.022, 22.892, 11.85, 27.979],
      [-33.077, -3.9774, -43.022, 22.892, 11.85, 27.979],
    ],
    draws: [4, 4, 4],
    before: {
      low: [4858, 2814, 674], medium: [4858, 2814, 674],
      high: [4858, 2814, 674], ultra: [4858, 2814, 674],
    },
    caps: {
      low: [5532.5, 3322.5, 735], medium: [5532.5, 3322.5, 735],
      high: [5532.5, 3322.5, 735], ultra: [5532.5, 3322.5, 735],
    },
  },
  'igreja-das-angustias-horta': {
    materials: ['basalt', 'dark', 'tile', 'white'],
    peak: 10.9,
    bounds: [
      [-12.787, -2.381, -23.711, 11.854, 10.9, 19.734],
      [-12.787, -2.381, -23.711, 11.854, 10.9, 19.734],
      [-12.787, -2.381, -23.711, 11.854, 10.9, 19.734],
    ],
    draws: [4, 4, 4],
    before: {
      low: [5483, 2531, 567], medium: [5483, 2531, 567],
      high: [5483, 2531, 567], ultra: [5483, 2531, 567],
    },
    caps: {
      low: [6000, 3073.75, 623.75], medium: [6000, 3073.75, 623.75],
      high: [6000, 3073.75, 623.75], ultra: [6000, 3073.75, 623.75],
    },
  },
  'capela-de-santa-catarina-funchal': {
    materials: ['basalt', 'dark', 'tile', 'white'],
    peak: 5.59,
    bounds: [
      [-4.295, -2.5754, -10.004, 5.356, 5.59, 8.546],
      [-4.295, -2.5754, -10.004, 5.356, 5.59, 8.546],
      [-4.295, -2.5754, -10.004, 5.356, 5.59, 8.546],
    ],
    draws: [4, 4, 4],
    before: {
      low: [1014, 566, 330], medium: [1014, 566, 330],
      high: [1014, 566, 330], ultra: [1014, 566, 330],
    },
    caps: {
      low: [1207.5, 667.5, 382.5], medium: [1207.5, 667.5, 382.5],
      high: [1207.5, 667.5, 382.5], ultra: [1207.5, 667.5, 382.5],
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
  test(`Ember S2 R81 ${id}: detail pass stays in budget with footprint and peak preserved`, () => {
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
        if (id === 'igreja-das-angustias-horta' && tier === 0)
          assert.ok(now.triangles < 6000, `${quality} tier 0: ${now.triangles} >= w346-r2 budget`);
        if (tier === 0) assert.ok(now.triangles > before,
          `${quality} tier 0: detail pass added nothing`);
        else assert.equal(now.triangles, before,
          `${quality} tier ${tier}: outer LOD changed`);
        assert.equal(now.draws, model.draws[tier], `${quality} tier ${tier}: draw calls changed`);
        assert.deepEqual(now.materials, model.materials, `${quality} tier ${tier}: materials changed`);
        assert.ok(Math.abs(now.peak - model.peak) < 0.011,
          `${quality} tier ${tier}: peak ${now.peak} vs ${model.peak}`);
        for (const [value, expected, name] of [
          [now.min[0], bMinX, 'minX'], [now.min[1], bMinY, 'minY'], [now.min[2], bMinZ, 'minZ'],
          [now.max[0], bMaxX, 'maxX'], [now.max[1], bMaxY, 'maxY'], [now.max[2], bMaxZ, 'maxZ'],
        ]) {
          assert.ok(Math.abs(value - expected) <= 0.01,
            `${quality} tier ${tier}: ${name} ${value} vs ${expected}`);
        }
        const again = measureBounds(id, quality, tier);
        assert.deepEqual(
          [again.triangles, again.draws, again.min, again.max, again.materials],
          [now.triangles, now.draws, now.min, now.max, now.materials],
          `${quality} tier ${tier}: rebuild is not deterministic`);
      }
    }
  });
}

test('Ember S2 R81 cameras stand 30 to 60 metres from each front target', () => {
  const cameras = validateCameras(
    JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-ilhas-s2-r81.json', import.meta.url), 'utf8')),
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
