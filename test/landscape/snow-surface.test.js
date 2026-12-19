import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { localTimeToUtc } from '../../client/engine/solar.js';
import { createScatterMaterial, landscapeTerrainUniforms, patchLandscapeTerrain } from '../../client/landscape/materials.js';
import { FRESH_SNOW_ALBEDO, snowCover } from '../../client/landscape/snow-surface.js';
import { createSnowClimate, precipitationPhase, snowAt, snowUniforms, updateSnowUniforms } from '../../client/sky/snow-climate.js';
import { createWeather, WEATHER_PRESETS } from '../../client/sky/weather.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';

const [e, n] = project(0, -7.6127, 40.3216);
const winter = Date.UTC(2026, 11, 21);
const stateAt = createSnowClimate();

test('aspect and curvature retain snow in sheltered hollows and leave rock faces visible', () => {
  const climate = stateAt(winter, 0, WEATHER_PRESETS.clear_nortada);
  const [line] = snowAt(climate, e, n);
  const exposed = { e, n, h: line + 100, up: 0.90 };
  const north = snowCover(climate, { ...exposed, facingNorth: 0.35 });
  const south = snowCover(climate, { ...exposed, facingNorth: -0.35 });
  const basin = snowCover(climate, { ...exposed, hollow: 0.7 });
  const ridge = snowCover(climate, { ...exposed, hollow: -0.7 });
  assert.ok(north > south + 0.25);
  assert.ok(basin > ridge + 0.25);
  assert.equal(snowCover(climate, { ...exposed, h: 1993, up: 0.25 }), 0);
  assert.ok(snowCover(climate, { ...exposed, h: 1993, up: 0.99 }) > 0.85);
  assert.equal(snowCover(climate, { ...exposed, h: 700 }), 0);
});

test('terrain snow breaks into patches without a tile boundary', () => {
  const climate = stateAt(winter, 0, WEATHER_PRESETS.clear_nortada);
  const [line] = snowAt(climate, e, n);
  const edge = Math.floor(e / 512) * 512;
  const transect = [];
  for (let distance = -32; distance < 32; distance++) {
    transect.push(snowCover(climate, { e: edge + distance, n, h: line + 100 }));
  }
  assert.ok(Math.max(...transect) - Math.min(...transect) > 0.25);
  assert.ok(Math.abs(transect[31] - transect[32]) < 0.1);
});

test('the clear Torre foreground is covered in March and bare in May and June', () => {
  const [e, n] = project(0, -7.61120, 40.32312);
  const weather = createWeather();
  weather.setPreset('clear_nortada');
  const air = weather.update(13, {});
  const atTorre = date => snowCover(stateAt(localTimeToUtc(date, 12.5, 'Europe/Lisbon'), 0, air),
    { e, n, h: 1988.9, up: 0.99 });
  assert.equal(atTorre('2027-03-15'), 1);
  assert.equal(atTorre('2027-05-01'), 0);
  assert.equal(atTorre('2027-06-15'), 0);
});

test('terrain and scatter use live scene uniforms with a neutral fallback', () => {
  class MeshStandardMaterial {}
  const scene = {};
  const terrain = { uniforms: {}, vertexShader: '#include <project_vertex>',
    fragmentShader: '#include <lights_physical_fragment>\n#include <lights_fragment_end>\n#include <aomap_fragment>' };
  const scatter = { ...terrain, uniforms: {} };
  patchLandscapeTerrain(terrain, landscapeTerrainUniforms(scene));
  createScatterMaterial({ THREE: { MeshStandardMaterial }, uniforms: scene }).onBeforeCompile(scatter);
  assert.equal(terrain.uniforms.lsSnowActive.value, 0);
  assert.equal(terrain.uniforms.lsSnowActive, scatter.uniforms.lsSnowActive);
  assert.match(terrain.fragmentShader, /snowDx = dFdx\(snowLocal\), snowDy = dFdy\(snowLocal\)/);
  assert.match(terrain.fragmentShader, /lsSnowHollow\(snowDx \* vec2\(1.0, -1.0\)/);
  assert.match(terrain.fragmentShader, /#include <lights_fragment_end>\s+\/\/[^\n]+\s+if \(lsSnowResponse.x > 0.0\)/);
  assert.ok(FRESH_SNOW_ALBEDO.every(channel => channel >= 0.80 && channel <= 0.90));
  assert.match(terrain.fragmentShader, new RegExp(`vec3\\(${FRESH_SNOW_ALBEDO.join(', ')}\\)`));
  assert.match(scatter.fragmentShader, /M_SCRUB \|\| m == M_GRASS/);
  assert.match(scatter.fragmentShader, /lsIsSnowConifer\(k\)/);
  updateSnowUniforms(snowUniforms(scene), stateAt(winter, 0, WEATHER_PRESETS.storm), 512, 2048);
  assert.equal(terrain.uniforms.lsSnowActive.value, 1);
  assert.deepEqual(scatter.uniforms.lsSnowOrigin.value, [512, -2048]);
  updateSnowUniforms(snowUniforms(scene), stateAt(Date.UTC(2027, 6, 15), 0, WEATHER_PRESETS.storm), 0, 0);
  assert.equal(terrain.uniforms.lsSnowActive.value, 0);
});

const cameras = validateCameras(JSON.parse(readFileSync(new URL('./snow-cameras.json', import.meta.url))), { complete: true });
const tileRoot = new URL('../../data/tiles-v10/', import.meta.url);

function sampleTerrainSnow(zone, centreE, centreN, climate) {
  const [tileX, tileY] = tileOf(0, centreE, centreN);
  let samples = 0, covered = 0, weight = 0, max = 0;
  for (let ty = tileY - 2; ty <= tileY + 2; ty++) {
    for (let tx = tileX - 2; tx <= tileX + 2; tx++) {
      const path = new URL(`${zone}/0/${tx}/${ty}.bin.gz`, tileRoot);
      if (!existsSync(path)) continue;
      const tile = decodeTile(gunzipSync(readFileSync(path)));
      const { heights, n: side } = tile.terrain;
      const step = tile.size / (side - 1);
      for (let y = 2; y < side - 1; y += 4) {
        for (let x = 2; x < side - 1; x += 4) {
          const i = y * side + x;
          const h = heights[i];
          const dx = (heights[i + 1] - heights[i - 1]) / (2 * step);
          const dn = (heights[i + side] - heights[i - side]) / (2 * step);
          const up = 1 / Math.hypot(dx, dn, 1);
          const curvature = (heights[i + 1] + heights[i - 1] +
            heights[i + side] + heights[i - side] - 4 * h) * 23 / (step * step);
          const cover = snowCover(climate, { e: tile.originX + x * step, n: tile.originY + y * step,
            h, up, facingNorth: -dn * up, hollow: Math.min(1, Math.max(-1, curvature)) });
          samples++;
          weight += cover;
          if (cover >= 0.5) covered++;
          max = Math.max(max, cover);
        }
      }
    }
  }
  return { samples, covered, mean: weight / samples, max };
}

test('v10 terrain and the warmed precipitation agree at the winter replay cameras', {
  skip: !existsSync(new URL('manifest.json', tileRoot)) && 'The v10 terrain fixtures are unavailable',
}, t => {
  const results = new Map();
  for (const shot of cameras) {
    const zone = zoneForLonLat(shot.lon, shot.lat);
    const [eyeE, eyeN] = project(zone, shot.lon, shot.lat);
    // The Pico camera observes the summit from lower down to the north.
    const [centreE, centreN] = shot.name.startsWith('pico-')
      ? project(zone, -28.398, 38.468) : [eyeE, eyeN];
    const weather = createWeather();
    weather.setPreset(shot.weather);
    weather.update(13, {});
    const air = weather.getState();
    const climate = stateAt(Date.parse(shot.date), zone, air);
    const metrics = sampleTerrainSnow(zone, centreE, centreN, climate);
    const phase = precipitationPhase(snowAt(climate, eyeE, eyeN)[2], shot.h);
    assert.ok(metrics.samples > 0, shot.name);
    results.set(shot.name, metrics);
    t.diagnostic(`${shot.name}: ${metrics.covered}/${metrics.samples} samples at ≥0.5 cover, mean ${metrics.mean.toFixed(3)}, peak ${metrics.max.toFixed(3)}; ` +
      `visible rain/sleet/snow ${Object.values(phase).map(value => (value * air.rain).toFixed(3)).join('/')}`);
    if (shot.name.endsWith('storm')) assert.equal(phase.snow, 1);
    if (shot.name === 'lisboa-rua-augusta-rain') assert.equal(phase.rain, 1);
  }
  for (const name of ['serra-da-estrela', 'braganca-cidadela-winter', 'evora-montado-winter', 'lisboa-rua-augusta-rain']) {
    assert.equal(results.get(name).max, 0, name);
  }
  assert.ok(results.get('serra-da-estrela-winter').mean > 0.35);
  assert.ok(results.get('serra-da-estrela-winter-storm').mean > results.get('serra-da-estrela-winter').mean + 0.10);
  assert.ok(results.get('torre-eye-january').mean > results.get('torre-eye-april').mean + 0.25);
  assert.ok(results.get('pico-january').max > 0.8);
});
