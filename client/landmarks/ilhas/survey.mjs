import { readdir, readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { l2CellOf, project, unproject } from '../../../shared/geo.js';

const base = new URL('../../../data/features/', import.meta.url);

export async function* features(zone, bounds, root = base) {
  const dir = new URL(zone + '/', root);
  for (const file of await readdir(dir)) {
    if (!/^-?\d+_-?\d+\.ndjson\.gz$/.test(file)) continue;
    const [x, y] = file.split('.')[0].split('_').map(Number);
    if (bounds) {
      const [[west, south], [east, north]] = bounds;
      if (x < west || x > east || y < south || y > north) continue;
    }
    const lines = gunzipSync(await readFile(new URL(file, dir))).toString().trimEnd().split('\n');
    for (const line of lines) if (line) yield JSON.parse(line);
  }
}

export function pointsOf(feature) {
  return feature.rings?.flat() ?? feature.pts ?? [[feature.x, feature.y]];
}

export function centerOf(feature) {
  if (!feature.rings) {
    const points = pointsOf(feature);
    return points[Math.floor(points.length / 2)];
  }
  // Signed-area centroid. OSM shells and holes already have opposite winding.
  const [offsetX, offsetY] = feature.rings[0][0];
  let twiceArea = 0, sumX = 0, sumY = 0;
  for (const ring of feature.rings) {
    for (let i = 0; i < ring.length; i++) {
      const [x, y] = ring[i], [u, v] = ring[(i + 1) % ring.length];
      const ax = x - offsetX, ay = y - offsetY, bx = u - offsetX, by = v - offsetY;
      const cross = ax * by - ay * bx;
      twiceArea += cross;
      sumX += (ax + bx) * cross;
      sumY += (ay + by) * cross;
    }
  }
  return Math.abs(twiceArea) > 1e-6
    ? [offsetX + sumX / (3 * twiceArea), offsetY + sumY / (3 * twiceArea)]
    : [offsetX, offsetY];
}

export function boundsAround(x, y, radius) {
  return [l2CellOf(x - radius, y - radius), l2CellOf(x + radius, y + radius)];
}

const fold = value => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

async function search(zone, query, lat, lon, radius = 150) {
  const anchor = lat === undefined ? null : project(zone, lon, lat);
  const filter = new RegExp(fold(query), 'i');
  const found = new Map();
  for await (const record of features(zone, anchor && boundsAround(...anchor, radius))) {
    const { id, t, tags } = record;
    if (!filter.test([id, t, ...Object.entries(tags).map(([k, v]) => k + '=' + v)].join(' '))) continue;
    const anchorXY = centerOf(record);
    const distance = anchor ? Math.hypot(anchorXY[0] - anchor[0], anchorXY[1] - anchor[1]) : 0;
    if (distance > radius && anchor) continue;
    const [longitude, latitude] = unproject(zone, ...anchorXY);
    const points = pointsOf(record);
    const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
    const w = Math.max(...xs) - Math.min(...xs), d = Math.max(...ys) - Math.min(...ys);
    found.set(t + ':' + id, { distance, id, t, lat: latitude.toFixed(7), lon: longitude.toFixed(7),
      size: [w.toFixed(1), d.toFixed(1)].join('×'), tags });
  }
  for (const row of [...found.values()].sort((a, b) => a.distance - b.distance)) {
    const { distance, id, t, lat, lon, size, tags } = row;
    console.log(t, id, lat, lon, size, Math.round(distance), JSON.stringify(tags));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [zone, query, ...coords] = process.argv.slice(2);
  await search(Number(zone), query, ...coords.map(Number));
}
