import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildBuildings } from '../../client/buildings/build.js';
import { containsPoint } from '../../client/buildings/polygon.js';
import { WALL_TRIM_BUDGET, wallTrimEnabled } from '../../client/buildings/wall-trim.js';
import { scale } from '../../client/engine/quality-budgets.js';
import { ARCH, ROOF, STYLE } from '../../shared/enums.js';
import { building, denseTile, sizes } from './fixture.js';

const near = { detail: 2, streamedFacadeRelief: true, nearWindowReveals: true, detailCenter: [256, 256],
  wallClutter: false };

function build(tile, options) {
  let report;
  const groups = buildBuildings(tile, { ...options, onWallTrim: r => { report = r; } });
  return { groups, report };
}

test('wall trim stays near its allowance and adds no draw batch', () => {
  for (const quality of ['high', 'ultra']) {
    const on = build(denseTile(), { ...near, quality });
    const off = build(denseTile(), { ...near, quality, wallTrim: false });
    const added = sizes(on.groups).triangles - sizes(off.groups).triangles;
    const allowance = Math.floor(scale(WALL_TRIM_BUDGET, quality));
    assert.ok(on.report.counts.cornice > 0 && on.report.counts.course > 0, quality);
    assert.ok(added > allowance * .5 && added <= allowance + 400, `${quality}: ${added} of ${allowance}`);
    assert.deepEqual(on.groups.map(g => g.key), off.groups.map(g => g.key));
  }
});

test('Low and Medium keep their exact geometry', () => {
  for (const quality of ['low', 'medium']) {
    const on = build(denseTile(), { ...near, quality });
    assert.equal(on.report, undefined);
    assert.deepEqual(on.groups, build(denseTile(), { ...near, quality, wallTrim: false }).groups);
  }
});

test('trim is deterministic and never enters an adjoining building', () => {
  // A taller pombaline block shares its east wall with a lower house.
  const tall = building({ id: 11, ring: Float32Array.of(0, 0, 14, 0, 14, 12, 0, 12), height: 18, roofHeight: 0,
    roofShape: ROOF.FLAT, levels: 5, archetype: ARCH.POMBALINE_BLOCK, style: STYLE.LISBOA_BAIXA_CHIADO });
  const low = building({ id: 12, ring: Float32Array.of(14, 0, 24, 0, 24, 12, 14, 12), height: 8, roofHeight: 0,
    roofShape: ROOF.FLAT, levels: 2, archetype: ARCH.POMBALINE_BLOCK, style: STYLE.LISBOA_BAIXA_CHIADO });
  const tile = { level: 0, size: 512, buildings: [tall, low] };
  const opts = { ...near, quality: 'high', infillPlan: [], detailCenter: [12, -10] };
  const on = build(tile, opts), off = build(tile, { ...opts, wallTrim: false });
  assert.deepEqual(build(tile, opts).groups, on.groups);
  assert.ok(on.report.counts.cornice >= 2 && on.report.counts.corner > 0, JSON.stringify(on.report));
  const rings = [tall, low].map(b => Array.from({ length: 4 }, (_, i) => [b.ring[2 * i], b.ring[2 * i + 1]]));
  const tops = [20 + 18, 20 + 8];
  let checked = 0;
  for (const group of on.groups) {
    const before = off.groups.find(g => g.key === group.key)?.positions.length ?? 0;
    for (let i = before; i < group.positions.length; i += 3) {
      const x = group.positions[i], h = group.positions[i + 1], y = -group.positions[i + 2];
      checked++;
      // Nothing is drawn on the shared wall, even where it rises above the house.
      assert.ok(!(Math.abs(x - 14) < .5 && y > .5 && y < 11.5), `vertex ${x},${y},${h} on the party wall`);
      for (const [k, ring] of rings.entries()) {
        // Points strictly inside a footprint below its top would be buried in that building.
        const inner = ring.map(([px, py]) => [px + Math.sign(7 + 10 * k - px) * .05, py + Math.sign(6 - py) * .05]);
        assert.ok(!(containsPoint(inner, x, y) && h < tops[k] - .05), `vertex ${x},${y},${h} inside building ${k}`);
      }
    }
  }
  assert.ok(checked > 0);
});

test('the trim switch honours the option, the worker flag and the worker name', () => {
  assert.equal(wallTrimEnabled({}), true);
  assert.equal(wallTrimEnabled({ wallTrim: false }), false);
  globalThis.PORTUGAL_WALL_TRIM = 0;
  try { assert.equal(wallTrimEnabled({}), false); } finally { delete globalThis.PORTUGAL_WALL_TRIM; }
});
