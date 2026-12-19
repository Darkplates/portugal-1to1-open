import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { LC, ROAD } from '../../shared/enums.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { build } from '../../client/life/build.js';
import { CrowdWeather, crowdRainDensity, rainCrowdSlot, selectNearbyRainWalkers, umbrellaColor } from '../../client/life/crowd-weather.js';
import { crowdWeatherInput, crowdWeatherViews, replayCrowdWeather } from '../../client/life/measure-crowd-weather.mjs';
import { LifeModels } from '../../client/life/models.js';
import { LifeSimulation } from '../../client/life/simulation.js';
import { THREE } from './three.mjs';

function weatherFixture(rain = 0) {
  const state = { rain, wind: 22, windDir: [-1, 0] };
  const ctx = { services: { weather: { getState: () => state } }, uniforms: { uWetness: { value: 0 } } };
  return { state, ctx };
}

test('rain selects a stable subset of slots, and most accepted walkers have dark umbrellas', () => {
  const seeds = Array.from({ length: 2048 }, (_, seed) => seed);
  const dry = crowdRainDensity(0), front = crowdRainDensity(.63), storm = crowdRainDensity(1);
  assert.equal(dry, 1);
  const retained = density => seeds.filter(seed => rainCrowdSlot(seed, density));
  const ratio = group => group.length / seeds.length;
  assert.ok(retained(dry).length === seeds.length);
  assert.ok(ratio(retained(front)) > .5 && ratio(retained(front)) < .7);
  assert.ok(ratio(retained(storm)) > .3 && ratio(retained(storm)) < .5);
  assert.ok(retained(storm).every(seed => rainCrowdSlot(seed, front)));
  const canopy = retained(front).map(umbrellaColor);
  const open = canopy.filter(Boolean);
  assert.ok(open.length / canopy.length > .75 && open.length / canopy.length < .85);
  assert.ok(open.filter(rgb => rgb < 0).length > 20);
  assert.ok(new Set(open.map(Math.abs)).size >= 6);
  assert.deepEqual(retained(front).reverse().map(umbrellaColor).reverse(), canopy);
});

test('opening has separate wet and dry thresholds, a three-second delay, and a closing animation', () => {
  const weather = new CrowdWeather(), { state, ctx } = weatherFixture(.17);
  ctx.uniforms.uWetness.value = .9;
  assert.equal(weather.update(1, ctx).opening, 0);
  state.rain = .25;
  assert.ok(weather.update(.2, ctx).opening > 0 && weather.opening < 1);
  assert.equal(weather.update(.3, ctx).opening, 1);
  assert.ok(weather.windE < 0 && weather.windS === 0);
  state.rain = .11;
  assert.equal(weather.update(4, ctx).opening, 1);
  state.rain = 0;
  assert.equal(weather.update(2.9, ctx).opening, 1);
  assert.equal(weather.pace, 1);
  assert.equal(weather.density, 1);
  assert.ok(weather.update(.4, ctx).opening < 1 && weather.opening > 0);
  assert.equal(weather.update(.4, ctx).opening, 0);
  assert.equal(weather.update(1, ctx).opening, 0, 'residual wetness never reopens an umbrella');
});

test('the walking simulation keeps its population and raises pace at the same civil time', () => {
  const tile = emptyTile(0, 0, 0, 0);
  tile.landcover.cls.fill(LC.DEFAULT);
  for (let i = 0; i < 7; i++) {
    const n = 55 + i * 58;
    tile.roads.push({ id: 100 + i, cls: ROAD.PEDESTRIAN, width: 7, flags: 0, layer: 0,
      pts: Float32Array.of(35, n, 470, n), z: Float32Array.of(0, 0) });
  }
  const data = build(tile).data, player = { zone: 0, e: 222, n: 224 };
  function run(rain) {
    const sim = new LifeSimulation(), weather = new CrowdWeather(), { ctx } = weatherFixture(rain);
    sim.graph.add('tile', data);
    for (let i = 0; i < 156; i++) sim.update(1 / 12, player, { hour: 12.5, quality: 'low', traffic: 0,
      weather: weather.update(1 / 12, ctx) });
    const count = sim.walkers.length, speed = sim.walkers.reduce((sum, walker) => sum + walker.speed, 0) / count;
    return { count, speed, walkers: sim.walkers.map(({ seed, at: { e, n } }) => [seed, e, n]) };
  }
  const dry = run(0), front = run(.63), storm = run(1);
  assert.ok(dry.count > 70);
  assert.equal(front.count, dry.count);
  assert.equal(storm.count, dry.count);
  assert.ok(storm.speed > front.speed && front.speed > dry.speed);
  assert.deepEqual(run(.63), front);
});

test('rain rounds close turnout across distance bands without losing a sparse near band', () => {
  const near = [{ rank: .91 }], mid = [.02, .12, .18, .4, .49, .6, .7, .82, .93, .97].map(rank => ({ rank }));
  const front = selectNearbyRainWalkers([...near], [...mid], .622);
  const storm = selectNearbyRainWalkers([...near], [...mid], .4);
  assert.equal(front.length, 7);
  assert.equal(storm.length, 4);
  assert.deepEqual(front[0], near[0]);
  assert.deepEqual(storm[0], near[0]);
  assert.deepEqual(selectNearbyRainWalkers([...near], [...mid].reverse(), .622), front);
  assert.equal(selectNearbyRainWalkers([], [...mid], .622).length, 6);
  assert.deepEqual(selectNearbyRainWalkers([], [], .622), []);
});

test('the legacy Rossio payload keeps walking instances and umbrellas close to the camera in rain', {
  skip: !existsSync(new URL('../../data/tiles-v10/0/0/-171/-206.bin.gz', import.meta.url)) && 'The v10 Rossio tiles are unavailable',
}, async () => {
  const clear = crowdWeatherViews.find(view => view.name === 'rossio-dec-clear');
  const rain = crowdWeatherViews.find(view => view.name === 'rossio-dec-rain');
  for (const spawnFamily of [false, true]) {
    const input = await crowdWeatherInput(clear, undefined, { spawnFamily });
    for (const { plugins } of input.tiles) if (plugins.life) delete plugins.life.squares;
    const dryRun = await replayCrowdWeather(clear, input);
    dryRun.dispose();
    const wetRun = await replayCrowdWeather(rain, input);
    wetRun.dispose();
    const { life: dry } = dryRun.stats, { life: wet, placements } = wetRun.stats;
    const ratio = wet.within69 / dry.within69;
    assert.ok(ratio >= .5 && ratio <= .7, `retained ${wet.within69} of ${dry.within69} walkers within 69 m`);
    assert.ok(placements > 0);
    assert.ok(wet.umbrellasWithin69 > wet.within69 / 2);
    assert.ok(wet.lods.walkerMid.umbrellas[69] > 0);
    if (dry.lods.walkerNear.count) assert.ok(wet.lods.walkerNear.umbrellas[29] > 0);
    if (spawnFamily) assert.ok(dry.lods.walkerNear.count > 0, 'exercise the near LOD with the first streaming family');
  }
});

test('weather props use the existing LOD directions and vacate all draw ranges after drying', () => {
  const { ctx } = weatherFixture(1);
  Object.assign(ctx, { THREE, scene: new THREE.Group(), player: { e: 0, n: 0, h: 1.65 },
    origin: { local: (e, n, h) => [e, h, -n] } });
  const models = new LifeModels(ctx), weather = new CrowdWeather().update(1, ctx);
  const umbrella = Array.from({ length: 100 }, (_, i) => i).find(umbrellaColor);
  const hood = Array.from({ length: 100 }, (_, i) => i).find(i => !umbrellaColor(i));
  function draw(state) {
    models.begin(state);
    models.putWalker({ e: 25, n: 0, h: 0 }, 0, umbrella, 1, 1.5);
    models.putWalker({ e: 85, n: 0, h: 0 }, Math.PI / 2, hood, 1, 1.5);
    models.end();
    return models.stats();
  }
  const wet = draw(weather);
  assert.equal(wet.draws, 3);
  const batches = [...models.batches.values()];
  assert.deepEqual(batches.map(batch => batch.mesh.geometry.drawRange.start), [0, 0, 0]);
  const cases = batches.map(batch => Array.from(batch.rain.array.slice(0, 4)));
  assert.deepEqual(cases[0], cases[1]);
  assert.equal(cases[0][0], umbrellaColor(umbrella));
  assert.ok(cases[0][2] < 0 && cases[2][1] < 0 && cases[2][0] === 0);
  assert.deepEqual(batches.map(batch => batch.rainIndexCount / 3), [98, 74, 34]);
  const dry = draw();
  assert.equal(dry.draws, wet.draws);
  assert.equal(wet.triangles - dry.triangles, 98 + 74 + 34);
  for (const batch of batches) {
    assert.ok(batch.rain.array.slice(0, 4).every(value => value === 0));
    assert.equal(batch.mesh.geometry.drawRange.start, batch.rainIndexCount);
  }
  models.dispose();
});
