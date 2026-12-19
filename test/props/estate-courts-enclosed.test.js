import assert from 'node:assert/strict';
import test from 'node:test';
import { terrainSampler } from '../../client/ground/terrain.js';
import { hardPolygonNear } from '../../client/landscape/greenery-clearance.js';
import { estateCourts, planEstateCourts } from '../../client/props/estate-courts.js';
import { ARCH, AREA, LC, STYLE } from '../../shared/enums.js';

const box = (x, y, w, h) => [x, y, x + w, y, x + w, y + h, x, y + h];
const block = (id, x, y, w, h) => ({ id, height: 10, archetype: ARCH.GENERIC, ring: box(x, y, w, h) });
const settings = tile => ({
  models: new Map([['stone-pine', {}], ['plane', {}], ['olive', {}], ['bench', {}]]),
  style: STYLE.LISBOA_MODERN, sampleGround: terrainSampler(tile),
});
const base = {
  x: 0, y: 0, originX: 0, originY: 0, zone: 0, level: 0, size: 128,
  landcover: { n: 16, cls: new Uint8Array(256).fill(LC.RESIDENTIAL) },
  terrain: { n: 2, heights: new Float32Array(4) },
};
// A closed estate ring with an 88 m side; the wide heart inside is the court.
const ring = [block(1, 10, 10, 88, 10), block(2, 10, 88, 88, 10),
  block(3, 10, 20, 10, 68), block(4, 88, 20, 10, 68)];

test('a wide heart enclosed by blocks but without a lawn polygon plants at High and Ultra only', () => {
  const tile = { ...base, buildings: ring };
  const courts = estateCourts(tile);
  assert.equal(courts.length, 1);
  const [court] = courts;
  assert.equal(court.source, 'enclosed');
  assert.ok(court.area > 1500, `heart area ${court.area}`);
  const opts = settings(tile);
  const plan = quality => planEstateCourts(tile, { ...opts, quality });
  const high = plan('high');
  assert.deepEqual(high, plan('ultra'));
  assert.deepEqual(high, plan('high'));
  const trees = high.filter(item => item.kind === 'tree' && item.court === court.id);
  assert.ok(trees.length >= 4, `trees ${trees.length}`);
  assert.deepEqual(plan('low'), []);
  assert.deepEqual(plan('medium'), []);
  const reserve = Math.sqrt(court.area * .35 / Math.PI);
  for (const { x, y } of trees) {
    assert.ok(Math.hypot(x - court.x, y - court.y) > reserve, 'middle stays open for play');
    assert.ok(ring.every(building => !hardPolygonNear([building.ring], x, y, 11)), 'facade belt kept');
  }
});

test('an enclosed heart leaves the plans of existing courts untouched', () => {
  const big = { ...base, size: 256, landcover: { n: 32, cls: new Uint8Array(1024).fill(LC.RESIDENTIAL) } };
  const mapped = { id: 64, cls: AREA.GRASS, rings: [box(106, 38, 28, 30)] };
  const blocks = [block(1, 100, 20, 68, 10), block(2, 100, 76, 68, 10),
    block(3, 88, 34, 10, 38), block(4, 170, 34, 10, 38)];
  const estate = [block(11, 10, 130, 70, 6), block(12, 10, 194, 70, 6),
    block(13, 10, 136, 6, 58), block(14, 74, 136, 6, 58)];
  const plain = { ...big, buildings: blocks, areas: [mapped] };
  const ringed = { ...plain, buildings: [...blocks, ...estate] };
  assert.ok(estateCourts(ringed).some(court => court.source === 'enclosed'));
  const plan = (tile, quality) => planEstateCourts(tile, { ...settings(tile), quality });
  const of = (tile, quality) => plan(tile, quality).filter(item => item.court === 64);
  for (const quality of ['low', 'medium', 'high']) assert.deepEqual(of(ringed, quality), of(plain, quality));
});
