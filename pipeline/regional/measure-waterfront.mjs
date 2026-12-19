import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { gzipSync } from 'node:zlib';
import { PLUGIN_PATHS } from '../../client/plugins.js';

const root = new URL('../../', import.meta.url);
const baseline = process.argv[2] ?? '64abe44';
const original = new Map();
function before(path) {
  if (!original.has(path)) original.set(path,
    execFileSync('git', ['show', `${baseline}:${path}`], { cwd: root, maxBuffer: 8 * 1024 ** 2 }));
  return original.get(path);
}

function importBytes(changed) {
  const paths = ['client/main.js', 'client/workers/tile-worker.js', 'client/ground/build.js',
    'client/buildings/build.js', 'client/props/build.js'];
  for (const path of Object.values(PLUGIN_PATHS)) for (const entry of ['plugin.js', 'build.js']) {
    const file = posix.join('client', path, entry);
    if (existsSync(new URL(file, root))) paths.push(file);
  }
  const visited = new Set();
  let raw = 0, gzip = 0;
  for (const path of paths) {
    if (visited.has(path)) continue;
    visited.add(path);
    const data = changed && path.startsWith('client/ground/') && path !== 'client/ground/roads.js'
      ? readFileSync(new URL(path, root)) : before(path);
    raw += data.byteLength;
    gzip += gzipSync(data).byteLength;
    const imports = /^(?:import|export)\s+(?:(?:\{[^}]*\}|\*\s*(?:as\s+\w+)?|\w+(?:\s*,\s*\{[^}]*\})?)\s+from\s+)?['"](\.[^'"]+\.js)['"]/gm;
    for (const [, ref] of data.toString('utf8').matchAll(imports)) paths.push(posix.join(posix.dirname(path), ref));
  }
  return { files: visited.size, raw, gzip };
}

const originalPath = 'client/ground/waterfront-data.js';
const old = before(originalPath);
const { QUAYS, SLIPWAYS, BEACH_EDGES, COAST_BANKS, COAST_TILES } =
  await import(`data:text/javascript,${encodeURIComponent(old.toString('utf8'))}`);
const reference = { quays: QUAYS, ramps: SLIPWAYS, beaches: BEACH_EDGES, banks: COAST_BANKS };
const actual = Object.fromEntries(Object.keys(reference).map(key => [key, new Set()]));
const coastline = {};
const source = new URL('client/regional/waterfront/', root);
const index = readFileSync(new URL('index.json', source));
let bytes = index.byteLength, gzip = gzipSync(index).byteLength, largest = bytes, files = 1;
for (const [zone, keys] of Object.entries(JSON.parse(index).zones)) for (const key of Object.keys(keys)) {
  const file = readFileSync(new URL(`${zone}/${key}.json`, source));
  const data = JSON.parse(file);
  bytes += file.byteLength;
  gzip += gzipSync(file).byteLength;
  largest = Math.max(largest, file.byteLength);
  files++;
  for (const kind of Object.keys(reference)) {
    const segments = data[kind] ?? [];
    for (let i = 0; i < segments.length; i += 4) actual[kind].add([zone, ...segments.slice(i, i + 4)].join('/'));
  }
  for (const [tile, chain] of Object.entries(data.coast ?? {})) {
    const [x, y] = tile.split('_');
    coastline[`${zone}/${x}/${y}`] = chain;
  }
}
for (const [kind, records] of Object.entries(reference)) {
  const expected = new Set();
  for (const [zone, ...line] of records) for (let i = 0; i + 3 < line.length; i += 2) {
    expected.add([zone, ...line.slice(i, i + 4)].join('/'));
  }
  assert.deepEqual(actual[kind], expected, kind);
}
assert.deepEqual(coastline, COAST_TILES);
console.log('Exact survey parity', {
  ...Object.fromEntries(Object.entries(actual).map(([key, set]) => [key, set.size])),
  coastlineTiles: Object.keys(coastline).length,
});
console.log('Startup graph', { before: importBytes(false), after: importBytes(true) });
console.log('Old module', { bytes: old.byteLength, gzip: gzipSync(old).byteLength });
console.log('Lazy assets', { files, bytes, gzip, largest, index: index.byteLength });
