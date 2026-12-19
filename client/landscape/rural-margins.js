import { AREA, ROAD, RF, ZONE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { BIOME, COVER as C } from './biomes.js';
import { contains } from './fields.js';
import { northernValleys, POPLAR, WILLOW } from './rural-fabric.js';

// The north valley parcel grid is defined in rural-fabric.js. Trace its
// long sides in continuous grid coordinates, not along raster stair steps.
function valleyBounds(tile, visit) {
  const x0 = tile.originX, y0 = tile.originY;
  const first = Math.ceil((x0 + y0 * 0.28) / 61);
  const last = Math.floor((x0 + y0 * 0.28 + tile.size * 1.28) / 61);
  const yaw = Math.atan2(1, -0.28);
  for (let i = first; i <= last; i++) {
    for (let y = 3; y < tile.size - 3; y += 6) {
      visit(i * 61 - x0 - (y0 + y) * 0.28, y, yaw, i);
    }
  }
}

// On wide rivers the mapped centreline can be hundreds of metres from
// the bank. Use the actual shore if the river crosses a water polygon.
function banks(tile, visit) {
  const rivers = tile.roads?.filter(r => r.cls === ROAD.RIVER && !(r.flags & RF.TUNNEL));
  if (!rivers?.length) return;
  const water = tile.areas?.filter(a => a.cls === AREA.WATER && a.rings?.length) ?? [];
  const wet = (x, y) => water.some(a => contains(a.rings, x, y));
  function trace(points, offset, closed) {
    let next = 4;
    for (let j = 0; j < points.length - (closed ? 0 : 2); j += 2) {
      const i = (j + 2) % points.length;
      const dx = points[i] - points[j], dy = points[i+1] - points[j+1];
      const length = Math.hypot(dx, dy);
      if (!length) continue;
      const yaw = Math.atan2(dy, dx);
      for (; next < length; next += 8) {
        const x = points[j] + dx * next / length, y = points[j+1] + dy * next / length;
        if (closed && (x <= 0 || y <= 0 || x >= tile.size || y >= tile.size)) continue;
        for (const sign of [-1, 1]) {
          const u = x - sign * dy * offset / length, v = y + sign * dx * offset / length;
          if (!wet(u, v)) visit(u, v, yaw);
        }
      }
      next -= length;
    }
  }
  for (const area of water) {
    if (!rivers.some(({ pts }) => {
      for (let i = 0; i < pts.length; i += 2)
        if (contains(area.rings, pts[i], pts[i+1])) return true;
      return false;
    })) continue;
    for (const ring of area.rings) trace(ring, 5, true);
  }
  for (const line of rivers) trace(line.pts, Math.max(5, (line.width || 2) / 2 + 4), false);
}

export function fieldMargins(tile, region, M, bucket, stride, mask, blocked, at, sample, slopeAt) {
  if (tile.zone !== ZONE.MAINLAND) return;
  const north = northernValleys(region);
  if (!north && !tile.roads?.some(r => r.cls === ROAD.RIVER)) return;
  const rows = bucket[M.CROP];
  if (!rows.length) return;
  const slots = [];
  for (let i = 0; i < rows.length; i += stride) {
    if (rows[i+7] === C.WHEAT || rows[i+7] === C.CORN) slots.push(i);
  }
  const cap = Math.min(128, Math.floor(slots.length / 5));
  if (!cap) return;
  const used = new Set(), trees = [];
  const clear = (x, y) => x >= 3 && y >= 3 && x < tile.size - 3 && y < tile.size - 3 && !blocked[at(x, y)];
  function replace(model, x, y, yaw, width, height, depth, kind, seed, grade = 0) {
    const slot = slots[Math.floor(used.size * slots.length / cap)];
    used.add(slot);
    bucket[model].push(x, sample(x, y), -y, yaw, width, height, depth, kind, seed / 4294967296, grade);
  }
  banks(tile, (x, y, yaw) => {
    if (used.size >= cap || !clear(x, y)) return;
    const cover = mask[4 * at(x, y) + 1];
    if (![C.GRASS, C.WHEAT, C.CORN, C.SCRUB].includes(cover) || slopeAt(x, y) > 0.44) return;
    const seed = hash32(Math.round(tile.originX+x), Math.round(tile.originY+y), 357);
    if (seed % 8 === 0 || trees.some(([a,b]) => (x-a)**2 + (y-b)**2 < 36)) return;
    trees.push([x,y]);
    if (seed % 3 === 0) replace(M.CYPRESS, x, y, yaw, 4.1, 11 + seed % 7, 3.9, POPLAR, seed);
    else replace(M.TALL_TREE, x, y, yaw, 6.4 + seed % 4, 6.8 + seed % 5, 6.8, WILLOW, seed);
  });
  if (north) valleyBounds(tile, (x, y, yaw, band) => {
    if (used.size >= cap || !clear(x, y)) return;
    const meadow = (u, v) => clear(u, v) && mask[at(u,v)*4+1] === C.GRASS;
    if (!meadow(x,y) || !meadow(x-0.84,y+3) || !meadow(x+0.84,y-3) ||
        !meadow(x-0.42,y+1.5) || !meadow(x+0.42,y-1.5) || slopeAt(x,y) > 0.42) return;
    const grade = (sample(x-0.84,y+3) - sample(x+0.84,y-3)) / 6.23;
    const seed = hash32(band, Math.floor(tile.originY + y));
    if (band % 3) replace(M.WALL, x, y, yaw, 6.24, 0.91, 0.52, 0, seed, grade);
    else replace(M.SCRUB, x, y, yaw, 7.1, 1.45 + seed % 5 * 0.1, 1.83, 0, seed, grade);
  });
  if (!used.size) return;
  let next = 0;
  for (let i = 0; i < rows.length; i += stride) {
    if (used.has(i)) continue;
    if (i !== next) rows.copyWithin(next, i, i+stride);
    next += stride;
  }
  rows.length = next;
}
