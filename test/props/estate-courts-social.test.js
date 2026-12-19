import assert from 'node:assert/strict';
import test from 'node:test';
import { terrainSampler } from '../../client/ground/terrain.js';
import { estateCourts, planEstateCourts } from '../../client/props/estate-courts.js';
import { ARCH, AREA, LC, STYLE } from '../../shared/enums.js';

const box = (x, y, w, h) => [x, y, x + w, y, x + w, y + h, x, y + h];

test('adjacent grass and garden polygons enclosed by generic blocks form one mapped courtyard', () => {
  const block = (id, x, y, w, h) => ({ id, height: 10, archetype: ARCH.GENERIC, ring: box(x, y, w, h) });
  const tile = {
    x: 0, y: 0, originX: 0, originY: 0, zone: 0, level: 0, size: 128,
    landcover: { n: 16, cls: new Uint8Array(256).fill(LC.RESIDENTIAL) },
    terrain: { n: 2, heights: new Float32Array(4) },
    buildings: [block(1, 24, 22, 68, 10), block(2, 24, 78, 68, 10),
      block(3, 12, 36, 10, 38), block(4, 94, 36, 10, 38)],
    areas: [{ id: 10, cls: AREA.GRASS, rings: [box(30, 40, 28, 30)] },
      { id: 11, cls: AREA.GARDEN, rings: [box(58, 40, 28, 30)] }],
  };
  const courts = estateCourts(tile);
  assert.equal(courts.length, 1);
  assert.equal(courts[0].source, 'mapped');
  assert.equal(courts[0].rings.length, 2);
  assert.equal(courts[0].area, 1680);
  const opts = { models: new Map([['stone-pine', {}], ['plane', {}], ['olive', {}]]),
    style: STYLE.LISBOA_MODERN, sampleGround: terrainSampler(tile) };
  const plan = quality => planEstateCourts(tile, { ...opts, quality });
  const high = plan('high');
  assert.deepEqual(high, plan('ultra'));
  assert.deepEqual(high, plan('high'));
  const trees = high.filter(item => item.kind === 'tree');
  assert.ok(trees.length >= 8);
  assert.equal(trees.filter(item => item.court === 10).length, trees.length);
  // The central pitch reserve keeps the middle of the lawn open.
  for (const { x, y } of trees) assert.ok(Math.hypot(x - 58, y - 55) > 9);
  const medium = plan('medium'), low = plan('low');
  assert.ok(low.length > 0 && low.length < medium.length && medium.length < high.length);
  const before = new Set(high.map(item => JSON.stringify(item)));
  assert.ok([...low, ...medium].every(item => before.has(JSON.stringify(item))));
});
