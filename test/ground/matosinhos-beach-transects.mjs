import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeTile } from '../../shared/tilecodec.js';
import { AREA, LC } from '../../shared/enums.js';
import { unproject } from '../../shared/geo.js';
import { coastBox, coastForTile, prepareCoast } from '../../client/ground/coast-source.js';
import { COAST_LAND } from '../../client/ground/coastline.js';
import { terrainFacetSampler } from '../../client/ground/terrain.js';
import { beachTerrain } from '../../client/ground/beach-profile.js';
import { renderLandcover } from '../../client/ground/offshore.js';
import { contains, ringBounds } from '../../client/ground/water-footprint.js';
import { openTerrainStore } from '../../pipeline/dem/terrain-store.js';

const name = Object.fromEntries(Object.entries(LC).map(([name, value]) => [value, name]));
const dem = openTerrainStore('data/terrain-v7');
const tiles = new Map(), gradient = [0, 0];
async function sample(east, north) {
  const tileKey = [Math.floor(east / 512), Math.floor(north / 512)].join('/');
  if (!tiles.has(tileKey)) {
    const file = 'data/tiles-v10/0/0/' + tileKey + '.bin.gz';
    let tile;
    try { tile = decodeTile(gunzipSync(readFileSync(file))); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (tile) await prepareCoast(tile);
    tiles.set(tileKey, tile);
  }
  const tile = tiles.get(tileKey);
  const height = +dem.sample(0, east, north, 'open').toFixed(3);
  const water = dem.sampleWater(0, east, north);
  if (!tile) return { height, water, tileKey, bakedCover: 'IMPLICIT_SEA' };
  const x = east - tile.originX, y = north - tile.originY;
  const i = Math.floor(y / 4) * 128 + Math.floor(x / 4);
  const area = tile.areas.find(area => area.cls === AREA.BEACH && contains({ ...ringBounds(area.rings), ...area }, x, y))?.id;
  return { height, water, tileKey, area,
    bakedHeight: +terrainFacetSampler(tile)(x, y, gradient).toFixed(3),
    correctedHeight: +terrainFacetSampler(beachTerrain(tile))(x, y, gradient).toFixed(3),
    bakedCover: name[tile.landcover.cls[i]], correctedCover: name[renderLandcover(tile).cls[i]],
  };
}

const seeds = [['north', -47377, 167836], ['central', -47268, 167753], ['south', -47181, 167686]];
for (const [label, e, n] of seeds) {
  const tile = decodeTile(gunzipSync(readFileSync('data/tiles-v10/0/0/' +
    [Math.floor(e / 512), Math.floor(n / 512)].join('/') + '.bin.gz')));
  await prepareCoast(tile);
  const coast = coastForTile(tile, { raw: true }).index;
  let nearest;
  for (const { x, y, bx, by } of coast.edges(coastBox(e, n, 0, 70))) {
    const dx = bx - x, dy = by - y, length = Math.hypot(dx, dy), t = length ?
      Math.max(0, Math.min(1, ((e - x) * dx + (n - y) * dy) / length ** 2)) : 0;
    const ax = x + t * dx, ay = y + t * dy;
    const distance = Math.hypot(e - ax, n - ay);
    if (length && (!nearest || distance < nearest.distance)) nearest = { ax, ay, ux: -dy / length, uy: dx / length, distance };
  }
  const { ax, ay, ux, uy } = nearest;
  const direction = coast.side(ax + ux * 6, ay + uy * 6) === COAST_LAND ? 1 : -1;
  console.log(JSON.stringify({ label, anchor: [ax, ay], lonLat: unproject(0, ax, ay), inland: [ux * direction, uy * direction] }));
  for (const offset of [-40, -20, -8, 8, 20, 40, 80, 140, 220]) {
    const east = ax + direction * offset * ux, north = ay + direction * offset * uy;
    console.log(JSON.stringify({ offset, side: coast.side(east, north) === COAST_LAND ? 'land' : 'sea',
      east: +east.toFixed(2), north: +north.toFixed(2), ...await sample(east, north) }));
  }
}
