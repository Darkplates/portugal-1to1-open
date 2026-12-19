import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { AREA } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { Player } from '../engine/player.js';
import { createCoastAtlas } from '../ocean/atlas.js';
import { build as buildOcean } from '../ocean/build.js';
import { estuaryWeight, smooth } from '../ocean/regions.js';
import { syntheticDepth, visualTide } from '../ocean/waves.js';
import { tidalWaterAt, waterFresnel, waterPigments } from '../ocean/water-optics.js';
import { lightAt, skyColumn } from '../ocean/tools/lighting-reference.mjs';
import { WEATHER_PRESETS } from '../sky/weather.js';
import { terrainSampler } from './terrain.js';

const [lat, lon] = [41.1405, -8.6125];
const [east, north] = project(0, lon, lat);
const [x, y] = tileOf(0, east, north);
const directory = process.argv[2] ?? 'data/tiles-v3';
const tilePath = (x, y) => join(directory, '0', '0', String(x), `${y}.bin.gz`);
const readTile = path => decodeTile(gunzipSync(readFileSync(path)));
const tile = readTile(tilePath(x, y));
const camera = [east, terrainSampler(tile)(east - tile.originX, north - tile.originY) + new Player().eye, -north];
const riverZ = tile.areas.find(area => area.cls === AREA.WATER && area.id === -3688750)?.z ?? 0;
const [targetE, targetN] = project(0, -8.6175, 41.1392);
const [targetX, targetY] = tileOf(0, targetE, targetN);
class ProbeTexture {
  addLayerUpdate() {}
  dispose() {}
}
class ProbeVector {
  set() {}
}
const atlas = createCoastAtlas({ DataTexture: ProbeTexture, DataArrayTexture: ProbeTexture, Vector2: ProbeVector });
for (let j = targetY - 1; j <= targetY + 1; j++) for (let i = targetX - 1; i <= targetX + 1; i++) {
  const path = tilePath(i, j);
  if (!existsSync(path)) continue;
  const neighbour = readTile(path);
  atlas.set(`${i}/${j}`, { ...neighbour, plugins: { ocean: buildOcean(neighbour).data } });
}
atlas.update(0, east, north);
const coast = atlas.sample(targetE, targetN);
atlas.dispose();
const oceanDepth = syntheticDepth(coast.shore, coast.slope, coast.beach);
const N = [0, 1, 0];
const skyWeather = WEATHER_PRESETS.clear_nortada;
const dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);
const add = (a, b) => a.map((value, i) => value + b[i]);
const scale = (a, k) => a.map(value => value * k);
const mix = (a, b, t) => a + (b - a) * t;
const rgbMix = (a, b, t) => a.map((value, i) => mix(value, b[i], t));
const unit = a => scale(a, 1 / Math.hypot(...a));
const luminance = rgb => dot(rgb, [0.2126, 0.7152, 0.0722]);
const round = value => Number(value.toFixed(5));
const linear = value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;

function terms(z, state, old, target = [targetE, targetN]) {
  const { sun, ambient, fog, day, light, tint } = state;
  const ray = add(camera, [-target[0], -z, target[1]]);
  const distance = Math.hypot(...ray), V = unit(ray);
  const R = [-V[0], V[1], -V[2]];
  const { sky } = skyColumn(R, sun, camera[1], skyWeather);
  const viewAngle = Math.asin(V[1]) * 180 / Math.PI;
  const wind = smooth(3.5, 23, skyWeather.wind), footprint = 1.25;
  const ocean = old === 'ocean';
  const fresnel = old ? 0.021 + 0.979 * (1 - V[1]) ** 5 : waterFresnel(V[1]);
  let skyReflection = sky.map((value, i) => Math.max(value, ambient[i] * 0.14));
  let pigment, body, highlight;
  const H = unit(add(V, sun)), nh = Math.max(0, dot(N, H));
  const peak = (rough, limit) => {
    const a2 = rough ** 2, den = nh ** 2 * (a2 - 1) + 1;
    return Math.min(limit, a2 / Math.max(1e-6, Math.PI * den * den));
  };
  if (old) {
    // Ribeira water lies at the core of the default estuary region. The old
    // ground's fresh term also reaches almost one at the baked elevation.
    const calm = ocean ? Math.max(coast.tidal * 0.9, estuaryWeight(0, targetE, targetN)) : smooth(0.1, 3, Math.abs(z));
    const deep = ocean ? rgbMix([0.013, 0.044, 0.082], [0.077, 0.091, 0.043], calm)
      : rgbMix([0.018, 0.052, 0.074], [0.036, 0.080, 0.060], calm);
    const bed = ocean ? rgbMix([0.15, 0.24, 0.21], [0.133, 0.143, 0.069], calm)
      : rgbMix([0.15, 0.24, 0.21], [0.18, 0.22, 0.12], calm);
    const depth = ocean ? oceanDepth : 2.4;
    pigment = deep.map((value, i) => mix(value, bed[i],
      Math.exp(-[0.27, 0.145, 0.12][i] * depth * (1 + (ocean ? 1.16 : 0.65) * calm))));
    body = pigment.map((value, i) => value * (ambient[i] * 0.85 + 0.24 + 0.55 * day));
    if (ocean) skyReflection = rgbMix(fog, scale(ambient, 0.8 + 0.8 * day), smooth(0, 0.75, R[1]));
    highlight = peak(0.025 + wind * (ocean ? 0.11 - 0.085 * calm : 0.11) + footprint * 0.017, 13) *
      (0.07 + 0.45 * fresnel) * light * smooth(-0.05, 0.12, sun[1]);
  } else {
    const { profile } = tidalWaterAt(0, targetE, targetN);
    const [deep, shallow] = waterPigments(profile);
    pigment = deep.map((value, i) => mix(value, shallow[i], Math.exp(-[0.32, 0.24, 0.19][i] * 8)));
    body = pigment.map((value, i) => value * (ambient[i] * 0.28 + 0.025 + 0.12 * day +
      tint[i] * 0.52 * light * Math.max(0, sun[1])));
    const horizon = mix(0.055, 0.105, smooth(0.03, 0.38, sun[1]));
    const visibility = mix(horizon, 0.68, smooth(0.02, 0.48, R[1]));
    const level = mix(0.20, 0.68, smooth(0, 0.46, sun[1]));
    const banks = pigment.map((value, i) => value * (0.10 + 0.18 * day + ambient[i] * 0.08));
    const reflection = scale(add(rgbMix(banks, skyReflection, visibility), scale(ambient, 0.035)), level);
    skyReflection = scale(reflection, 1 / (1 + luminance(reflection) / 0.42));
    highlight = peak(0.038 + 0.048 * wind + footprint * 0.017, 9) * nh ** 36 *
      waterFresnel(dot(V, H)) * light * smooth(0, 0.15, sun[1]);
  }
  const color = add(rgbMix(body, skyReflection, fresnel), scale(tint, highlight));
  const air = skyColumn(scale(V, -1), sun, camera[1], skyWeather, distance);
  const withAir = add(scale(color, air.transmittance), air.sky);
  const final = rgbMix(withAir, fog, 1 - Math.exp(-distance * skyWeather.fog));
  return { viewAngle: round(viewAngle), f: round(fresnel), pigment: pigment.map(round),
    sky: sky.map(round), bodyY: round(luminance(body)), reflectedY: round(fresnel * luminance(skyReflection)),
    glitterY: round(luminance(tint) * highlight), finalY: round(luminance(final)), finalRGB: final.map(round) };
}

console.log('Ribeira L0', { eye: [lat, lon, camera[1]], target: [41.1392, -8.6175],
  groundPolygonZ: riverZ, marineCell: coast.wet && coast.size > 0, oceanDepth: round(oceanDepth),
  quality: 'high reference', weather: 'clear_nortada', footprintMetres: 1.25 });
console.log('Linear HDR before tone mapping. Flat normals, single-scattering sky, sky-only reflection.');
for (const hour of [12, 15, 16 + 25 / 60, 17.5]) {
  const date = new Date(Date.UTC(2026, 11, 4, 0, 60 * hour));
  const lighting = lightAt(lat, lon, camera[1], date, skyWeather);
  const reference = (pigment, incidence) => round(luminance(pigment.map((channel, i) =>
    channel / Math.PI * (lighting.ambient[i] + lighting.tint[i] * lighting.light * incidence))));
  const granite = reference(scale([0.29, 0.278, 0.255], 0.945), Math.max(0, lighting.sun[1]));
  const facade = reference([0xe8, 0xc5, 0x85].map(value => linear(value / 255)), Math.max(0, lighting.sun[2]));
  console.log(date.toISOString(), { sun: lighting.sun.map(round), elevation: round(lighting.el), granite, facade });
  const rows = {
    'before: ground overlap': terms(riverZ, lighting, 'ground'),
    'before: ocean': terms(visualTide(date), lighting, 'ocean'),
    'after: shared, ground height': terms(riverZ, lighting),
    'after: shared, ocean height': terms(visualTide(date), lighting),
  };
  if (date.getUTCHours() === 16) {
    const [se, sy, ss] = lighting.sun;
    const z = visualTide(date), alignment = (camera[1] - z) / sy;
    const mirror = [east + alignment * se, north - alignment * ss];
    rows['after: analytic glitter alignment'] = terms(z, lighting, null, mirror);
  }
  console.table(rows);
}
