import assert from 'node:assert/strict';
import { mkdtemp, rmdir, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { createWeather } from '../../client/sky/weather.js';
import { rainbowStrength, showerAt, weatherLight } from '../../client/sky/weather-light.js';
import { captureShots } from '../../tools/qa/capture.mjs';

const state = preset => createWeather({ initial: preset }).getState();

test('thick precipitation decks extinguish the beam and cut diffuse daylight', () => {
  const clear = state('clear_nortada');
  for (const elevation of [-20, -4, 3, 8, 24, 70]) {
    assert.deepEqual(weatherLight(clear, elevation, 12), { deck: 0, beam: 1, diffuse: 1 });
  }
  for (const preset of ['atlantic_front', 'storm']) {
    const weather = state(preset);
    const below = weatherLight(weather, 24, 12);
    assert.ok(below.beam < 0.002, preset);
    assert.ok(below.diffuse >= 0.20 && below.diffuse < 0.32, preset);
    assert.equal(weatherLight(weather, -10, 12).diffuse, 1, preset);
    assert.deepEqual(weatherLight(weather, 24, 4500), { deck: 0, beam: 1, diffuse: 1 });
  }
  const lowDeck = { ...clear, stratocumulus: 0.9, cloudCover: 0.56 };
  assert.ok(weatherLight(lowDeck, 30, 12).beam < 0.02);
  const broken = { ...clear, cumulus: 0.85, cloudCover: 0.58, rain: 0.35 };
  assert.equal(weatherLight(broken, 24, 12).beam, 1);
});

test('lighting follows the cloud layers continuously through a preset change', () => {
  const weather = createWeather();
  weather.setPreset('atlantic_front');
  let previous = weatherLight(weather.getState(), 24, 12);
  for (let frame = 0; frame < 360; frame++) {
    const current = weatherLight(weather.update(1 / 30, {}), 24, 12);
    assert.ok(current.beam <= previous.beam && previous.beam - current.beam < 0.025);
    assert.ok(current.diffuse <= previous.diffuse && previous.diffuse - current.diffuse < 0.025);
    previous = current;
  }
  assert.ok(previous.beam < 0.002);
});

test('rainbows require an antisolar shower and an unobscured low solar beam', () => {
  const air = { ...state('clear_nortada'), cumulus: 0.50, rain: 0.36, recentRain: 0.6 };
  // Place the boundary between the sunward and antisolar probes in the
  // periodic texture, then reverse the solar azimuth.
  const size = 16;
  const map = new Uint8Array(size ** 2 * 4);
  for (let i = 0; i < size ** 2; i++) {
    const wet = i % size < 8 ? 255 : 0;
    map.set([wet, 128, wet, 255], i * 4);
  }
  const position = { e: 13524, s: 0, height: 12 };
  const sun = { x: 0.92, y: 0.39, z: 0 };
  const shower = showerAt(map, size, air, position, sun);
  assert.deepEqual(shower, { sunGap: 1, rain: air.rain });
  assert.equal(showerAt(map, size, air, position, { ...sun, x: -sun.x }).rain, 0);
  assert.equal(rainbowStrength(air, 23, 2.4, 0, shower), 1);
  assert.equal(rainbowStrength(air, 23, 0, 0, shower), 0);
  assert.equal(rainbowStrength(air, 23, 2.4, 0.9, shower), 0);
  assert.equal(rainbowStrength(air, 23, 2.4, 0, { ...shower, rain: 0 }), 0);
  assert.equal(rainbowStrength(air, 23, 2.4, 0, { ...shower, sunGap: 0 }), 0);
  assert.equal(rainbowStrength(air, 43, 2.4, 0, shower), 0);
  assert.equal(rainbowStrength(air, -5, 2.4, 0, shower), 0);
});

test('regular capture settles explicit weather for at least 13 simulation seconds', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'portugal-weather-capture-'));
  t.after(async () => {
    await unlink(join(directory, 'rain.jpg')).catch(error => {
      if (error.code !== 'ENOENT') throw error;
    });
    await rmdir(directory);
  });
  const shot = { name: 'rain', lat: 38.71, lon: -9.14, weather: 'atlantic_front', wait: 0 };
  const steps = [];
  const weather = createWeather();
  const pose = {};
  const scope = {
    performance, setTimeout: resolve => resolve(),
    document: { getElementById: () => ({}), querySelector: () => ({}) },
    __game: {
      player: pose, camera: { position: pose },
      teleport: () => { weather.setPreset(shot.weather); return true; },
      setTime() {},
      stats: () => ({ pending: 0 }),
      step(n, dt) {
        steps.push([n, dt]);
        for (let i = 0; i < n; i++) weather.update(dt, {});
      },
    },
  };
  scope.window = scope;
  const browser = {
    client: { async send(method, params) {
      if (method === 'Runtime.evaluate') return { result: { value: await runInNewContext(params.expression, scope) } };
      if (method === 'Page.captureScreenshot') return { data: Buffer.from('capture').toString('base64') };
      return {};
    } },
    async close() {},
  };
  const result = await captureShots('http://localhost:8080', [shot], directory, { openBrowser: async () => browser });
  assert.equal(result.results[0].ok, true, result.results[0].error);
  assert.deepEqual(steps[0], [1, 0]);
  assert.ok(steps.reduce((seconds, [n, dt]) => seconds + n * dt, 0) >= 13);
  assert.equal(weather.getState().transition, 1);
  assert.equal(weather.getState().rain, 0.63);
});
