import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from '../../client/life/build.js';
import { LifeGraph, sampleLane, sampleWalkLane } from '../../client/life/graph.js';
import { WalkerSpace } from '../../client/life/walker-space.js';
import { AREA, RF, ROAD } from '../../shared/enums.js';

const makeRoad = (id, cls, pts, height, flags = 0, width = 2) => ({
  id, cls, pts, z: new Float32Array(pts.length / 2).fill(height), layer: 0, flags, width,
});
const river = { id: 21, cls: AREA.WATER, z: 11,
  rings: [[48, 0, 72, 0, 72, 128, 48, 128]] };
const tile = { zone: 0, level: 0, x: 0, y: 0, size: 128, areas: [river] };
const key = '0/0/0/0';

test('the transferred graph clips open-water portions and keeps dry approaches and bridges', () => {
  const roads = [
    makeRoad(1, ROAD.FOOTWAY, [24, 40, 38, 40, 60, 40], 10),
    makeRoad(2, ROAD.FOOTWAY, [24, 55, 42, 55], 10),
    makeRoad(3, ROAD.SECONDARY, [35, 90, 90, 90], 13, RF.BRIDGE | RF.SIDEWALK_LEFT, 6),
    makeRoad(4, ROAD.SECONDARY, [35, 108, 90, 108], 10, RF.SIDEWALK_RIGHT, 6),
  ];
  const graph = new LifeGraph();
  graph.add(key, structuredClone(build({ ...tile, roads }).data));
  const { walking, driving, waterPlacement } = graph.tiles.get(key);
  assert.deepEqual([...new Set(walking.map(lane => lane.path.source))], [1, 2, 3, 4]);
  assert.deepEqual([...new Set(driving.map(lane => lane.path.source))], [3, 4]);
  assert.equal(waterPlacement.droppedRoutePoints, 1);
  assert.equal(waterPlacement.clippedRouteSides, 2);
  assert.equal(walking.filter(lane => lane.path.source === 4).length, 4);
  for (const lane of walking.filter(lane => lane.path.source !== 3)) {
    for (let distance = 0; distance <= lane.path.length; distance += 0.1) {
      const at = sampleWalkLane(lane, distance);
      assert.ok(at && (at.e < 48 || at.e >= 72));
    }
  }
  for (const lane of walking.filter(lane => lane.path.source === 3)) {
    assert.equal(sampleWalkLane(lane, lane.path.length / 2, {}, 0.5).h, 13);
  }
});

test('a thin river between dry vertices can still cut a walking route', () => {
  const narrow = { ...river, rings: [[50.25, 0, 50.35, 0, 50.35, 128, 50.25, 128]] };
  const roads = [makeRoad(1, ROAD.FOOTWAY, [30, 40, 70, 40], 10)];
  const graph = new LifeGraph();
  graph.add(key, build({ ...tile, roads, areas: [narrow] }).data);
  const { walking, waterPlacement } = graph.tiles.get(key);
  assert.equal(walking.length, 4);
  assert.equal(waterPlacement.droppedRoutePoints, 0);
  assert.equal(waterPlacement.clippedRouteSides, 1);
  assert.ok(walking.every(({ path }) => path.points[0] < 50.25 === (path.points.at(-3) < 50.25)));
});

test('near-shore route vertices snap ashore within 1.5 m', () => {
  const roads = [
    makeRoad(1, ROAD.FOOTWAY, [49.49, 25, 49.49, 45], 10),
    makeRoad(2, ROAD.FOOTWAY, [49.51, 65, 49.51, 85], 10),
  ];
  const graph = new LifeGraph();
  graph.add(key, build({ ...tile, roads }).data);
  const { walking, waterPlacement } = graph.tiles.get(key);
  assert.equal(walking.length, 2);
  assert.equal(waterPlacement.droppedRoutePoints, 2);
  assert.equal(waterPlacement.snappedRoutePoints, 2);
  assert.ok(walking.every(lane => sampleWalkLane(lane, 10).e < 48));
});

test('lateral walking and crowd avoidance keep a pose on the dry side', () => {
  const roads = [makeRoad(1, ROAD.FOOTWAY, [47.9, 20, 47.9, 40], 10)];
  const graph = new LifeGraph();
  graph.add(key, build({ ...tile, roads }).data);
  const lane = graph.tiles.get(key).walking.find(lane => lane.dir === 1);
  assert.ok(sampleLane(lane, 10, {}, 0.3).e > 48);
  const at = sampleWalkLane(lane, 10, {}, 0.3);
  assert.ok(at.e < 48);
  const crowd = new WalkerSpace();
  crowd.begin();
  crowd.place(at, 0, 1, 0);
  const spaced = crowd.place(at, 0, 2, 0, undefined, lane.path.canWalk);
  assert.ok(spaced.e < at.e, 'move away from the adjacent river');
});

test('stacked and capped bridges survive worker clipping and the live pose guard', () => {
  const high = makeRoad(1, ROAD.FOOTWAY, [60, 16, 60, 112], 16, RF.BRIDGE);
  const low = makeRoad(2, ROAD.FOOTWAY, [30, 64, 90, 64], 8, RF.BRIDGE);
  const capped = { ...makeRoad(3, ROAD.FOOTWAY, [30, 80, 90, 80], 9), tags: { man_made: 'pier' } };
  const open = makeRoad(4, ROAD.FOOTWAY, [54, 95, 66, 95], 9);
  const roads = [high, low, capped, open];
  const data = build({ ...tile, roads, areas: [{ ...river, z: 13 }] }).data;
  assert.equal(data.water, undefined);
  assert.ok(data.walking.roads);
  const graph = new LifeGraph();
  graph.add(key, structuredClone(data));
  const { walking, waterPlacement } = graph.tiles.get(key);
  assert.equal(waterPlacement.droppedRoutePoints, 2);
  assert.equal(walking.length, 6);
  assert.ok(walking.every(lane => sampleWalkLane(lane, lane.path.length / 2, {}, 0.3)));
});
