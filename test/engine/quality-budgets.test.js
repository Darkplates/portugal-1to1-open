import assert from 'node:assert/strict';
import test from 'node:test';
import { QUALITY_BUDGET_MULTIPLIERS, scale, scaleProfiles } from '../../client/engine/quality-budgets.js';
import { TILE_BUDGET_MB } from '../../client/engine/settings.js';
import { PRESETS as DECOR } from '../../client/decor/batches.js';
import { GREENERY_QUALITY } from '../../client/landscape/greenery.js';
import { QUALITY as LIFE } from '../../client/life/simulation.js';
import { HIGH_WALKER_TRIANGLES } from '../../client/life/walker-lod.js';

test('Low and Medium keep their own budgets and Ultra uses the High baseline', () => {
  const values = { low: 3, medium: 7, high: 11, ultra: 13 };
  assert.deepEqual(Object.keys(QUALITY_BUDGET_MULTIPLIERS).map(tier => scale(values, tier)), [3, 7, 22, 44]);
  assert.equal(scale(values, 'toString'), 22);
  assert.deepEqual(TILE_BUDGET_MB, { low: 512, medium: 896, high: 3072, ultra: 6144 });
});

test('scaling a geometry profile preserves the other tier settings', () => {
  const profiles = { low: { cap: 3 }, medium: { cap: 7 }, high: { cap: 11, draws: 19 }, ultra: { draws: 20 } };
  assert.deepEqual(scaleProfiles(profiles, ['cap']), {
    low: { cap: 3 }, medium: { cap: 7 }, high: { cap: 22, draws: 19 }, ultra: { cap: 44, draws: 20 },
  });
  assert.equal(profiles.high.cap, 11);
});

test('Decor, Landscape and Life consume the central tier budgets', () => {
  assert.deepEqual(Object.values(DECOR).map(tier => [tier.triangles, tier.detail, tier.distance]), [
    [14_000, .35, 80], [33_000, .65, 125], [120_000, 2, 360], [240_000, 4, 720],
  ]);
  assert.deepEqual(Object.values(GREENERY_QUALITY).map(tier => [tier.density, tier.limits[0]]), [
    [.34, 2100], [.67, 6600], [2, 32_000], [4, 64_000],
  ]);
  assert.deepEqual(Object.values(LIFE).map(tier => [tier.vehicles, tier.walkers]), [
    [45, 140], [130, 500], [600, 3000], [1200, 6000],
  ]);
  assert.equal(HIGH_WALKER_TRIANGLES, 151_098);
});
