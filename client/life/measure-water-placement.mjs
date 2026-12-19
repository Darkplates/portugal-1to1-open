import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { planStreetLamps } from '../props/street-lamps.js';
import { waterfrontDecks } from '../ground/decks.js';
import { hash32 } from '../../shared/hash.js';
import { TILE_SIZE } from '../../shared/enums.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { build } from './build.js';
import { LifeGraph } from './graph.js';

const [root = 'data/tiles-v10', strideArgument = '64'] = process.argv.slice(2);
const stride = Number(strideArgument);
if (!Number.isSafeInteger(stride) || stride < 1) throw new RangeError('Expected a positive sampling stride');
const size = TILE_SIZE[0];
const places = JSON.parse(readFileSync(join(root, 'places.json'), 'utf8'));
const settlements = new Map();
for (const place of places) {
  if (!['city', 'town', 'village', 'hamlet', 'suburb', 'neighbourhood'].includes(place.k)) continue;
  if (!settlements.has(place.z)) settlements.set(place.z, []);
  settlements.get(place.z).push(place);
}

function nearestPlace(tile) {
  const e = tile.originX + size / 2, n = tile.originY + size / 2;
  let name = '', nearest = Infinity;
  for (const place of settlements.get(tile.zone) ?? []) {
    const distance = (e - place.x) ** 2 + (n - place.y) ** 2;
    if (distance < nearest) {
      name = place.n;
      nearest = distance;
    }
  }
  return { name, distance: Math.round(Math.sqrt(nearest)) };
}

const byImpact = (a, b) => b.droppedRoutePoints - a.droppedRoutePoints ||
  b.clippedRouteSides - a.clippedRouteSides || a.key.localeCompare(b.key);
const top = [];
const totals = { lamps: 0, droppedLamps: 0, movedLamps: 0, droppedRoutePoints: 0,
  snappedRoutePoints: 0, clippedRouteSides: 0, rejectedRoadLifts: 0, rejectedAreaLifts: 0 };
let scanned = 0, sampled = 0, affected = 0;
const graph = new LifeGraph();
for (const zoneDir of readdirSync(root, { withFileTypes: true })) {
  if (!zoneDir.isDirectory() || !/^\d+$/.test(zoneDir.name)) continue;
  const zone = Number(zoneDir.name), level = join(root, zoneDir.name, '0');
  for (const xDir of readdirSync(level, { withFileTypes: true })) {
    if (!xDir.isDirectory() || !/^-?\d+$/.test(xDir.name)) continue;
    const x = Number(xDir.name);
    for (const yFile of readdirSync(join(level, xDir.name))) {
      const match = /^(-?\d+)\.bin\.gz$/.exec(yFile);
      if (!match) continue;
      const y = Number(match[1]);
      scanned++;
      const pinhao = zone === 0 && x >= 95 && x <= 97 && y >= 328 && y <= 331;
      if (!pinhao && hash32(zone, x, y) % stride !== 0) continue;
      sampled++;
      const tile = decodeTile(gunzipSync(readFileSync(join(level, xDir.name, yFile))));
      const key = `${zone}/0/${x}/${y}`;
      const plan = planStreetLamps(tile);
      graph.add(key, build(tile).data, undefined, tile.terrain);
      const { waterPlacement, edges } = graph.tiles.get(key);
      const { roads, areas } = waterfrontDecks(tile).rejectedLifts;
      const row = { key, lamps: plan.lamps.length, ...plan.waterPlacement, ...waterPlacement,
        rejectedRoadLifts: roads, rejectedAreaLifts: areas };
      if (row.droppedRoutePoints || row.snappedRoutePoints || row.clippedRouteSides || row.droppedLamps || row.movedLamps) {
        affected++;
        if (row.droppedRoutePoints && (top.length < 5 || byImpact(row, top.at(-1)) < 0)) {
          const place = nearestPlace(tile);
          const ways = new Map();
          for (const edge of edges) {
            if (!edge.droppedRoutePoints) continue;
            const { source } = edge.path;
            ways.set(source, (ways.get(source) ?? 0) + edge.droppedRoutePoints);
          }
          const roadPoints = [...ways.values()].reduce((sum, count) => sum + count, 0);
          top.push({ ...row, place: place.name, distanceToPlace: place.distance, plazaPoints: row.droppedRoutePoints - roadPoints,
            ways: [...ways].sort((a, b) => b[1] - a[1]) });
          top.sort(byImpact);
          if (top.length > 5) top.pop();
        }
      }
      graph.remove(key);
      for (const field of Object.keys(totals)) totals[field] += row[field];
      console.log(JSON.stringify(row));
    }
  }
}
console.error(JSON.stringify({ scanned, sampled, affected, ...totals, top }));
