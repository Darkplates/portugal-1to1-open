import { AREA, LC, ZONE } from '../../shared/enums.js';
import { COAST_LAND } from './coastline.js';
import { contains, ringBounds } from './water-footprint.js';

// The v10 marine raster contains an isolated hollow landward of Claridade
// beach. The OSM shoreline is over 400 m west at the Coliseu witness.
const claridade = { west: -62920, east: -62580, south: 54324, north: 54648 };
const inlandMasks = new WeakMap();
const retainedWater = new Set([AREA.WATER, AREA.WETLAND, AREA.SWIMMING_POOL, AREA.MARINA]);

export function claridadeLand(tile) {
  const { zone, level, originX: x, originY: y, size } = tile;
  if (zone !== ZONE.MAINLAND || level > 1 || x + size < claridade.west || x > claridade.east ||
      y + size < claridade.south || y > claridade.north) return;
  if (inlandMasks.has(tile)) return inlandMasks.get(tile);
  const shapes = (tile.areas ?? []).flatMap(area => {
    if (!retainedWater.has(area.cls)) return [];
    const bounds = ringBounds(area.rings);
    return bounds ? [{ ...bounds, rings: area.rings }] : [];
  });
  const at = (e, n) => {
    const u = e + x, v = n + y;
    return u >= claridade.west && u <= claridade.east && v >= claridade.south && v <= claridade.north &&
      !shapes.some(shape => contains(shape, e, n));
  };
  inlandMasks.set(tile, at);
  return at;
}

export function promenadeLandcover(tile, source, coast) {
  const at = claridadeLand(tile);
  if (!at || !coast?.precise || !source.cls.includes(LC.SEA)) return source;
  const { n, cls } = source, step = tile.size / n;
  let dry;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i;
    if (cls[k] !== LC.SEA) continue;
    const x = (i + 0.5) * step, y = (j + 0.5) * step;
    if (!at(x, y) || coast.index.side(coast.ox + x, coast.oy + y) !== COAST_LAND) continue;
    (dry ??= cls.slice())[k] = LC.SAND;
  }
  return dry ? { n, cls: dry } : source;
}
