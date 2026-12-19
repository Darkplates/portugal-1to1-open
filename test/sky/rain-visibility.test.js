import assert from 'node:assert/strict';
import test from 'node:test';
import { daylightRainBlend, rainHazeDensity, rainLampWeight, RAIN_HAZE, RAIN_STREAK } from '../../client/sky/rain-streaks.js';
import { precipitationPhase } from '../../client/sky/snow-climate.js';
import { createWeather, WEATHER_PRESETS } from '../../client/sky/weather.js';

function contrast(rate, distance) {
  const path = Math.max(0, distance - RAIN_HAZE.start);
  return Math.exp(-rainHazeDensity(rate, 1) * path ** 2 / (path + RAIN_HAZE.ramp));
}

test('rain contrast falls with distance and the blended liquid rate', t => {
  const weather = createWeather();
  weather.setPreset('storm');
  const scene = { instant: Date.UTC(2026, 11, 21, 12, 30), zone: 0, lat: 39.607, lon: -9.075, hour: 12.5 };
  let air;
  for (let frame = 0; frame < 13 * 30; frame++) air = weather.update(1 / 30, scene);
  assert.equal(air.rain, WEATHER_PRESETS.storm.rain);
  const distances = [20, 150, 300, 500, 1000, 3000];
  const storm = distances.map(distance => contrast(air.rain, distance));
  const front = distances.map(distance => contrast(WEATHER_PRESETS.atlantic_front.rain, distance));
  assert.deepEqual(storm.slice(0, 2), [1, 1]);
  assert.deepEqual(front.slice(0, 2), [1, 1]);
  for (let i = 2; i < distances.length; i++) {
    assert.ok(storm[i] < front[i] && front[i] < 1);
    assert.ok(storm[i] < storm[i - 1] && front[i] < front[i - 1]);
  }
  assert.ok(storm[2] > 0.88 && front[2] > 0.98);
  assert.ok(storm[5] < 0.05 && front[5] > storm[5] * 2);
  t.diagnostic(`Rain-only transmission at ${distances.join('/')} m: storm ${storm.map(v => v.toFixed(3))}; front ${front.map(v => v.toFixed(3))}`);
});

test('rain extinction follows the calibrated visibility ranges', () => {
  // Standard 2% contrast visibility for a fully developed, uniform rain column.
  const visibility = rate => -Math.log(0.02) / rainHazeDensity(rate, 1);
  const moderate = visibility(WEATHER_PRESETS.atlantic_front.rain);
  assert.ok(moderate >= 5000 && moderate <= 10000);
  const heavy = visibility(0.85);
  assert.ok(heavy >= 1000 && heavy <= 3000);
  assert.ok(visibility(WEATHER_PRESETS.storm.rain) < 1000);
});

test('rain haze and the new point draw leave clear, fog, snow and night controls alone', () => {
  for (const id of ['clear_nortada', 'fog_sintra', 'morning_mist_douro', 'levante']) {
    const air = WEATHER_PRESETS[id];
    assert.equal(daylightRainBlend(air.rain, 0), 0);
    assert.equal(rainHazeDensity(air.rain, daylightRainBlend(air.rain, 0)), 0);
  }
  const rain = WEATHER_PRESETS.atlantic_front.rain;
  assert.equal(daylightRainBlend(rain, 1), 0);
  assert.equal(daylightRainBlend(rain, 0.5), 0.5);
  assert.equal(daylightRainBlend(rain, 0), 1);
  const phase = precipitationPhase(1340, 1993);
  assert.equal(phase.snow, 1);
  assert.equal(rainHazeDensity(rain * phase.rain, 1), 0);
  assert.ok(rainHazeDensity(rain * 0.5, 1) < rainHazeDensity(rain, 1));
});

test('the exposure spans plausible drop lengths, in metres', () => {
  const { fallStep, exposure, minDiameter, maxDiameter } = RAIN_STREAK;
  assert.ok(fallStep * 2 * exposure > 0.10);
  assert.ok(fallStep * 4 * exposure < 0.30);
  assert.ok(minDiameter < maxDiameter && maxDiameter < 0.005);
});

test('night rain receives warm light inside the head and downward cone only', () => {
  const pole = 3.56;
  const core = rainLampWeight(0, 0.46, 0, pole);
  assert.ok(core > 0.95);
  assert.ok(rainLampWeight(0, -0.05, 0, pole) < 0.12 * core);
  assert.ok(rainLampWeight(0, 0.8, 0, pole) > rainLampWeight(0, 2.8, 0, pole));
  assert.ok(rainLampWeight(1.3, 1, 0, pole) < 0.1 * rainLampWeight(0.7, 1, 0, pole));
  assert.ok(rainLampWeight(1.3, 2, 0, pole) > rainLampWeight(1.3, 1, 0, pole));
  assert.equal(rainLampWeight(3, 1, 0, pole), 0);
  assert.equal(rainLampWeight(0, -0.75, 0, pole), 0);
  assert.equal(rainLampWeight(0, -0.2, 2, pole), 0);
  assert.ok(rainLampWeight(0, pole, 0, pole) < 0.02);
  assert.equal(rainLampWeight(0, pole + 0.15, 0, pole), 0);
  assert.ok(rainLampWeight(2, 5, 0, 5.64) > 0);
  assert.equal(rainLampWeight(6.5, 5, 0, 5.64), 0);
  // The cantilever's light moves into the carriageway with distance below the lens.
  assert.ok(rainLampWeight(0.25, 2, -3.1, 5.64, 0, -3.2 / 5.64) >
    rainLampWeight(0.25, 2, 3.1, 5.64, 0, -3.2 / 5.64));
});
