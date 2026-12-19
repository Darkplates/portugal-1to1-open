import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { l2CellOf, project, unproject } from '../../../shared/geo.js';

export function readNearby(dir, e, n, radius, cache = new Map(), zone = 0) {
  const [minX, minY] = l2CellOf(e - radius, n - radius);
  const [maxX, maxY] = l2CellOf(e + radius, n + radius);
  const found = new Map();
  for (let x = minX; x <= maxX; x++) {
    for (let y = minY; y <= maxY; y++) {
      const path = join(dir, String(zone), `${x}_${y}.ndjson.gz`);
      if (!cache.has(path)) {
        try {
          const rows = gunzipSync(readFileSync(path)).toString().trim();
          cache.set(path, rows ? rows.split('\n').map(row => JSON.parse(row)) : []);
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
          cache.set(path, []);
        }
      }
      for (const feature of cache.get(path)) {
        const [fx, fy] = featureCenter(feature);
        if (Math.hypot(fx - e, fy - n) <= radius) found.set(`${feature.t}:${feature.id}`, feature);
      }
    }
  }
  return [...found.values()];
}

export function featureCenter({ x, y, pts, rings }) {
  if (Number.isFinite(x) && Number.isFinite(y)) return [x, y];
  const vertices = pts ?? rings?.[0] ?? [];
  if (pts?.length) {
    const first = pts[0], last = pts.at(-1);
    return [(first[0] + last[0]) / 2, (first[1] + last[1]) / 2];
  }
  let area = 0, e = 0, n = 0;
  const [baseE, baseN] = vertices[0] ?? [0, 0];
  for (let i = 0; i < vertices.length; i++) {
    const [ax, ay] = vertices[i], [bx, by] = vertices[(i + 1) % vertices.length];
    const cross = (ax - baseE) * (by - baseN) - (ay - baseN) * (bx - baseE);
    area += cross;
    e += (ax + bx - 2 * baseE) * cross;
    n += (ay + by - 2 * baseN) * cross;
  }
  return area ? [baseE + e / (3 * area), baseN + n / (3 * area)] : [baseE, baseN];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [lat, lon, radius = '130', filter = '.+', dir = 'data/features'] = process.argv.slice(2);
  const [e, n] = project(0, Number(lon), Number(lat));
  const pattern = new RegExp(filter, 'iu');
  for (const f of readNearby(dir, e, n, Number(radius))) {
    const { name, wikidata, height, building, bridge, historic } = f.tags;
    if (!pattern.test([name, wikidata, historic, bridge].filter(Boolean).join(' '))) continue;
    const [fe, fn] = featureCenter(f);
    const [flon, flat] = unproject(0, fe, fn);
    console.log(JSON.stringify({ id: f.id, t: f.t, lat: flat.toFixed(7), lon: flon.toFixed(7),
      name, wikidata, height, building, bridge, historic, distance: Math.round(Math.hypot(e - fe, n - fn)) }));
  }
}
