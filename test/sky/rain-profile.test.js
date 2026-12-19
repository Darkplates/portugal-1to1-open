import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { localTimeToUtc, solarPosition } from '../../client/engine/solar.js';
import { DISPLAY, FULLSCREEN_VERTEX } from '../../client/render/shaders.js';
import {
  AERIAL_FRAGMENT, AERIAL_GLSL, diffuseSkyLight, MULTISCATTER_FRAGMENT, TRANSMITTANCE_FRAGMENT,
} from '../../client/sky/atmosphere.js';
import { fogGLSL } from '../../client/sky/chunks.js';
import { RAIN_FRAGMENT, RAIN_VERTEX } from '../../client/sky/display.js';
import { FROZEN_FRAGMENT_SHADER, FROZEN_VERTEX } from '../../client/sky/frozen-precipitation.js';
import { rainHazeColor, rainHazeDensity, RAIN_HAZE, RAIN_STREAK_FRAGMENT, RAIN_STREAK_VERTEX, RAIN_STREAK,
  LAMP_RAIN_FRAGMENT, LAMP_RAIN_VERTEX, LAMP_RAIN_POINTS } from '../../client/sky/rain-streaks.js';
import { SCREEN_VERTEX, SKY_QUALITY } from '../../client/sky/clouds.js';
import { createWeather } from '../../client/sky/weather.js';
import { weatherLight } from '../../client/sky/weather-light.js';
import { project } from '../../shared/geo.js';
import { mulberry32 } from '../../shared/hash.js';

const root = new URL('../../', import.meta.url);
const original = '4147fd7';
const preW196 = '5deca05';
const angle = join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
const native = process.platform === 'win32' && existsSync(join(angle, 'libEGL.dll'));
const baseline = native && [original, preW196].every(revision =>
  spawnSync('git', ['cat-file', '-e', `${revision}:client/sky/display.js`],
    { cwd: root, stdio: 'ignore' }).status === 0);
const width = 1280, height = 720;
const luminance = [0.2126, 0.7152, 0.0722];

const background = /* glsl */ `
varying vec2 vUV;
uniform sampler2D tAerialPerspective;
uniform vec3 uSunDir, uFogColor;
uniform float skyEye, skyBaseFog, skyCeiling;
uniform int skySite;
${AERIAL_GLSL}
${fogGLSL}
void main() {
  // Separate distance bands keep the dark foreground and the far visibility measurable.
  float band = clamp(vUV.y, 0.0, 1.0);
  float stripe = smoothstep(-0.9, 0.9, sin(vUV.x*39.0));
  float surface = 0.0;
  float distanceMetres = 0.0;
  if (skySite == 0) {
    surface = mix(0.020, 0.043, stripe);
    distanceMetres = mix(32.0, 120.0, band);
  } else if (skySite == 1) {
    surface = mix(0.028, 0.053, stripe);
    distanceMetres = band < 0.76 ? mix(185.0, 310.0, band) : mix(800.0, 4600.0, band);
  } else if (skySite == 2) {
    surface = mix(0.029, 0.28, stripe);
    distanceMetres = mix(240.0, 2100.0, band * band * band);
  } else {
    float lamp = exp(-12.0 * dot(vUV-vec2(0.5, 0.55), vUV-vec2(0.5, 0.55)));
    gl_FragColor = vec4(vec3(0.009, 0.011, 0.014) + lamp * vec3(0.19, 0.093, 0.038), 1.0);
    return;
  }
  surface += 0.0014 * sin(vUV.y * 620.0) * sin(vUV.x * 411.0);
  vec3 ray = normalize(vec3((vUV.x - 0.5) * 1.8, (band - 0.85) * skyEye / distanceMetres, -1.0));
  vec3 eye = vec3(0.0, skyEye, 0.0);
  vec4 air = portugalSampleAerial(tAerialPerspective, ray, uSunDir, distanceMetres);
  vec3 color = vec3(surface) * air.a + air.rgb;
  gl_FragColor = vec4(mix(color, uFogColor,
    portugalLocalFog(eye, eye + ray * distanceMetres, skyBaseFog, skyCeiling)), 1.0);
}
`;

function nativeSites() {
  const cameras = JSON.parse(readFileSync(new URL('./rain-cameras.json', import.meta.url), 'utf8'));
  return [2, 0, 1, 5].flatMap(index => {
    const pose = cameras[index];
    const instant = localTimeToUtc(pose.date, pose.time, 'Europe/Lisbon');
    const sun = solarPosition(pose.lat, pose.lon, instant);
    const weather = createWeather();
    weather.setPreset(pose.weather);
    let air;
    const steps = 398;
    for (let frame = 0; frame < steps; frame++) air = weather.update(1 / 30,
      { instant, zone: 0, lat: pose.lat, lon: pose.lon, hour: pose.time, elevation: sun.elevation });
    const { diffuse } = weatherLight(air, sun.elevation, pose.h);
    const fill = diffuseSkyLight(sun.elevation, air.cloudCover, air.storm, 0, true);
    const [e, n] = project(0, pose.lon, pose.lat);
    const azimuth = sun.azimuth * Math.PI / 180, elevation = sun.elevation * Math.PI / 180;
    const fog = fill.fogColor.map(channel => channel * (0.35 + 0.65 * diffuse));
    const density = rainHazeDensity(air.rain, index === 5 ? 0 : 1);
    return [pose.h, pose.pitch, pose.yaw, e, -n, air.rain, air.haze, air.fog, air.ceiling, 1 - diffuse,
      ...fill.cloudAmbient.map(channel => channel * diffuse), ...fog,
      ...rainHazeColor(...fog), density / RAIN_HAZE.maximumExtinction,
      Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), -Math.cos(azimuth) * Math.cos(elevation),
      ...air.windDir.map(component => component * air.wind), ...air.windOffset, steps / 30];
  });
}

function rossioWeather() {
  const cameras = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/wave30-night-rain.json', import.meta.url), 'utf8'));
  return ['rossio-night-rain-level', 'rossio-night-storm-level'].flatMap(name => {
    const pose = cameras.find(camera => camera.name === name);
    const instant = localTimeToUtc(pose.date, pose.time, 'Europe/Lisbon');
    const { elevation } = solarPosition(pose.lat, pose.lon, instant);
    const weather = createWeather();
    weather.setPreset(pose.weather);
    let air;
    for (let frame = 0; frame < 398; frame++) air = weather.update(1 / 30,
      { instant, zone: 0, lat: pose.lat, lon: pose.lon, hour: pose.time, elevation });
    return [pose.h, pose.pitch, pose.yaw, air.rain, ...air.windDir.map(component => component * air.wind)];
  });
}

// Store one sample per candidate, before fragments from different streaks can overlap.
const lampGeometry = 'varying vec4 streakGeometry;\n' + LAMP_RAIN_VERTEX.replace('#include <logdepthbuf_vertex>', `
  if (vRainOpacity > 0.0) {
    vec3 head = nightLampHeads[0].xyz;
    vec4 lens = projectionMatrix * viewMatrix * vec4(head, 1.0);
    float relativeHeight = (gl_Position.y / gl_Position.w - lens.y / lens.w) * (0.5 * skyRainViewportHeight);
    streakGeometry = vec4(vRainShape.yz * 2.0, degrees(atan(vRainAxis.x, -vRainAxis.y)), relativeHeight);
    float address = (float(gl_VertexID) + 0.5) / ${LAMP_RAIN_POINTS}.0;
    gl_Position = vec4(2.0 * address - 1.0, 0.0, 0.0, 1.0);
    gl_PointSize = 1.0;
  }
`);

function readFrame(directory, name) {
  const bytes = readFileSync(join(directory, `${name}.bin`));
  assert.equal(bytes.length, width * height * 16);
  const samples = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
  return Float64Array.from({ length: width * height }, (_, i) =>
    255 * luminance.reduce((sum, weight, j) => sum + weight * samples[i * 4 + j], 0));
}

function measureLampStreaks(directory, frame) {
  const bytes = readFileSync(join(directory, `lamp-geometry-${frame}.bin`));
  assert.equal(bytes.length, LAMP_RAIN_POINTS * 16);
  const samples = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
  const streaks = [];
  for (let i = 0; i < samples.length; i += 4) {
    const [length, coreWidth, angle, relativeHeight] = samples.subarray(i, i + 4);
    if (length > 0) streaks.push({ length, coreWidth, angle, relativeHeight });
  }
  assert.ok(streaks.length > 0);
  const mean = fn => streaks.reduce((sum, streak) => sum + fn(streak), 0) / streaks.length;
  const angleMean = mean(streak => streak.angle);
  return {
    count: streaks.length,
    meanLength: mean(streak => streak.length),
    // Include the one-pixel box filter in the footprint, even for a subpixel core.
    aspectRatio: mean(streak => streak.length / (1 + streak.coreWidth)),
    angleMean,
    angleSpread: Math.sqrt(mean(streak => (streak.angle - angleMean) ** 2)),
    angleRange: Math.max(...streaks.map(streak => streak.angle)) - Math.min(...streaks.map(streak => streak.angle)),
    above: mean(streak => Number(streak.relativeHeight > 0)),
  };
}

function frameStats(values, x0 = 60, x1 = 1000, y0 = 100, y1 = 620) {
  const region = [];
  let sum = 0, detail = 0, n = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = y * width + x;
      const value = values[i];
      region.push(value);
      sum += value;
      if (y === y0 || y === y1 - 1) continue;
      detail += (values[i - width] + values[i + width] - 2 * value) ** 2;
      n++;
    }
  }
  region.sort((a, b) => a - b);
  const p2 = region[Math.floor(region.length * 0.02)];
  return { p2, mean: sum / region.length, contrast: region[Math.floor(region.length * 0.98)] - p2,
    vHP: Math.sqrt(detail / n) };
}

test('native rain preserves near blacks and reads at street height, from the air and over a night lamp pool', {
  skip: !baseline && 'Native ANGLE or a reference shader revision is unavailable',
}, t => {
  const directory = mkdtempSync(join(tmpdir(), 'portugal-rain-profile-'));
  t.after(() => {
    for (const file of readdirSync(directory)) unlinkSync(join(directory, file));
    rmdirSync(directory);
  });
  function referenceRain(revision) {
    const source = execFileSync('git', ['show', `${revision}:client/sky/display.js`], { cwd: root, encoding: 'utf8' });
    return [...source.matchAll(/export const RAIN_(?:VERTEX|FRAGMENT) = \/\* glsl \*\/ `([\s\S]*?)`;/g)]
      .map(([, glsl]) => glsl);
  }
  const prefix = '#version 300 es\nprecision highp float;\n';
  const tone = DISPLAY.replace('#include <tonemapping_pars_fragment>', `
    vec3 AgXToneMapping(vec3 color) { return color; }
    vec3 ACESFilmicToneMapping(vec3 color) { return color; }
  `);
  for (const [name, vertex, fragment] of [
    ['before', ...referenceRain(original)], ['preW196', ...referenceRain(preW196)], ['after', RAIN_VERTEX, RAIN_FRAGMENT],
    ['frozen', FROZEN_VERTEX, FROZEN_FRAGMENT_SHADER], ['streak', RAIN_STREAK_VERTEX, RAIN_STREAK_FRAGMENT],
    ['lampRain', LAMP_RAIN_VERTEX, LAMP_RAIN_FRAGMENT],
    ['lampGeometry', lampGeometry, 'varying vec4 streakGeometry; void main() { gl_FragColor = streakGeometry; }'],
    ['rainTransmittance', SCREEN_VERTEX, TRANSMITTANCE_FRAGMENT], ['rainMultiple', SCREEN_VERTEX, MULTISCATTER_FRAGMENT],
    ['rainAerial', SCREEN_VERTEX, AERIAL_FRAGMENT], ['rainBackground', SCREEN_VERTEX, background],
    ['rainTone', FULLSCREEN_VERTEX, tone],
  ]) {
    writeFileSync(join(directory, `${name}.vert.glsl`), prefix +
      '#define attribute in\n#define varying out\nin vec3 position;\nin vec2 uv;\n' +
      'uniform mat4 viewMatrix, projectionMatrix;\nuniform vec3 cameraPosition;\n' +
      vertex.replace(/#include <\w+>/g, ''));
    writeFileSync(join(directory, `${name}.frag.glsl`), prefix +
      '#define varying in\n#define texture2D texture\n' +
      (fragment.includes('gl_FragColor') ? 'out vec4 colour;\n#define gl_FragColor colour\n' : '') +
      fragment.replace(/#include <\w+>/g, ''));
  }
  const random = mulberry32(0x120da1);
  const drops = Float32Array.from({ length: SKY_QUALITY.high.rain * RAIN_STREAK.pointBudgetScale * 4 }, () => random());
  writeFileSync(join(directory, 'drops.bin'), new Uint8Array(drops.buffer));
  const fixture = Float32Array.from([RAIN_STREAK.span, RAIN_STREAK.height,
    RAIN_STREAK.fallStep, RAIN_STREAK.windDrift, ...nativeSites()]);
  writeFileSync(join(directory, 'sites.bin'), new Uint8Array(fixture.buffer));
  const lampFixture = Float32Array.from([LAMP_RAIN_POINTS, RAIN_STREAK.fallStep, ...rossioWeather()]);
  writeFileSync(join(directory, 'rossio.bin'), new Uint8Array(lampFixture.buffer));
  const literal = value => "'" + value.replaceAll("'", "''") + "'";
  const sources = ['client/sky/tools/AngleSmoke.cs', 'client/sky/tools/AngleDaylight.cs',
    'client/render/AngleOcclusion.cs', 'test/landscape/AngleSnow.cs', 'test/sky/AngleRain.cs']
    .map(path => literal(fileURLToPath(new URL(path, root))));
  const command = `$ErrorActionPreference = 'Stop'
    Add-Type -Path @(${sources.join(', ')})
    [SkyAngleSmoke]::RunRain(${literal(angle)}, ${literal(directory)})`;
  t.diagnostic(execFileSync('powershell.exe', ['-NoProfile', '-Command', command], { encoding: 'utf8' }).trim());

  const samples = 1280 * 720;
  for (const [i, label] of ['day drizzle', 'day front', 'day storm', 'dusk front', 'night front'].entries()) {
    const before = readFileSync(join(directory, `before-${i}.bin`));
    const after = readFileSync(join(directory, `after-${i}.bin`));
    assert.equal(before.length, samples * 16);
    assert.equal(after.length, before.length);
    if (i === 4) {
      let peak = 0, mean = 0, visible = 0;
      for (let j = 0; j < after.length; j += 4) {
        const a = after.readFloatLE(j), b = before.readFloatLE(j);
        const change = Math.abs(a - b);
        peak = Math.max(peak, change);
        mean += change / (samples * 4);
        if (j % 16 === 12 && (a > 0.04) !== (b > 0.04)) visible++;
      }
      t.diagnostic(`night front: RGBA absolute delta mean ${mean}, peak ${peak}; ${visible} visible pixels changed`);
      // The different shader binaries can round fragment coverage at the
      // alpha discard boundary. Require the visible footprint to match.
      assert.equal(visible, 0);
      assert.ok(mean < 0.0000001 && peak < 0.003);
      const wet = readFileSync(join(directory, 'wet-night.bin'));
      let brighter = 0, unchanged = 0;
      for (let j = 0; j < after.length; j += 16) {
        const alpha = after.readFloatLE(j+12);
        assert.equal(wet.readFloatLE(j+12), alpha);
        if (alpha <= 0.04) continue;
        const gain = wet.readFloatLE(j+4) - after.readFloatLE(j+4);
        if (gain > 0.02) brighter++;
        if (gain === 0) unchanged++;
      }
      t.diagnostic(`Night front camera fill: ${brighter} brighter pixels, ${unchanged} unchanged distant pixels`);
      assert.ok(brighter > 0 && unchanged > 0);
      continue;
    }
    let oldCount = 0, count = 0, thick = 0;
    for (let j = 12; j < after.length; j += 16) {
      if (before.readFloatLE(j) > 0.04) oldCount++;
      const alpha = after.readFloatLE(j);
      if (alpha > 0.04) count++;
      if (alpha > 0.35) thick++;
    }
    t.diagnostic(`${label}: ${oldCount} → ${count} pixels with alpha > 0.04; ${thick} above 0.35`);
    assert.ok(count > oldCount * 1.5 && count > 100 && count < samples * 0.03, label);
    assert.ok(thick < samples * 0.004, label);
  }

  for (const [i, label] of [[1, 'sleet mix'], [2, 'snow']]) {
    const frozen = readFileSync(join(directory, `frozen-${i}.bin`));
    const rain = readFileSync(join(directory, `after-${i}.bin`));
    let visible = 0, different = 0;
    for (let j = 12; j < frozen.length; j += 16) {
      const opacity = frozen.readFloatLE(j);
      assert.ok(Number.isFinite(opacity) && opacity >= 0 && opacity <= 1);
      if (opacity > 0.04) visible++;
      if (Math.abs(opacity - rain.readFloatLE(j)) > 0.04) different++;
    }
    t.diagnostic(`${label}: ${visible} visible pixels, ${different} different from rain`);
    assert.ok(visible > 100 && visible < samples * 0.05);
    assert.ok(different > 100);
  }

  function streakStats(name) {
    const bytes = readFileSync(join(directory, `streak-${name}.bin`));
    const alpha = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
    let count = 0, sum = 0, max = 0, minX = 1280, maxX = 0, minY = 720, maxY = 0;
    for (let i = 3; i < alpha.length; i += 4) {
      const opacity = alpha[i];
      if (opacity <= 0) continue;
      assert.ok(opacity <= 1 && Number.isFinite(opacity));
      for (let channel = 0; channel < 3; channel++) {
        assert.ok(alpha[i - 3 + channel] <= [0.10, 0.13, 0.18][channel] * RAIN_STREAK.cloudBaseFill + 1e-7);
      }
      if (opacity > 0.015) count++;
      sum += opacity;
      max = Math.max(max, opacity);
      const p = (i - 3) / 4, x = p % 1280, y = Math.floor(p / 1280);
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
    return { count, sum, max, width: maxX - minX + 1, height: maxY - minY + 1 };
  }
  const cases = ['drizzle', 'front', 'storm', 'aerial', 'near', 'far'];
  const [drizzle, front, storm, aerial, near, far] = cases.map(name => {
    const value = streakStats(name);
    t.diagnostic(`${name}: ${value.count} pixels above 0.015 alpha, peak ${value.max.toFixed(3)}, alpha sum ${value.sum.toFixed(2)}, bounds ${value.width} × ${value.height}`);
    return value;
  });
  const legacyAerial = readFileSync(join(directory, 'after-aerial.bin'));
  let legacyAerialCount = 0, legacyAerialPeak = 0;
  for (let i = 12; i < legacyAerial.length; i += 16) {
    const opacity = legacyAerial.readFloatLE(i);
    if (opacity > 0.015) legacyAerialCount++;
    legacyAerialPeak = Math.max(legacyAerialPeak, opacity);
  }
  t.diagnostic(`W189 aerial: ${legacyAerialCount} pixels above 0.015 alpha, peak ${legacyAerialPeak.toFixed(3)}`);
  assert.ok(drizzle.count > 0 && drizzle.count < front.count && front.count < storm.count);
  assert.ok(aerial.count > storm.count && aerial.count > legacyAerialCount * 1.25);
  assert.ok(aerial.max < 0.65);
  assert.ok(near.width <= 2 && far.width <= 2);
  assert.ok(near.height > 2.5 * far.height && near.height < 3.5 * far.height);
  assert.ok(near.sum > far.sum * 3);

  const surfaces = [[0, 'Rua Augusta eye-level front'], [1, 'Nazaré 180 m storm']].map(([site, label]) => {
    const dry = readFrame(directory, `surface-${site}-base`);
    const off = readFrame(directory, `surface-${site}-haze`);
    const region = site === 0 ? [60, 1000, 100, 620] : [60, 1000, 100, 540];
    const base = frameStats(dry, ...region), without = frameStats(off, ...region);
    const wet = ['rain', 'rain-next', 'rain-later'].map(frame => frameStats(readFrame(directory, `surface-${site}-${frame}`), ...region));
    t.diagnostic(`${label}: vHP ${without.vHP.toFixed(2)} → ${wet.map(row => row.vHP.toFixed(2)).join('/')}; near p2 ${base.p2.toFixed(2)} → ${Math.max(...wet.map(row => row.p2)).toFixed(2)}`);
    if (site === 1) {
      const farBase = frameStats(dry, 60, 1000, 565, 620);
      const farHaze = frameStats(off, 60, 1000, 565, 620);
      t.diagnostic(`Nazaré far bay: contrast ${farBase.contrast.toFixed(2)} → ${farHaze.contrast.toFixed(2)}`);
      return { label, base, without, wet, farBase, farHaze };
    }
    return { label, base, without, wet };
  });
  const bragaBase = frameStats(readFrame(directory, 'surface-2-base'));
  const bragaRain = frameStats(readFrame(directory, 'surface-2-rain'));
  t.diagnostic(`Braga 245 m front: mean ${bragaBase.mean.toFixed(2)} → ${bragaRain.mean.toFixed(2)}; p2 ${bragaBase.p2.toFixed(2)} → ${bragaRain.p2.toFixed(2)}`);

  const lampRegion = [480, 800, 276, 516];
  const lampBackground = readFrame(directory, 'surface-3-base');
  const lampRain = readFrame(directory, 'surface-3-rain');
  const lampOff = frameStats(lampBackground, ...lampRegion);
  const lampBefore = frameStats(readFrame(directory, 'surface-3-before'), ...lampRegion);
  const lampAfter = frameStats(lampRain, ...lampRegion);
  let lampPixels = 0, lampPeak = 0;
  for (let y = lampRegion[2]; y < lampRegion[3]; y++) {
    for (let x = lampRegion[0]; x < lampRegion[1]; x++) {
      const i = y * width + x;
      const delta = Math.abs(lampRain[i] - lampBackground[i]);
      if (delta >= 2) lampPixels++;
      lampPeak = Math.max(lampPeak, delta);
    }
  }
  t.diagnostic(`Alfama night light pool: vHP ${lampOff.vHP.toFixed(2)} off, ${lampBefore.vHP.toFixed(2)} before, ${lampAfter.vHP.toFixed(2)} after; ${lampPixels} pixels change by 2+ luma, peak ${lampPeak.toFixed(2)}`);
  const encode = luma => 255 * (1.055 * (luma / 255) ** (1 / 2.4) - 0.055);
  for (const [preset, name] of ['front', 'storm'].entries()) {
    for (let frame = 0; frame < 3; frame++) {
      const before = readFrame(directory, `lamp-${preset}-${frame}-0`).map(encode);
      const after = readFrame(directory, `lamp-${preset}-${frame}-1`).map(encode);
      // ANGLE readback has the framebuffer origin at the lower left.
      const cone = values => frameStats(values, 825, 875, 386, 431);
      const dark = values => values.subarray(0, width * 280);
      assert.deepEqual(dark(after), dark(before));
      const old = cone(before).vHP, lit = cone(after).vHP;
      const increased = after.reduce((sum, value, i) => sum + Number(value - before[i] > 2), 0);
      t.diagnostic(`Rossio lamp fixture ${name} frame ${frame + 1}: vHP ${old.toFixed(2)} → ${lit.toFixed(2)}, ${increased} pixels gain > 2 luma`);
      assert.ok(lit > old + 0.08 && increased > 12 && increased < 720);
      if (name === 'storm') {
        const { count, meanLength, aspectRatio, angleMean, angleSpread, angleRange, above } = measureLampStreaks(directory, frame);
        t.diagnostic(`Rossio storm, one lamp frame ${frame + 1}: ${count} traces, mean length ${meanLength.toFixed(2)} px, ` +
          `mean aspect ${aspectRatio.toFixed(2)}:1, mean slant ${angleMean.toFixed(2)}°, spread ${angleSpread.toFixed(2)}° SD ` +
          `(${angleRange.toFixed(2)}° range), above/below ${(100 * above).toFixed(1)}%/${(100 * (1 - above)).toFixed(1)}%`);
        assert.ok(aspectRatio >= 8);
        assert.ok(Math.abs(angleMean) < 15 && angleSpread < 1 && angleRange < 4);
        assert.ok(above <= 0.08 && count >= 20 && count <= 145);
      }
    }
  }
  const lightGain = name => readFrame(directory, `lamp-${name}`).reduce((sum, sample) => sum + sample, 0);
  const backLight = lightGain('backlit'), frontLight = lightGain('frontlit');
  t.diagnostic(`Isolated drop, relative luma in backlight/frontlight: ${(backLight / frontLight).toFixed(2)}×`);
  assert.ok(frontLight > 0 && backLight > frontLight * 1.4);
  for (const { label, base, without, wet } of surfaces) {
    assert.ok(wet.every(frame => frame.vHP - without.vHP >= 1.5), `${label} vHP gain`);
    assert.ok(wet.every(frame => frame.p2 - base.p2 <= 4), `${label} black level`);
  }
  const nazare = surfaces[1];
  assert.ok(nazare.without.contrast >= nazare.base.contrast * 0.75, 'The nearby town retains contrast');
  assert.ok(nazare.farHaze.contrast < nazare.farBase.contrast * 0.65, 'Rain fades the far bay');
  assert.ok(bragaRain.mean - bragaBase.mean <= 4, 'Braga frame mean');
  assert.ok(bragaRain.p2 - bragaBase.p2 <= 4, 'Braga black level');
  assert.ok(lampAfter.vHP - lampOff.vHP > 0.10 && lampPixels >= 10 && lampPeak >= 3, 'Night streaks read over the lamp pool');
  assert.ok(Math.abs(lampAfter.vHP - lampBefore.vHP) < 0.01, 'Night streak contrast matches the baseline');
});
