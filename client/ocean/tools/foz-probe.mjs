import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { AREA, LC, TILE_SIZE } from '../../../shared/enums.js';
import { project, tileOf } from '../../../shared/geo.js';
import { decodeTile } from '../../../shared/tilecodec.js';
import { buildTerrain, terrainSampler } from '../../ground/terrain.js';
import { buildTilePayload } from '../../workers/tile-worker.js';
import { WEATHER_PRESETS } from '../../sky/weather.js';
import { build, lowerSeaFloor } from '../build.js';
import { seaTransmission } from '../depth.js';
import { makeGrid, QUALITY } from '../grid.js';
import { smooth } from '../regions.js';
import { marineSkyTerms, waterFresnel } from '../water-optics.js';
import { syntheticDepth, visualTide } from '../waves.js';
import { lightAt, skyColumn } from './lighting-reference.mjs';

export const FOZ = Object.freeze({ lat: 41.1490, lon: -8.6760, height: 40, yaw: Math.PI / 2, pitch: -0.07 });
const weather = WEATHER_PRESETS.clear_nortada;
const dot = (a, b) => a.reduce((sum, channel, i) => sum + channel * b[i], 0);
const luma = rgb => dot(rgb, [0.2126, 0.7152, 0.0722]);
const mix = (a, b, t) => a.map((value, i) => value * (1 - t) + b[i] * t);
const scale = (rgb, factor) => rgb.map(channel => channel * factor);

// Flat-normal, single-scattering reference for a due-west Atlantic ray with
// no scene reflection or shore foam. Normalized homogeneous coordinates are
// [local east, altitude, local south, w], as in vOceanPoint.
export function fozSeaTerms(point, date, old = false, depth = 65) {
  const [x, y, z, w] = point;
  const eye = FOZ.height;
  const ray = [x, y - eye * w, z];
  const length = Math.hypot(...ray);
  const distance = Math.min(6000000, length / Math.max(0.000001, w));
  const direction = scale(ray, 1 / length);
  const R = [direction[0], -direction[1], direction[2]];
  const { sun, ambient, fog, day, light, tint } = lightAt(FOZ.lat, FOZ.lon, eye, date, weather);
  const { sky } = skyColumn(R, sun, eye, weather);
  const filled = sky.map((value, i) => Math.max(value, ambient[i] * 0.14));
  const marine = marineSkyTerms(filled, ambient);
  const reflection = old ? mix(fog, scale(ambient, 0.8 + 0.8 * day), smooth(0, 0.75, R[1])) : marine.reflection;
  const fogColor = old ? fog : marine.fog;
  const f = waterFresnel(R[1]);
  const deep = [0.013, 0.044, 0.082], bed = [0.15, 0.24, 0.21];
  const transmission = seaTransmission(depth);
  const body = deep.map((value, i) =>
    (value + (bed[i] - value) * transmission[i]) *
    (ambient[i] * 0.85 + 0.24 + 0.55 * day * (1 - (weather.cumulus + weather.stratocumulus) * 0.45)));
  const H = sun.map((value, i) => value - direction[i]);
  const nh = Math.max(0, H[1] / Math.hypot(...H));
  const footprint = distance * Math.tan(67 / 2 * Math.PI / 180) * 2 / 1440;
  const rough = 0.025 + smooth(3.5, 23, weather.wind) * 0.11 + Math.min(0.065, footprint * 0.017);
  const a2 = rough ** 2, den = nh ** 2 * (a2 - 1) + 1;
  const highlight = Math.min(13, a2 / Math.max(0.000001, Math.PI * den * den)) *
    (0.07 + 0.45 * f) * light * smooth(-0.05, 0.12, sun[1]);
  const incoming = mix(body, reflection, f).map((value, i) => value + tint[i] * highlight);
  const air = skyColumn(direction, sun, eye, weather, distance);
  const delta = Math.max(0, eye + direction[1] * distance) - eye;
  const scaledDelta = delta / weather.ceiling;
  const falloff = Math.abs(scaledDelta) < 0.01 ? 1 - 0.5 * scaledDelta : -Math.expm1(-scaledDelta) / scaledDelta;
  const fogWeight = 1 - Math.exp(-weather.fog * distance * Math.exp(-eye / weather.ceiling) * falloff);
  const color = mix(incoming.map((value, i) => value * air.transmittance + air.sky[i]), fogColor, fogWeight);
  return { distance, fresnel: f, body: luma(body) * (1 - f), reflection: luma(reflection) * f,
    glint: luma(tint) * highlight, air: luma(air.sky), fogWeight, color };
}

// Perspective-correct interpolation along the west-facing segment of the
// horizon ring. The ideal endpoint has w=0 and the same direction.
export function fozHorizonPoint(radius, distance, height) {
  if (distance <= radius) return [-distance, height, 0, 1];
  const fraction = (distance - radius) / (distance + radius);
  return [-radius * (1 + fraction), height * (1 - fraction), 0, 1 - fraction];
}

async function probe(directory) {
  const [east, north] = project(0, FOZ.lon, FOZ.lat);
  const cache = new Map(), landcover = Object.fromEntries(Object.entries(LC).map(([name, value]) => [value, name]));
  async function sample(e, n, level) {
    const [x, y] = tileOf(level, e, n), key = `0/${level}/${x}/${y}`;
    if (!cache.has(key)) {
      const file = join(directory, key + '.bin.gz');
      if (!existsSync(file)) cache.set(key, null);
      else {
        const tile = decodeTile(gunzipSync(readFileSync(file)));
        const payload = await buildTilePayload({ zone: 0, level, x, y, key, quality: 'high' }, tile, {
          ground: { buildTerrain }, plugins: { ocean: build },
        });
        const original = payload.meshes.find(mesh => mesh.key === 'gnd.terrain').positions;
        const lowered = lowerSeaFloor(original, payload.plugins.ocean, tile.size);
        const grid = Math.round(tile.size / original[3]) + 1;
        const sampler = positions => terrainSampler({
          size: tile.size, terrain: { n: grid, heights: Float32Array.from({ length: grid ** 2 }, (_, i) => positions[i * 3 + 1]) },
        });
        cache.set(key, { tile, height: sampler(original), seaFloor: sampler(lowered) });
      }
    }
    const entry = cache.get(key);
    if (!entry) return { key, source: 'absent' };
    const { tile, height, seaFloor } = entry;
    const u = e - tile.originX, v = n - tile.originY;
    const size = TILE_SIZE[level], grid = tile.landcover.n;
    const index = Math.floor(v / size * grid) * grid + Math.floor(u / size * grid);
    const cls = landcover[tile.landcover.cls[index]];
    return { key, source: cls, z: +height(u, v).toFixed(2), seaFloor: +seaFloor(u, v).toFixed(2),
      waterAreasInTile: tile.areas.filter(area => area.cls === AREA.WATER).map(area => area.id) };
  }
  const grid = makeGrid(QUALITY.high);
  const radius = grid.spacing.reduce((max, value, i) => value > 0 ? Math.max(max, grid.positions[i * 3]) : max, 0);
  const distanceStops = [0, 50, 100, 200, 500, 1000, 2000, 4000, 8000, 12800, 16000, 32000, 125000];
  console.log('Foz camera', FOZ, { east, north, directory, radius, triangles: grid.indices.length / 3 });
  for (const distance of distanceStops) {
    const samples = await Promise.all(TILE_SIZE.map((_, level) => sample(east - distance, north, level)));
    console.log(distance, ...samples);
  }
  const rounded = value => +value.toFixed(6);
  for (const hour of [13, 15, 17.5]) {
    const date = new Date(Date.UTC(2026, 11, 4, 0, 60 * hour));
    const tide = visualTide(date);
    console.log(date.toISOString(), { tide, sun: lightAt(FOZ.lat, FOZ.lon, FOZ.height, date, weather).sun });
    const rows = [];
    for (const range of [100, 400, 1400, radius - 1, radius + 1, 125000, 204800, 500000]) {
      const depth = syntheticDepth(range - 35, 0.12, 0);
      for (const old of [true, false]) {
        const { color, ...terms } = fozSeaTerms(old ? [-range, tide, 0, 1] : fozHorizonPoint(radius, range, tide), date, old, depth);
        const rgb = color.map(rounded);
        rows.push({ range, revision: old ? 'baseline' : 'wave7',
          ...Object.fromEntries(Object.entries(terms).map(([key, value]) => [key, rounded(value)])),
          out: rounded(luma(color)), rgb: rgb.join(', ') });
      }
    }
    console.table(rows);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await probe(process.argv[2] ?? 'data/tiles-v4');
