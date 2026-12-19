import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { REGIONAL_CELL_SIZE as CELL } from '../../shared/regional-data.js';
import { WATER_PROFILE as P } from '../../client/ocean/water-optics.js';

// Original v7 lake datums and complete features from the v4 buckets.
const sources = [
  [4, -5, 4, P.AZUL, 259.5, [-15927834]],
  [4, -5, 3, P.VERDE, 259.5, [-15927833]],
  [4, -1, 2, P.FOGO, 574.5, [26794042, 183631998]],
  [4, 0, 2, P.FURNAS, 277.5, [26794074]],
  [3, -4, -3, P.CAPITAO, 778.5, [129385566]],
  [0, 6, -20, P.ALQUEVA, 145.5, [-8988700]],
  [0, -2, -2, P.CASTELO_DO_BODE, 116, [-12244426]],
  [0, -1, 29, P.ALTO_LINDOSO, 325, [-16196443]],
  [0, 5, 19, P.DOURO, 73, [-18334925]],
  [0, 2, 19, P.DOURO, 45, [-3688774]],
];
const PART_SIZE = 124_000;

function encodeRing(ring, bounds) {
  let e = 0, n = 0;
  const result = [];
  for (const [east, north] of ring) {
    const x = Math.round(east * 10), y = Math.round(north * 10);
    if (result.length && x === e && y === n) continue;
    result.push(x - e, y - n);
    e = x;
    n = y;
    bounds[0] = Math.min(bounds[0], e / 10);
    bounds[1] = Math.min(bounds[1], n / 10);
    bounds[2] = Math.max(bounds[2], e / 10);
    bounds[3] = Math.max(bounds[3], n / 10);
  }
  if (result.length >= 8 && e === result[0] && n === result[1]) result.length -= 2;
  return result;
}

export async function lakesDataset(base) {
  const zones = {}, files = new Map();
  for (const [lakeId, [zone, x, y, profile, datum, ids]] of sources.entries()) {
    const bounds = [Infinity, Infinity, -Infinity, -Infinity];
    const bucket = gunzipSync(await readFile(join(base, String(zone), `${x}_${y}.ndjson.gz`))).toString('utf8');
    const lines = bucket.split('\n');
    const features = ids.map(id => {
      const line = lines.find(row => row.startsWith(`{"t":"a","id":${id},`));
      if (!line) throw new Error(`Missing water area ${id} in ${zone}/${x}_${y}`);
      const rings = JSON.parse(line).rings.map(ring => encodeRing(ring, bounds)).filter(ring => ring.length >= 6);
      if (!rings.length) throw new Error(`Empty water area ${id}`);
      return rings;
    });
    const [west, south, east, north] = bounds.map(value => Math.floor(value / CELL));
    const overlap = [];
    for (let cy = south; cy <= north; cy++) for (let cx = west; cx <= east; cx++) overlap.push(`${cx}_${cy}`);
    const encoded = JSON.stringify([profile, datum, ids, features]);
    const storage = new Set(), count = Math.ceil(encoded.length / PART_SIZE);
    for (let part = 0; part < count; part++) {
      const row = [lakeId, part, count, encoded.slice(part * PART_SIZE, (part + 1) * PART_SIZE)];
      const offset = Math.floor(part * overlap.length / count);
      const candidates = [...overlap.slice(offset), ...overlap.slice(0, offset)];
      const key = candidates.find(key => JSON.stringify([...(files.get(`${zone}/${key}.json`) ?? []), row]).length < 256_000);
      if (!key) throw new Error(`No space for lake ${lakeId} part ${part}`);
      const path = `${zone}/${key}.json`;
      if (!files.has(path)) files.set(path, []);
      files.get(path).push(row);
      storage.add(key);
    }
    const coverage = zones[zone] ??= {};
    for (const key of overlap) coverage[key] = [...new Set([...(coverage[key] ?? []), ...storage])];
  }
  return { zones, files };
}
