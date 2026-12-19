import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { localTimeToUtc, solarPosition } from '../../client/engine/solar.js';
import { diffuseSkyLight, solarLightAt } from '../../client/sky/atmosphere.js';
import { coastalHumidity, createWeather } from '../../client/sky/weather.js';

const root = new URL('../../', import.meta.url);
const angle = join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox', 'libEGL.dll');
const native = process.platform === 'win32' && existsSync(angle);
const latitude = 38.7104, longitude = -9.1310;
const weather = createWeather().getState();
const haze = weather.haze * (0.90 + 0.32 * coastalHumidity(0, latitude, longitude));

function light(hour, cover = weather.cloudCover) {
  const date = localTimeToUtc('2026-06-21', hour, 'Europe/Lisbon');
  const { elevation, geometricElevation } = solarPosition(latitude, longitude, date);
  return { elevation, ...solarLightAt(110, geometricElevation, elevation, haze, cover) };
}

function temperature([r, g, b]) {
  const X = 0.4124564*r + 0.3575761*g + 0.1804375*b;
  const Y = 0.2126729*r + 0.7151522*g + 0.0721750*b;
  const Z = 0.0193339*r + 0.1191920*g + 0.9503041*b;
  const n = (X/(X+Y+Z) - 0.3320) / (0.1858 - Y/(X+Y+Z));
  return 449*n**3 + 3525*n**2 + 6823.3*n + 5520.33;
}

test('Lisbon facades receive a strong warm beam at 3° and cooler indirect fill', t => {
  const golden = light(20.725);
  const cct = temperature(golden.color);
  assert.ok(Math.abs(golden.elevation - 3) < 0.1);
  assert.ok(cct > 1800 && cct < 3500);
  assert.ok(golden.intensity > 2 && golden.intensity < light(13).intensity);
  // The light intensity scales peak red. Compare photometric output after
  // the atmosphere has attenuated the other two channels.
  const luminance = ({ intensity, color: [r, g, b] }) =>
    intensity * (0.2126 * r + 0.7152 * g + 0.0722 * b);
  assert.ok(luminance(light(20)) > luminance(golden) && luminance(light(20)) < luminance(light(13)));
  assert.ok(light(20.725, 0.9).intensity < golden.intensity * 0.5);
  const fill = diffuseSkyLight(golden.elevation, weather.cloudCover, weather.storm, 0, true);
  assert.ok(fill.ambient[2] > fill.ambient[0] * 1.7);
  assert.ok(fill.hemisphereIntensity < 0.45 && fill.fairCumulus > 0.1);
  assert.equal(light(21.3).intensity, 0);
  assert.deepEqual(light(23).transmission, [0, 0, 0]);
  t.diagnostic(`Lisbon 20:43:30 WEST, ${golden.elevation.toFixed(2)}°: ${Math.round(cct)} K, ` +
    `peak direct irradiance ${golden.intensity.toFixed(3)}, hemisphere intensity ${fill.hemisphereIntensity.toFixed(3)}`);
});

test('daylight ANGLE probes measure sky, clouds and golden facade colour after exposure and grading', {
  skip: !native && 'Native Windows ANGLE DLLs unavailable',
}, () => {
  const result = spawnSync(process.execPath, ['client/sky/tools/shader-smoke.mjs', '--facades'], {
    cwd: root, encoding: 'utf8', timeout: 60_000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  assert.match(result.stdout, /Daylight and filmic checks passed/);
  assert.match(result.stdout, /Facade colour and luminance checks passed/);
});
