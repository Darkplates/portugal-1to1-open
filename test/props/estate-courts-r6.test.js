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
// Owned by the south tile; its 40 x 40 m courtyard (1600 m2) has its centre at
// y = 12 in the north tile frame, i.e. across the 192 m tile edge.
const wrapper = { id: 7, height: 6, archetype: ARCH.GENERIC, levels: 1,
  ring: box(40, SIZE - 38, 112, 90), holes: [box(76, SIZE - 8, 40, 40)] };
const south = { ...base(0, -1), buildings: [wrapper] };
const north = { ...base(0, 0), buildings: [] };
const treesOf = plan => plan.filter(item => item.kind === 'tree');

for (const neighboursMode of [false, true]) {
  test(`hole courts are planted once by the building owner, neighbours ${neighboursMode}`, () => {
    const ask = (tile, other, quality) => planEstateCourts(tile, { ...settings(tile), quality,
      ...(neighboursMode && { neighbours: [other] }) });
    const [court, ...rest] = estateCourts(south, neighboursMode ? [north] : undefined);
    assert.equal(rest.length, 0);
    assert.equal(court.origin, 'hole');
    assert.ok(court.y > SIZE, 'centre lies outside the owner square');
    assert.equal(estateCourts(north, neighboursMode ? [south] : undefined).length, 0, 'the other tile never takes it');
    assert.deepEqual(ask(north, south, 'high'), []);
    assert.deepEqual(ask(south, north, 'low'), []);
    assert.deepEqual(ask(south, north, 'medium'), []);
    const plan = ask(south, north, 'high');
    assert.deepEqual(plan, ask(south, north, 'ultra'));
    const trees = treesOf(plan);
    assert.ok(trees.length >= 8 && trees.length <= 30, `trees ${trees.length}`);
    assert.ok(trees.some(t => t.y > SIZE), 'part of the lawn is planted beyond the tile edge');
    const rings = [wrapper.ring, wrapper.holes[0]];
    const reserve = Math.sqrt(court.area * .25 / Math.PI);
    for (const { x, y, z } of trees) {
      assert.ok(y < SIZE + 40 && y > -40, 'within the 40 m reach');
      assert.ok(Math.hypot(x - court.x, y - court.y) > reserve, 'open middle kept');
      assert.ok(!hardPolygonNear(rings, x, y, 4), 'facade belt kept');
      assert.ok(Number.isFinite(z));
    }
  });
}
