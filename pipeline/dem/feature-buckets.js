import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

export async function* readFeatureBuckets(dir, include = () => true) {
  for (const zoneDir of await readdir(dir, { withFileTypes: true })) {
    if (!zoneDir.isDirectory() || !/^[0-4]$/.test(zoneDir.name)) continue;
    const zone = Number(zoneDir.name);
    const root = join(dir, zoneDir.name);
    for (const name of (await readdir(root)).sort()) {
      const match = /^(-?\d+)_(-?\d+)\.ndjson\.gz$/.exec(name);
      if (!match) continue;
      const bx = Number(match[1]), by = Number(match[2]);
      if (!include(zone, bx, by)) continue;
      yield { zone, bx, by, rows: gunzipSync(await readFile(join(root, name))).toString('utf8') };
    }
  }
}

// Find candidate rows without parsing unrelated buildings, points and roads.
export function* matchingRows(rows, pattern) {
  let previous = -1;
  for (const match of rows.matchAll(pattern)) {
    const start = rows.lastIndexOf('\n', match.index) + 1;
    if (start === previous) continue;
    previous = start;
    const end = rows.indexOf('\n', match.index);
    yield JSON.parse(rows.slice(start, end < 0 ? rows.length : end));
  }
}

export function metres(value) {
  const parsed = /^([+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+))\s*(m|ft)?$/i.exec(String(value ?? '').trim());
  if (!parsed) return undefined;
  const result = Number(parsed[1].replace(',', '.')) * (parsed[2]?.toLowerCase() === 'ft' ? 0.3048 : 1);
  return Number.isFinite(result) ? result : undefined;
}
