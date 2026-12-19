import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { AREA, LC, TILE_SIZE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { openTerrainStore } from '../dem/terrain-store.js';

const [tiles = 'data/tiles-v4', terrain = 'data/terrain-v3'] = process.argv.slice(2);
const dem = openTerrainStore(terrain);
const classes = Object.fromEntries(Object.entries(LC).map(([name, value]) => [value, name]));
const areas = Object.fromEntries(Object.entries(AREA).map(([name, value]) => [value, name]));
const sites = [
  ['Foz', 0, 41.1490, -8.6760, -1, 0],
  ['Ponta da Piedade', 0, 37.0815, -8.6690, 0, -1],
  ['Ponta Delgada', 4, 37.7396, -25.6698, 0, -1],
];

for (const [site, zone, lat, lon, dx, dy] of sites) {
  const [e, n] = project(zone, lon, lat);
  for (const [level, size] of TILE_SIZE.entries()) {
    const distance = Math.min(120_000, Math.max(12_000, 4 * size));
    const position = dx ? e : n;
    const firstEdge = position - Math.floor(position / size) * size;
    console.log(JSON.stringify({ site, zone, level, direction: dx ? 'grid-west' : 'grid-south', distance }));
    for (let from = 0, to = firstEdge || size; from < distance; from = to, to += size) {
      const end = Math.min(to, distance);
      const mid = (from + end) / 2;
      const x = Math.floor((e + dx * mid) / size), y = Math.floor((n + dy * mid) / size);
      const key = `${zone}/${level}/${x}/${y}`;
      const wbm = d => dem.sampleWater(zone, e + dx * d, n + dy * d);
      let tile;
      try { tile = decodeTile(gunzipSync(readFileSync(join(tiles, `${key}.bin.gz`)))); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
      const counts = {}, demCounts = {}, byArea = {};
      const range = [Math.round(from), Math.round(end)];
      const samples = [...new Set([from + 0.01, mid, end - 0.01,
        ...[25, 50, 100, 150, 200, 260, 300, 400, 500, 1000, 2000, 4000, 8000, 16000, 32000]
          .filter(d => d > from && d < end)])].sort((a, b) => a - b).map(d => {
        const water = wbm(d);
        if (!tile) return [Math.round(d), 'ABSENT', null, water];
        const u = (e + dx * d - tile.originX) / size, v = (n + dy * d - tile.originY) / size;
        const { landcover: lc, terrain: dtm } = tile;
        const h = dtm.heights[Math.round(v * (dtm.n - 1)) * dtm.n + Math.round(u * (dtm.n - 1))];
        return [Math.round(d), classes[lc.cls[Math.floor(v * lc.n) * lc.n + Math.floor(u * lc.n)]],
          +h.toFixed(3), water];
      });
      if (tile) {
        const { n: cells, cls } = tile.landcover;
        const step = size / cells;
        for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
          const current = classes[cls[j * cells + i]];
          counts[current] = (counts[current] ?? 0) + 1;
          const water = dem.sampleWater(zone, tile.originX + (i + 0.5) * step, tile.originY + (j + 0.5) * step);
          const pair = `${current}/${water}`;
          demCounts[pair] = (demCounts[pair] ?? 0) + 1;
        }
        for (const { id, cls, name } of tile.areas) (byArea[areas[cls]] ??= []).push(name ? [id, name] : id);
      }
      console.log(JSON.stringify({ key, range, counts, classesAndWbm: demCounts, areas: byArea,
        features: tile && [tile.buildings.length, tile.roads.length, tile.points.length, tile.blocks.length], samples }));
    }
  }
}
