import assert from 'node:assert/strict';
import test from 'node:test';
import { createSnowClimate, precipitationPhase, snowAt } from '../../client/sky/snow-climate.js';
import { WEATHER_PRESETS } from '../../client/sky/weather.js';
import { project } from '../../shared/geo.js';

const clear = WEATHER_PRESETS.clear_nortada;
const front = WEATHER_PRESETS.atlantic_front;
const storm = WEATHER_PRESETS.storm;
const day = value => Date.parse(value);
const torre = project(0, -7.6127, 40.3216);

test('Estrela retains a winter snowpack and melts back in spring', () => {
  const climate = createSnowClimate();
  const december = snowAt(climate(day('2026-12-21'), 0, clear), ...torre);
  const january = snowAt(climate(day('2027-01-15'), 0, clear), ...torre);
  const april = snowAt(climate(day('2027-04-15'), 0, clear), ...torre);
  assert.ok(december[0] > 1400 && december[0] < 1650);
  assert.ok(january[0] < december[0] && january[1] > december[1]);
  assert.ok(april[0] - january[0] > 250 && april[1] < january[1] * 0.6);
  for (const zone of [0, 1, 2, 3, 4]) {
    for (const date of ['2027-06-21', '2027-07-15']) {
      const state = climate(day(date), zone, storm);
      assert.equal(state.active, false);
      assert.deepEqual(precipitationPhase(snowAt(state, ...torre)[2], 2351), { rain: 1, sleet: 0, snow: 0 });
    }
  }
});

test('fresh fronts lower the snowline and accumulate depth while warm clear spells melt it back', () => {
  const climate = createSnowClimate();
  const date = day('2026-12-21');
  const states = [storm, front, clear, WEATHER_PRESETS.alentejo_heat].map(air => snowAt(climate(date, 0, air), ...torre));
  for (let i = 1; i < states.length; i++) {
    assert.ok(states[i][0] > states[i - 1][0]);
    assert.ok(states[i][1] < states[i - 1][1]);
    assert.ok(states[i][2] > states[i - 1][2]);
  }
});

test('weather history is repeatable within the UTC day and independent of visit order', () => {
  const first = createSnowClimate(), second = createSnowClimate();
  const date = day('2027-01-15');
  const january = first(date, 0, clear);
  first(day('2027-07-13'), 1, storm);
  assert.deepEqual(first(date + 86_399_999, 0, clear), january);
  assert.deepEqual(second(date, 0, { ...clear, recentRain: 1, wetness: 1 }), january);
  const older = first(day('2026-01-15'), 0, clear);
  assert.notEqual(older.estrela[1], january.estrela[1], 'same climatology with a different simulated history');
});

test('mainland regions blend continuously and the high islands have distinct limits', () => {
  const climate = createSnowClimate();
  const date = day('2027-01-15');
  const mainland = climate(date, 0, storm);
  const geres = snowAt(mainland, ...project(0, -8.13, 41.81));
  const estrela = snowAt(mainland, ...torre);
  assert.ok(geres[0] < 1300 && estrela[1] > geres[1]);
  const [e, n] = torre;
  for (let offset = -31_000; offset < 31_000; offset += 137) {
    const here = snowAt(mainland, e + offset, n);
    const next = snowAt(mainland, e + offset + 1, n);
    assert.ok(Math.abs(here[0] - next[0]) < 0.1);
  }
  const pico = snowAt(climate(date, 3, clear), 0, 0);
  const madeira = snowAt(climate(date, 1, storm), 0, 0);
  assert.ok(pico[0] > 1900 && pico[0] < 2300 && pico[1] > 0.10);
  assert.ok(madeira[0] > 1500 && madeira[0] < 1862 && madeira[1] < 0.09);
});

test('precipitation transitions through sleet at the wet-bulb zero level', () => {
  const line = 1510;
  const warm = precipitationPhase(line, 700);
  const mixed = precipitationPhase(line, line + 40);
  const cold = precipitationPhase(line, 1993);
  assert.deepEqual(warm, { rain: 1, sleet: 0, snow: 0 });
  assert.ok(mixed.sleet > mixed.rain && mixed.sleet > mixed.snow);
  assert.deepEqual(cold, { rain: 0, sleet: 0, snow: 1 });
  for (let height = 1250; height <= 1800; height++) {
    const current = precipitationPhase(line, height);
    assert.ok(Math.abs(current.rain + current.sleet + current.snow - 1) < 1e-12);
    assert.ok(current.rain >= precipitationPhase(line, height + 1).rain);
  }
});
