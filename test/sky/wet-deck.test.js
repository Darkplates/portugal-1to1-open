import test from 'node:test';
import assert from 'node:assert/strict';
import { project } from '../../shared/geo.js';
import { cityLights, localCloudGlow } from '../../client/sky/night.js';
import { createWeather, rainStreakAmount } from '../../client/sky/weather.js';
import { weatherLight, wetDeckLight } from '../../client/sky/weather-light.js';
import { SKY_FRAGMENT, STARS_VERTEX, LEGACY_STARS_FRAGMENT, RAIN_FRAGMENT } from '../../client/sky/display.js';

const vector = { set: (...values) => values };
const spill = (lon, lat) => localCloudGlow(cityLights(0, ...project(0, lon, lat)));
const luma = ([r,g,b]) => 0.2126*r + 0.7152*g + 0.0722*b;
function sample(air, elevation, city = 0, moon = 0, height = 60) {
  const { deck } = weatherLight(air, elevation, height);
  return wetDeckLight(deck, air.rain, elevation, city, moon, vector);
}

for (const preset of ['atlantic_front', 'storm']) {
  test(preset + ' preserves cover, liquid precipitation and wetness across the capture clock change', () => {
    const weather = createWeather();
    weather.setPreset(preset);
    const day = weather.update(13, { instant: Date.UTC(2026,5,21,13), hour: 14, elevation: 70 });
    const night = weather.update(0, { instant: Date.UTC(2026,5,21,21,30), hour: 22.5, elevation: -12 });
    assert.deepEqual(night, day);
    assert.ok(night.wetness > 0 && night.rain >= 0.63);
    assert.equal(rainStreakAmount(night.rain, 1), day.rain);
    assert.equal(sample(day, 70)[3], 0);
    assert.equal(sample(night, -12, 0, 0, 5000)[3], 0);
    for (const elevation of [-4, -12, -25]) {
      const base = sample(night, elevation);
      assert.deepEqual(base, sample(night, elevation));
      // Even at zero resolved opacity the directional sky and stars are blocked.
      assert.ok(1 - base[3] < 0.001);
    }
  });

  test(preset + ' underside follows settlement light, moon phase and smooth twilight', () => {
    const air = createWeather({ initial: preset }).getState();
    const sea = spill(-12,39);
    assert.equal(sea, 0);
    const dark = sample(air,-16,sea);
    assert.ok(luma(sample(air,-16,sea,1)) > luma(sample(air,-16,sea,0.5)));
    for (const city of [spill(-8.611,41.13461), spill(-9.145306,38.701238)]) {
      const lit = sample(air,-16,city);
      assert.ok(luma(lit) > 2*luma(dark) && lit[0] > lit[2]);
      let previous = sample(air,8,city);
      for (let i = 799; i >= -1600; i--) {
        const next = sample(air,i/100,city);
        assert.ok(next.every((v,k) => Math.abs(v-previous[k]) < 0.004));
        previous = next;
      }
    }
  });
}

test('dry sky and trace drizzle keep their original response', () => {
  for (const preset of ['clear_nortada','fog_sintra','levante']) {
    assert.equal(sample(createWeather({ initial: preset }).getState(),-14)[3],0);
  }
  assert.equal(rainStreakAmount(0.07,1),0);
  assert.match(SKY_FRAGMENT,/mix\(color,underside,skyWetDeck\.a\)/);
  for (const shader of [STARS_VERTEX, LEGACY_STARS_FRAGMENT]) assert.match(shader,/1\.0-skyWetDeck\.a/);
  assert.match(RAIN_FRAGMENT,/nearEye\*skyWetDeck\.a/);
});
