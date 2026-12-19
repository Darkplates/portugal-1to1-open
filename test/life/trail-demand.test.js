import assert from 'node:assert/strict';
import test from 'node:test';
import { AREA, LC, PT, ROAD } from '../../shared/enums.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { build } from '../../client/life/build.js';
import { LifeSimulation } from '../../client/life/simulation.js';
import { activityCells, demandAt, walkerLimit } from '../../client/life/trail-demand.js';

const player = { zone: 1, e: -256, n: 256 };
const options = { hour: 15, month: 6, quality: 'high', traffic: 0 };
const ring = Float32Array.of(200, 200, 210, 200, 210, 210, 200, 210);

function fixture(count = 0) {
  const tile = emptyTile(1, 0, -1, 0);
  tile.landcover.cls.fill(LC.GRASS);
  for (let y = 60; y <= 460; y += 40) {
    tile.roads.push({ id: y, cls: ROAD.PATH, width: 2, flags: 0, layer: 0,
      pts: Float32Array.of(10, y, 130, y, 250, y, 370, y, 490, y), z: new Float32Array(5) });
  }
  for (let id = 0; id < count; id++) tile.buildings.push({ id, ring });
  return tile;
}

function run(data, seconds) {
  const sim = new LifeSimulation();
  sim.graph.add('trail', data);
  for (let i = 0; i < seconds * 12; i++) sim.update(1 / 12, player, options);
  return sim;
}

const snapshot = sim => sim.walkers.map(w => [w.seed, w.lane.id, w.s, w.speed, w.at.e, w.at.n]);

test('isolated paths stay sparse across repeated refills and replay exactly', () => {
  const data = build(fixture()).data;
  const sim = run(data, 120);
  assert.ok(sim.walkers.length > 0 && sim.walkers.length <= 6);
  assert.deepEqual(snapshot(sim), snapshot(run(data, 120)));
  assert.equal(new Set(sim.walkers.map(w => w.lane.dir)).size, 2);
  sim.update(.5, player, { ...options, crowd: 0 });
  assert.equal(sim.walkers.length, 0);
});

test('some hikers pause before returning to their own pace', () => {
  const tile = fixture();
  tile.points.push({ kind: PT.VIEWPOINT, x: 200, y: 210 }, { kind: PT.BUS_STOP, x: 250, y: 220 });
  const sim = run(build(tile).data, 1);
  const resting = sim.walkers.find(w => w.pause > 0);
  assert.ok(resting);
  assert.equal(resting.speed, 0);
  assert.ok(sim.walkers.some(w => w.speed > 0));
  for (let i = 0; i < 60 * 12; i++) sim.update(1 / 12, player, options);
  assert.ok(resting.speed > 0);
});

test('dense settlement reproduces the original uncapped lane selection and motion', () => {
  const data = build(fixture(150)).data;
  const urban = run(data, 5);
  assert.ok(urban.walkers.length > 100);
  assert.deepEqual(snapshot(urban), snapshot(run({ ...data, activity: undefined }, 5)));
});

test('settlement demand increases monotonically and updates across tile and season changes', () => {
  const graph = new LifeSimulation().graph;
  let previous, last = 0;
  for (const n of [0, 5, 15, 30, 60, 110, 150]) {
    graph.add('trail', build(fixture(n)).data);
    previous = demandAt(graph, player, 1, previous);
    const cap = walkerLimit(previous, 1500, 1);
    assert.ok(cap >= last);
    if (n === 60) assert.ok(cap > 6 && cap < 1500);
    last = cap;
  }
  assert.equal(last, 1500);
  const tile = fixture();
  tile.areas.push({ cls: AREA.BEACH, rings: [ring] });
  graph.add('trail', build(tile).data);
  const winter = demandAt(graph, player, 1, previous);
  const summer = demandAt(graph, player, 7, winter);
  assert.ok(summer.base > winter.base);
  graph.tiles.set('far', { zone: 1, originX: 0, originY: 0, activity: activityCells(fixture(325)) });
  graph.tileRevision++;
  assert.ok(demandAt(graph, player, 7, summer).share > summer.share);
});
