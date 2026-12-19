// Generate the small runtime index of mapped outdoor marketplace polygons.
// Source: local Portugal OpenStreetMap extract, © OpenStreetMap contributors (ODbL).
import { readFileSync, writeFileSync } from 'node:fs';
import { decodePbfBlob, decodeBlobHeader } from '../../pipeline/osm/pbf-decode.js';
import { assembleRings } from '../../pipeline/osm/multipolygon.js';
import { TAG_KEYS } from '../../pipeline/osm/tags.js';
import { project, zoneForLonLat } from '../../shared/geo.js';
import { insidePolygon } from '../../client/decor/sites.js';
import { ringBounds } from '../../client/ground/water-footprint.js';

for (const key of ['amenity', 'access', 'indoor', 'building', 'covered', 'location']) TAG_KEYS.add(key);
const extract = readFileSync(new URL('../../data/raw/portugal-latest.osm.pbf', import.meta.url));

function* blocks(pass) {
  for (let offset = 0; offset < extract.length;) {
    const end = offset + 4 + extract.readUInt32BE(offset);
    const { type, size } = decodeBlobHeader(extract.subarray(offset + 4, end));
    if (type === 'OSMData') yield decodePbfBlob(type, extract.subarray(end, end + size), pass);
    offset = end + size;
  }
}

const isMarket = tags => tags.amenity === 'marketplace' && !['no', 'private', 'customers'].includes(tags.access) &&
  tags.indoor !== 'yes' && tags.covered !== 'yes' && tags.location !== 'underground' &&
  (!tags.building || tags.building === 'no');
const relations = [], members = new Map(), ways = [];
for (const block of blocks('relations')) for (const relation of block.relations) {
  if (relation.type !== 'multipolygon' || !isMarket(relation.tags)) continue;
  relations.push(relation);
  for (const member of relation.members) if (member.kind === 1) members.set(member.id, undefined);
}
for (const block of blocks('ways')) for (const way of block.ways) {
  if (members.has(way.id)) members.set(way.id, way);
  else if (isMarket(way.tags) && way.refs.length >= 4 && way.refs[0] === way.refs.at(-1)) ways.push(way);
}
const areas = ways.map(({ id, refs, tags }) => ({ id, outers: [refs], holes: [], tags }));
for (const { id, members: parts, tags } of relations) {
  if (parts.some(p => p.kind === 1 && !members.get(p.id))) continue;
  const rings = inner => assembleRings(parts.filter(p => p.kind === 1 &&
    (inner ? p.role === 'inner' : p.role === 'outer' || !p.role)).map(p => members.get(p.id)));
  const outer = rings(false), inner = rings(true);
  if (!outer.invalid && !inner.invalid) areas.push({
    id: -id, outers: outer.rings.map(r => r.refs), holes: inner.rings.map(r => r.refs), tags,
  });
}
const points = new Map();
for (const { outers, holes } of areas) for (const ring of [...outers, ...holes]) {
  for (const id of ring) points.set(id, undefined);
}
for (const block of blocks('nodes')) for (const { ids, lons, lats } of block.nodes) {
  for (let i = 0; i < ids.length; i++) {
    if (!points.has(ids[i])) continue;
    const lon = lons[i] / 1e7, lat = lats[i] / 1e7, zone = zoneForLonLat(lon, lat);
    points.set(ids[i], [zone, ...project(zone, lon, lat)]);
  }
}

const index = {};
let count = 0;
const cm = value => Math.round(value * 100) / 100;
for (const { id, outers, holes, tags } of areas) {
  const projectRing = refs => [...refs.slice(0, -1)].flatMap(key => points.get(key)?.slice(1) ?? []);
  for (const [part, refs] of outers.entries()) {
    const zone = points.get(refs[0])?.[0];
    if (zone === undefined || [...refs].some(key => points.get(key)?.[0] !== zone)) continue;
    const outer = projectRing(refs), bounds = ringBounds([outer]);
    if (!bounds) continue;
    const { west, east, south, north } = bounds;
    // Skip narrow buildings, tiny kiosk pads and malformed national extents.
    if (Math.min(east - west, north - south) < 7 || Math.max(east - west, north - south) > 1600) continue;
    const rings = [outer, ...holes.map(projectRing).filter(r => r.length >= 6 && insidePolygon([outer], r[0], r[1]))];
    count++;
    for (let x = Math.floor(west / 512); x <= Math.floor(east / 512); x++) {
      for (let y = Math.floor(south / 512); y <= Math.floor(north / 512); y++) {
        const key = [zone, x, y].join('/');
        (index[key] ??= []).push([id, part, rings.map(r => r.map((v, i) => cm(v - (i % 2 ? y : x) * 512)))]);
      }
    }
    if (process.argv.includes('--list')) console.log(id, tags.name ?? '', zone, cm((west + east) / 2), cm((south + north) / 2));
  }
}
const entries = Object.entries(index).sort(([a], [b]) => a.localeCompare(b, 'en'));
const source = [
  '// Outdoor marketplace rings from the local Portugal OpenStreetMap extract (ODbL).',
  '// [OSM way ID or negative relation ID, outer part, tile-local rings].',
  '// Regenerate with node test/life/market-areas.mjs --generate.',
  'export const marketAreas = {',
  ...entries.map(([key, value]) => `  ${JSON.stringify(key)}: ${JSON.stringify(value)},`),
  '};',
  '',
].join('\n');
if (process.argv.includes('--generate')) writeFileSync(new URL('../../client/life/market-areas.js', import.meta.url), source);
console.log(`${count} parts across ${entries.length} files`);
