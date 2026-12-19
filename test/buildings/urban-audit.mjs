import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { PLACE, PT, RF, ROAD } from '../../shared/enums.js';
import { tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { measureCoverage } from './infill-audit.mjs';

export const radius = 300;
const ranks = { city: PLACE.CITY, town: PLACE.TOWN };
export const qualifies = p => p.coverage < .25 && p.settlement >= 50_000 && p.streets >= 140;

export function readUrbanTile(root, zone, x, y) {
  try {
    return decodeTile(gunzipSync(readFileSync(join(root, String(zone), '0', String(x), y + '.bin.gz'))));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
}

export function urbanAuditWindow(root, { z: zone, x: e, y: n }, distance = radius, preload = distance) {
  const [minX, minY] = tileOf(0, e - distance, n - distance);
  const [maxX, maxY] = tileOf(0, e + distance, n + distance);
  const [readMinX, readMinY] = tileOf(0, e - preload, n - preload);
  const [readMaxX, readMaxY] = tileOf(0, e + preload, n + preload);
  const tiles = [], neighbours = [];
  for (let y = readMinY - 1; y <= readMaxY + 1; y++) for (let x = readMinX - 1; x <= readMaxX + 1; x++) {
    const tile = readUrbanTile(root, zone, x, y);
    if (!tile) continue;
    neighbours.push(tile);
    if (x >= minX && x <= maxX && y >= minY && y <= maxY) tiles.push(tile);
  }
  return { e, n, radius: distance, tiles, neighbours };
}

export function streetDensity({ e, n, radius, tiles }) {
  let length = 0;
  for (const tile of tiles) for (const road of tile.roads) {
    if (road.cls < ROAD.PRIMARY || road.cls > ROAD.PEDESTRIAN || road.cls === ROAD.SERVICE ||
        road.flags & (RF.TUNNEL | RF.AREA_EDGE) || road.layer < 0) continue;
    const pts = road.pts;
    for (let i = 2; i < pts.length; i += 2) {
      const x = tile.originX + pts[i - 2] - e, y = tile.originY + pts[i - 1] - n;
      const dx = pts[i] - pts[i - 2], dy = pts[i + 1] - pts[i - 1];
      const d2 = dx * dx + dy * dy;
      if (!d2) continue;
      // The baker can write the same line to both sides of a coincident tile edge.
      if ((dx === 0 && pts[i] === tile.size) || (dy === 0 && pts[i + 1] === tile.size)) continue;
      const t = -(x * dx + y * dy) / d2;
      const reach2 = (radius ** 2 - (x + dx * t) ** 2 - (y + dy * t) ** 2) / d2;
      if (reach2 <= 0) continue;
      const reach = Math.sqrt(reach2);
      length += Math.max(0, Math.min(1, t + reach) - Math.max(0, t - reach)) * Math.sqrt(d2);
    }
  }
  return length * 10_000 / (Math.PI * radius ** 2);
}

export function nationalUrbanAudit(root) {
  const places = JSON.parse(readFileSync(join(root, 'places.json')));
  const rows = [], missing = [];
  for (const place of places) {
    if (!Object.hasOwn(ranks, place.k)) continue;
    const window = urbanAuditWindow(root, place);
    const point = window.tiles.some(tile => tile.points.some(p =>
      p.kind === PT.PLACE_LABEL && p.attr === ranks[place.k] && p.name === place.n &&
      Math.hypot(tile.originX + p.x - place.x, tile.originY + p.y - place.y) < .1));
    if (!point) {
      missing.push(place.n);
      continue;
    }
    const { settlement, footprint, coverage } = measureCoverage(window);
    rows.push({ ...place, settlement, footprint, coverage, streets: streetDensity(window) });
  }
  rows.sort((a, b) => a.coverage - b.coverage || b.streets - a.streets);
  return { rows, missing };
}

if (!process.env.NODE_TEST_CONTEXT && process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const root = process.argv[2] ?? 'data/tiles-v8';
  const { rows, missing } = nationalUrbanAudit(root);
  const selected = rows.filter(qualifies);
  if (process.argv.includes('--centres')) {
    console.log('// Generated from v8 place points by test/buildings/urban-audit.mjs. OSM contributors, ODbL.');
    console.log('// Rows contain zone, easting, northing, and rank (2 for a large city, 1 for a city or large town).');
    console.log('export const urbanCentres = [');
    for (const { z, x, y, k, p } of selected) console.log(
      `  [${z}, ${x}, ${y}, ${k === 'city' && p >= 20_000 ? 2 : k === 'city' || p >= 7_000 ? 1 : 0}],`);
    console.log('];');
  } else console.log(JSON.stringify({ audited: rows.length, missing, selected: selected.length,
    worst: selected.slice(0, 20), rows }, null, 2));
}
