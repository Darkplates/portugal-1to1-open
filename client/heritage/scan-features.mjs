import { readdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { tileOf } from '../../shared/geo.js';

const source = resolve(process.argv[2] ?? 'data/features-v2');
const index = {};
const ids = new Set();
const walls = {};
const otherFaiths = new Set();
let buckets = 0;
const pilloryTag = '"historic":"pillory"';
const wallTag = '"wall":"castle_wall"';
const worshipTag = /"religion":"|"building":"(?:synagogue|mosque|temple)"/;
const tagsToFind = [pilloryTag, wallTag, '"religion":"', '"building":"synagogue"',
  '"building":"mosque"', '"building":"temple"'];
const unspecifiedReligions = new Set(['', 'christian', 'none', 'no', 'unknown', 'yes']);
for (const zone of [0, 1, 2, 3, 4]) {
  const dir = resolve(source, String(zone));
  const files = (await readdir(dir)).filter(file => /^-?\d+_-?\d+\.ndjson\.gz$/.test(file)).sort();
  for (const file of files) {
    const bytes = gunzipSync(await readFile(resolve(dir, file)));
    buckets++;
    if (!tagsToFind.some(tag => bytes.includes(tag))) continue;
    for (const line of bytes.toString('utf8').split('\n')) {
      if (!line.includes(pilloryTag) && !line.includes(wallTag) && !worshipTag.test(line)) continue;
      const { id, t, tags, x, y } = JSON.parse(line);
      if (t === 'b') {
        const religion = (tags.religion ?? '').toLowerCase().trim();
        if (!unspecifiedReligions.has(religion) || tags.building === 'synagogue' || tags.building === 'mosque' ||
          (tags.building === 'temple' && religion !== 'christian')) otherFaiths.add(`${zone}/${id}`);
      }
      if (t === 'l' && tags.wall === 'castle_wall') {
        const height = /^\s*(\d+(?:\.\d+)?)\s*m?\s*$/.exec(tags.height ?? '');
        walls[`${zone}/${id}`] = height ? Number(height[1]) : 0;
      }
      if (t !== 'p' || tags.historic !== 'pillory' || !Number.isFinite(x) || !Number.isFinite(y)) continue;
      const identity = `${zone}/${id}`;
      if (ids.has(identity)) continue;
      ids.add(identity);
      const [tx, ty] = tileOf(0, x, y);
      const key = `${zone}/${tx}/${ty}`;
      (index[key] ??= []).push([id, Math.round((x - tx * 512) * 100), Math.round((y - ty * 512) * 100)]);
    }
  }
}
const output = Object.keys(index).sort().map(key =>
  `  '${key}': ${JSON.stringify(index[key].sort((a, b) => a[0] - b[0]))},`);
const wallRows = Object.keys(walls).sort().map(key => `  '${key}': ${walls[key]},`);
await writeFile(new URL('./source-features.js', import.meta.url),
  `// Generated from data/features-v2 by scan-features.mjs. Coordinates are tile-local centimetres.\n` +
  `// Map data © OpenStreetMap contributors, ODbL: https://www.openstreetmap.org/copyright\n` +
  `export const PILLORIES = {\n${output.join('\n')}\n};\n` +
  `export const CASTLE_WALLS = {\n${wallRows.join('\n')}\n};\n` +
  `export const OTHER_FAITHS = new Set([\n${[...otherFaiths].sort().map(key => `  '${key}',`).join('\n')}\n]);\n`);
console.log(`${ids.size} OSM pillories in ${output.length} L0 tiles, ${wallRows.length} castle walls, ` +
  `${otherFaiths.size} buildings with non-Christian tags, from ${buckets} buckets`);
