import assert from 'node:assert/strict';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { createWeather, WEATHER_NAMES } from '../../client/sky/weather.js';
import { seaWeights } from '../../client/ocean/regions.js';
import { breakerHeight, breakerWave, stormSeaOptics, stormSeaState } from '../../client/ocean/storm-sea.js';
import { localSwell, seaWeather, verticalWave } from '../../client/ocean/waves.js';

const date = new Date('2026-12-21T15:00:00Z');

test('only the settled wet decks select the storm optics across the weather presets', () => {
  for (const initial of WEATHER_NAMES) {
    const { cloudCover, wind } = createWeather({ initial }).getState();
    const { deck, chop } = stormSeaOptics(cloudCover, wind);
    if (initial === 'atlantic_front' || initial === 'storm') {
      assert.equal(deck, 1, initial);
      assert.ok(chop >= 0.78 && chop <= 1, initial);
    } else {
      assert.deepEqual({ deck, chop }, { deck: 0, chop: 0 }, initial);
    }
  }
});

test('storm swell still reaches marine basins as limited chop', () => {
  const swell = (initial, shelter) => {
    const air = createWeather({ initial }).getState();
    const sea = seaWeather(air, air.wind, date);
    return localSwell(sea.swell, sea.focus, 0, 0, shelter);
  };
  const shelteredStorm = swell('storm', 1);
  assert.ok(shelteredStorm > swell('clear_nortada', 1));
  assert.ok(shelteredStorm < 0.05 * swell('storm', 0));
});

test('live cloud cover replaces the marine light under a settled front and storm', () => {
  const weather = createWeather();
  const optics = () => {
    const { cloudCover, wind } = weather.getState();
    return stormSeaOptics(cloudCover, wind);
  };
  const warm = seconds => {
    for (let frame = 0; frame < 60 * seconds; frame++) weather.update(1 / 60, {});
  };
  assert.deepEqual(optics(), { deck: 0, chop: 0 });
  weather.setPreset('atlantic_front');
  warm(9);
  const building = optics();
  assert.ok(building.deck > 0 && building.deck < 1);
  warm(4);
  const front = optics();
  assert.equal(front.deck, 1);
  assert.ok(front.chop > 0.7 && front.chop < 1);
  weather.setPreset('storm');
  warm(13);
  assert.deepEqual(optics(), { deck: 1, chop: 1 });
  weather.setPreset('clear_nortada');
  warm(13);
  assert.deepEqual(optics(), { deck: 0, chop: 0 });
});

test('a cloudy lull still reflects the deck and a clear gale adds no cloud optics', () => {
  assert.deepEqual(stormSeaOptics(0.9, 3), { deck: 1, chop: 0 });
  assert.deepEqual(stormSeaOptics(0.16, 25), { deck: 0, chop: 0 });
  assert.deepEqual(stormSeaOptics(NaN, NaN), { deck: 0, chop: 0 });
  for (const [cloudCover, wind] of [[0.56, 9], [0.59, 12], [0.65, 14]]) {
    const { deck, chop } = stormSeaOptics(cloudCover, wind);
    assert.ok(chop > 0 && chop < deck && deck < 1);
    assert.ok(stormSeaOptics(cloudCover + 0.01, wind).deck > deck);
    assert.ok(stormSeaOptics(cloudCover, wind + 1).chop > chop);
  }
});

test('storm sea follows a weather transition and retains the clear sea path', () => {
  const weather = createWeather();
  const read = () => {
    const air = weather.getState();
    return stormSeaState(air, 0, seaWeather(air, 0, date).swell);
  };
  assert.deepEqual(read(), { energy: 0, caps: 0, spray: 0 });
  weather.setPreset('atlantic_front');
  weather.update(6, {});
  const building = read();
  weather.update(7, {});
  const front = read();
  assert.ok(building.energy < front.energy && front.energy > 0);
  assert.ok(front.caps > 0.006);
  assert.equal(front.spray, 0);
  weather.setPreset('storm');
  weather.update(13, {});
  const storm = read();
  assert.equal(storm.energy, 1);
  assert.ok(storm.caps > front.caps && storm.caps > 0.14 && storm.caps < 0.16);
  assert.equal(storm.spray, 1);
  assert.deepEqual(stormSeaState({ wind: NaN }, NaN, NaN), { energy: 0, caps: 0, spray: 0 });
});

test('depth-limited storm breakers scale with local swell and fade at the shore and in sheltered water', () => {
  assert.equal(breakerHeight(15.28, 22, 240, 1, 0), 15.28);
  assert.equal(breakerHeight(15.28, 65, 512, 1, 0, 1), 15.28);
  assert.equal(breakerHeight(15.28, 65, 512, 1, 1, 1), 0);
  assert.equal(breakerHeight(6.78, 22, 240, 1, 0), 6.78);
  assert.ok(Math.abs(breakerHeight(15.28, 3, 80, 1, 0) - 2.28) < 1e-12);
  for (const [shore, energy, shelter] of [[0, 1, 0], [512, 1, 0], [240, 0, 0], [240, 1, 1]]) {
    assert.equal(breakerHeight(15.28, 30, shore, energy, shelter), 0);
  }
  const focused = project(0, -9.0908, 39.6090);
  assert.equal(seaWeights(0, ...focused).nazare, 1);
  assert.equal(seaWeights(1, ...focused).nazare, 0);
  assert.equal(seaWeights(0, ...project(0, -9.078, 39.597)).nazare, 0);
  const weather = createWeather({ initial: 'storm' });
  const { swell, focus } = seaWeather(weather.getState(), 0, date);
  assert.ok(localSwell(swell, focus, seaWeights(0, ...focused).nazare, 0, 0) > 15);
});

test('breaker profiles keep steep faces on the High grid within range', () => {
  const values = spacing => Array.from({ length: 248 }, (_, i) =>
    breakerWave(0, 0, i / 20, 15.28, spacing));
  const range = spacing => Math.max(...values(spacing)) - Math.min(...values(spacing));
  assert.ok(range(10) > 15);
  assert.ok(range(20) > 12);
  assert.equal(range(55), 0);
  const calm = time => verticalWave(0, 0, time, { shore: 242, swell: 1.87 });
  const storm = time => verticalWave(0, 0, time, { shore: 242, swell: 15.28, energy: 1 });
  assert.equal(calm(0), verticalWave(0, 0, 0, { shore: 242, swell: 1.87, energy: 0 }));
  const largest = evaluate => Math.max(...Array.from({ length: 248 }, (_, i) => evaluate(i / 20)));
  assert.ok(largest(storm) > 7 && largest(calm) < 1);
});
