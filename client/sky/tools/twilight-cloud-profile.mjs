import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { project, zoneForLonLat } from '../../../shared/geo.js';
import { localTimeToUtc, solarPosition, timeZoneFor } from '../../engine/solar.js';
import { AERIAL_FRAGMENT, diffuseSkyLight, MULTISCATTER_FRAGMENT, SKY_VIEW_FRAGMENT,
  fogLightScale, solarLightAt, TRANSMITTANCE_FRAGMENT, twilightAirWeight } from '../atmosphere.js';
import { CLOUD_FRAGMENT, SCREEN_VERTEX } from '../clouds.js';
import { SKY_FRAGMENT } from '../display.js';
import { cityLights, localCloudGlow, starVisibility } from '../night.js';
import { makeNoiseVolume, makeWeatherMap } from '../noise.js';
import { coastalHumidity, createWeather } from '../weather.js';
import { weatherLight, wetDeckLight } from '../weather-light.js';
import { skySite } from './horizon-profile.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = fileURLToPath(new URL('../../../', import.meta.url));
const wet = process.argv.includes('--wet-deck');
const angle = process.argv.slice(2).find(arg => !arg.startsWith('--')) ??
  join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
if (process.platform !== 'win32' || !existsSync(join(angle, 'libEGL.dll'))) {
  console.log('SKIP: pass an installed Windows ANGLE DLL directory to run the twilight cloud profile');
  process.exit(0);
}

const baseline = wet ? 'cffe9f2' : '5c4ac82';
async function baselineModule(file) {
  const url = new URL(`../${file}?w316-baseline`, import.meta.url).href;
  const source = execFileSync('git', ['show', `${baseline}:client/sky/${file}`], { encoding: 'utf8', cwd: root });
  const hook = registerHooks({ load(target, context, next) {
    return target === url ? { format: 'module', source, shortCircuit: true } : next(target, context);
  } });
  try { return await import(url); }
  finally { hook.deregister(); }
}

const { cameras } = JSON.parse(readFileSync(join(root, 'tools/qa/cameras/night-w54.json'), 'utf8'));
// Heights above sea level shown in the architect's captures.
const heights = {
  'n-baixa-augusta': 60, 'n-porto-ribeira': 49, 'n-funchal': 120, 'n-ponta-delgada': 80,
  'n-coimbra': 102, 'n-evora': 353, 'n-alfama-eye': 50, 'n-lagos-marina': 54,
};
const fixes = cameras.map(camera => ({ ...camera, height: heights[camera.name] }));
const evora = fixes.find(camera => camera.name === 'n-evora');
const baixa = fixes.find(camera => camera.name === 'n-baixa-augusta');
const porto = fixes.find(camera => camera.name === 'n-porto-ribeira');
const date = '2026-06-21';
const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x-a)/(b-a)));
  return t*t*(3-2*t);
};
const solarAt = ({ lat, lon }, hour, zone) => solarPosition(lat, lon, localTimeToUtc(date, hour, timeZoneFor(zone)));

function fixture(camera, hour, tag = String(hour), glow = true) {
  const preset = wet ? camera.weather : 'clear_nortada';
  const { name, lat, lon, height, yaw, pitch } = camera;
  assert.ok(Number.isFinite(height), `${name}: missing capture height above sea level`);
  const zone = zoneForLonLat(lon, lat);
  const instant = localTimeToUtc(date, hour, timeZoneFor(zone));
  const solar = solarAt(camera, hour, zone);
  const { elevation, geometricElevation } = solar;
  const { uniforms } = skySite([name, zone, lat, lon, height, yaw, pitch, hour, 6, 21, preset]);
  const weather = createWeather({ initial: preset });
  weather.setPreset(preset, { seconds: 0 });
  const elapsed = wet ? 13 + 8/30 : 30;
  const air = weather.update(elapsed, { instant, zone, lat, lon, hour, elevation });
  const lighting = weatherLight(air, elevation, height);
  const night = uniforms.skyNight;
  const lunarFill = glow ? uniforms.skyMoonIlluminated*smooth(0, 0.4, uniforms.uMoonDir[1])*night : 0;
  const fill = diffuseSkyLight(elevation, air.cloudCover, air.storm, lunarFill, true);
  const haze = air.haze * (0.90 + 0.32*coastalHumidity(zone, lat, lon));
  const beam = solarLightAt(height, geometricElevation, elevation, haze, air.cloudCover);
  const [e, n] = project(zone, lon, lat);
  const sources = cityLights(zone, e, n);
  Object.assign(uniforms, {
    skyDeckDarkening: 1-lighting.diffuse, uCloudCover: air.cloudCover,
    skyCloudAmbient: fill.cloudAmbient.map(channel => channel*lighting.diffuse),
    skyLayerCover: [air.stratocumulus, air.cumulus+fill.fairCumulus, air.altostratus, air.cirrus],
    skyCloudWind: air.windOffset.map(value => value*0.001), skyWindDir: air.windDir,
    skyCloudTime: elapsed, skyHeat: air.heat*smooth(10,48,elevation),
    skyCloudSpill: localCloudGlow(sources),
    skyDarkSite: starVisibility(uniforms.uSunDir[1], uniforms.skyGalaxyCityGlow,
      uniforms.skyMoonIlluminated, uniforms.uMoonDir[1]).rural,
    skySolarTransmission: beam.transmission.map(channel => channel*lighting.beam),
    uFogColor: fill.fogColor.map(channel => channel*fogLightScale(lighting.diffuse,
      1-smooth(-8,3,elevation), twilightAirWeight(uniforms.uSunDir[1]))),
  });
  if (!glow) {
    uniforms.skyCities = [];
    uniforms.skyCloudSpill = uniforms.skyMoonIlluminated = 0;
  }
  uniforms.skyWetDeck = wetDeckLight(lighting.deck, air.rain, elevation, uniforms.skyCloudSpill,
    uniforms.skyMoonIlluminated*smooth(0,0.5,uniforms.uMoonDir[1]), { set: (...values) => values });
  assert.ok(uniforms.skySolarTransmission.every(Number.isFinite));
  return { name: `${name}-${tag}`, hour, elevation, yaw, pitch, uniforms };
}

const fixtures = [];
if (!wet) {
  let lo = 21, hi = 22;
  for (let i = 0; i < 16; i++) {
    const mid = (lo+hi)*0.5;
    if (solarAt(baixa, mid, 0).elevation > -4) lo = mid;
    else hi = mid;
  }
  fixtures.push(
    ...fixes.map(camera => fixture(camera, 21.5)),
    fixture(baixa, (lo+hi)*0.5, 'sun-minus-4'),
    fixture(baixa, 15), fixture(porto, 15), fixture(baixa, 23.5), fixture(evora, 23.5),
    fixture(evora, 1.5), fixture(evora, 23.5, 'no-clouds'),
    fixture(evora, 21.5, 'no-glow', false),
    fixture(evora, 21.5, 'no-low-deck'),
    fixture(evora, 21.5, 'no-ambient'),
  );
  fixtures.find(pose => pose.name.endsWith('no-clouds')).uniforms.skyLayerCover = [0, 0, 0, 0];
  const noLow = fixtures.find(pose => pose.name.endsWith('no-low-deck')).uniforms;
  noLow.skyLayerCover = [0, 0, ...noLow.skyLayerCover.slice(2)];
  fixtures.find(pose => pose.name.endsWith('no-ambient')).uniforms.skyCloudAmbient = [0, 0, 0];
} else {
  const shots = JSON.parse(readFileSync(join(root, 'tools/qa/cameras/sky-weather-w86.json'), 'utf8'));
  for (const shot of shots.filter(s => /^[pl]-(front|storm)-/.test(s.name))) {
    // Approximate height over the waterfront without loading terrain tiles.
    fixtures.push(fixture({ ...shot, height: shot.eye }, shot.time));
  }
  assert.equal(fixtures.length, 4);
}

const luma = (pixels, i) => 0.2126*pixels[i] + 0.7152*pixels[i+1] + 0.0722*pixels[i+2];
const width = 1280, height = 720;
const fov = Math.tan(67*Math.PI/360);
function skyElevation(pose, x, y, w, h) {
  const u = (2*(x+0.5)/w-1)*fov*w/h;
  const v = (2*(y+0.5)/h-1)*fov;
  return (v*Math.cos(pose.pitch)+Math.sin(pose.pitch))/Math.hypot(u,v,1);
}

function displayMetrics(directory, pose, suffix) {
  const samples = (label, variant = suffix) => {
    const bytes = readFileSync(join(directory, `${pose.name}-${label}${variant}.bin`));
    return new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength/4);
  };
  const scene = samples('display'), clear = samples('clear', 'Before');
  const field = samples('cloud');
  let ratio = 0, halo = 0, signal = 0, count = 0, present = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (skyElevation(pose, x, y, width, height) < 0.04) continue;
      const i = (y*width+x)*4;
      const base = luma(clear, i);
      const diff = luma(scene, i)-base;
      ratio = Math.max(ratio, 1 + diff/Math.max(1e-5,base));
      signal += Math.abs(diff);
      if (Math.abs(diff) > 0.00015) present++;
      if (x < width*0.48 && y > height*0.74) halo = Math.max(halo, diff);
      count++;
    }
  }
  // Compare cloud opacity gradients along and across the wind's vanishing lines.
  // Radial brush strokes have weak along-streak and strong across-streak gradients.
  let parallel = 0, across = 0, streak = 0, gradients = 0;
  const w = width/4, h = height/4;
  const [east, south] = pose.uniforms.skyWindDir;
  const along = east*Math.sin(pose.yaw)+south*Math.cos(pose.yaw);
  const forward = -along*Math.cos(pose.pitch);
  const right = east*Math.cos(pose.yaw)-south*Math.sin(pose.yaw);
  const up = along*Math.sin(pose.pitch);
  const cloudLight = (x, y) => {
    const i = ((4*y+2)*width + 4*x+2)*4;
    return luma(scene, i)-luma(clear, i);
  };
  for (let y = 1; y < h-1; y++) {
    for (let x = 1; x < w-1; x++) {
      if (skyElevation(pose, x, y, w, h) < 0.08) continue;
      const i = (y*w+x)*4+3;
      const dx = (field[i+4]-field[i-4])*0.5, dy = (field[i+w*4]-field[i-w*4])*0.5;
      const rx = forward*(x+0.5-w/2)-right*h/(2*fov);
      const ry = forward*(y+0.5-h/2)-up*h/(2*fov);
      const length = Math.hypot(rx, ry);
      parallel += ((dx*rx+dy*ry)/length)**2;
      across += ((-dx*ry+dy*rx)/length)**2;
      const lightX = (cloudLight(x+1,y)-cloudLight(x-1,y))*0.5;
      const lightY = (cloudLight(x,y+1)-cloudLight(x,y-1))*0.5;
      streak += ((-lightX*ry+lightY*rx)/length)**2;
      gradients++;
    }
  }
  return { scene, ratio, halo, signal: signal/count, coverage: present/count,
    anisotropy: Math.sqrt(across/Math.max(1e-20, parallel)), streakRms: Math.sqrt(streak/gradients) };
}

const escaped = x => `'${x.replaceAll("'", "''")}'`;
const directory = mkdtempSync(join(tmpdir(), 'portugal-twilight-clouds-'));
try {
  const oldClouds = await baselineModule('clouds.js');
  const oldDisplay = await baselineModule('display.js');
  const fragments = {
    transmittance: TRANSMITTANCE_FRAGMENT, multiscatter: MULTISCATTER_FRAGMENT,
    skyView: SKY_VIEW_FRAGMENT, aerial: AERIAL_FRAGMENT,
    cloudsBefore: oldClouds.CLOUD_FRAGMENT, cloudsAfter: CLOUD_FRAGMENT,
    displayBefore: oldDisplay.SKY_FRAGMENT, displayAfter: SKY_FRAGMENT,
  };
  const common = '#version 300 es\nprecision highp float;\nprecision highp int;\n#define texture2D texture\n';
  for (const [name, fragment] of Object.entries(fragments)) {
    writeFileSync(join(directory, `${name}.vert.glsl`),
      common + '#define varying out\nin vec3 position;\nin vec2 uv;\n' + SCREEN_VERTEX);
    const output = fragment.includes('out vec4 skyOutput;') ? '' : 'out vec4 outputColor;\n#define gl_FragColor outputColor\n';
    writeFileSync(join(directory, `${name}.frag.glsl`),
      common + '#define varying in\n' + output + fragment.replace(/#include <\w+>/g, ''));
  }
  for (const [file, contents] of [
    ['shape.rgba', makeNoiseVolume(40, 0x5102)], ['detail.rgba', makeNoiseVolume(28, 0x1207, true)],
    ['weather.rgba', makeWeatherMap()], ['poses.txt', fixtures.map(pose => pose.name).join('\n')],
  ]) writeFileSync(join(directory, file), contents);
  for (const { name, uniforms } of fixtures) {
    const lines = Object.entries(uniforms).flatMap(([key, value]) => key === 'skyCities'
      ? Array.from({ length: 8 }, (_, j) => `skyCities[${j}] ${(value[j] ?? [0,0,0,0]).join(' ')}`)
      : `${key} ${[].concat(value).join(' ')}`);
    writeFileSync(join(directory, name + '.txt'), lines.join('\n'));
  }
  const sources = ['AngleSmoke.cs', 'AngleDaylight.cs', 'AngleNight.cs', 'AngleTwilightClouds.cs',
    '../../render/AngleOcclusion.cs'].map(file => escaped(join(here, file))).join(', ');
  const command = `$ErrorActionPreference = 'Stop'; Add-Type -Path @(${sources}) -ReferencedAssemblies 'System.Drawing.dll'; [SkyAngleSmoke]::RunTwilightClouds(${escaped(angle)}, ${escaped(directory)})`;
  const result = spawnSync('powershell.exe', ['-NoProfile', '-Command', command], { stdio: 'inherit' });
  if (result.error) throw result.error;
  assert.equal(result.status, 0);
  for (const pose of fixtures) {
    const before = displayMetrics(directory, pose, 'Before');
    const after = displayMetrics(directory, pose, 'After');
    const short = ({ ratio, halo, signal, coverage, anisotropy, streakRms }) =>
      ({ ratio, halo, signal, coverage, anisotropy, streakRms });
    console.log(pose.name, pose.elevation.toFixed(2), JSON.stringify({ before: short(before), after: short(after) }));
    if (wet && pose.hour > 20) {
      const compare = scene => {
        let total = 0, peak = 0, count = 0;
        for (let y = height/2; y < height; y++) {
          for (let x = 0; x < width; x++) {
            const value = luma(scene, (y*width+x)*4);
            total += value;
            peak = Math.max(peak, value);
            count++;
          }
        }
        return { mean: total/count, peak };
      };
      const old = compare(before.scene), current = compare(after.scene);
      console.log('Upper half linear luminance', { old, current });
      assert.ok(current.mean > 0 && current.mean < old.mean && current.peak < old.peak);
    } else if (pose.hour === 15 || wet) {
      let total = 0, peak = 0;
      for (let i = 0; i < before.scene.length; i++) {
        const change = Math.abs(before.scene[i]-after.scene[i]);
        total += change;
        peak = Math.max(peak, change);
      }
      console.log('Daylight linear RGBA delta:', total/before.scene.length, 'mean,', peak, 'peak');
      assert.ok(total/before.scene.length <= 1e-5);
    } else if (pose.hour > 20 && pose.hour < 22) {
      assert.ok(after.ratio <= 1.06, `${pose.name}: peak composited luma ratio ${after.ratio}`);
      assert.ok(after.halo <= 0.0008, `${pose.name}: upper-left excess ${after.halo}`);
      assert.ok(after.anisotropy <= 2.60, `${pose.name}: cloud opacity anisotropy ${after.anisotropy}`);
      // The ambient ablation intentionally removes the baseline streak light.
      if (!pose.name.endsWith('no-ambient')) {
        assert.ok(after.streakRms <= before.streakRms*0.12, `${pose.name}: visible streak energy`);
      }
    } else if (pose.name.endsWith('no-clouds')) {
      assert.equal(after.signal, 0, 'zero coverage must leave the background unchanged');
    } else {
      assert.ok(after.signal > 0.000001 && after.ratio <= 1.18, `${pose.name}: night cloud visibility`);
    }
  }
} finally {
  for (const file of readdirSync(directory)) unlinkSync(join(directory, file));
  rmdirSync(directory);
}
