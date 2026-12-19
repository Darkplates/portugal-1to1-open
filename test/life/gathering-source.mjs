// Index existing outdoor OSM platform polygons and quay/pier ways. The
// on-disk Portugal extract is the only input (OpenStreetMap, ODbL).
import { readFileSync, writeFileSync } from 'node:fs';
import { decodeBlobHeader, decodePbfBlob } from '../../pipeline/osm/pbf-decode.js';
import { TAG_KEYS } from '../../pipeline/osm/tags.js';
import { project, zoneForLonLat } from '../../shared/geo.js';

for (const key of ['indoor', 'location', 'access', 'disused', 'fence_type']) TAG_KEYS.add(key);
const extract = readFileSync(new URL('../../data/raw/portugal-latest.osm.pbf', import.meta.url));
function* blocks(pass) {
  for (let offset = 0; offset < extract.length;) {
    const end = offset + 4 + extract.readUInt32BE(offset);
    const { type, size } = decodeBlobHeader(extract.subarray(offset + 4, end));
    if (type === 'OSMData') yield decodePbfBlob(type, extract.subarray(end, end + size), pass);
    offset = end + size;
  }
}
const active = tags => tags.indoor !== 'yes' && !['underground', 'indoor'].includes(tags.location) &&
  !['no', 'private'].includes(tags.access) && tags.disused !== 'yes' && tags.tunnel !== 'yes' && !(Number(tags.layer) < 0);
const ways = [], nodes = new Map();
for (const block of blocks('ways')) for (const { id, tags, refs } of block.ways) {
  const rail = tags.railway === 'platform' && refs.length > 3 && refs[0] === refs.at(-1);
  const quay = ['pier', 'quay', 'wharf'].includes(tags.man_made);
  const railing = tags.barrier === 'railing' || tags.barrier === 'fence' && tags.fence_type === 'railing';
  if ((!rail && !quay && !railing) || !active(tags) || refs.length < 2) continue;
  ways.push({ id, tags, refs, kind: rail ? 'platform' : quay ? 'quay' : 'railing' });
  for (const key of refs) nodes.set(key, undefined);
}
for (const block of blocks('nodes')) for (const { ids, lons, lats } of block.nodes) {
  for (let i = 0; i < ids.length; i++) {
    if (!nodes.has(ids[i])) continue;
    const lon = lons[i] / 1e7, lat = lats[i] / 1e7, zone = zoneForLonLat(lon, lat);
    nodes.set(ids[i], [zone, ...project(zone, lon, lat)]);
  }
}
const docks = [
  ['Peniche', -9.375, 39.3558, 460], ['Sesimbra', -9.1135, 38.4362, 410],
  ['Olhao', -7.835, 37.0253, 560], ['Matosinhos', -8.6947, 41.1831, 660],
  ['Camara de Lobos', -16.9753, 32.6482, 410], ['Ponta Delgada', -25.6674, 37.7372, 660],
].map(([name, lon, lat, radius]) => {
  const zone = zoneForLonLat(lon, lat), [e, n] = project(zone, lon, lat);
  return { name, zone, e, n, radius };
});
const data = {}, counted = { platform: 0, quay: 0, railing: 0 };
for (const { id, tags, refs, kind } of ways) {
  const points = Array.from(refs, key => nodes.get(key));
  const zone = points[0]?.[0];
  if (zone === undefined || points.some(p => p?.[0] !== zone)) continue;
  const port = kind !== 'platform' && docks.find(p => p.zone === zone &&
    points.some(([, x, y]) => Math.hypot(x - p.e, y - p.n) < p.radius));
  if (kind !== 'platform' && !port) continue;
  if (kind === 'railing' && points.length > 150) continue;
  const xy = points.flatMap(p => p.slice(1)), eastings = points.map(p => p[1]), northings = points.map(p => p[2]);
  const west = Math.min(...eastings), east = Math.max(...eastings), south = Math.min(...northings), north = Math.max(...northings);
  if (!Number.isFinite(west + east + south + north) || Math.max(east - west, north - south) < (kind === 'railing' ? 3.2 : 7) ||
      Math.max(east - west, north - south) > 1600) continue;
  counted[kind]++;
  if (process.argv.includes('--list')) console.log(kind, id, port?.name ?? tags.name ?? '', zone,
    Math.round((west + east) / 2), Math.round((south + north) / 2));
  const margin = kind !== 'platform' ? 22 : 0;
  for (let x = Math.floor((west - margin) / 512); x <= Math.floor((east + margin) / 512); x++) {
    for (let y = Math.floor((south - margin) / 512); y <= Math.floor((north + margin) / 512); y++) {
      const key = [zone, x, y].join('/');
      const local = xy.map((v, i) => Math.round((v - (i % 2 ? y : x) * 512) * 100) / 100);
      (data[key] ??= []).push([id, kind, local]);
    }
  }
}
if (process.argv.includes('--generate')) {
  const rows = Object.entries(data).sort(([a], [b]) => a.localeCompare(b))
    .map(([key, ways]) => `  ${JSON.stringify(key)}: ${JSON.stringify(ways)},`);
  writeFileSync(new URL('../../client/life/gathering-ways.js', import.meta.url), [
    '// Outdoor OSM platform polygons and quay/pier ways (ODbL).',
    '// [OSM way id, use, tile-local metres]. Generate with test/life/gathering-source.mjs.',
    'export const gatheringWays = {', ...rows, '};', '',
  ].join('\n'));
}
console.log(counted, Object.keys(data).length);
