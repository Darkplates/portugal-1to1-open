import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { LANDMARKS } from '../../client/landmarks/ilhas/index.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { IDS, PRESETS, TIERED, measureBounds } from './ember-r8-baseline.mjs';

const baseline = JSON.parse(readFileSync(new URL('./ember-r8-baseline.json', import.meta.url), 'utf8'));

// Former-count budgets still enforced by the Round 26/27 fixtures for
// four of these models: 125% of the pre-polish counts recorded there.
const formerBudgets = new Map([
  ['museu-carlos-machado-santo-andre', JSON.parse(readFileSync(new URL('./w346-r26-baseline.json', import.meta.url), 'utf8')).budgets],
  ['assembleia-legislativa-dos-acores', JSON.parse(readFileSync(new URL('./w346-r27-baseline.json', import.meta.url), 'utf8')).budgets],
  ['octant-ponta-delgada', JSON.parse(readFileSync(new URL('./w346-r27-baseline.json', import.meta.url), 'utf8')).budgets],
  ['teatro-angrense', JSON.parse(readFileSync(new URL('./w346-r27-baseline.json', import.meta.url), 'utf8')).budgets],
]);

for (const id of IDS) {
  test(`Ember R8 ${id}: detail pass stays in budget with footprint and peak preserved`, () => {
    for (const quality of PRESETS) {
      const levels = TIERED.has(id) ? [0, 1, 2] : [0];
      for (const tier of levels) {
        const base = baseline[id][quality][tier];
        const now = measureBounds(id, quality, TIERED.has(id) ? tier : undefined);
        assert.ok(now.triangles <= base.triangles * 1.25,
          `${quality} tier ${tier}: ${now.triangles} > 125% of ${base.triangles}`);
        const former = formerBudgets.get(id)?.[id]?.[quality]?.[tier]?.[0];
        if (former) assert.ok(now.triangles <= former * 1.25,
          `${quality} tier ${tier}: ${now.triangles} > 125% of former ${former}`);
        assert.equal(now.draws, base.draws, `${quality} tier ${tier}: draw calls changed`);
        assert.deepEqual(now.materials, base.materials, `${quality} tier ${tier}: materials changed`);
        // Registered peak and OSM footprint stay put: the pass partitions
        // existing wall bands on the surveyed plane (or segments existing
        // proud courses in place), so local bounds may grow at most by
        // the proud trim depth already used by neighbouring relief.
        assert.ok(Math.abs(now.peak - base.peak) < 0.011,
          `${quality} tier ${tier}: peak ${now.peak} vs ${base.peak}`);
        const growX = Math.max(base.min[0] - now.min[0], now.max[0] - base.max[0], 0);
        const growZ = Math.max(base.min[2] - now.min[2], now.max[2] - base.max[2], 0);
        assert.ok(growX <= 0.15 && growZ <= 0.15,
          `${quality} tier ${tier}: footprint grew ${growX.toFixed(3)} x ${growZ.toFixed(3)} m`);
        const again = measureBounds(id, quality, TIERED.has(id) ? tier : undefined);
        assert.deepEqual(
          [again.triangles, again.draws, again.min, again.max],
          [now.triangles, now.draws, now.min, now.max],
          `${quality} tier ${tier}: rebuild is not deterministic`);
      }
    }
  });
}

test('Ember R8 cameras stand 30 to 60 metres from each front target', () => {
  const cameras = validateCameras(
    JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ember-ilhas-r8.json', import.meta.url), 'utf8')),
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
