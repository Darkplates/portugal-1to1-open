import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { project, tileOf, unproject } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { insidePolygon } from '../decor/sites.js';
import { solarPosition } from '../engine/solar.js';
import { offsetPolyline, pointAlong } from '../ground/lines.js';
import { terrainSampler } from '../ground/terrain.js';
import { linearRGB } from '../props/catalog.js';
import { planStreetLamps } from '../props/street-lamps.js';
import { gridConvergence, lunarPosition, rotateToGrid } from '../sky/astronomy.js';
import { transmittanceAt } from '../sky/atmosphere.js';
import { cityLights } from '../sky/night.js';
import { automaticWeather, rainStreakAmount, weatherRegion, WEATHER_PRESETS } from '../sky/weather.js';
import { streetPavingLuminance } from './night-lighting.js';

const directory = process.argv[2] ?? 'data/tiles-v6';
const baselineUrl = new URL('../props/street-lamps.js?wave8', import.meta.url).href;
const source = execFileSync('git', ['show', 'e6c7626:client/props/street-lamps.js'], { encoding: 'utf8' });
const loader = registerHooks({
  load(url, context, next) {
    return url === baselineUrl ? { format: 'module', source, shortCircuit: true } : next(url, context);
  },
});
let baselinePlan;
try {
  ({ planStreetLamps: baselinePlan } = await import(baselineUrl));
} finally {
  loader.deregister();
}

function loadTile(e, n) {
  const [x, y] = tileOf(0, e, n);
  return decodeTile(gunzipSync(readFileSync(join(directory, '0', '0', String(x), y + '.bin.gz'))));
}

const luminance = ([r, g, b]) => r * 0.2126 + g * 0.7152 + b * 0.0722;
const clamp = t => Math.max(0, Math.min(1, t));
const smooth = (lo, hi, x) => {
  const t = clamp((x - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
};

function streetProfile() {
  const tile = loadTile(...project(0, -9.1300, 38.7118));
  const road = tile.roads.find(({ id }) => id === 49695163);
  const path = offsetPolyline(road.pts, road.z, 0);
  const plans = [baselinePlan(tile), planStreetLamps(tile)];
  const albedo = linearRGB(0x585558);
  const baselineGain = luminance(albedo.map((channel, i) => [1, 0.49, 0.20][i] * (0.78 * channel + 0.018)));
  const ambient = 0.011;
  const rows = [];
  const peaks = [0, 0], gaps = [Infinity, Infinity];
  for (let m = 0; m <= path.length; m++) {
    const { x, y, h } = pointAlong(path, m, 0);
    const [before, after] = plans.map((plan, index) => {
      const nearest = plan.nearest(x, y, h + 0.05, 25)[0];
      if (!nearest) return 625;
      return index === 0 ? (nearest.headX - x) ** 2 + (nearest.headY - y) ** 2 :
        (nearest.poolX - x) ** 2 + (nearest.poolY - y) ** 2;
    });
    const oldY = ambient + baselineGain * (1 - smooth(4, 361, before));
    const newY = streetPavingLuminance(albedo, ambient, after, 1);
    for (const [i, y] of [oldY, newY].entries()) {
      peaks[i] = Math.max(peaks[i], y);
      gaps[i] = Math.min(gaps[i], y);
    }
    if (m % 5 === 0) rows.push({ metres: m, wave8: +oldY.toFixed(4), wave9: +newY.toFixed(4) });
  }
  console.log(road.name, 'centreline, uniform asphalt and ambient Y =', ambient);
  console.table(rows);
  console.log({ peaks, gaps, peakToGap: peaks.map((value, i) => value / gaps[i]) });
}

function ribeira() {
  const [e, n] = project(0, -8.6125, 41.1405);
  const tile = loadTile(e, n);
  const x = e - tile.originX, y = n - tile.originY;
  const sample = terrainSampler(tile), h = sample(x, y);
  const walls = planStreetLamps(tile).lamps.filter(lamp => lamp.model === 'lamp-wall');
  const heads = [];
  for (const lamp of walls) {
    const dx = lamp.headX - x, dy = lamp.headY - y, dz = lamp.z + 3.12 - h - 1.68;
    const distance = Math.hypot(dx, dy);
    if (distance > 110 || Math.abs(dz) > 10 || dx * Math.sin(lamp.yaw) - dy * Math.cos(lamp.yaw) <= 0) continue;
    let clear = true;
    for (let d = 0.5; d < distance - 0.4; d += 0.5) {
      const u = d / distance, px = x + dx * u, py = y + dy * u, pz = h + 1.68 + dz * u;
      if (sample(px, py) > pz || tile.buildings.some(b => pz >= b.baseZ - 0.5 && pz < b.groundZ + b.height &&
          insidePolygon([b.ring, ...b.holes], px, py))) {
        clear = false;
        break;
      }
    }
    if (clear) heads.push({ distance, yaw: Math.atan2(-dx, dy), pitch: Math.atan2(dz, distance),
      lonLat: unproject(0, tile.originX + lamp.headX, tile.originY + lamp.headY) });
  }
  heads.sort((a, b) => a.distance - b.distance);
  console.log('Cais da Ribeira: tile', [tile.x, tile.y], { ground: h, wallLanterns: walls.length, clearTargets: heads.length });
  console.table(heads.slice(0, 5));
}

function belemSky() {
  const instant = Date.UTC(2026, 11, 4, 21, 30);
  const lat = 38.6908, lon = -9.2146, h = 15, yaw = 0.93, pitch = 0.05;
  const convergence = gridConvergence(0, lon, lat);
  const solar = solarPosition(lat, lon, instant);
  const sun = rotateToGrid(solar.direction, convergence);
  const moon = lunarPosition(lat, lon, instant, h, convergence);
  const preset = automaticWeather(instant, weatherRegion(0, lat, lon), 0, 21.5);
  const air = WEATHER_PRESETS[preset];
  const ray = [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
  const city = cityLights(0, ...project(0, lon, lat)).reduce((sum, source) => {
    const km = source.distance * 0.001;
    const aimed = clamp(ray[0] * source.east + ray[2] * source.south);
    const broad = aimed ** (5.5 + 17.5 * clamp(km / 28));
    const near = 1 - smooth(0, 7, km);
    return sum + source.strength * (broad * (1 - near) + 0.82 * near);
  }, 0) * Math.exp(-ray[1] * 11) * smooth(-0.15, 0.03, ray[1]);
  const cloudAmbient = [0.013, 0.022, 0.047].map(channel => channel * 1.16);
  const oldRainLuma = luminance([0.22, 0.31, 0.42].map((channel, i) => channel + cloudAmbient[i] * 0.52));
  const rain = rainStreakAmount(air.rain, 1);
  console.log('Belém, clear solar/lunar terms, fog_sintra auto weather, centre ray', {
    solarElevation: solar.elevation, moonElevation: Math.asin(moon.direction[1]) * 180 / Math.PI,
    directSolarBeamY: luminance(transmittanceAt(h, sun[1], air.haze)),
    radialSolarGate: smooth(-0.025, 0.12, sun[1]),
    moonGate: smooth(-0.04, 0.14, moon.direction[1]),
    baseSkyY: luminance([0.006, 0.008, 0.013].map((ch, i) => ch + ([0.0015, 0.003, 0.009][i] - ch) * ray[1])),
    cityGlowY: luminance([0.115, 0.043, 0.013]) * city,
    cloudAmbientY: luminance(cloudAmbient),
    wave8RainAmount: air.rain, wave8RainY: oldRainLuma,
    wave8RainPeakAlpha: 0.43 * air.rain, wave8RainPeakYAlpha: 0.43 * air.rain * oldRainLuma,
    wave9RainAmount: rain, wave9RainPeakYAlpha: 0.43 * rain * luminance(cloudAmbient) * 0.80,
  });
}

streetProfile();
ribeira();
belemSky();
