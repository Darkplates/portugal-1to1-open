import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { l2CellOf, project } from '../../../shared/geo.js';
import { TARGETS } from './survey-targets.mjs';

const fold = value => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export async function makeReader(directory) {
  const cells = new Map();
  return async function readNearby(e, n, radius) {
    const [minX, minY] = l2CellOf(e - radius, n - radius);
    const [maxX, maxY] = l2CellOf(e + radius, n + radius);
    const unique = new Map();
    for (let x = minX; x <= maxX; x++) {
      for (let y = minY; y <= maxY; y++) {
        const path = join(directory, '0', x + '_' + y + '.ndjson.gz');
        if (!cells.has(path)) cells.set(path, existsSync(path)
          ? readFile(path).then(bytes => gunzipSync(bytes).toString('utf8').split('\n').filter(line => line.trim()).map(line => JSON.parse(line)))
          : []);
        for (const f of await cells.get(path)) unique.set(f.t + ':' + f.id, f);
      }
    }
    return [...unique.values()];
  };
}

export function ringStats(ring) {
  const [ox, oy] = ring[0];
  let twiceArea = 0, x = 0, y = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const cross = (a[0] - ox) * (b[1] - oy) - (b[0] - ox) * (a[1] - oy);
    twiceArea += cross;
    x += (a[0] + b[0] - 2 * ox) * cross;
    y += (a[1] + b[1] - 2 * oy) * cross;
  }
  return { area: twiceArea / 2, pos: twiceArea ? [ox + x / (3 * twiceArea), oy + y / (3 * twiceArea)] : [ox, oy] };
}

export function featurePosition(f) {
  if (f.t === 'p') return [f.x, f.y];
  if (f.t === 'l') return f.pts[Math.floor(f.pts.length / 2)];
  return f.rings.map(ringStats).reduce((a, b) => b.area > a.area ? b : a).pos;
}

export async function report(keys, directory = 'data/features') {
  const nearby = await makeReader(directory);
  for (const key of keys) {
    const [lat, lon, names] = TARGETS[key];
    const [x, y] = project(0, lon, lat);
    const namePattern = new RegExp(names);
    const list = (await nearby(x, y, 400)).map(f => {
      const [e, n] = featurePosition(f);
      return { f, e, n, distance: Math.hypot(x - e, y - n), area: f.rings ? ringStats(f.rings[0]).area : 0 };
    }).filter(({ f, distance, area }) => distance < 400 && (
      namePattern.test(fold(f.tags.name)) ||
      f.t === 'b' && distance < 165 && area >= 40 ||
      distance < 210 && (/wall|fort|castle|fountain|funicular|lighthouse|tunnel/.test(Object.values(f.tags).join(' ')))
    )).sort((a, b) => a.distance - b.distance);
    console.log('\n' + key, list.length, 'candidates');
    for (const { f, e, n, distance, area } of list.slice(0, 130)) {
      console.log(f.t, f.id, distance.toFixed(), area.toFixed(), (e - x).toFixed(), (n - y).toFixed(),
        f.rings?.map(ring => ring.length).join(',') ?? f.pts?.length ?? '',
        Object.entries(f.tags).filter(([k]) => /^(name|wikidata|building|historic|tourism|man_made|amenity|railway|natural|height|barrier|wall)/.test(k))
          .map(kv => kv.join('=')).join(' '));
    }
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  await report(process.argv.length > 2 ? process.argv.slice(2) : Object.keys(TARGETS));
}
