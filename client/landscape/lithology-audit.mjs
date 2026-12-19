import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { buildTerrain, terrainSampler } from '../ground/terrain.js';
import { build, STRIDE, UPLAND_TOR_MODELS, UPLAND_TOR_NEAR_MODELS } from './build.js';
import { buildCliffPatch } from './cliffs.js';
import { cliffRockName } from './cliff-lithology.js';
import { modelData } from './models.js';
import { planScatter, QUALITY } from './plugin.js';
import { readTorTiles } from './tor-audit.mjs';

export const CLIFF_CONTROLS = [
  ['Cabo Girão', 32.655, -17.005], ['Porto Moniz', 32.866, -17.166],
  ['Sete Cidades outer coast', 37.856, -25.853], ['Cabo Espichel', 38.417, -9.215],
];

export function readCliffTiles(edition, lat, lon, level) {
  const zone = zoneForLonLat(lon, lat), [e, n] = project(zone, lon, lat);
  const [tx, ty] = tileOf(level, e, n), tiles = [];
  for (let y = ty - 1; y <= ty + 1; y++) for (let x = tx - 1; x <= tx + 1; x++) {
    try {
      const path = new URL(`../../data/tiles-v${edition}/${zone}/${level}/${x}/${y}.bin.gz`, import.meta.url);
      tiles.push(decodeTile(gunzipSync(readFileSync(path))));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return tiles;
}

export function measureCliffs(edition, lat, lon, level) {
  const tiles = readCliffTiles(edition, lat, lon, level);
  const work = tiles.map(tile => [buildTerrain(tile).meshes[0], level ? { ...tile, landcover: undefined } : tile]);
  const measure = () => {
    for (const [source, tile] of work) buildCliffPatch(source, tile);
  };
  for (let i = 0; i < 12; i++) measure();
  const times = [];
  for (let i = 0; i < 24; i++) {
    const start = performance.now();
    measure();
    times.push(performance.now() - start);
  }
  const patches = work.map(([source, tile]) => buildCliffPatch(source, tile));
  const rock = {};
  let draws = tiles.length, triangles = 0, maxAdded = 0;
  for (const [i, patch] of patches.entries()) {
    const baseline = work[i][0].indices.length / 3;
    let total = patch ? patch.ground.indices.length / 3 : baseline;
    for (const face of patch?.faces ?? []) {
      const count = face.positions.length / 9;
      const name = cliffRockName(face.rock);
      rock[name] = (rock[name] ?? 0) + count;
      draws++;
      total += count;
    }
    triangles += total;
    maxAdded = Math.max(maxAdded, total - baseline);
  }
  times.sort((a, b) => a - b);
  const phases = {};
  for (let i = 0; i < 10; i++) {
    const sample = {};
    for (const [source, tile] of work) buildCliffPatch(source, tile, 'high', sample);
    for (const [name, time] of Object.entries(sample)) (phases[name] ??= []).push(time);
  }
  return { tiles: tiles.length, draws, triangles, maxAdded, rock,
    ms: [times[times.length / 2], times[Math.ceil(times.length * 0.95) - 1]].map(time => +time.toFixed(2)),
    phaseMedianMs: Object.fromEntries(Object.entries(phases).map(([name, values]) =>
      [name, +values.sort((a, b) => a - b)[Math.floor(values.length / 2)].toFixed(2)])) };
}

function measureUpland(edition) {
  const h = 2120, [e, n] = project(0, -7.608, 40.323);
  const tiles = readTorTiles(edition, e, n);
  const entries = tiles.map(tile => build(tile).data);
  const widths = [], elevations = [];
  for (const [i, tile] of tiles.entries()) {
    const sample = terrainSampler(tile);
    const groups = entries[i]?.groups.filter(group => UPLAND_TOR_MODELS.includes(group.model)) ?? [];
    for (const { values } of groups) for (let j = 0; j < values.length; j += STRIDE) {
      widths.push(values[j + 4]);
      elevations.push(sample(values[j], -values[j + 2]));
    }
  }
  widths.sort((a, b) => a - b);
  const catalogue = modelData(), plans = {};
  for (const preset of Object.keys(QUALITY)) {
    const plan = planScatter(entries.filter(Boolean), { zone: 0, e, n, h }, preset, catalogue);
    const submitted = [...UPLAND_TOR_MODELS, ...UPLAND_TOR_NEAR_MODELS]
      .reduce((count, model) => count + plan.groups[model].length, 0);
    plans[preset] = [plan.draws, plan.triangles, submitted];
  }
  return { plans, tors: widths.length,
    widths: widths.length ? [0, 0.1, 0.5, 0.9, 1].map(q => +widths[Math.floor(q * (widths.length - 1))].toFixed(2)) : [],
    elevations: elevations.length ? [Math.min(...elevations), Math.max(...elevations)].map(height => +height.toFixed(2)) : [],
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const edition = process.argv[2] ?? 8;
  for (const [name, lat, lon] of CLIFF_CONTROLS) for (const level of [0, 1]) {
    console.log(name, 'L' + level, JSON.stringify(measureCliffs(edition, lat, lon, level)));
  }
  console.log('Estrela', JSON.stringify(measureUpland(edition)));
}
