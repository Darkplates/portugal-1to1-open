import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { localTimeToUtc, solarPosition } from '../../client/engine/solar.js';
import { loadSettings } from '../../client/engine/settings.js';
import { gradeLisbon } from '../../client/render/grade.js';
import { auditThree, materialAPIs, standardShader } from '../../client/render/program-audit.mjs';
import { gridConvergence, rotateToGrid } from '../../client/sky/astronomy.js';
import { diffuseSkyLight, solarLightAt } from '../../client/sky/atmosphere.js';
import { weatherLight } from '../../client/sky/weather-light.js';
import { createWeather } from '../../client/sky/weather.js';
import { createSnowClimate, snowAt } from '../../client/sky/snow-climate.js';
import { project } from '../../shared/geo.js';

const root = new URL('../../', import.meta.url);
const original = '4bf6cd0';
const angle = join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
const native = process.platform === 'win32' && existsSync(join(angle, 'libEGL.dll'));
const baseline = native && spawnSync('git', ['cat-file', '-e', `${original}:client/landscape/materials.js`],
  { cwd: root, stdio: 'ignore' }).status === 0;
const literal = value => "'" + value.replaceAll("'", "''") + "'";
const torre = JSON.parse(readFileSync(new URL('./snow-cameras.json', import.meta.url)))
  .find(shot => shot.name === 'torre-eye-march');
const instant = localTimeToUtc(torre.date, torre.time, 'Europe/Lisbon');
const solar = solarPosition(torre.lat, torre.lon, instant);
const sunDirection = rotateToGrid(solar.direction, gridConvergence(0, torre.lon, torre.lat));
const origin = project(0, torre.lon, torre.lat);
const frame = { width: 1280, height: 720 };
const crop = { x: 200, y: 480, width: 450, height: 120 };
const slope = 0.02;
const eyeHeight = 1.65;
const tangent = Math.tan(loadSettings().fov * Math.PI / 360);
const forward = [-Math.sin(torre.yaw) * Math.cos(torre.pitch), Math.sin(torre.pitch),
  -Math.cos(torre.yaw) * Math.cos(torre.pitch)];
const right = [Math.cos(torre.yaw), 0, -Math.sin(torre.yaw)];
const up = [Math.sin(torre.yaw) * Math.sin(torre.pitch), Math.cos(torre.pitch),
  Math.cos(torre.yaw) * Math.sin(torre.pitch)];
const shift = [0.028, 0, 0.017];
const dot = (a, b) => a.reduce((sum, channel, i) => sum + channel * b[i], 0);
const glVec = values => `vec${values.length}(${values.map(value => value.toFixed(9)).join(', ')})`;
const luma = rgb => rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;

function torreLight(preset) {
  const weather = createWeather();
  weather.setPreset(preset);
  const air = weather.update(13, {});
  const light = weatherLight(air, solar.elevation, torre.h);
  const beam = solarLightAt(torre.h, solar.geometricElevation, solar.elevation, air.haze, air.cloudCover);
  const fill = diffuseSkyLight(solar.elevation, air.cloudCover, air.storm, 0, true);
  return {
    direct: beam.color.map(channel => channel * beam.intensity * light.beam / Math.PI),
    indirect: fill.ambient.map(channel => channel * fill.hemisphereIntensity * light.diffuse / Math.PI),
    climate: snowAt(createSnowClimate()(instant, 0, air), ...project(0, torre.lon, torre.lat)),
  };
}
const clear = torreLight(torre.weather), storm = torreLight('storm');

function display(rgb, exposure) {
  const y = luma(rgb) * exposure;
  const filmic = y * (y + 0.12) / (y * (y + 0.60) + 0.13);
  const mapped = rgb.map(value => value * exposure * filmic / Math.max(y, 1e-6));
  const peak = Math.max(...mapped);
  const excess = Math.max(0, peak - 0.80);
  const ceiling = 0.80 + 0.20 * excess / (excess + 0.20);
  const chroma = Math.max(0, Math.min(1, (ceiling - filmic) / Math.max(1e-6, peak - filmic)));
  return gradeLisbon(...mapped.map(channel => filmic + (channel - filmic) * chroma))
    .map(channel => 255 * (channel < 0.0031308 ? 12.92 * channel : 1.055 * channel ** (1 / 2.4) - 0.055));
}

function meanRgb(buffer, transform = rgb => rgb) {
  const totals = [0, 0, 0];
  for (let i = 0; i < buffer.length; i += 16) {
    const rgb = transform([buffer.readFloatLE(i), buffer.readFloatLE(i + 4), buffer.readFloatLE(i + 8)]);
    for (let channel = 0; channel < 3; channel++) totals[channel] += rgb[channel];
  }
  return totals.map(value => value / (buffer.length / 16));
}

function displayCrop(buffer, exposure) {
  const y = new Float64Array(crop.width * crop.height);
  let pixel = 0, peak = 0;
  const rgb = meanRgb(buffer, raw => {
    const colour = display(raw, exposure);
    y[pixel++] = luma(colour);
    peak = Math.max(peak, ...colour);
    return colour;
  });
  let variance = 0, highPass = 0;
  const mean = luma(rgb);
  for (let row = 1; row < crop.height - 1; row++) {
    for (let col = 1; col < crop.width - 1; col++) {
      const i = row * crop.width + col;
      variance += (y[i] - mean) ** 2;
      highPass += (4 * y[i] - y[i - 1] - y[i + 1] - y[i - crop.width] - y[i + crop.width]) ** 2;
    }
  }
  const count = (crop.width - 2) * (crop.height - 2);
  return { rgb, y, mean, peak, spread: Math.sqrt(variance / count), highPass: Math.sqrt(highPass / count) };
}

function registeredMotion(reference, moved) {
  let sum = 0, count = 0;
  for (let row = 0; row < crop.height; row++) {
    for (let col = 0; col < crop.width; col++) {
      const viewX = tangent * (2 * (crop.x + col + 0.5) - frame.width) / frame.height;
      // OpenGL reads back the bottom of the crop first.
      const viewY = tangent * (frame.height - 2 * (crop.y + crop.height - row - 0.5)) / frame.height;
      const ray = forward.map((value, i) => value + viewX * right[i] + viewY * up[i]);
      const depth = eyeHeight / (slope * ray[2] - ray[1]);
      const relative = ray.map((value, i) => value * depth - shift[i]);
      const movedDepth = dot(relative, forward);
      const x = (frame.width + frame.height * dot(relative, right) / (movedDepth * tangent)) * 0.5 - crop.x - 0.5;
      const y = (frame.height * (1 + dot(relative, up) / (movedDepth * tangent))) * 0.5 -
        (frame.height - crop.y - crop.height) - 0.5;
      const left = Math.floor(x), bottom = Math.floor(y);
      if (left < 0 || left >= crop.width - 1 || bottom < 0 || bottom >= crop.height - 1) continue;
      const u = x - left, v = y - bottom;
      const i = bottom * crop.width + left;
      const below = moved[i] * (1 - u) + moved[i + 1] * u;
      const above = moved[i + crop.width] * (1 - u) + moved[i + crop.width + 1] * u;
      sum += (reference[row * crop.width + col] - (below * (1 - v) + above * v)) ** 2;
      count++;
    }
  }
  assert.ok(count > 0.95 * crop.width * crop.height);
  return Math.sqrt(sum / count);
}

test('High terrain snow composes with the ground finish and preserves neutral readbacks', {
  skip: !baseline && 'Native ANGLE or the pre-W193 revision is unavailable',
}, async t => {
  const directory = mkdtempSync(join(tmpdir(), 'portugal-snow-render-'));
  t.after(() => {
    for (const file of readdirSync(directory)) unlinkSync(join(directory, file));
    rmdirSync(directory);
  });
  const before = await materialAPIs(original), after = await materialAPIs();
  for (const [name, api] of [['baseline', before], ['snow', after]]) {
    const ctx = { THREE: auditThree, uniforms: {} };
    const material = api.ground.createTerrainMaterial(ctx, { width: 2, height: 2 });
    const shader = standardShader();
    shader.vertexShader = shader.vertexShader.replace('in vec3 position, normal;', `
      in vec3 position;
      uniform float testAltitude;
      uniform int testSurface;
      uniform vec3 cameraPosition;
      const vec3 normal = normalize(vec3(0.0, 1.0, -${slope}));
      const vec3 testForward = ${glVec(forward)};
      const vec3 testRight = ${glVec(right)};
      const vec3 testUp = ${glVec(up)};`)
      .replace('4.0 + position.y * 10.0', 'testAltitude + position.y * 155.0')
      .replace('#include <beginnormal_vertex>', `
        float eyeDepth = 1.0;
        if (testSurface > 0) {
          vec2 pixel = ${glVec([crop.x + crop.width / 2, frame.height - crop.y - crop.height / 2])} +
            position.xy * ${glVec([crop.width / 2, crop.height / 2])};
          vec2 view = (2.0 * pixel - ${glVec([frame.width, frame.height])}) * ${(tangent / frame.height).toFixed(12)};
          vec3 ray = testForward + view.x * testRight + view.y * testUp;
          eyeDepth = (cameraPosition.y - testAltitude - ${slope} * cameraPosition.z) / (${slope} * ray.z - ray.y);
          transformed = cameraPosition + ray * eyeDepth;
        }
        #include <beginnormal_vertex>`)
      .replace('gl_Position = vec4(position, 1.0);', 'gl_Position = vec4(position * eyeDepth, eyeDepth);')
      .replace('#include <worldpos_vertex>', '#include <project_vertex>\n#include <worldpos_vertex>');
    shader.fragmentShader = shader.fragmentShader.replace('out vec4 colour;', `
      out vec4 colour;
      uniform float testLight;
      uniform int testSurface;
      const vec3 testSun = ${glVec(sunDirection)};
      const vec3 testClear = vec3(${clear.direct.join(', ')});
      const vec3 testStorm = vec3(${storm.direct.join(', ')});
      const vec3 testClearFill = vec3(${clear.indirect.join(', ')});
      const vec3 testStormFill = vec3(${storm.indirect.join(', ')});`)
      .replace('#include <map_fragment>', 'diffuseColor = texture(map, vMapUv);\n#include <map_fragment>')
      .replace('struct Diffuse {', 'struct Diffuse { vec3 indirectDiffuse;')
      .replace('Diffuse reflectedLight = Diffuse(', '#include <lights_physical_fragment>\n  Diffuse reflectedLight = Diffuse(vec3(0.0), ')
      .replace('#include <lights_fragment_begin>', `
        if (testSurface > 0) {
          if (testSurface == 4) diffuseColor.rgb = vec3(0.30, 0.28, 0.25);
          bool overcast = testSurface == 3 || testSurface == 4;
          vec3 beam = overcast ? testStorm : testClear;
          reflectedLight.directDiffuse = testSurface == 2 ? vec3(0.0) :
            diffuseColor.rgb * beam * max(0.0, dot(normal, testSun));
          reflectedLight.indirectDiffuse = diffuseColor.rgb * (overcast ? testStormFill : testClearFill);
        }
        #include <lights_fragment_begin>`)
      .replace('vec3 outgoingLight =', '#include <aomap_fragment>\n  vec3 outgoingLight =')
      .replace('colour = vec4(outgoingLight * normal.y, roughnessFactor);',
        'colour = vec4(testSurface == 0 ? outgoingLight * normal.y * testLight : reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, roughnessFactor);');
    material.onBeforeCompile(shader);
    if (name === 'snow') {
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', `
        #include <lights_fragment_end>
        if (testSurface == 6) lsSnowResponse.y = 0.0;`);
    }
    const prefix = '#version 300 es\nprecision highp float;\nprecision highp int;\n#define USE_MAP\n';
    for (const [suffix, macros, source] of [
      ['vert', '#define attribute in\n#define varying out\n', shader.vertexShader],
      ['frag', '#define varying in\n#define texture2D texture\n', shader.fragmentShader],
    ]) writeFileSync(join(directory, `${name}.${suffix}.glsl`),
      prefix + macros + source.replace(/#include <\w+>/g, ''));
  }
  const sources = ['client/sky/tools/AngleSmoke.cs', 'client/sky/tools/AngleDaylight.cs',
    'client/render/AngleOcclusion.cs', 'test/landscape/AngleSnow.cs'].map(path => literal(fileURLToPath(new URL(path, root))));
  const command = `$ErrorActionPreference = 'Stop'
    Add-Type -Path @(${sources.join(', ')})
    [SkyAngleSmoke]::RunSnow(${literal(angle)}, ${literal(directory)}, ${clear.climate[0]}, ${clear.climate[1]},
      ${storm.climate[0]}, ${storm.climate[1]}, [single[]]@(${[...sunDirection, ...origin, torre.h,
        eyeHeight, ...shift, crop.width, crop.height].join(', ')}))`;
  t.diagnostic(execFileSync('powershell.exe', ['-NoProfile', '-Command', command], { encoding: 'utf8' }).trim());

  for (const name of ['summer', 'lowland', 'winter', 'storm']) {
    const old = readFileSync(join(directory, `${name}-0.bin`));
    const current = readFileSync(join(directory, `${name}-1.bin`));
    assert.equal(current.length, 1280 * 720 * 16);
    assert.equal(current.length, old.length);
    let delta = 0, changed = 0, peak = 0;
    const neutral = name === 'summer' || name === 'lowland';
    for (let i = 0; i < current.length; i += 16) {
      const value = current.readFloatLE(i);
      assert.ok(Number.isFinite(value) && value >= 0 && value <= 1);
      const change = Math.abs(value - old.readFloatLE(i));
      delta += change;
      if (change > 0.004) changed++;
      if (neutral) for (let channel = 0; channel < 16; channel += 4) {
        peak = Math.max(peak, Math.abs(current.readFloatLE(i + channel) - old.readFloatLE(i + channel)));
      }
    }
    const mean = delta / (1280 * 720);
    t.diagnostic(`${name}: mean linear red delta ${mean.toFixed(7)}, ${changed} changed pixels`);
    // Linked shader variants can order their float operations differently.
    // Report the peak channel error instead of diffing a 14 MiB buffer.
    if (neutral) assert.ok(peak <= 0.000002, `${name}: peak neutral channel delta ${peak}`);
    else {
      const previousDistantDelta = name === 'winter' ? 0.4078680 : 0.1030118;
      assert.ok(changed > 100_000 && Math.abs(mean - previousDistantDelta) < 0.000001, name);
    }
  }

  const torreRgb = name => readFileSync(join(directory, `torre-${name}.bin`));
  const previous = [0.61, 0.66, 0.71].map((channel, i) =>
    0.96 * channel * (clear.direct[i] * sunDirection[1] + clear.indirect[i]));
  // Anchor the reduced fixture to the architect's previous 132.7 readback.
  // Model the extra exposure adaptation from the foreground's weighted
  // share of the frame. Sky, distant snow and granite keep their radiance.
  let low = 0, high = 2;
  for (let i = 0; i < 32; i++) {
    const midpoint = (low + high) / 2;
    if (luma(display(previous, midpoint)) < 132.7) low = midpoint;
    else high = midpoint;
  }
  const sun = torreRgb('sun'), shade = torreRgb('shade');
  const response = luma(meanRgb(sun)) / luma(previous);
  const exposure = (low + high) * 0.5 * response ** -0.48;
  const displaySun = displayCrop(sun, exposure);
  const displayShade = displayCrop(shade, exposure);
  const moved = displayCrop(torreRgb('moved'), exposure);
  const matte = displayCrop(torreRgb('matte'), exposure);
  const motion = registeredMotion(displaySun.y, moved.y);
  let glintPeak = 0, glints = 0;
  for (let i = 0; i < matte.y.length; i++) {
    const glint = displaySun.y[i] - matte.y[i];
    glintPeak = Math.max(glintPeak, glint);
    if (glint >= 1) glints++;
  }
  t.diagnostic(`Torre sun RGB ${displaySun.rgb.map(value => value.toFixed(1)).join('/')}, ` +
    `luma ${displaySun.mean.toFixed(2)}, peak channel ${displaySun.peak.toFixed(1)}, ` +
    `SD ${displaySun.spread.toFixed(2)}, Laplacian RMS ${displaySun.highPass.toFixed(3)}, ` +
    `registered motion RMS ${motion.toFixed(3)}`);
  t.diagnostic(`Torre shade RGB ${displayShade.rgb.map(value => value.toFixed(1)).join('/')}, ` +
    `glint peak ${glintPeak.toFixed(2)} over the matte probe across ${glints} pixels with ≥1 luma lift`);
  assert.ok(displaySun.mean >= 190 && displaySun.mean <= 225);
  assert.ok(displaySun.peak < 250);
  assert.ok(Math.max(...displaySun.rgb) - Math.min(...displaySun.rgb) <= 5, 'sunlit snow should read near neutral');
  assert.ok(displayShade.mean < displaySun.mean - 40 && displayShade.rgb[2] >= displayShade.rgb[0] + 10 &&
    displayShade.rgb[2] >= displayShade.rgb[1] + 5, 'snow shade should be dark and blue');
  assert.ok(displaySun.spread >= 4 && displaySun.spread <= 9, 'metre-scale snow texture should be visible');
  assert.ok(displaySun.highPass >= 0.5, 'grain and sparkle should survive the display curve');
  assert.ok(glintPeak >= 2 && glints > 0 && glints < 0.12 * matte.y.length, 'glints should be visible and sparse');
  assert.ok(motion < 0.4 && Math.abs(displaySun.highPass - moved.highPass) < 0.15,
    'the texture should remain stable after a 3 cm camera shift');
  assert.ok(luma(meanRgb(torreRgb('storm'))) > 1.6 * luma(meanRgb(torreRgb('granite'))));
});
