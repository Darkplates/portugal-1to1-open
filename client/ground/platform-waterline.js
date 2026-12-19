import { AREA, LC, ZONE } from '../../shared/enums.js';
import { coastShelterForTile, PORT_BASINS } from '../ocean/regions.js';
import { groundNoise, smoothstep } from './noise.js';
import { coastBox, coastForTile } from './coast-source.js';
import { contains, ringBounds } from './water-footprint.js';
import { coastalSurveyAt } from './waterfront.js';
import { claridadeLand } from './promenade-coast.js';

const DRY_DATUM = 0.02; // Allow for centimetre rounding in the baked terrain.
const CLIFF_HEIGHT = 8;
const FOOT_REACH = 12;
export const SHELF_DATUM = 0.6;
const waterlines = new WeakMap();
const sandAreas = new Set([AREA.BEACH, AREA.SAND]);
const protectedAreas = new Set([AREA.WATER, AREA.WETLAND,
  AREA.SALT_PAN, AREA.FOOTWAY_AREA, AREA.ROAD_AREA, AREA.PLAZA, AREA.PARKING, AREA.INDUSTRIAL_YARD]);

/** Grade unsupported marine shelves down to the intertidal contour. */
export function platformWaterline(tile, size) {
  const cached = waterlines.get(tile);
  if (cached?.size === size) return cached.sample;
  const sample = buildWaterline(tile, size);
  waterlines.set(tile, { size, sample });
  return sample;
}

function boxOverlaps(ring, east, north, size) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < ring.length; i += 2) {
    minX = Math.min(minX, ring[i]); maxX = Math.max(maxX, ring[i]);
    minY = Math.min(minY, ring[i + 1]); maxY = Math.max(maxY, ring[i + 1]);
  }
  return east <= maxX && east + size >= minX && north <= maxY && north + size >= minY;
}

function buildWaterline(tile, size) {
  const { n, heights } = tile.terrain ?? {};
  const { n: coverWidth, cls } = tile.landcover ?? {};
  // An address or a terrain-only payload does not carry the mapped
  // protections needed to distinguish a rock shelf from built frontage.
  if (tile.level !== 0 || !Array.isArray(tile.areas) || !(n > 2 && coverWidth > 0) ||
      heights?.length !== n * n || !cls?.includes(LC.SEA) ||
      !heights.some(h => h <= DRY_DATUM)) return;
  const hasCliff = heights.some(h => h >= CLIFF_HEIGHT);
  if (!hasCliff && !tile.areas.some(area => sandAreas.has(area.cls))) return;

  const step = size / (n - 1), coverScale = coverWidth / size;
  if (!(step > 0 && step <= 4)) return;
  const east = tile.originX ?? 0, north = tile.originY ?? 0;
  const shelter = tile.zone === ZONE.MAINLAND && coastShelterForTile(east, north, size);
  const basins = PORT_BASINS[tile.zone]?.filter(ring => boxOverlaps(ring, east, north, size)) ?? [];
  if (shelter || tile.areas.some(area => area.cls === AREA.PIER || area.cls === AREA.MARINA)) return;
  const rockShelf = hasCliff && !basins.length;
  const sand = [], protectedRings = [];
  for (const { cls, rings } of tile.areas) {
    const destination = sandAreas.has(cls) ? sand : protectedAreas.has(cls) ? protectedRings : undefined;
    const bounds = destination && ringBounds(rings);
    if (bounds) destination.push({ ...bounds, rings });
  }
  // A low beach can be almost entirely flat after baking. Reconcile only the
  // transition immediately adjoining the independently mapped open shore.
  const coast = sand.length && coastForTile(tile, { raw: true });
  const beachShore = coast?.precise && coast.index;
  if (!rockShelf && !beachShore) return;
  const inland = claridadeLand(tile);
  for (const ring of basins) {
    const rings = [ring.map((value, i) => value - (i % 2 ? north : east))];
    protectedRings.push({ ...ringBounds(rings), rings });
  }
  let survey;
  const radius = Math.ceil(FOOT_REACH / step);
  const field = new Float32Array(heights.length).fill(NaN);
  const cell = v => Math.max(0, Math.min(coverWidth - 1, Math.floor(v)));
  const nativeCover = coverWidth === n - 1;
  const neighbours = [];
  for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
    const distance = Math.sqrt((dx ** 2 + dy ** 2) * step ** 2);
    if (distance > 0 && distance < FOOT_REACH) neighbours.push({ dx, dy, distance });
  }
  neighbours.sort((a, b) => a.distance - b.distance);

  function node(i, j) {
    const key = j * n + i;
    if (!Number.isNaN(field[key])) return field[key];
    if (heights[key] > DRY_DATUM) return field[key] = 0;
    const x = i * step, y = j * step;
    if (inland?.(x, y)) return field[key] = 0;
    const u = x * coverScale, v = y * coverScale;
    const west = cell(nativeCover ? i - 1 : Math.ceil(u) - 1), south = cell(nativeCover ? j - 1 : Math.ceil(v) - 1);
    const right = cell(nativeCover ? i : u), top = cell(nativeCover ? j : v);
    if (cls[south * coverWidth + west] !== LC.SEA || cls[south * coverWidth + right] !== LC.SEA ||
        cls[top * coverWidth + west] !== LC.SEA || cls[top * coverWidth + right] !== LC.SEA) return field[key] = 0;
    // A mapped beach gives its extent, which can include tidal beach. An
    // uninterrupted raster sea footprint and the DEM must both verify the
    // flat is submerged before it can override the vector shoreline.
    const submergedBeach = beachShore && sand.some(shape => contains(shape, x, y));
    let shoreWeight = 1;
    if (submergedBeach) {
      const cx = east + x, cy = north + y;
      let distance = FOOT_REACH;
      for (const { x: ax, y: ay, bx, by } of beachShore.edges(coastBox(cx, cy, 0, FOOT_REACH))) {
        const dx = bx - ax, dy = by - ay, length = dx * dx + dy * dy;
        if (!length) continue;
        const t = Math.max(0, Math.min(1, ((cx - ax) * dx + (cy - ay) * dy) / length));
        distance = Math.min(distance, Math.hypot(cx - ax - t * dx, cy - ay - t * dy));
      }
      if (distance === FOOT_REACH) return field[key] = 0;
      shoreWeight = 1 - smoothstep(0, FOOT_REACH, distance);
    }
    if ((!submergedBeach && (!rockShelf || i <= 1 || j <= 1 || i >= n - 2 || j >= n - 2 ||
        (survey ??= coastalSurveyAt(tile))(x, y))) ||
        protectedRings.some(shape => contains(shape, x, y))) return field[key] = 0;

    let nearest = FOOT_REACH;
    for (const { dx, dy, distance } of neighbours) {
      const a = i + dx, b = j + dy;
      if (a < 0 || a >= n || b < 0 || b >= n || !(heights[b * n + a] > DRY_DATUM)) continue;
      nearest = distance;
      break;
    }
    if (nearest === FOOT_REACH) return field[key] = 1.5 * shoreWeight;
    if (nearest <= 4) return field[key] = 0;
    const erosion = groundNoise((east + x) * 0.19, (north + y) * 0.19);
    return field[key] = 1.5 * shoreWeight * smoothstep(4 + 2 * erosion, FOOT_REACH, nearest);
  }

  const sample = (x, y) => {
    const u = Math.max(0, Math.min(n - 1, x / step)), v = Math.max(0, Math.min(n - 1, y / step));
    if (Number.isInteger(u) && Number.isInteger(v)) return node(u, v);
    const i = Math.min(n - 2, Math.floor(u)), j = Math.min(n - 2, Math.floor(v));
    const s = u - i, t = v - j;
    if (s + t <= 1) return node(i, j) * (1 - s - t) + node(i + 1, j) * s + node(i, j + 1) * t;
    return node(i + 1, j + 1) * (s + t - 1) + node(i + 1, j) * (1 - t) + node(i, j + 1) * (1 - s);
  };
  sample.node = node;
  sample.beach = !!beachShore;
  return sample;
}
