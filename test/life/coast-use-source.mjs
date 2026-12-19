// Read local OpenStreetMap bathing, rescue and ice-cream features (ODbL).
import { readFileSync, writeFileSync } from 'node:fs';
import { decodeBlobHeader, decodePbfBlob } from '../../pipeline/osm/pbf-decode.js';
import { TAG_KEYS } from '../../pipeline/osm/tags.js';
import { project, zoneForLonLat } from '../../shared/geo.js';

for (const key of ['bathing', 'swimming', 'lifeguard', 'indoor', 'seasonal']) TAG_KEYS.add(key);
const extract = readFileSync(new URL('../../data/raw/portugal-latest.osm.pbf', import.meta.url));

function* blocks(pass) {
  for (let offset = 0; offset < extract.length;) {
    const end = offset + 4 + extract.readUInt32BE(offset);
    const { type, size } = decodeBlobHeader(extract.subarray(offset + 4, end));
    if (type === 'OSMData') yield decodePbfBlob(type, extract.subarray(end, end + size), pass);
    offset = end + size;
  }
}

function kind(tags) {
  if (['no', 'private'].includes(tags.access) || tags.disused === 'yes' || tags.indoor === 'yes') return;
  if (tags.amenity === 'ice_cream' || tags.shop === 'ice_cream') return 'ice';
  if (tags.emergency === 'lifeguard_tower') return 'tower';
  if (tags.swimming === 'no' || tags.bathing === 'no') return;
  if (tags.leisure === 'swimming_area' || tags.natural === 'water' && tags.sport === 'swimming') return 'bath-zone';
  if (tags.natural === 'beach' && ([tags.bathing, tags.swimming].some(v => ['yes', 'designated'].includes(v)) ||
    tags.sport === 'swimming')) return 'bath-beach';
}

const ways = new Map(), relations = [], wanted = new Set(), coordinates = new Map(), features = [];
for (const block of blocks('shapes')) {
  for (const { id, tags, members } of block.relations) {
    const use = kind(tags);
    if (!use) continue;
    const rings = members.filter(m => m.kind === 1).map(m => [m.id, m.role]);
    if (rings.length) {
      relations.push({ id: -id, name: tags.name ?? '', use, rings });
      for (const [way] of rings) wanted.add(way);
    }
  }
  for (const { id, tags, refs } of block.ways) {
    const use = kind(tags);
    if (use) ways.set(id, { id, name: tags.name ?? '', use, refs });
  }
}
if (wanted.size) for (const block of blocks('ways')) for (const { id, refs } of block.ways) {
  if (wanted.has(id) && !ways.has(id)) ways.set(id, { id, refs });
}
for (const { refs } of ways.values()) for (const id of refs) coordinates.set(id, undefined);

function located(lon, lat) {
  const zone = zoneForLonLat(lon / 1e7, lat / 1e7);
  return [zone, ...project(zone, lon / 1e7, lat / 1e7)];
}

for (const block of blocks('nodes')) for (const { ids, lons, lats, tagged } of block.nodes) {
  for (let i = 0; i < ids.length; i++) if (coordinates.has(ids[i])) coordinates.set(ids[i], located(lons[i], lats[i]));
  for (const { index, tags } of tagged ?? []) {
    const use = kind(tags);
    if (!['ice', 'tower'].includes(use)) continue;
    const [zone, x, y] = located(lons[index], lats[index]);
    features.push({ id: ids[index], name: tags.name ?? '', use, zone, x, y });
  }
}

function addShape(id, name, use, outlines) {
  const rings = outlines.map(refs => Array.from(refs, id => coordinates.get(id)));
  const zone = rings[0]?.[0]?.[0];
  if (zone === undefined || rings.some(r => r.some(p => p?.[0] !== zone))) return;
  if (use === 'ice' || use === 'tower') {
    const ring = rings[0], average = i => ring.reduce((sum, p) => sum + p[i], 0) / ring.length;
    features.push({ id, name, use, zone, x: average(1), y: average(2) });
  } else {
    features.push({ id, name, use, zone, rings: rings.map(r => r.flatMap(p => p.slice(1))) });
  }
}

for (const { id, name, use, refs } of ways.values()) {
  if (use && (use === 'ice' || use === 'tower' || refs.length > 3 && refs[0] === refs.at(-1)))
    addShape(id, name, use, [refs]);
}
for (const { id, name, use, rings } of relations) {
  const outlines = rings.map(([way]) => Array.from(ways.get(way)?.refs ?? []));
  const joined = [];
  while (outlines.length) {
    const ring = outlines.pop();
    while (ring.length > 1 && ring[0] !== ring.at(-1)) {
      const end = ring.at(-1), i = outlines.findIndex(part => part[0] === end || part.at(-1) === end);
      if (i < 0) break;
      const part = outlines.splice(i, 1)[0];
      if (part[0] !== end) part.reverse();
      ring.push(...part.slice(1));
    }
    if (ring.length > 3 && ring[0] === ring.at(-1)) joined.push(ring);
  }
  if (joined.length) addShape(id, name, use, joined);
}

if (process.argv.includes('--report')) {
  const output = process.argv[process.argv.indexOf('--report') + 1];
  writeFileSync(output, JSON.stringify(features));
}
if (process.argv.includes('--generate')) {
  const cells = new Map();
  const quantise = v => Math.round(v * 100) / 100;
  const promenade = [[-9.413, 38.703], [-8.68, 41.151], [-8.868, 40.152]].map(p => project(0, ...p));
  for (const { id, use, zone, x, y, rings } of features) {
    if (use === 'ice' && (zone !== 0 || !promenade.some(([e, n]) => Math.hypot(e - x, n - y) < 2800))) continue;
    const east = rings?.flatMap(r => r.filter((_, i) => i % 2 === 0)) ?? [x];
    const north = rings?.flatMap(r => r.filter((_, i) => i % 2 === 1)) ?? [y];
    const margin = use === 'bath-zone' ? 45 : use === 'bath-beach' ? 20 : 32;
    for (let col = Math.floor((Math.min(...east) - margin) / 512); col <= Math.floor((Math.max(...east) + margin) / 512); col++) {
      for (let row = Math.floor((Math.min(...north) - margin) / 512); row <= Math.floor((Math.max(...north) + margin) / 512); row++) {
        const key = [zone, col, row].join('/');
        const list = cells.get(key) ?? [];
        const local = rings ? rings.map(r => r.map((v, i) => quantise(v - (i % 2 ? row : col) * 512))) :
          [quantise(x - col * 512), quantise(y - row * 512)];
        list.push([id, use, local]);
        cells.set(key, list);
      }
    }
  }
  const rows = [...cells].sort(([a], [b]) => a.localeCompare(b)).map(([key, features]) =>
    `  ${JSON.stringify(key)}: ${JSON.stringify(features.sort(([a], [b]) => a - b))},`);
  writeFileSync(new URL('../../client/life/coast-use-data.js', import.meta.url),
    ['// OpenStreetMap bathing and promenade features (ODbL).',
      '// [OSM id, use, tile-local geometry]. Generate with test/life/coast-use-source.mjs.',
      'export const coastUse = {', ...rows, '};', '',
    ].join('\n'));
}
console.log(Object.fromEntries([...Map.groupBy(features, p => p.use)].map(([use, p]) => [use, p.length])));
