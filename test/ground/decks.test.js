import assert from 'node:assert/strict';
import test from 'node:test';
import { AREA, ROAD, SURF } from '../../shared/enums.js';
import { buildAreas } from '../../client/ground/areas.js';
import { waterfrontDecks } from '../../client/ground/decks.js';
import { buildRoads } from '../../client/ground/roads.js';

const rectangle = (x, y, w, h) => [x, y, x + w, y, x + w, y + h, x, y + h];
const road = (id, pts, z, tags, surface = SURF.WOOD) =>
  ({ id, cls: ROAD.FOOTWAY, width: 1.8, pts, z, tags, surface });
const makeTile = (roads, areas = []) => ({
  zone: 0, level: 0, size: 128, originX: 0, originY: 0,
  terrain: { n: 2, heights: new Float32Array(4).fill(9) },
  roads, areas: [{ cls: AREA.WATER, z: 10, rings: [rectangle(48, 0, 80, 128)] }, ...areas],
});
const close = (a, b) => assert.ok(Math.abs(a - b) < 0.001, `${a} vs ${b}`);

test('Ground raises a wooden pier and keeps the shared ramp joint walkable', () => {
  const pier = road(1, [64, 20, 64, 30, 64, 40], [9.9, 9.9, 9.9]);
  const ramp = road(2, [35, 30, 45, 30, 64, 30], [9.8, 9.9, 9.9]);
  const tile = makeTile([pier, ramp]);
  const { roads } = waterfrontDecks(tile);
  const a = roads.get(pier), b = roads.get(ramp);
  close(a.z[0] + 0.05, 10.5);
  close(b.z.at(-1), a.z[0]);
  assert.equal(b.z[0], Math.fround(ramp.z[0]));
  for (let i = 1; i < b.z.length; i++) {
    assert.ok(Math.abs(b.z[i] - b.z[i - 1]) / (b.pts[i * 2] - b.pts[(i - 1) * 2]) < 0.12);
  }
  const positions = buildRoads(tile).flatMap(mesh => Array.from(mesh.positions));
  for (let i = 0; i < positions.length; i += 3) {
    if (positions[i] > 51) close(positions[i + 1], 10.5);
  }
});

test('Ground keeps surveyed high decking and applies distinct quay and pontoon freeboards', () => {
  const high = road(1, [52, 20, 78, 20], [12, 13], { man_made: 'pier' });
  const quay = road(2, [52, 45, 78, 45], [9.5, 9.5], { man_made: 'quay' }, SURF.SETT);
  const pontoon = { id: 3, cls: AREA.PIER, z: 9, tags: { floating: 'yes' }, rings: [rectangle(52, 65, 20, 10)] };
  const raisedQuay = { id: 4, cls: AREA.PIER, tags: { man_made: 'quay' }, z: 11.6, rings: [rectangle(52, 90, 20, 10)] };
  const tile = makeTile([high, quay], [pontoon, raisedQuay]);
  const decks = waterfrontDecks(tile);
  assert.deepEqual(decks.roads.get(high).z, high.z);
  close(decks.roads.get(quay).z[0] + 0.05, 11);
  const meshes = buildAreas(tile);
  for (const { positions } of meshes) for (let i = 0; i < positions.length; i += 3) {
    close(positions[i + 1], -positions[i + 2] < 80 ? 10.5 : 11.635);
  }
});

test('a short approach limits the lift at a pinned endpoint', () => {
  const approach = road(1, [47, 30, 52, 30, 63, 30], [9.9, 9.9, 9.9]);
  const profile = waterfrontDecks(makeTile([approach])).roads.get(approach);
  close(profile.z[0], 9.9);
  close(profile.z.at(-1), 10.45);
  for (let i = 1; i < profile.z.length; i++) {
    const run = profile.pts[i * 2] - profile.pts[(i - 1) * 2];
    assert.ok(Math.abs(profile.z[i] - profile.z[i - 1]) <= 0.075 * run + 1e-5);
  }
});

test('clipped deck endpoints keep the baked seam height across different polygon levels', () => {
  const left = road(1, [118, 30, 128, 30], [10, 10]);
  const right = road(1, [0, 30, 10, 30], [10, 10]);
  const a = makeTile([left]), b = { ...makeTile([right]), originX: 128 };
  a.areas = [{ cls: AREA.WATER, z: 10, rings: [rectangle(110, 0, 18, 128)] }];
  b.areas = [{ cls: AREA.WATER, z: 10.4, rings: [rectangle(0, 0, 25, 128)] }];
  const first = waterfrontDecks(a).roads.get(left), second = waterfrontDecks(b).roads.get(right);
  close(first.z.at(-1), second.z[0]);
  close(first.z.at(-1), 10);
  assert.ok(first.z[0] > 10 && second.z.at(-1) > 10);
});

test('an excessive inferred lift preserves the baked lines and polygon drape', () => {
  const pier = road(1, [52, 40, 76, 40], [9, 9]);
  const area = { id: 2, cls: AREA.PIER, z: 9, rings: [rectangle(55, 55, 20, 10)] };
  const tile = makeTile([pier], [area]);
  tile.areas[0].z = 14;
  const decks = waterfrontDecks(tile);
  assert.deepEqual(decks.rejectedLifts, { roads: 1, areas: 1 });
  assert.equal(decks.roads.get(pier).z, pier.z);
  assert.equal(decks.areas.get(area).deckFloor, undefined);
  assert.ok(buildAreas(tile).every(mesh => mesh.positions.every((z, i) => i % 3 !== 1 || Math.abs(z - 9.035) < 1e-4)));
});
