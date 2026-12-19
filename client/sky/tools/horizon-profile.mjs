import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { project } from '../../../shared/geo.js';
import { localTimeToUtc, solarPosition, timeZoneFor } from '../../engine/solar.js';
import { equatorialToGrid, gridConvergence, lunarPosition, rotateToGrid, transformDirection } from '../astronomy.js';
import { transmittanceAt } from '../atmosphere.js';
import { cityLights, GALACTIC_CENTRE, GALACTIC_POLE } from '../night.js';
import { automaticWeather, coastalHumidity, createWeather, weatherRegion } from '../weather.js';

const radius = 6360;
const deg = Math.PI / 180;
const halfFov = Math.tan(67 * deg / 2);
const daySites = [
  ['Sintra', 0, 38.7860, -9.3880, 540, 0.75 * Math.PI, -0.25],
  ['Fanal', 1, 32.8150, -17.1440, 1250, 0, -0.43],
  ['Coimbra', 0, 40.2075193, -8.4260339, 119, 0.8876, -0.02],
  ['Pena', 0, 38.7865502, -9.3877044, 560, 1.1233, -0.12],
];

const clamp = x => Math.min(1, Math.max(0, x));
function smooth(a, b, x) {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

export function horizonSites() {
  const sites = [...daySites,
    ['Belém sunset', 0, 38.6908, -9.2146, 25, 0.93, 0.05, 20 + 50 / 60],
    ['Belém night', 0, 38.6908, -9.2146, 15, 0.93, 0.05, 21.5, 12, 4],
  ];
  return sites.map(skySite);
}

export function stippleSite() {
  return skySite(['Monsanto', 0, 40.039, -7.115, 820, Math.PI, -0.3, 12, 6, 21, 'auto']);
}

export function skySite([name, zone, lat, lon, height, yaw, pitch, hour = 13, month = 6, day = 21, preset = 'clear_nortada']) {
  const date = `2026-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const instant = localTimeToUtc(date, hour, timeZoneFor(zone));
  const convergence = gridConvergence(zone, lon, lat);
  const solar = solarPosition(lat, lon, instant);
  const sun = rotateToGrid(solar.direction, convergence);
  const moon = lunarPosition(lat, lon, instant, height, convergence);
  const rows = equatorialToGrid(lat, lon, instant, convergence);
  const [e, n] = project(zone, lon, lat);
  const lights = cityLights(zone, e, n);
  if (preset === 'auto') preset = automaticWeather(instant, weatherRegion(zone, lat, lon), zone, hour);
  const weather = createWeather({ initial: preset }).getState();
  const daylight = smooth(-13, 15, solar.elevation);
  const night = 1 - smooth(-13, -3, solar.elevation);
  const warm = smooth(-9, 0, solar.elevation) * (1 - smooth(5, 27, solar.elevation));
  const lunarFill = moon.illuminated * smooth(0, 0.4, moon.direction[1]) * night;
  const fairCumulus = 0.14 * smooth(0, 4, solar.elevation) * (1 - smooth(0.16, 0.42, weather.cloudCover));
  const haze = weather.haze * (0.90 + 0.32 * coastalHumidity(zone, lat, lon));
  const cosine = Math.sin(solar.geometricElevation * deg);
  const solarTransmission = transmittanceAt(height, cosine < 0 && solar.elevation > -0.88 ? 0 : cosine, haze)
    .map(value => value * smooth(-0.88, 0.12, solar.elevation));
  const c = Math.cos(yaw), s = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  return { name, height, pitch, preset, uniforms: {
    uSunDir: sun, uMoonDir: moon.direction, skyMoonIlluminated: moon.illuminated,
    skyMoonLight: moon.lightDirection, skyMoonRadius: moon.angularRadius,
    skyCelestialPole: transformDirection(rows, [0, 0, 1]),
    skyGalaxyPole: transformDirection(rows, GALACTIC_POLE), skyGalaxyCentre: transformDirection(rows, GALACTIC_CENTRE),
    skyCities: lights.map(({ east, south, strength, distance }) => [east, south, strength, distance / 1000]),
    skyGalaxyCityGlow: lights.reduce((sum, { strength }) => sum + strength, 0),
    skyNight: night, skyObserver: height / 1000, skyCameraAltitude: height / 1000,
    skyHaze: haze, skySolarTransmission: solarTransmission,
    uFogColor: [0.016 + 0.494 * daylight + warm * 0.31 + lunarFill * 0.027,
      0.026 + 0.574 * daylight + warm * 0.115 + lunarFill * 0.035,
      0.051 + 0.659 * daylight + warm * 0.029 + lunarFill * 0.054],
    uFogDensity: weather.fog, uSkyFogHeight: weather.ceiling,
    skyLayerCover: [weather.stratocumulus, weather.cumulus + fairCumulus, weather.altostratus, weather.cirrus],
    skyCloudAnchor: [e / 1000, -n / 1000], skyHeat: weather.heat, skyWeatherRain: weather.rain,
    skyCloudAmbient: [0.013 + 0.317 * daylight + warm * 0.095 + lunarFill * 0.026,
      0.022 + 0.458 * daylight + warm * 0.041 + lunarFill * 0.035,
      0.047 + 0.643 * daylight + lunarFill * 0.053].map(x => x * 1.16),
    skyWindDir: [-Math.sin(weather.heading * deg), Math.cos(weather.heading * deg)],
    skyCameraMatrix: [c, 0, -s, 0, s * sp, cp, c * sp, 0, s * cp, -sp, c * cp, 0, 0, 0, 0, 1],
    skyProjectionInverse: [halfFov * 16 / 9, 0, 0, 0, 0, halfFov, 0, 0, 0, 0, 1, 0, 0, 0, -1, 1],
    skyPreviousViewProjection: [c / (halfFov * 16 / 9), s * sp / halfFov, -s * cp, -s * cp,
      0, cp / halfFov, sp, sp, -s / (halfFov * 16 / 9), c * sp / halfFov, -c * cp, -c * cp, 0, 0, 0, 0],
  } };
}

function rayY(site, x, y, width, height) {
  const u = (2 * x / width - 1) * halfFov * 16 / 9;
  const v = (2 * y / height - 1) * halfFov;
  return (v * Math.cos(site.pitch) + Math.sin(site.pitch)) / Math.hypot(u, v, 1);
}

const luminance = (pixels, i) => 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
function profile(site, pixels, width, height, alpha) {
  const r = radius + site.height / 1000;
  const horizon = -Math.sqrt((r - radius) * (r + radius)) / r;
  let max = 0, peak = 0, curvature = 0, count = 0, maximum = 0, tangentJump = 0, tangentCount = 0;
  for (let y = 1; y < height - 1; y++) {
    if (Math.abs(rayY(site, width / 2, y + 0.5, width, height) - horizon) > 0.052) continue;
    let mean = 0;
    const columns = Math.floor(width / 4);
    for (let x = columns; x < width - columns; x++) {
      const i = (y * width + x) * 4;
      const here = alpha ? pixels[i + 3] : luminance(pixels, i);
      const below = alpha ? pixels[i + 3 - width * 4] : luminance(pixels, i - width * 4);
      const above = alpha ? pixels[i + 3 + width * 4] : luminance(pixels, i + width * 4);
      mean += above - here;
      curvature += (above - 2 * here + below) ** 2;
      if (Math.abs(rayY(site, x + 0.5, y + 1, width, height) - horizon) < 0.004) {
        tangentJump += Math.abs(above - here);
        tangentCount++;
      }
      maximum = Math.max(maximum, here);
      count++;
    }
    mean = Math.abs(mean) / (width - 2 * columns);
    if (mean > max) {
      max = mean;
      peak = Math.asin(rayY(site, width / 2, y + 1, width, height)) / deg;
    }
  }
  return { max, peak, rms: Math.sqrt(curvature / count), maximum, tangentJump: tangentJump / tangentCount };
}

export function reportHorizon(directory, sites) {
  for (const [i, site] of sites.entries()) {
    console.log(`\n${site.name} at ${site.height} m`);
    const metrics = {};
    for (const pass of ['sky', 'clouds', 'display']) {
      for (const suffix of pass === 'clouds' ? ['Before', 'Unfiltered', ''] : ['Before', '']) {
        const alpha = pass === 'clouds';
        const data = readFileSync(join(directory, `${pass}${suffix}-${i}.bin`));
        const values = new Float32Array(data.buffer, data.byteOffset, data.byteLength / 4);
        const { max, peak, rms, maximum, tangentJump } = metrics[pass + suffix] =
          profile(site, values, alpha ? 320 : 1280, alpha ? 180 : 720, alpha);
        console.log(`${pass}${suffix}: max row jump ${max.toFixed(5)} at ${peak.toFixed(3)}°, ` +
          `mean jump at tangent ${tangentJump.toFixed(5)}, second difference RMS ${rms.toFixed(5)}, ` +
          `peak value ${maximum.toFixed(5)}`);
      }
    }
    if (i < daySites.length) {
      assert.ok(metrics.sky.max < 0.030 && metrics.sky.tangentJump < 0.20 * metrics.skyBefore.tangentJump,
        `${site.name}: the clear-sky transition is gradual around the old line`);
      assert.ok(metrics.display.max < 0.045 && metrics.display.tangentJump < 0.20 * metrics.displayBefore.tangentJump,
        `${site.name}: the composite has no strong horizon edge`);
      assert.ok(metrics.clouds.max < 0.75 * metrics.cloudsBefore.max && metrics.clouds.tangentJump < 0.015 &&
        metrics.clouds.maximum > 0.15,
        `${site.name}: the cloud opacity ramps in while nearby clouds remain visible`);
      assert.ok(metrics.clouds.rms < 0.85 * metrics.cloudsBefore.rms && metrics.clouds.rms < metrics.cloudsUnfiltered.rms,
        `${site.name}: adjacent cloud texels have less high-frequency variation, including with the same fade`);
    } else {
      assert.ok(Math.abs(metrics.display.maximum / metrics.displayBefore.maximum - 1) < 0.02,
        `${site.name}: the horizon strip retains its lighting peak`);
    }
  }
  console.log('Horizon continuity and cloud sampling checks passed');
}

function stippleEnergy(site, pixels, width, height, step) {
  const rows = pixels.length / (width * 4);
  const minY = Math.sin(2 * deg), maxY = Math.sin(12 * deg);
  let lumaSquared = 0, alphaSquared = 0, opacity = 0, count = 0;
  for (let y = 0; y + step < rows; y++) {
    for (let x = 0; x + step < width; x++) {
      const elevation = rayY(site, x + (step + 1) / 2, y + height - rows + (step + 1) / 2, width, height);
      if (elevation < minY || elevation > maxY) continue;
      const i = (y * width + x) * 4;
      const right = i + step * 4, above = i + step * width * 4, diagonal = above + step * 4;
      lumaSquared += (luminance(pixels, i) - luminance(pixels, right) -
        luminance(pixels, above) + luminance(pixels, diagonal)) ** 2;
      alphaSquared += (pixels[i + 3] - pixels[right + 3] - pixels[above + 3] + pixels[diagonal + 3]) ** 2;
      opacity += pixels[i + 3];
      count++;
    }
  }
  return { luma: Math.sqrt(lumaSquared / count), alpha: Math.sqrt(alphaSquared / count), opacity: opacity / count };
}

export function reportStipple(directory, site) {
  console.log(`\n${site.name} at ${site.height} m, ${site.preset}, 2° to 12° above horizontal`);
  for (const [quality, step, maxLuma, maxFraction] of [['high', 4, 0.0105, 0.60], ['ultra', 2, 0.0058, 0.72]]) {
    for (const phase of ['fresh', 'unresolved0', 'unresolved17', 'warm0', 'warm1']) {
      const sample = filter => {
        const data = readFileSync(join(directory, `stipple-${quality}-${phase}-${filter}.bin`));
        const pixels = new Float32Array(data.buffer, data.byteOffset, data.byteLength / 4);
        const metrics = stippleEnergy(site, pixels, 1280, 720, step);
        const { luma, alpha, opacity } = metrics;
        console.log(`${quality} ${phase} ${filter}: checker RMS Y ${luma.toFixed(5)}, ` +
          `alpha ${alpha.toFixed(5)}, mean opacity ${opacity.toFixed(5)}`);
        return metrics;
      };
      const before = sample('Bilinear'), after = sample('Filtered');
      assert.ok(after.luma < maxLuma && after.luma < maxFraction * before.luma &&
        after.alpha < maxFraction * before.alpha, `${quality} ${phase}: checker energy exceeds its budget`);
      assert.ok(before.opacity > 0.10 && Math.abs(after.opacity / before.opacity - 1) < 0.015,
        `${quality} ${phase}: the filter retains cloud opacity`);
    }
  }
  console.log('Single-frame cloud stipple checks passed');
}
