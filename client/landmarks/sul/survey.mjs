import { createReadStream } from 'node:fs';
import { access } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { createGunzip } from 'node:zlib';
import { l2CellOf, project, unproject } from '../../../shared/geo.js';

export async function* readNearby(directory, e, n, radius) {
  const [minX, minY] = l2CellOf(e - radius, n - radius);
  const [maxX, maxY] = l2CellOf(e + radius, n + radius);
  const seen = new Set();
  for (let x = minX; x <= maxX; x++) {
    for (let y = minY; y <= maxY; y++) {
      const path = resolve(directory, '0', x + '_' + y + '.ndjson.gz');
      try {
        await access(path);
      } catch (error) {
        if (error.code === 'ENOENT') continue;
        throw error;
      }
      const file = createReadStream(path);
      const gzip = createGunzip();
      file.on('error', error => gzip.destroy(error));
      const lines = createInterface({ input: file.pipe(gzip) });
      try {
        for await (const line of lines) {
          const feature = JSON.parse(line);
          const key = feature.t + ':' + feature.id;
          if (seen.has(key)) continue;
          seen.add(key);
          yield feature;
        }
      } finally {
        lines.close();
        file.destroy();
        gzip.destroy();
      }
    }
  }
}

export function featurePoints(feature) {
  return feature.rings?.[0] ?? feature.pts ?? [[feature.x, feature.y]];
}

export function centroid(points) {
  const [e0, n0] = points[0];
  let twiceArea = 0, e = 0, n = 0;
  for (let i = 0; i < points.length; i++) {
    const [a, b] = points[i];
    const [c, d] = points[(i + 1) % points.length];
    const cross = (a - e0) * (d - n0) - (b - n0) * (c - e0);
    twiceArea += cross;
    e += (a + c - 2 * e0) * cross;
    n += (b + d - 2 * n0) * cross;
  }
  if (Math.abs(twiceArea) > 1e-5) return [e0 + e / (3 * twiceArea), n0 + n / (3 * twiceArea)];
  return points.reduce(([e, n], p) => [e + p[0] / points.length, n + p[1] / points.length], [0, 0]);
}

function localBounds(points, e, n, yaw) {
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [pe, pn] of points) {
    const x = (pe - e) * cos - (pn - n) * sin;
    const z = -(pe - e) * sin - (pn - n) * cos;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }
  return { width: maxX - minX, depth: maxZ - minZ, minX, maxX, minZ, maxZ };
}

function convexHull(points) {
  const sorted = [...points].sort(([ax, ay], [bx, by]) => ax - bx || ay - by);
  const side = ordered => {
    const half = [];
    for (const p of ordered) {
      while (half.length > 1) {
        const [a, b] = half.slice(-2);
        if ((b[0] - a[0]) * (p[1] - a[1]) > (b[1] - a[1]) * (p[0] - a[0])) break;
        half.pop();
      }
      half.push(p);
    }
    return half.slice(0, -1);
  };
  return [...side(sorted), ...side(sorted.reverse())];
}

export function measure(points, { axis, anchor = centroid(points) } = {}) {
  const [e, n] = anchor;
  let yaw = (axis ?? 0) * Math.PI / 180;
  let bounds = localBounds(points, e, n, yaw);
  if (axis === undefined && points.length > 1) {
    const hull = convexHull(points);
    for (let i = 0; i < hull.length; i++) {
      const [a, b] = hull[i], [c, d] = hull[(i + 1) % hull.length];
      const angle = Math.atan2(b - d, c - a);
      const trial = localBounds(points, e, n, angle);
      if (trial.width * trial.depth + 1e-6 < bounds.width * bounds.depth) {
        yaw = angle;
        bounds = trial;
      }
    }
    if (bounds.width < bounds.depth) {
      yaw += Math.PI / 2;
      bounds = localBounds(points, e, n, yaw);
    }
  }
  const [lon, lat] = unproject(0, e, n);
  return { lat, lon, e, n, yaw: yaw * 180 / Math.PI, ...bounds };
}

export const fold = value => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

async function main(args) {
  const [lat, lon, radius = 180, pattern = '.', directory = 'data/features'] = args;
  if (![lat, lon, radius].every(value => value !== undefined && Number.isFinite(Number(value)))) {
    throw new Error('Usage: node survey.mjs latitude longitude [radius] [name or ID pattern] [features directory]');
  }
  const [e, n] = project(0, Number(lon), Number(lat));
  const filter = new RegExp(fold(pattern));
  const results = [];
  for await (const feature of readNearby(directory, e, n, Number(radius))) {
    const { tags, id, t } = feature;
    const names = [tags.name, tags.wikidata, tags.historic, tags.building, tags.man_made, tags.natural];
    if (!filter.test(fold([id, ...names].filter(Boolean).join(' ')))) continue;
    const points = featurePoints(feature);
    const location = measure(points, { anchor: t === 'l' ? points[Math.floor(points.length / 2)] : undefined });
    const distance = Math.min(Math.hypot(location.e - e, location.n - n),
      ...points.map(([x, y]) => Math.hypot(x - e, y - n)));
    if (distance > Number(radius)) continue;
    const { lat, lon, yaw, width, depth } = location;
    const row = [t, id, tags.name ?? '-', tags.wikidata ?? '-', lat.toFixed(7), lon.toFixed(7),
      yaw.toFixed(1), width.toFixed(1), depth.toFixed(1), tags.height ?? tags.ele ?? '-'];
    results.push({ row, distance });
  }
  results.sort((a, b) => a.distance - b.distance);
  for (const { row } of results) console.log(row.join('\t'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main(process.argv.slice(2));
}
