import { closeSync, openSync, readSync, writeFileSync } from 'node:fs';
import { decodeBlobHeader, decodePbfBlob } from '../../../pipeline/osm/pbf-decode.js';
import { TAG_KEYS } from '../../../pipeline/osm/tags.js';
import { project } from '../../../shared/geo.js';

const pbf = process.argv[2] ?? 'data/raw/portugal-latest.osm.pbf';
// The isolated survey process asks W01's decoder for two extra tags.
TAG_KEYS.add('aerialway');
TAG_KEYS.add('aerialway:occupancy');

function* readBlocks(pass) {
  const file = openSync(pbf, 'r');
  function read(length, eof = false) {
    const bytes = Buffer.allocUnsafe(length);
    let filled = 0;
    while (filled < length) {
      const count = readSync(file, bytes, filled, length - filled, null);
      if (!count) {
        if (eof && !filled) return null;
        throw new Error('Truncated PBF');
      }
      filled += count;
    }
    return bytes;
  }
  try {
    for (let prefix; (prefix = read(4, true)); ) {
      const length = prefix.readUInt32BE();
      if (length < 1 || length >= 65536) throw new RangeError('Invalid PBF header size');
      const { type, size } = decodeBlobHeader(read(length));
      const body = read(size);
      if (type === 'OSMData') yield decodePbfBlob(type, body, pass);
    }
  } finally {
    closeSync(file);
  }
}
const axis = [];
for (const { ways = [] } of readBlocks('ways')) {
  for (const { id, tags, refs } of ways) {
    if (tags.aerialway === 'gondola') {
      axis.push({ id, refs: Array.from(refs) });
    }
  }
}
if (!axis.length) throw new Error('No gondola cableways in PBF');

const wanted = new Set(axis.flatMap(way => way.refs));
const found = new Map();
for (const { nodes = [] } of readBlocks('nodes')) {
  for (const batch of nodes) {
    for (let i = 0; i < batch.ids.length; i++) {
      if (wanted.has(batch.ids[i])) {
        const lon = batch.lons[i] / 1e7, lat = batch.lats[i] / 1e7;
        const [x, n] = project(1, lon, lat);
        found.set(batch.ids[i], { lon, lat, x, n });
      }
    }
    for (const { index, tags } of batch.tagged) {
      const node = found.get(batch.ids[index]);
      if (node) {
        node.kind = tags.aerialway;
        node.height = Number.parseFloat(tags.height) || undefined;
      }
    }
  }
}
let selected;
for (const { id, refs } of axis) {
  const nodes = refs.map(ref => ({ ref, ...found.get(ref) }));
  if (nodes.some(node => node.lat > 32.646 && node.lat < 32.65 && node.lon > -16.905 && node.lon < -16.898) &&
      nodes.some(node => node.lat > 32.674 && node.lat < 32.677 && node.lon > -16.902 && node.lon < -16.898)) {
    selected = { id, axis: nodes.sort((a, b) => a.lat - b.lat) };
    break;
  }
}
if (!selected) throw new Error('Funchal–Monte gondola route was not found');
console.log(JSON.stringify(selected));
writeFileSync(new URL('./cable-survey.js', import.meta.url),
  '// Funchal–Monte aerialway from the local Portugal OSM PBF.\nexport default ' +
  JSON.stringify(selected, null, 2) + ';\n');
