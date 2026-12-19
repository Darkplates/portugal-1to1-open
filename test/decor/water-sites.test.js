import assert from 'node:assert/strict';
import test from 'node:test';
import { AREA, LC, RF, ROAD, SURF } from '../../shared/enums.js';
import { waterSites } from '../../client/decor/water-sites.js';

test('lamp bases need dry ground or a deck that reaches above the river', () => {
  const river = { cls: AREA.WATER, z: 11,
    rings: [[48, 0, 72, 0, 72, 128, 48, 128]] };
  const bridge = { cls: ROAD.SECONDARY, flags: RF.BRIDGE, width: 6,
    pts: [35, 90, 90, 90], z: [13, 13] };
  const walkway = { cls: ROAD.FOOTWAY, width: 2, pts: [24, 40, 60, 40], z: [10, 10] };
  const water = waterSites({ size: 128, areas: [river], roads: [bridge, walkway] });
  assert.equal(water.canPlace(32, 40, 10), true, 'the dry promenade stays lit');
  assert.equal(water.canPlace(57, 40, 10), false, 'the flooded promenade loses its lamp');
  assert.equal(water.canPlace(57, 90, 13), true, 'the bridge keeps its lamp');
  assert.equal(water.canPlace(57, 94.2, 13.2), true, 'the bridge sidewalk keeps its lamp');
  assert.equal(water.canPlace(57, 95, 13), false, 'a pole beyond the edge has no deck');
  assert.equal(water.canPlace(57, 90, 8), false, 'a deck overhead cannot support a river-level lamp');
});

test('a water polygon leaves its islands dry and a pier still needs a raised surface', () => {
  const rectangle = (x, y, w, h) => [x, y, x + w, y, x + w, y + h, x, y + h];
  const areas = [
    { cls: AREA.WATER, z: 10, rings: [rectangle(20, 20, 60, 60), rectangle(40, 40, 10, 10)] },
    { cls: AREA.PIER, z: 13, rings: [rectangle(56, 32, 10, 10)] },
  ];
  const high = waterSites({ size: 128, areas, terrain: { n: 2, heights: [12, 12, 12, 12] } });
  const low = waterSites({ size: 128, areas, terrain: { n: 2, heights: [9, 9, 9, 9] } });
  assert.equal(low.canPlace(45, 45, 9), true);
  assert.equal(low.canPlace(60, 36, 9), false);
  assert.equal(high.canPlace(60, 36, 13.035), true);
  assert.equal(high.canPlace(69, 36, 12), false);
  const bank = low.snap(20.8, 24, 9);
  assert.ok(bank.x < 20 && bank.h === 9);
  assert.equal(low.snap(21.6, 24, 9), undefined);
  const deck = low.snap(55.2, 36, 13);
  assert.ok(deck.x > 56 && deck.h > 13);
  assert.deepEqual(low.snap(60, 36, 9), { x: 60, y: 36, h: 13.035 });
});

test('a freshwater texture cell by itself does not submerge an inland path', () => {
  const tile = { level: 0, zone: 0, size: 128,
    terrain: { n: 2, heights: [500, 500, 500, 500] },
    landcover: { n: 1, cls: Uint8Array.of(LC.WATER) } };
  assert.equal(waterSites(tile), undefined);
});

test('high L0 ground retained by the marine renderer supports a lamp', () => {
  const tile = { level: 0, zone: 1, size: 128, landcover: { n: 1, cls: Uint8Array.of(LC.SEA) } };
  const high = waterSites({ ...tile, terrain: { n: 2, heights: [4, 4, 4, 4] } });
  const low = waterSites({ ...tile, terrain: { n: 2, heights: [0, 0, 0, 0] } });
  assert.equal(high.canPlace(32, 32, 4), true);
  assert.equal(low.canPlace(32, 32, 0), false);
});

test('stacked bridges support placements at the nearest matching deck height', () => {
  const river = { cls: AREA.WATER, z: 2, rings: [[28, 0, 92, 0, 92, 128, 28, 128]] };
  const low = { cls: ROAD.FOOTWAY, flags: RF.BRIDGE, width: 3, pts: [12, 64, 112, 64], z: [5, 5] };
  const high = { ...low, pts: [64, 16, 64, 112], z: [7.1, 7.1] };
  for (const roads of [[low, high], [high, low]]) {
    const water = waterSites({ size: 128, areas: [river], roads });
    assert.equal(water.deckHeight(64, 64, 5), 5.05);
    assert.ok(Math.abs(water.deckHeight(64, 64, 7.1) - 7.15) < 1e-8);
    assert.equal(water.placementHeight(64, 64, 5), 5);
    assert.equal(water.placementHeight(64, 64, 7.1), 7.1);
    assert.equal(water.placementHeight(64, 64, 3), undefined);
  }
});

test('a rejected lift also allows a surfaced pose near the suspect water level', () => {
  const river = { cls: AREA.WATER, z: 12, rings: [[28, 0, 92, 0, 92, 128, 28, 128]] };
  const pier = { cls: ROAD.FOOTWAY, surface: SURF.WOOD, width: 3,
    pts: [35, 64, 65, 64, 85, 64], z: [9, 11.9, 11.9] };
  const water = waterSites({ size: 128, areas: [river], roads: [pier] });
  assert.equal(water.canPlace(70, 64, 12.1), true);
  assert.equal(water.canPlace(70, 68, 12.1), false);
});
