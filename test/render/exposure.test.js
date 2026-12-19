import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { loadSettings } from '../../client/engine/settings.js';
import { localTimeToUtc, solarPosition, timeZoneFor } from '../../client/engine/solar.js';
import { goldenExposure, twilightExposure } from '../../client/render/pipeline.js';
import { PRESETS } from '../../client/render/settings.js';
import { AERIAL_FRAGMENT, AERIAL_GLSL, goldenSurfaceLight, MULTISCATTER_FRAGMENT,
  TRANSMITTANCE_FRAGMENT } from '../../client/sky/atmosphere.js';
import { SHADOW_FRAGMENT, SKY_QUALITY } from '../../client/sky/clouds.js';
import { fogGLSL } from '../../client/sky/chunks.js';
import { makeNoiseVolume, makeWeatherMap } from '../../client/sky/noise.js';
import { daylightPairs } from '../../client/sky/tools/daylight-profile.mjs';
import { skySite } from '../../client/sky/tools/horizon-profile.mjs';
import { createWeather } from '../../client/sky/weather.js';
import { zoneForLonLat } from '../../shared/geo.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';

const angle = join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
const native = process.platform === 'win32' && existsSync(join(angle, 'libEGL.dll'));
const root = new URL('../../', import.meta.url);
const shots = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/wave19-W136.json', import.meta.url), 'utf8'));
const smooth = value => {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
};

function tourLighting(shot) {
  const settings = loadSettings({ getItem: () => JSON.stringify({
    day: shot.date, weather: shot.weather, quality: 'high', renderScale: 1, fov: 67, timeScale: 0,
  }) });
  const zone = zoneForLonLat(shot.lon, shot.lat);
  const instant = localTimeToUtc(settings.day, Math.round(shot.time * 60) / 60, timeZoneFor(zone));
  const solar = solarPosition(shot.lat, shot.lon, instant);
  const { cloudCover } = createWeather({ initial: shot.weather ?? 'clear_nortada' }).getState();
  return {
    size: PRESETS[settings.quality].meterSize,
    night: 1 - smooth((solar.elevation + 8) / 11),
    twilight: twilightExposure(solar.direction[1], cloudCover),
    golden: goldenExposure(solar.direction[1], cloudCover),
    goldenLight: goldenSurfaceLight(solar.elevation, cloudCover),
  };
}

test('the golden exposure ceiling follows the camera clock and weather', () => {
  validateCameras(shots, { complete: true });
  assert.deepEqual(shots.map(shot => tourLighting(shot).golden), [1, 1, 0, 0, 0, 0]);
});

test('the golden-hour camera file covers both Lisbon views, all controls and the golden national tour poses', () => {
  const w140 = JSON.parse(readFileSync(new URL('tools/qa/cameras/wave20-W140.json', root), 'utf8'));
  const national = JSON.parse(readFileSync(new URL('tools/qa/cameras/tour-national.json', root), 'utf8'));
  validateCameras(w140, { complete: true });
  assert.deepEqual(w140.slice(0, shots.length), shots);
  const included = new Map(w140.map(camera => [camera.name, camera]));
  const selected = national.filter(camera => {
    const { golden, goldenLight } = tourLighting(camera);
    return golden > 0 || goldenLight > 0;
  }).map(camera => ({ weather: 'clear_nortada', ...camera }));
  assert.deepEqual(w140.slice(shots.length), selected.filter(camera => !shots.some(shot => shot.name === camera.name)));
  for (const camera of selected) assert.deepEqual(included.get(camera.name), camera);
});

test('native v8 replay meets the two golden frame targets and keeps all four controls byte-identical', t => {
  if (!native) return t.skip('Native Windows ANGLE DLLs unavailable');
  if (!existsSync(new URL('data/tiles-v8/manifest.json', root))) return t.skip('National v8 tile bake unavailable');
  const revision = spawnSync('git', ['cat-file', '-e', '0ec2b81^{commit}'], { cwd: root });
  if (revision.status !== 0) return t.skip('Wave 19 reference commit unavailable');
  const replay = spawnSync(process.execPath, ['client/render/shadow-profile.mjs', '--golden', '--tour'], {
    cwd: root, encoding: 'utf8', timeout: 90_000,
  });
  assert.ifError(replay.error);
  assert.equal(replay.status, 0, `${replay.stdout}\n${replay.stderr}`);
  assert.match(replay.stdout, /Shadow profile checks passed/);
  t.diagnostic(replay.stdout.split(/\r?\n/).filter(line => /p10\/p50\/p90|Matched walls/.test(line)).join('\n'));
});

test('GPU exposure recovers from invalid samples and settles under tour settings', {
  skip: !native && 'Native Windows ANGLE DLLs unavailable',
}, () => {
  const directory = mkdtempSync(join(tmpdir(), 'pt-exposure-'));
  const write = (name, data) => writeFileSync(join(directory, name), data);
  const writeSetup = (name, uniforms) => write(name, Object.entries(uniforms)
    .map(([key, value]) => `${key} ${[].concat(value).join(' ')}`).join('\n'));
  try {
    const header = '#version 300 es\nprecision highp float; precision highp int; precision highp sampler2D;\n';
    const pairs = Object.fromEntries(['lookMeter', 'lookReduce', 'lookExposure']
      .map(name => [name, daylightPairs[name]]));
    pairs.exposureInput = [pairs.lookMeter[0], /* glsl */ `
      in vec2 vUv;
      out vec4 fragColor;
      uniform int uProbe;
      uniform vec3 uMedian, uWarm;
      void main() {
        if (uProbe <= 3) {
          float nanValue = uintBitsToFloat(0x7fc00000u);
          float infinity = uintBitsToFloat(0x7f800000u);
          vec2 meter = uProbe == 0 ? vec2(0) : uProbe == 1 ? vec2(nanValue, 1) :
            uProbe == 2 ? vec2(infinity, 1) : vec2(-7, 1);
          fragColor = vec4(meter, 0, 1);
        } else {
          vec3 surface = vUv.x > 0.85 ? uWarm : uMedian * (vUv.x < 0.1 ? 0.5 : 1.0);
          fragColor = vec4(vUv.y > 0.5 ? vec3(0.10, 0.16, 0.22) : surface, 1.0);
        }
      }`];
    for (const [name, fragment] of Object.entries({
      cloudShadow: SHADOW_FRAGMENT, transmittance: TRANSMITTANCE_FRAGMENT,
      multiscatter: MULTISCATTER_FRAGMENT, aerial: AERIAL_FRAGMENT,
      aerialSamples: /* glsl */ `
        ${AERIAL_GLSL}
        ${fogGLSL}
        uniform sampler2D tAerial;
        uniform vec3 uSunDir, uRay;
        uniform float uFogDensity, uSkyFogHeight, skyObserver;
        void main() {
          float d = (1.0 + floor(gl_FragCoord.x)) * 1000.0;
          vec4 air = portugalSampleAerial(tAerial, uRay, uSunDir, d);
          vec3 eye = vec3(0, skyObserver * 1000.0, 0);
          gl_FragColor = vec4(air.a, 1.0 - portugalLocalFog(eye, eye + uRay*d, uFogDensity, uSkyFogHeight), air.r, 1);
        }`,
    })) {
      pairs[name] = [pairs.lookMeter[0].replaceAll('vUv', 'vUV'),
        fragment.replace('out vec4 skyOutput;', '').replaceAll('skyOutput', 'gl_FragColor')];
    }
    for (const [name, [vertex, fragment]] of Object.entries(pairs)) {
      write(name + '.vert.glsl', header + 'in vec3 position;\n' + vertex);
      write(name + '.frag.glsl', header +
        (name.startsWith('look') || name === 'exposureInput' ? '' :
          '#define varying in\n#define texture2D texture\nout vec4 fixtureColor;\n#define gl_FragColor fixtureColor\n') +
        fragment.replace('#include <common>', ''));
    }
    write('shape.rgba', makeNoiseVolume(40, 0x5102));
    write('detail.rgba', makeNoiseVolume(28, 0x1207, true));
    write('weather.rgba', makeWeatherMap());
    // HDR inputs from the W136 adaptation probe. Keep them stable across
    // lighting changes so the exposure history can be tested independently.
    const swatches = [
      [[0.01159, 0.01474, 0.01317], [0.07623, 0.04454, 0.01834]],
      [[0.02538, 0.01861, 0.01555], [0.15645, 0.08316, 0.03114]],
    ];
    for (const [index, shot] of shots.entries()) {
      const [median, warm] = swatches[index] ?? swatches[0];
      writeSetup(`setup-${index}.txt`, { ...tourLighting(shot), median, warm });
      if (index >= swatches.length) continue;
      const { name, lat, lon, h, yaw, pitch, time, weather } = shot;
      const { uniforms } = skySite([name, 0, lat, lon, h, yaw, pitch, time, 6, 21, weather]);
      const weatherController = createWeather({ initial: weather });
      weatherController.setPreset(weather);
      const elapsed = 13 + 8 / 30 + 1 / 60;
      const { windOffset, cloudCover } = weatherController.update(elapsed, {});
      const elevation = Math.asin(uniforms.uSunDir[1]) * 180 / Math.PI;
      const cell = 36 / SKY_QUALITY.high.shadow;
      const shadowAnchor = uniforms.skyCloudAnchor.map(value => Math.round(value / cell) * cell);
      writeSetup(`air-${index}.txt`, {
        uSunDir: uniforms.uSunDir, skyObserver: uniforms.skyObserver, skyHaze: uniforms.skyHaze,
        skyLayerCover: uniforms.skyLayerCover, skyWindDir: uniforms.skyWindDir, skyWeatherRain: uniforms.skyWeatherRain,
        skyShadowExtent: 36, skyCloudAnchor: shadowAnchor, skyCloudTime: elapsed,
        skyGoldenCloud: goldenSurfaceLight(elevation, cloudCover),
        skyCloudWind: windOffset.map(value => value / 1000),
        uFogDensity: uniforms.uFogDensity, uSkyFogHeight: uniforms.uSkyFogHeight,
        uRay: [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)],
      });
    }
    const paths = ['../../client/sky/tools/AngleSmoke.cs', '../../client/sky/tools/AngleDaylight.cs',
      '../../client/render/AngleOcclusion.cs', './AngleExposure.cs']
      .map(path => fileURLToPath(new URL(path, import.meta.url)));
    const quote = value => "'" + value.replaceAll("'", "''") + "'";
    const command = `$ErrorActionPreference = 'Stop'
      Add-Type -Path @(${paths.map(quote).join(', ')})
      [SkyAngleSmoke]::RunExposure(${quote(angle)}, ${quote(directory)})`;
    const run = spawnSync('powershell.exe', ['-NoProfile', '-Command', command], { encoding: 'utf8', timeout: 60_000 });
    assert.ifError(run.error);
    assert.equal(run.status, 0, run.stderr + run.stdout);
    for (const probe of [0, 1, 2]) {
      assert.match(run.stdout, new RegExp(`meter ${probe} history 0 EV 0\\b`));
      assert.match(run.stdout, new RegExp(`meter ${probe} history 1 EV 0\\.25\\b`));
    }
    assert.match(run.stdout, /recovered EV 0\.5\b/);
    assert.match(run.stdout, /first valid meter EV 0\.5\b/);
    const skyEV = Number(run.stdout.match(/depth 1 EV (\S+)/)?.[1]);
    const groundEV = Number(run.stdout.match(/depth 0\.5 EV (\S+)/)?.[1]);
    assert.ok(skyEV < -2.5 && Math.abs(groundEV - 1.72) < 0.005, run.stdout);
    console.log('bright sky / ground EV', skyEV, groundEV);
    for (const [index, shot] of shots.entries()) {
      const match = run.stdout.match(new RegExp(`scene ${index}, old/settled EV ([^/]+)/([^\\s]+)`));
      assert.ok(match, run.stdout);
      if (index >= swatches.length) continue;
      const [, oldEV, settledEV] = match.map(Number);
      console.log(shot.name, 'old/settled EV', oldEV, settledEV);
      assert.ok(Math.abs(settledEV - 0.5) < Math.abs(oldEV - 0.5));
      assert.ok(settledEV <= 0.5 && settledEV >= 0.45);
      const shadow = readFileSync(join(directory, `shadow-${index}.bin`));
      const before = readFileSync(join(directory, `shadow-before-${index}.bin`));
      const aerial = readFileSync(join(directory, `aerial-${index}.bin`));
      const nearby = [], original = [];
      for (let y = 80; y < 112; y++) {
        for (let x = 80; x < 112; x++) {
          const offset = 16 * (y * 192 + x);
          const direct = shadow.readFloatLE(offset);
          const old = before.readFloatLE(offset);
          assert.ok(direct >= old && direct <= 1);
          nearby.push(direct);
          original.push(old);
        }
      }
      nearby.sort((a, b) => a - b);
      original.sort((a, b) => a - b);
      assert.ok(nearby[512] > original[512]);
      const summary = samples => [samples[0], samples[512], samples.at(-1)];
      console.log(shot.name, 'cloud direct min/median/max', summary(original), '→', summary(nearby),
        'air and fog transmittance at 1/2/3 km',
        [0, 16, 32].map(i => [aerial.readFloatLE(i), aerial.readFloatLE(i + 4)]));
    }
  } finally {
    for (const name of readdirSync(directory)) unlinkSync(join(directory, name));
    rmdirSync(directory);
  }
});
