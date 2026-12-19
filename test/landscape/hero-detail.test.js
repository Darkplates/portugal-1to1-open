import assert from 'node:assert/strict';
import test from 'node:test';
import { MODEL } from '../../client/landscape/build.js';
import { COVER } from '../../client/landscape/biomes.js';
import { modelData } from '../../client/landscape/models.js';
import { planScatter } from '../../client/landscape/plugin.js';

const catalogue = modelData();

test('a Monsanto corestone has a convex profile in every direction', () => {
  const { positions } = catalogue[MODEL.TOR];
  for (let i = 0; i < positions.length; i += 9) {
    const [a, b, c] = [0, 3, 6].map(k => positions.subarray(i + k, i + k + 3));
    const [ux, uy, uz] = b.map((v, k) => v - a[k]);
    const [vx, vy, vz] = c.map((v, k) => v - a[k]);
    const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (let j = 0; j < positions.length; j += 3) {
      const signed = nx * (positions[j] - a[0]) + ny * (positions[j + 1] - a[1]) + nz * (positions[j + 2] - a[2]);
      assert.ok(signed < 1e-7, 'a vertex lies outside a supporting face plane');
    }
  }
});

test('chestnuts use a smooth, shaded crown from eye height through middle distance', () => {
  const far = catalogue[MODEL.ORCHARD], near = catalogue[MODEL.CHESTNUT_NEAR];
  assert.ok(near.tris <= far.tris);
  const underside = [], top = [];
  for (const [i, part] of near.parts.entries()) {
    if (part !== 1) continue;
    if (near.normals[3 * i + 1] < -0.5) underside.push(near.colors[3 * i]);
    if (near.normals[3 * i + 1] > 0.9) top.push(near.colors[3 * i]);
  }
  assert.ok(underside.length && top.length);
  assert.ok(Math.max(...underside) < Math.min(...top));
  assert.ok(near.normals.every(Number.isFinite));
  const entries = [{ zone: 0, originX: 0, originY: 0, size: 512, groups: [{ model: MODEL.ORCHARD,
    values: Float32Array.of(256, 200, -256, 0, 7, 9.5, 6.5, COVER.CHESTNUT, 0.2, 0,
      257, 200, -256, 0, 7, 9.5, 6.5, COVER.PEAR, 0.2, 0) }] }];
  const view = { zone: 0, e: 256, n: 256, h: 205.7 };
  const close = planScatter(entries, view, 'high', catalogue);
  assert.equal(close.groups[MODEL.CHESTNUT_NEAR].length, 1);
  assert.equal(close.groups[MODEL.ORCHARD].length, 1);
  const aerial = planScatter(entries, { ...view, h: view.h + 110 }, 'high', catalogue);
  assert.equal(aerial.groups[MODEL.CHESTNUT_NEAR].length, 1);
  assert.equal(aerial.groups[MODEL.ORCHARD].length, 1);
});
