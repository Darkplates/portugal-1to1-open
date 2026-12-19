import assert from 'node:assert/strict';
import test from 'node:test';
import { LC, PT, ROAD } from '../../shared/enums.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { build } from '../../client/life/build.js';
import { intensityAt, LifeSimulation, QUALITY, walkerLaneWeight, weightedLanes } from '../../client/life/simulation.js';

const player = { zone: 0, e: 200, n: 145 };
function fixture() {
  const tile = emptyTile(0, 0, 0, 0);
  tile.landcover.cls.fill(LC.DEFAULT);
  for (const [i, y] of [60, 230].entries()) {
    tile.roads.push({ id: 100 + i, cls: ROAD.PEDESTRIAN, width: 5, flags: 0, layer: 0,
      pts: Float32Array.of(45, y, 155, y, 265, y, 375, y), z: Float32Array.of(0, 0, 0, 0) });
  }
  for (let i = 0; i < 4; i++) tile.points.push({ kind: PT.POI_FOOD, id: 1000 + i, x: 150 + 30 * i, y: 30 });
  return build(tile).data;
}

test('daytime weights and sampled candidates match the unweighted algorithm byte for byte', () => {
  const sim = new LifeSimulation();
  sim.graph.add('tile', fixture());
  const tiles = [...sim.graph.tiles.values()];
  const lanes = tiles[0].walking;
  sim.eveningWeights(0, 22.5);
  const bytes = weight => Buffer.from(Float64Array.from(lanes, weight).buffer);
  assert.deepEqual(bytes(lane => walkerLaneWeight(lane, 15, sim.venues)), bytes(lane => lane.path.weight));
  assert.equal(sim.eveningWeights(0, 15), undefined);
  const choices = weight => weightedLanes(tiles, player, 300, intensityAt(15, true), 2016, 30, false, weight)
    .map(({ seed, lane, s }) => [seed, lane.id, s]);
  assert.ok(choices().length > 0);
  assert.deepEqual(choices(sim.eveningWeights(0, 15)), choices());
});

test('open venues receive more evening walker choices, with the same population cap', () => {
  const run = (withVenues, dry) => {
    const sim = new LifeSimulation();
    const data = fixture();
    assert.equal(data.foodVenues.length, 12);
    sim.graph.add('tile', { ...data, foodVenues: withVenues ? data.foodVenues : undefined });
    for (let i = 0; i < 1000; i++) sim.update(1 / 12, player, { hour: 22.5, quality: 'low', traffic: 0, dry });
    return sim;
  };
  const plain = run(false), biased = run(true), rainy = run(true, false);
  const close = sim => sim.walkers.filter(({ lane }) => lane.path.source === 100).length;
  const budget = Math.round(QUALITY.low.walkers * intensityAt(22.5, true));
  assert.equal(plain.walkers.length, budget);
  assert.equal(biased.walkers.length, budget);
  assert.equal(rainy.walkers.length, budget);
  assert.equal(close(rainy), close(plain));
  assert.ok(close(biased) > close(plain));
  const weight = biased.eveningWeights(0, 22.5);
  const lanes = biased.graph.tiles.get('tile').walking;
  const lit = lanes.find(lane => lane.path.source === 100);
  const dark = lanes.find(lane => lane.path.source === 101);
  assert.ok(weight(lit) > weight(dark));
  assert.equal(biased.eveningWeights(0, 1.5), undefined);
  biased.graph.add('tile', { ...fixture(), foodVenues: undefined });
  assert.equal(biased.eveningWeights(0, 22.5), undefined);
});
