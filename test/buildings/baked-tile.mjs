import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { buildBuildings } from '../../client/buildings/build.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { sizes } from './fixture.js';

const root = process.argv[2] ?? 'data/tiles-lisbon-flat';
const tiles = [];
async function readDirectory(path, options) {
  try {
    return await readdir(path, { ...options, withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

for (const zone of await readDirectory(root)) {
  if (!zone.isDirectory() || !/^\d+$/.test(zone.name)) continue;
  const level = join(root, zone.name, '0');
  for (const entry of await readDirectory(level, { recursive: true })) {
    if (entry.isFile() && entry.name.endsWith('.bin.gz')) tiles.push(join(entry.parentPath, entry.name));
  }
}
if (!tiles.length) {
  console.log('SKIP: No L0 baked tiles found in ' + root);
  process.exit(0);
}

let count = 0, triangles = 0, bytes = 0, buildMs = 0, tilesWithBuildings = 0;
let densest = { buildings: 0 }, busiest = { triangles: 0 };
for (const path of tiles) {
  const tile = decodeTile(gunzipSync(await readFile(path)));
  if (!tile.buildings.length) continue;
  const begin = performance.now();
  const meshes = buildBuildings(tile, { detail: 1 });
  const elapsed = performance.now() - begin;
  const stats = sizes(meshes);
  if (meshes.some(mesh => !mesh.positions.every(Number.isFinite) || !mesh.normals.every(Number.isFinite))) {
    throw new Error('Non-finite mesh data in ' + path);
  }
  const result = { path: relative(root, path), buildings: tile.buildings.length, ...stats, buildMs: elapsed };
  if (tile.buildings.length > densest.buildings) densest = result;
  if (stats.triangles > busiest.triangles) busiest = result;
  count += tile.buildings.length;
  triangles += stats.triangles;
  bytes += stats.bytes;
  buildMs += elapsed;
  tilesWithBuildings++;
}
console.log(JSON.stringify({ root, tiles: tiles.length, tilesWithBuildings, buildings: count,
  triangles, bytes, buildMs, densest, busiest }, null, 2));
