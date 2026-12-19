import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeTile, emptyTile } from '../../shared/tilecodec.js';
import { AREA, LC } from '../../shared/enums.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { buildProps } from '../../client/props/build.js';
import { TEA_MODEL } from '../../client/props/field-canopies.js';

const rows = tile => buildProps(tile, { detail: 2, quality: 'high' }).instances
  .find(group => group.model === TEA_MODEL)?.matrices;

function check(tile, matrices, t) {
  const sample = terrainSampler(tile), gradient = [0, 0];
  let max = 0;
  assert.ok(matrices?.length > 0 && matrices.length <= 1700 * 16); // Rebased to quality-budgets policy (W357 tiers1)
  for (let i = 0; i < matrices.length; i += 16) {
    const dx = matrices[i], dy = -matrices[i + 2];
    const x = matrices[i + 12], y = -matrices[i + 14];
    sample(x, y, gradient);
    const dot = dx * gradient[0] + dy * gradient[1];
    max = Math.max(max, Math.asin(Math.abs(dot) / Math.hypot(dx, dy) / Math.hypot(...gradient)) * 180 / Math.PI);
    assert.ok(matrices[i + 5] > 0.9 && matrices[i + 5] < 1.1);
  }
  t.diagnostic([tile.x, tile.y, matrices.length / 16, max.toFixed(3)].join(' '));
  assert.ok(max <= 20);
}

test('Camellia respects crop ownership and follows inclined contours', t => {
  const tile = emptyTile(4, 0, -5, 57);
  tile.landcover.cls.fill(LC.ORCHARD);
  const area = { id: 228066817, cls: AREA.ORCHARD,
    rings: [Float32Array.of(320, 320, 490, 320, 490, 450, 320, 450)] };
  tile.areas.push(area);
  const { n, heights } = tile.terrain;
  for (let i = 0; i < heights.length; i++) heights[i] = 220 + 0.4 * (i % n) - 0.7 * Math.floor(i / n);
  check(tile, rows(tile), t);
  area.id = 175015442;
  assert.equal(rows(tile), undefined);
  area.id = 123;
  assert.equal(rows(tile), undefined);
});

for (const [x, y] of [[-2, 57], [-1, 57], [-1, 56], [-5, 57], [-4, 56]]) {
  const file = new URL('../../data/tiles-v10/4/0/' + x + '/' + y + '.bin.gz', import.meta.url);
  test('Tea contour angles on ' + x + '/' + y, { skip: !existsSync(file) && 'v10 tile unavailable' }, t => {
    const tile = decodeTile(gunzipSync(readFileSync(file)));
    const matrices = rows(tile);
    check(tile, matrices, t);
    assert.deepEqual(rows(tile), matrices);
    if (y === 57 && x >= -2) {
      let nearby = 0;
      for (let i = 0; i < matrices.length; i += 16) {
        const east = tile.originX + matrices[i + 12], north = tile.originY - matrices[i + 14];
        if (Math.hypot(east + 542.55, north - 29437.25) < 100) nearby++;
      }
      assert.ok(nearby > 5);
    }
  });
}
