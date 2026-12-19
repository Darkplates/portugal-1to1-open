import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { THREE } from './three-fixture.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';

// Ember swarm round 52, slot 0 (ilhas). The five lowest-density built
// models in this slot's files that no earlier round polished (replay of
// test/landmarks-ilhas/w346-r25-scan.mjs by triangles per footprint m2:
// São Pedro de Ponta Delgada 1.32, Santíssimo Salvador da Horta 1.34,
// São Jorge da Madeira 1.48, São Nicolau 2.94, Santa Maria Madalena
// 3.32; the only lower entry, Furna do Enxofre, is a natural site).
// None of the five appears in any w346-r23/r24/r25/r26/r27/r28 or
// Ember r1/r2/r5/r6/r7/r8/r10 baseline, so no recorded former-count cap
// binds them beyond the generic budgets; the binding cap enforced here
// is 125% of the pre-edit counts measured with the CPU fixture at every
// preset and tier before any edit (embedded below as
// [triangles, draws, peak, minX, minY, minZ, maxX, maxY, maxZ] per tier).
// Additions partition existing wall bands on the surveyed plane or
// segment existing proud courses in place, near tier only (Madalena at
// every preset, the parish churches at high/ultra only), reusing the
// existing material batches: draws, materials, registered peaks and
// local bounds are unchanged and no new terrain contact is introduced.
const IDS = ["igreja-de-sao-pedro-ponta-delgada","igreja-do-santissimo-salvador-horta","igreja-matriz-de-sao-jorge-madeira","igreja-de-sao-nicolau","igreja-de-santa-maria-madalena"];
const PRESETS = ["low","medium","high","ultra"];
const BASE = {"igreja-de-sao-pedro-ponta-delgada":{"materials":["basalt","dark","tile","white"],"presets":{"low":[[873,4,21,-22.33,-1.2,-12.93,21.37,21,13.72],[579,4,21,-22.33,-1.2,-12.93,21.37,21,13.72],[181,4,21,-22.33,-1.2,-12.93,21.37,21,13.72]],"medium":[[873,4,21,-22.33,-1.2,-12.93,21.37,21,13.72],[579,4,21,-22.33,-1.2,-12.93,21.37,21,13.72],[181,4,21,-22.33,-1.2,-12.93,21.37,21,13.72]],"high":[[1085,4,21,-22.33,-1.2,-12.93,21.37,21,13.72],[579,4,21,-22.33,-1.2,-12.93,21.37,21,13.72],[181,4,21,-22.33,-1.2,-12.93,21.37,21,13.72]],"ultra":[[1085,4,21,-22.33,-1.2,-12.93,21.37,21,13.72],[579,4,21,-22.33,-1.2,-12.93,21.37,21,13.72],[181,4,21,-22.33,-1.2,-12.93,21.37,21,13.72]]}},"igreja-do-santissimo-salvador-horta":{"materials":["basalt","dark","tile","white"],"presets":{"low":[[1502,4,25,-21.56,-1.2,-26.7,21.6,25,26.95],[824,4,25,-21.56,-1.2,-26.7,21.6,25,26.95],[224,4,25,-21.56,-1.2,-26.7,21.6,25,26.95]],"medium":[[1502,4,25,-21.56,-1.2,-26.7,21.6,25,26.95],[824,4,25,-21.56,-1.2,-26.7,21.6,25,26.95],[224,4,25,-21.56,-1.2,-26.7,21.6,25,26.95]],"high":[[1830,4,25,-21.56,-1.2,-26.7,21.6,25,26.95],[864,4,25,-21.56,-1.2,-26.7,21.6,25,26.95],[224,4,25,-21.56,-1.2,-26.7,21.6,25,26.95]],"ultra":[[1830,4,25,-21.56,-1.2,-26.7,21.6,25,26.95],[864,4,25,-21.56,-1.2,-26.7,21.6,25,26.95],[224,4,25,-21.56,-1.2,-26.7,21.6,25,26.95]]}},"igreja-matriz-de-sao-jorge-madeira":{"materials":["basalt","dark","tile","white"],"presets":{"low":[[1077,4,24,-14.9,-1.2,-19.98,12.55,24,23.82],[655,4,24,-14.9,-1.2,-19.98,12.55,24,23.82],[161,4,24,-14.9,-1.2,-19.98,12.55,24,23.82]],"medium":[[1077,4,24,-14.9,-1.2,-19.98,12.55,24,23.82],[655,4,24,-14.9,-1.2,-19.98,12.55,24,23.82],[161,4,24,-14.9,-1.2,-19.98,12.55,24,23.82]],"high":[[1355,4,24,-14.9,-1.2,-19.98,12.55,24,23.82],[665,4,24,-14.9,-1.2,-19.98,12.55,24,23.82],[161,4,24,-14.9,-1.2,-19.98,12.55,24,23.82]],"ultra":[[1355,4,24,-14.9,-1.2,-19.98,12.55,24,23.82],[665,4,24,-14.9,-1.2,-19.98,12.55,24,23.82],[161,4,24,-14.9,-1.2,-19.98,12.55,24,23.82]]}},"igreja-de-sao-nicolau":{"materials":["dark","tile","trim","white"],"presets":{"low":[[1005,4,17.5,-8.77,-1.2,-12.49,10.86,17.5,14],[413,4,17.5,-8.77,-1.2,-12.49,10.86,17.5,14],[107,4,17.5,-8.77,-1.2,-12.49,10.86,17.5,14]],"medium":[[1005,4,17.5,-8.77,-1.2,-12.49,10.86,17.5,14],[413,4,17.5,-8.77,-1.2,-12.49,10.86,17.5,14],[107,4,17.5,-8.77,-1.2,-12.49,10.86,17.5,14]],"high":[[1005,4,17.5,-8.77,-1.2,-12.49,10.86,17.5,14],[413,4,17.5,-8.77,-1.2,-12.49,10.86,17.5,14],[107,4,17.5,-8.77,-1.2,-12.49,10.86,17.5,14]],"ultra":[[1005,4,17.5,-8.77,-1.2,-12.49,10.86,17.5,14],[413,4,17.5,-8.77,-1.2,-12.49,10.86,17.5,14],[107,4,17.5,-8.77,-1.2,-12.49,10.86,17.5,14]]}},"igreja-de-santa-maria-madalena":{"materials":["dark","tile","trim","white"],"presets":{"low":[[2547,4,25,-14.96,-1.15,-23.64,15.61,25,21.79],[1085,4,25,-14.96,-1.15,-23.64,15.61,25,21.79],[661,4,25,-14.96,-1.15,-23.64,15.61,25,21.79]],"medium":[[2547,4,25,-14.96,-1.15,-23.64,15.61,25,21.79],[1085,4,25,-14.96,-1.15,-23.64,15.61,25,21.79],[661,4,25,-14.96,-1.15,-23.64,15.61,25,21.79]],"high":[[2547,4,25,-14.96,-1.15,-23.64,15.61,25,21.79],[1085,4,25,-14.96,-1.15,-23.64,15.61,25,21.79],[661,4,25,-14.96,-1.15,-23.64,15.61,25,21.79]],"ultra":[[2547,4,25,-14.96,-1.15,-23.64,15.61,25,21.79],[1085,4,25,-14.96,-1.15,-23.64,15.61,25,21.79],[661,4,25,-14.96,-1.15,-23.64,15.61,25,21.79]]}}};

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
  test(`Ember S0 R52 ${id}: detail pass stays in budget with footprint and peak preserved`, () => {
    for (const quality of PRESETS) {
      for (let tier = 0; tier < 3; tier++) {
        const [tri, draws, peak, ...bounds] = BASE[id].presets[quality][tier];
        const bMin = bounds.slice(0, 3), bMax = bounds.slice(3);
        const now = measureBounds(id, quality, tier);
        assert.ok(now.triangles <= tri * 1.25,
          `${quality} tier ${tier}: ${now.triangles} > 125% of ${tri}`);
        if (quality === 'high' && tier === 0)
          assert.ok(now.triangles >= tri, `${quality} tier ${tier}: detail pass added nothing`);
        assert.equal(now.draws, draws, `${quality} tier ${tier}: draw calls changed`);
        assert.deepEqual(now.materials, BASE[id].materials, `${quality} tier ${tier}: materials changed`);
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

test('Ember S0 R52 cameras stand 30 to 60 metres from each front target', () => {
  const cameras = validateCameras(
    JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-ilhas-s0-r52.json', import.meta.url), 'utf8')),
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
