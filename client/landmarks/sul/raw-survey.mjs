import { writeFile } from 'node:fs/promises';
import { readPbf } from '../../../pipeline/osm/pbf.js';
import { project } from '../../../shared/geo.js';

// Two passes resolve only the nodes referenced by selected ways omitted by W01.
const input = process.argv.slice(2).find(arg => arg !== '--write') ?? 'data/raw/portugal-latest.osm.pbf';
const ids = new Set([312396995, 352101521, 352101524, 553240037]);
const ways = [];
const wanted = new Map();
for await (const { ways: batch = [] } of readPbf(input, { threads: 4, pass: 'ways' })) {
  for (const way of batch) {
    if (!ids.has(way.id)) continue;
    ways.push(way);
    for (const ref of way.refs) wanted.set(ref, null);
  }
  if (ways.length === ids.size) break;
}
if (ways.length !== ids.size) throw new Error('Some surveyed ways are absent from ' + input);
for await (const { nodes: batches = [] } of readPbf(input, { threads: 4, pass: 'nodes' })) {
  for (const batch of batches) {
    for (let i = 0; i < batch.ids.length; i++) {
      const ref = batch.ids[i];
      if (wanted.has(ref)) wanted.set(ref, project(0, batch.lons[i] / 1e7, batch.lats[i] / 1e7));
    }
  }
}
const rows = [];
for (const way of ways.sort((a, b) => a.id - b.id)) {
  const points = Array.from(way.refs, ref => wanted.get(ref));
  if (points.some(point => !point)) throw new Error('Unresolved node in OSM way ' + way.id);
  const cm = points.map(point => point.map(value => Math.round(value * 100) / 100));
  rows.push('  ' + way.id + ': ' + JSON.stringify(cm) + ',');
}
const output = '// OSM contributor geometry (ODbL), projected from local PBF ways by raw-survey.mjs.\n' +
  'export const RAW_GEOMETRY = {\n' + rows.join('\n') + '\n};\n';
if (process.argv.includes('--write')) await writeFile(new URL('./raw-geometry.js', import.meta.url), output);
else process.stdout.write(output);
