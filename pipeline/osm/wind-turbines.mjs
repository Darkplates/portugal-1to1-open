import { spawnSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { isMainThread } from 'node:worker_threads';
import { readPbf } from './pbf.js';
import { TAG_KEYS } from './tags.js';

// Preload this module only in the extractor process and its readPbf workers.
// The normal bake whitelist stays untouched.
const fields = ['height', 'height:hub', 'generator:output', 'generator:output:electricity',
  'rotor:diameter', 'rotor:diameter:horizontal', 'manufacturer', 'generator:manufacturer'];
if (!isMainThread) {
  for (const key of [...fields, 'generator:source', 'plant:source']) TAG_KEYS.add(key);
}

const windPlant = tags => tags.power === 'plant' && tags['plant:source'] === 'wind';

export async function collectWind(blocks) {
  const turbines = [], plants = [], ways = new Map(), points = new Map();
  for await (const { relations = [] } of blocks('relations')) {
    for (const { id, tags, members } of relations) {
      if (!windPlant(tags)) continue;
      const parts = members.filter(m => m.kind === 1 && ['', 'inner', 'outer'].includes(m.role));
      if (!parts.length) continue;
      for (const m of parts) ways.set(m.id, null);
      plants.push({ id: -id, name: tags.name, parts });
    }
  }
  for await (const block of blocks('ways')) {
    for (const { id, tags, refs } of block.ways ?? []) {
      if (windPlant(tags) && refs.length >= 4 && refs[0] === refs.at(-1)) {
        plants.push({ id, name: tags.name, parts: [{ id, role: 'outer' }] });
      } else if (!ways.has(id)) continue;
      ways.set(id, refs);
      for (const ref of refs) points.set(ref, null);
    }
  }
  const wanted = [...points.keys()].sort((a, b) => a - b);
  for await (const block of blocks('nodes')) {
    for (const { ids, lons, lats, tagged } of block.nodes ?? []) {
      const coords = i => [lons[i] / 1e7, lats[i] / 1e7];
      for (const { index, tags } of tagged) {
        if (tags.power !== 'generator' || tags['generator:source'] !== 'wind') continue;
        const [lon, lat] = coords(index);
        const row = { id: ids[index], lon, lat };
        for (const key of fields) if (tags[key] != null) row[key] = tags[key];
        turbines.push(row);
      }
      // Geofabrik node batches are sorted. Skip batches outside all plant outlines.
      const first = ids[0], last = ids.at(-1);
      if (wanted.some(id => first <= id && id <= last)) {
        for (let i = 0; i < ids.length; i++) if (points.has(ids[i])) points.set(ids[i], coords(i));
      }
    }
  }
  for (const plant of plants) {
    plant.parts = plant.parts.map(({ id, role }) => ({
      id, role: role || 'outer', coordinates: Array.from(ways.get(id) ?? [], ref => points.get(ref)),
    }));
  }
  return { turbines, plants };
}

export async function generate() {
  const start = performance.now();
  const data = await collectWind(pass => readPbf('data/raw/portugal-latest.osm.pbf', { pass, threads: 4 }));
  if (!data.turbines.length) throw new Error('Empty wind inventory. Run the extractor CLI directly.');
  const json = JSON.stringify(data) + '\n';
  await writeFile(new URL('../../client/energy/wind-turbines.json', import.meta.url), json);
  console.log({ turbines: data.turbines.length, plants: data.plants.length,
    bytes: Buffer.byteLength(json), elapsedMs: performance.now() - start });
}

if (import.meta.main) {
  const url = import.meta.url;
  const child = spawnSync(process.execPath, ['--import', url, '-e',
    'import(' + JSON.stringify(url) + ').then(module => module.generate())'], { stdio: 'inherit' });
  if (child.error) throw child.error;
  process.exitCode = child.status ?? 1;
}
