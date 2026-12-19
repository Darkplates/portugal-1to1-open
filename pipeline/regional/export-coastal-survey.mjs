import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { TILE_SIZE } from '../../shared/enums.js';
import { REGIONAL_CELL_SIZE as SIZE } from '../../shared/regional-data.js';
import { CLIFF_REACH, visitCoastalProfiles } from '../../client/landscape/coastal-profiles.js';

const output = new URL('../../client/regional/coastal-survey/', import.meta.url);
const cellKey = (x, y) => `${Math.floor(x / SIZE)}_${Math.floor(y / SIZE)}`;

function pack(rows) {
  const columns = Array.from({ length: 7 }, () => []);
  let prevX = 0, prevY = 0, prevCrest = 0;
  function write(bytes, value) {
    let bits = ((value << 1) ^ (value >> 31)) >>> 0;
    while (bits >= 128) {
      bytes.push((bits & 127) | 128);
      bits >>>= 7;
    }
    bytes.push(bits);
  }
  for (const [x, y, dx, dy, crest, toe, flags] of rows) {
    const values = [x - prevX, y - prevY, dx, dy, crest - prevCrest, toe];
    for (let i = 0; i < values.length; i++) write(columns[i], values[i]);
    columns[6].push(flags);
    prevX = x;
    prevY = y;
    prevCrest = crest;
  }
  return columns.map(bytes => Buffer.from(bytes).toString('base64'));
}

/** Partition ordered, quantized survey rows without clipping any feature. */
export async function exportCoastalSurvey(profiles, beaches, formations) {
  const index = { version: 1, attribution: '© OpenStreetMap contributors, ODbL; Copernicus-derived PTR1 heights', zones: {} };
  const files = new Map();
  for (const [zone, rows] of profiles.entries()) {
    const coverage = new Map(), shards = new Map();
    function register(x, y, west, south, east, north, margin) {
      const owner = cellKey(x, y);
      if (!shards.has(owner)) shards.set(owner, { profiles: [], beaches: [], formations: [] });
      for (let j = Math.floor((south - margin) / SIZE); j <= Math.floor((north + margin) / SIZE); j++) {
        for (let i = Math.floor((west - margin) / SIZE); i <= Math.floor((east + margin) / SIZE); i++) {
          const key = `${i}_${j}`;
          if (!coverage.has(key)) coverage.set(key, new Set());
          coverage.get(key).add(owner);
        }
      }
      return shards.get(owner);
    }
    // At L0/L1 the lithology raster also uses one neighbouring 512 m tile.
    const halo = TILE_SIZE[0] + CLIFF_REACH;
    for (const [x, y, dx, dy, crest, toe, flags] of rows) {
      const e = x / 8, n = y / 8, ex = (x + dx) / 8, ey = (y + dy) / 8;
      register(e, n, Math.min(e, ex), Math.min(n, ey), Math.max(e, ex), Math.max(n, ey), halo)
        .profiles.push([x, y, dx, dy, crest, toe, flags]);
    }
    for (const rings of beaches[zone]) {
      const east = rings[0].map(point => point[0]), north = rings[0].map(point => point[1]);
      const w = Math.min(...east), s = Math.min(...north), e = Math.max(...east), n = Math.max(...north);
      register(w, s, w, s, e, n, halo).beaches.push(rings);
    }
    for (const feature of formations[zone]) {
      const [, e, n] = feature;
      register(e, n, e, n, e, n, TILE_SIZE[0]).formations.push(feature);
    }
    index.zones[zone] = Object.fromEntries([...coverage].map(([key, owners]) =>
      [key, owners.size === 1 && owners.has(key) ? true : [...owners].sort()]));
    for (const [key, shard] of shards) {
      files.set(`${zone}/${key}.json`, { ...shard, profiles: pack(shard.profiles) });
    }
  }
  files.set('index.json', index);
  const encoded = [...files].map(([name, data]) => [name, JSON.stringify(data) + '\n']);
  const sizes = encoded.map(([name, json]) => {
    const bytes = Buffer.byteLength(json);
    if (bytes > 256_000) throw new RangeError(`${name} exceeds 256 kB (${bytes} B)`);
    return bytes;
  });
  const bytes = sizes.reduce((sum, size) => sum + size, 0);
  if (bytes > 1_300_000) throw new RangeError(`Coastal survey exceeds 1.3 MB (${bytes} B)`);
  for (const [name, json] of encoded) {
    const file = new URL(name, output);
    await mkdir(new URL('./', file), { recursive: true });
    await writeFile(file, json);
  }
  return { files: files.size, bytes, largest: Math.max(...sizes) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [legacy] = process.argv.slice(2);
  if (legacy) {
    const text = await readFile(legacy, 'utf8');
    const column = name => JSON.parse(text.match(new RegExp(`^export const COASTAL_${name} = ([^\r\n]+);$`, 'm'))?.[1]);
    const profiles = column('PROFILES').map(packed => {
      const rows = [];
      visitCoastalProfiles(packed, (...row) => rows.push(row));
      return rows;
    });
    console.log(await exportCoastalSurvey(profiles, column('BEACHES'), column('FORMATIONS')));
  } else {
    process.argv.push('--write');
    import('../../client/landscape/survey-coastal-cliffs.mjs').catch(error => {
      console.error(error);
      process.exitCode = 1;
    });
  }
}
