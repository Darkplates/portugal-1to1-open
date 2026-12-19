// Read only explicit jacaranda evidence from local OSM tree nodes and rows.
import { readFileSync, writeFileSync } from 'node:fs';
import { decodePbfBlob, decodeBlobHeader } from '../../pipeline/osm/pbf-decode.js';
import { lineDistances } from '../../pipeline/bake/geometry.js';
import { treeRowPoints } from '../../pipeline/bake/features.js';
import { TAG_KEYS } from '../../pipeline/osm/tags.js';
import { project, zoneForLonLat } from '../../shared/geo.js';
import { isJacaranda } from '../../client/props/jacaranda-tags.js';

for (const key of ['natural', 'species', 'genus', 'taxon', 'name']) TAG_KEYS.add(key);
const source = readFileSync('data/raw/portugal-latest.osm.pbf');
function* blocks(pass) {
  for (let offset = 0; offset < source.length;) {
    const end = offset + 4 + source.readUInt32BE(offset);
    const { type, size } = decodeBlobHeader(source.subarray(offset + 4, end));
    if (type === 'OSMData') yield* decodePbfBlob(type, source.subarray(end, end + size), pass)[pass] ?? [];
    offset = end + size;
  }
}

const coords = new Map(), rows = [], ids = new Set();
for (const { id, tags, refs } of blocks('ways')) {
  if (tags.natural !== 'tree_row' || !isJacaranda(tags)) continue;
  rows.push({ id, tags, refs: [...refs] });
  for (const ref of refs) coords.set(ref, null);
}
for (const { ids: keys, lons, lats, tagged } of blocks('nodes')) {
  for (let i = 0; i < keys.length; i++) {
    if (coords.has(keys[i])) coords.set(keys[i], project(0, lons[i] / 1e7, lats[i] / 1e7));
  }
  for (const { index, tags } of tagged) {
    if (tags.natural === 'tree' && isJacaranda(tags)) ids.add(keys[index]);
  }
}
const nodes = ids.size;
for (const { id, tags, refs } of rows) {
  const positions = refs.map(ref => coords.get(ref));
  if (positions.length < 2 || positions.some(p => !p)) continue;
  const zone = zoneForLonLat(...positions[0]);
  const pts = positions.map(p => project(zone, ...p));
  for (const point of treeRowPoints({ id, tags, pts, distances: lineDistances(pts) })) ids.add(point.id);
}
const lines = [...ids].sort((a, b) => a - b);
const output = '// OSM contributors (ODbL). Explicit jacaranda nodes and baked row sample IDs.\nexport const jacarandaIds = new Set([\n' +
  Array.from({ length: Math.ceil(lines.length / 12) }, (_, index) =>
    '  ' + lines.slice(index * 12, index * 12 + 12).join(', ') + ',').join('\n') + '\n]);\n';
if (process.argv.includes('--check')) {
  if (readFileSync('client/props/jacaranda-data.js', 'utf8') !== output) throw Error('Survey changed');
} else writeFileSync('client/props/jacaranda-data.js', output);
console.log({ nodes, rows: rows.length, samples: ids.size - nodes });
