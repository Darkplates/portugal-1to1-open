import assert from 'node:assert/strict';
import test from 'node:test';
import { terrainSampler } from '../../client/ground/terrain.js';
import { hardPolygonNear } from '../../client/landscape/greenery-clearance.js';
import { estateCourts, planEstateCourts } from '../../client/props/estate-courts.js';
import { ARCH, LC, STYLE } from '../../shared/enums.js';

const box = (x, y, w, h) => [x, y, x + w, y, x + w, y + h, x, y + h];
const SIZE = 192;
const base = (x, y) => ({
  x, y, originX: x * SIZE, originY: y * SIZE, zone: 0, level: 0, size: SIZE,
  landcover: { n: 24, cls: new Uint8Array(576).fill(LC.RESIDENTIAL) },
  terrain: { n: 2, heights: new Float32Array(4) },
});
const settings = tile => ({
  models: new Map([['stone-pine', {}], ['plane', {}], ['olive', {}], ['bench', {}]]),
  style: STYLE.LISBOA_MODERN, sampleGround: terrainSampler(tile),
});
// A 90 m GENERIC perimeter block with a 70 m courtyard and no apartments near.
// It belongs to the south tile; its courtyard (centre y = 15 in the north tile
// frame) lies across the 192 m tile edge, mostly in the north tile.
const wrapper = { id: 7, height: 6, archetype: ARCH.GENERIC, levels: 1,
  ring: box(50, SIZE - 30, 90, 90), holes: [box(60, SIZE - 20, 70, 70)] };
const south = { ...base(0, -1), buildings: [wrapper] };
const north = { ...base(0, 0), buildings: [] };

test('a perimeter block with a big hole and no flats nearby is an enclosed court', () => {
  const tile = { ...base(0, 0), buildings: [{ ...wrapper, ring: box(50, 50, 90, 90), holes: [box(60, 60, 70, 70)] }] };
  const [court, ...rest] = estateCourts(tile);
  assert.equal(rest.length, 0);
  assert.equal(court.source, 'enclosed');
  assert.ok(court.area > 4800 && court.area < 5000, `area ${court.area}`);
  const plan = quality => planEstateCourts(tile, { ...settings(tile), quality });
  assert.deepEqual(plan('low'), []);
  assert.deepEqual(plan('medium'), []);
  const trees = plan('high').filter(item => item.kind === 'tree');
  assert.deepEqual(plan('high'), plan('ultra'));
  assert.ok(trees.length >= 8 && trees.length <= 30, `trees ${trees.length}`);
  const reserve = Math.sqrt(court.area * .25 / Math.PI); // round 6: hole courts keep a 25% open middle
  for (const { x, y } of trees) {
    assert.ok(Math.hypot(x - court.x, y - court.y) > reserve, 'middle stays open');
    assert.ok(!hardPolygonNear([tile.buildings[0].ring, ...tile.buildings[0].holes], x, y, 4), 'facade belt kept');
  }
});

// Round 6 (architect): hole courts now belong to the building owner in both modes;
// edge ownership is covered by estate-courts-r6.test.js.

test('enclosed courts plant from their own allowance, capped per court', () => {
  const big = [{ id: 1, height: 10, archetype: ARCH.GENERIC, ring: box(10, 10, 130, 14) },
    { id: 2, height: 10, archetype: ARCH.GENERIC, ring: box(10, 120, 130, 14) },
    { id: 3, height: 10, archetype: ARCH.GENERIC, ring: box(10, 24, 14, 96) },
    { id: 4, height: 10, archetype: ARCH.GENERIC, ring: box(126, 24, 14, 96) }];
  const tile = { ...base(0, 0), buildings: big };
  const [court] = estateCourts(tile);
  assert.equal(court.source, 'enclosed');
  for (const treeRoom of [Infinity, 0]) {
    const trees = planEstateCourts(tile, { ...settings(tile), quality: 'high', treeRoom }).filter(item => item.kind === 'tree');
    assert.ok(trees.length >= 10 && trees.length <= 30, `treeRoom ${treeRoom}: trees ${trees.length}`);
  }
});
