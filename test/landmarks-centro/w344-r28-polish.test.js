import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import baseline from './w344-r28-baseline.json' with { type: 'json' };
import { scan } from './w344-r28-scan.mjs';

const ids = baseline.map(row => row.id);
const surveyFields = ['lat', 'lon', 'rotationDeg', 'heightM', 'heightRef', 'footprint', 'area'];

test('the eight Centre polish models retain their survey and meet the Round 28 budgets', {
  skip: !existsSync('data/tiles-v10/manifest.json'),
}, async () => {
  assert.equal(new Set(ids).size, 8);
  const first = await scan({ ids });
  assert.deepEqual(first, await scan({ ids }));
  for (const before of baseline) {
    const after = first.find(row => row.id === before.id);
    assert.ok(after, before.id);
    for (const field of surveyFields) assert.equal(after[field], before[field], `${before.id} ${field}`);
    assert.notEqual(after.tier[0].digest, before.tier[0].digest, `${before.id} should have changed`);
    for (const [i, tier] of after.tier.entries()) {
      assert.ok(tier.draws <= before.tier[i].draws, `${before.id} tier ${i} drew ${tier.draws}`);
      assert.ok(tier.triangles <= Math.floor(1.25 * before.tier[i].triangles),
        `${before.id} tier ${i} used ${tier.triangles} triangles`);
    }
  }
});
