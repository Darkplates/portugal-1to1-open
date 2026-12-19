import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { LC, PLACE, PT, TILE_SIZE } from '../../shared/enums.js';
import { tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import { projectPolygons } from '../../pipeline/enrich/spatial.js';
import { readVectors } from '../../pipeline/enrich/vectors.js';
import { urbanCentres } from '../buildings/urban-centres.js';

const radius = 120;
const kinds = { city: PLACE.CITY, town: PLACE.TOWN, village: PLACE.VILLAGE };
const centreKey = ({ z, x, y }) => `${z}/${x}/${y}`;

async function boundaries(root) {
  const zones = Array.from({ length: 5 }, () => []);
  const datasets = [['cont', 'cont'], ['mad', 'ram'], ['aco-ce', 'raa_cen_ori'], ['aco-w', 'raa_oci']];
  for (const [file, prefix] of datasets) {
    const layer = prefix + '_distritos';
    for await (const { geometry, properties, crs } of readVectors(join(root, file + '.gpkg'), { layer })) {
      for (const polygon of projectPolygons(geometry, crs)) {
        const name = polygon.zone === 0 ? 'Mainland' : properties.distrito.replace(/^Ilha (?:da |de |do |das )?/, '');
        zones[polygon.zone].push({ ...polygon, name });
      }
    }
  }
  return ({ z, x, y }) => zones[z].find(({ box, rings }) =>
    x >= box.minX && x <= box.maxX && y >= box.minY && y <= box.maxY && pointInPolygon(rings, x, y))?.name;
}

function tileReader(root) {
  const cache = new Map();
  return (z, x, y) => {
    const key = `${z}/0/${x}/${y}`;
    if (!cache.has(key)) {
      let tile;
      try { tile = decodeTile(gunzipSync(readFileSync(join(root, key + '.bin.gz')))); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
      if (cache.size >= 32) cache.delete(cache.keys().next().value);
      cache.set(key, tile);
    }
    return cache.get(key);
  };
}

function countCore(place, readTile) {
  const { z, x, y } = place;
  const [minX, minY] = tileOf(0, x - radius, y - radius);
  const [maxX, maxY] = tileOf(0, x + radius, y + radius);
  let land = 0, unknown = 0, absent = 0;
  for (let ty = minY; ty <= maxY; ty++) for (let tx = minX; tx <= maxX; tx++) {
    const tile = readTile(z, tx, ty);
    if (!tile) { absent++; continue; }
    const { n, cls } = tile.landcover;
    const step = TILE_SIZE[0] / n;
    const localX = x - tile.originX, localY = y - tile.originY;
    for (let j = Math.max(0, Math.floor((localY - radius) / step)); j < Math.min(n, Math.ceil((localY + radius) / step)); j++) {
      const dy = (j + .5) * step - localY;
      for (let i = Math.max(0, Math.floor((localX - radius) / step)); i < Math.min(n, Math.ceil((localX + radius) / step)); i++) {
        const dx = (i + .5) * step - localX;
        if (dx * dx + dy * dy > radius * radius) continue;
        const lc = cls[j * n + i];
        if (lc === LC.SEA || lc === LC.WATER) continue;
        land++;
        if (lc === LC.DEFAULT) unknown++;
      }
    }
  }
  return { land, unknown, absent, share: land ? unknown / land : 0 };
}

const root = process.argv[2] ?? 'data/tiles-v8';
const islandOf = await boundaries(process.argv[3] ?? 'data/caop');
const readTile = tileReader(root);
const catalogue = new Map(urbanCentres.map(([z, x, y, rank]) => [centreKey({ z, x, y }), rank]));
const places = JSON.parse(readFileSync(join(root, 'places.json'), 'utf8'))
  .filter(place => Object.hasOwn(kinds, place.k))
  .sort((a, b) => a.z - b.z || tileOf(0, a.x, a.y)[0] - tileOf(0, b.x, b.y)[0] || a.y - b.y);
const rows = [], missing = [];
let outside = 0;
for (const place of places) {
  const island = islandOf(place);
  if (!island) { outside++; continue; }
  const [tx, ty] = tileOf(0, place.x, place.y);
  const tile = readTile(place.z, tx, ty);
  const label = tile?.points.find(point => point.kind === PT.PLACE_LABEL && point.attr === kinds[place.k] &&
    point.name === place.n && Math.hypot(tile.originX + point.x - place.x, tile.originY + point.y - place.y) < .1);
  const rank = catalogue.get(centreKey(place));
  if (!label && rank === undefined) { missing.push(place); continue; }
  rows.push({ ...place, rank, island, ...countCore(place, readTile) });
}

const affected = rows.filter(row => row.share > .5);
const counts = Object.fromEntries([...new Set(rows.map(row => row.island))].map(island => {
  const total = Object.fromEntries(Object.keys(kinds).map(kind => [kind, { affected: 0, total: 0 }]));
  for (const row of rows) {
    if (row.island !== island) continue;
    total[row.k].total++;
    if (row.share > .5) total[row.k].affected++;
  }
  return [island, total];
}));
const bySize = (a, b) => b.p - a.p || b.unknown - a.unknown || a.n.localeCompare(b.n, 'pt');
const largest = affected.toSorted(bySize).slice(0, 20);
const worstTowns = affected.filter(row => row.k === 'town')
  .sort((a, b) => b.share - a.share || bySize(a, b)).slice(0, 2);
console.log(JSON.stringify({ radius, audited: rows.length, catalogue: rows.filter(row => row.rank !== undefined).length,
  outside, missing, counts, affected: affected.length, largest, worstTowns }, null, 2));
