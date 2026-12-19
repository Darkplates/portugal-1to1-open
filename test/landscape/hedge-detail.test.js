import assert from 'node:assert/strict';
import test from 'node:test';
import { GREENERY_MESHES, HEDGE_BLOCK, greeneryMesh, hedgeDetailEnabled } from '../../client/landscape/greenery-mesh.js';

const HEDGE = 8;

test('sheared hedge segments overlap along the path and keep the lower tiers', async () => {
  assert.ok(hedgeDetailEnabled());
  globalThis.PORTUGAL_HEDGE_DETAIL = 0;
  try {
    assert.equal(hedgeDetailEnabled(), false);
    // The mesh tables are built at module load; a fresh instance sees the switch.
    const legacy = await import('../../client/landscape/greenery-mesh.js?hedge-off');
    for (const quality of ['high', 'ultra']) {
      assert.notDeepEqual(legacy.greeneryMesh(HEDGE, quality), greeneryMesh(HEDGE, quality));
    }
    assert.deepEqual(legacy.GREENERY_MESHES, GREENERY_MESHES);
  } finally { delete globalThis.PORTUGAL_HEDGE_DETAIL; }
  for (const quality of ['low', 'medium']) assert.equal(greeneryMesh(HEDGE, quality), GREENERY_MESHES[HEDGE]);
  // Instances are 0.81 wide on a 0.74 m pitch.
  assert.ok(2 * HEDGE_BLOCK.halfLength * 0.81 > 0.74);
  for (const quality of ['high', 'ultra']) {
    const mesh = greeneryMesh(HEDGE, quality);
    let top = 0, flat = 0, body = 0;
    for (let i = 0; i < mesh.length; i += 10) {
      if (mesh[i + 9] !== .375) continue;
      body++;
      top = Math.max(top, mesh[i + 1]);
      if (mesh[i + 4] > .95 && mesh[i + 1] > HEDGE_BLOCK.top - .05) flat++;
    }
    assert.ok(Math.abs(top - HEDGE_BLOCK.top) < .02, quality);
    assert.ok(flat > body / 20, `${quality} keeps a sheared top (${flat}/${body})`);
  }
});

test('sheared hedge segments keep a narrow tint range', async () => {
  const { greeneryInstance } = await import('../../client/landscape/greenery-mesh.js');
  const site = { e: 10, n: 20, h: 3, yaw: .4, width: .81, depth: .67, height: .53, kind: 27, flowers: 0, reach: 40 };
  const anchor = { e: 0, n: 0 };
  const tint = (seed, sheared) => greeneryInstance({ ...site, seed }, anchor, 0, sheared).pigment[1];
  assert.deepEqual(greeneryInstance({ ...site, seed: .3 }, anchor), greeneryInstance({ ...site, seed: .3 }, anchor, 0, false));
  assert.ok(tint(1, true) / tint(0, true) < 1.11);
  assert.ok(tint(1, false) / tint(0, false) > 1.4);
});

test('a sheared hedge segment leans with the ground and takes the tint of its run', async () => {
  const { greeneryInstance } = await import('../../client/landscape/greenery-mesh.js');
  const site = { e: 10, n: 20, h: 3, yaw: .4, width: .81, depth: .67, height: .53, kind: 27, flowers: 0, reach: 40,
    seed: .3, slope: .2, level: 3.4, run: .5 };
  const anchor = { e: 0, n: 0 };
  const flat = greeneryInstance(site, anchor, 0, false), leaning = greeneryInstance(site, anchor, 0, true);
  // The other tiers ignore the slope fields: their segments stay level at the sampled height.
  assert.equal(flat.matrix[1], 0);
  assert.equal(flat.matrix[13], 3);
  assert.ok(Math.abs(leaning.matrix[1] - .2 * .81) < 1e-9);
  assert.equal(leaning.matrix[13], 3.4);
  assert.equal(greeneryInstance({ ...site, slope: 4 }, anchor, 0, true).matrix[1], .6 * .81);
  // Two segments of one run differ by 2% at most; two runs may differ by up to 8%.
  const tint = (seed, run) => greeneryInstance({ ...site, seed, run }, anchor, 0, true).pigment[1];
  assert.ok(tint(1, .5) / tint(0, .5) < 1.03);
  assert.ok(tint(.3, .77) / tint(.3, .42) > 1.02);
});
