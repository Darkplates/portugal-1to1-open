import { createReadStream } from 'node:fs';
import { access } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';
import { project, unproject } from '../../../shared/geo.js';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { SURVEY_SITES } from './survey-sites.mjs';

const CELL = 8192;

export function pointsOf(feature) {
  return feature.rings?.flat() ?? feature.pts ?? [[feature.x, feature.y]];
}

export function boundsOf(points) {
  const bounds = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [e, n] of points) {
    bounds[0] = Math.min(e, bounds[0]);
    bounds[1] = Math.min(n, bounds[1]);
    bounds[2] = Math.max(e, bounds[2]);
    bounds[3] = Math.max(n, bounds[3]);
  }
  return bounds;
}

export async function* readFeatures(bounds, dir = 'data/features') {
  const [minE, minN, maxE, maxN] = bounds.map(value => Math.floor(value / CELL));
  const seen = new Set();
  for (let x = minE; x <= maxE; x++) {
    for (let y = minN; y <= maxN; y++) {
      const path = resolve(dir, '0', x + '_' + y + '.ndjson.gz');
      try {
        await access(path);
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        continue;
      }
      const stream = createReadStream(path);
      const unzip = createGunzip();
      stream.on('error', error => unzip.destroy(error));
      const lines = createInterface({ input: stream.pipe(unzip), crlfDelay: Infinity });
      for await (const line of lines) {
        if (!line) continue;
        const feature = JSON.parse(line);
        const key = feature.t + ':' + feature.id;
        if (seen.has(key)) continue;
        seen.add(key);
        const [e0, n0, e1, n1] = boundsOf(pointsOf(feature));
        if (e0 <= bounds[2] && e1 >= bounds[0] && n0 <= bounds[3] && n1 >= bounds[1]) yield feature;
      }
    }
  }
}

async function report(lat, lon, radius, regex) {
  const [e, n] = project(0, lon, lat);
  const results = [];
  for await (const feature of readFeatures([e - radius, n - radius, e + radius, n + radius])) {
    const { id, t, tags } = feature;
    const search = [tags.name, tags.wikidata, tags.historic, tags.railway, tags.barrier,
      tags.building, tags.man_made, tags.tourism, tags.bridge].filter(Boolean).join(' ');
    if (!regex.test(search)) continue;
    const [e0, n0, e1, n1] = boundsOf(pointsOf(feature));
    const center = [(e0 + e1) / 2, (n0 + n1) / 2];
    const distance = Math.round(Math.hypot(center[0] - e, center[1] - n));
    const [lo, la] = unproject(0, ...center);
    results.push({ id, t, distance, lat: Number(la.toFixed(6)), lon: Number(lo.toFixed(6)),
      size: [Math.round(e1 - e0), Math.round(n1 - n0)], tags: search });
  }
  return results.sort((a, b) => a.distance - b.distance);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const seed = args[0] === '--site' ? SURVEY_SITES[args[1]] : args;
  const [lat, lon, radius = 120, pattern = '.'] = seed ?? [];
  if (![lat, lon, radius].every(value => Number.isFinite(Number(value))) || Number(radius) <= 0) {
    throw new TypeError('Use --site <id> or <latitude> <longitude> [radius] [name or Wikidata pattern]');
  }
  for (const result of await report(Number(lat), Number(lon), Number(radius), new RegExp(pattern, 'iu'))) {
    console.log(JSON.stringify(result));
  }
}

export { report };
