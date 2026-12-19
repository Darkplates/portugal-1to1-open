import { LC, PT, RF, ROAD, ZONE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { hash32, mulberry32 } from '../../shared/hash.js';

export const MONTADO_MODELS = Object.freeze(['montado-cork', 'montado-cork-stripped', 'montado-holm']);
export const MONTADO_FAR = 'montado-canopy';

// Approximate montado envelope, including the Tagus south bank and southern Beira Baixa.
// Baked landcover and relief still determine where trees can grow within the envelope.
const region = [
  [-8.98, 38.35], [-8.89, 38.68], [-8.87, 38.92], [-8.71, 39.16],
  [-8.43, 39.35], [-8.19, 39.48], [-7.93, 39.63], [-7.55, 39.83],
  [-7.01, 40.09], [-6.73, 39.88], [-6.64, 38.13], [-7.35, 37.44],
  [-7.86, 37.40], [-8.42, 37.48], [-8.77, 37.66], [-8.98, 38.00],
].map(point => project(ZONE.MAINLAND, ...point));
const minE = Math.min(...region.map(([e]) => e));
const minN = Math.min(...region.map(([, n]) => n));
const maxE = Math.max(...region.map(([e]) => e));
const maxN = Math.max(...region.map(([, n]) => n));
const PITCH = 15;
const UINT32 = 4294967296;

function inRegion(e, n) {
  let inside = false;
  for (let i = 0, j = region.length - 1; i < region.length; j = i++) {
    const [x, y] = region[i], [u, v] = region[j];
    if ((y > n) !== (v > n) && e < x + (u - x) * (n - y) / (v - y)) inside = !inside;
  }
  return inside;
}

export function montadoForTile(zone, e, n, size, cells, replacesForest) {
  if (zone !== ZONE.MAINLAND || !Number.isFinite(e) || !Number.isFinite(n) ||
      e >= maxE || e + size <= minE || n >= maxN || n + size <= minN) return undefined;
  const eligible = lc => lc === LC.GRASS || lc === LC.CORK_OAK ||
    replacesForest && (lc === LC.FOREST_MIXED || lc === LC.FOREST_BROADLEAF);
  if (!cells.some(eligible)) return undefined;
  return (lc, x, y) => eligible(lc) && inRegion(e + x, n + y);
}

function patchNoise(e, n) {
  const x = e / 90, y = n / 90;
  const i = Math.floor(x), j = Math.floor(y);
  const u = x - i, v = y - j;
  const a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const south = hash32(i, j, 783) * (1 - a) + hash32(i + 1, j, 783) * a;
  const north = hash32(i, j + 1, 783) * (1 - a) + hash32(i + 1, j + 1, 783) * a;
  return (south * (1 - b) + north * b) / UINT32;
}

function obstacleMask(tile, size) {
  const n = Math.ceil(size / 4), step = size / n;
  const mask = new Uint8Array(n * n);
  function mark(x0, y0, x1, y1, test) {
    if (![x0, y0, x1, y1].every(Number.isFinite)) return;
    for (let j = Math.max(0, Math.floor(y0 / step)); j <= Math.min(n - 1, Math.floor(y1 / step)); j++) {
      for (let i = Math.max(0, Math.floor(x0 / step)); i <= Math.min(n - 1, Math.floor(x1 / step)); i++) {
        if (!test || test((i + 0.5) * step, (j + 0.5) * step)) mask[j * n + i] = 1;
      }
    }
  }
  for (const { ring } of tile.buildings ?? []) {
    if (!ring?.length) continue;
    let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
    for (let i = 0; i < ring.length; i += 2) {
      west = Math.min(west, ring[i]); east = Math.max(east, ring[i]);
      south = Math.min(south, ring[i + 1]); north = Math.max(north, ring[i + 1]);
    }
    mark(west - 2, south - 2, east + 2, north + 2);
  }
  for (const { kind, x, y, z } of tile.points ?? []) {
    if (kind === PT.TREE && Number.isFinite(Math.fround(z))) mark(x - 4, y - 4, x + 4, y + 4);
  }
  for (const { cls, width, pts, flags } of tile.roads ?? []) {
    if (!pts || flags & (RF.TUNNEL | RF.BRIDGE) || cls > ROAD.DRAIN) continue;
    const pad = Math.max(1, width || 1) / 2 + 3;
    for (let i = 2; i < pts.length; i += 2) {
      const x = pts[i - 2], y = pts[i - 1], u = pts[i], v = pts[i + 1];
      const dx = u - x, dy = v - y, lengthSq = dx * dx + dy * dy;
      if (!lengthSq) continue;
      mark(Math.min(x, u) - pad, Math.min(y, v) - pad, Math.max(x, u) + pad, Math.max(y, v) + pad,
        (a, b) => {
          const t = Math.max(0, Math.min(1, ((a - x) * dx + (b - y) * dy) / lengthSq));
          return (a - x - dx * t) ** 2 + (b - y - dy * t) ** 2 <= pad ** 2;
        });
    }
  }
  return (x, y) => mask[Math.floor(y / step) * n + Math.floor(x / step)] !== 0;
}

// Keep supplements clear of the 22 m oak proposals in landscape/build.js.
// That renderer also has a parcel mask, so some reserved positions are empty.
function nearLandscapeOak(zone, e, n) {
  for (let j = Math.floor((n - 5) / 22); j <= Math.floor((n + 5) / 22); j++) {
    for (let i = Math.floor((e - 5) / 22); i <= Math.floor((e + 5) / 22); i++) {
      const seed = hash32(zone, i, j, 439);
      const roll = seed / UINT32;
      if (roll < 0.15) continue;
      const x = i * 22 + 7 + roll * 8, y = j * 22 + 7 + (seed % 257) / 32;
      if ((x - e) ** 2 + (y - n) ** 2 < 25) return true;
    }
  }
  return false;
}

export function plantMontado(tile, size, level, originX, originY, eligible, ground, add, limit) {
  const { zone, landcover: { n, cls } } = tile;
  // L1 samples one stem per 4x4 proposals. L2 samples one in 64 of
  // those L1 blocks. Both reuse the same underlying stem positions.
  const group = [1, 4, 32][level];
  const step = group * PITCH, cellsPerMetre = n / size;
  const spacing = level === 0 ? 4 : 16;
  const width = [1, 1.5, 2.7][level];
  const retention = level === 2 ? 0.75 : 1;
  let blocked;
  let count = 0;
  for (let j = Math.floor(originY / step); j * step < originY + size && count < limit; j++) {
    for (let i = Math.floor(originX / step); i * step < originX + size && count < limit; i++) {
      let col = i * group, row = j * group;
      if (level === 2) {
        const block = hash32(zone, i, j, 397) & 63;
        col += 4 * (block & 7);
        row += 4 * (block >> 3);
      }
      if (level > 0) {
        const slot = hash32(zone, col / 4, row / 4, 467) & 15;
        col += slot & 3;
        row += slot >> 2;
      }
      const random = mulberry32(hash32(zone, col, row, 631));
      const e = (col + 0.06 + random() * 0.88) * PITCH;
      const north = (row + 0.06 + random() * 0.88) * PITCH;
      const x = e - originX, y = north - originY;
      if (x < 0 || x >= size || y < 0 || y >= size) continue;
      const lc = cls[Math.floor(y * cellsPerMetre) * n + Math.floor(x * cellsPerMetre)];
      if (!eligible(lc, x, y)) continue;
      const stand = lc !== LC.GRASS;
      const patch = patchNoise(e, north);
      if (random() >= retention * ((stand ? 0.51 : 0.34) + 0.59 * patch) ||
          stand && nearLandscapeOak(zone, e, north)) continue;
      const z = ground(x, y);
      if (!(z > 13 && z < 660)) continue;
      const west = Math.max(0, x - spacing), east = Math.min(size, x + spacing);
      const south = Math.max(0, y - spacing), up = Math.min(size, y + spacing);
      const slope = Math.hypot((ground(east, y) - ground(west, y)) / (east - west),
        (ground(x, up) - ground(x, south)) / (up - south));
      if (!(slope < 0.48) || level === 0 && (blocked ??= obstacleMask(tile, size))(x, y)) continue;
      // Cork oak is favoured in the west and in cells explicitly classified as cork oak.
      const corkChance = lc === LC.CORK_OAK ? 0.82 : Math.max(0.25, Math.min(0.74, 0.62 - e / 180000));
      const species = random() < corkChance ? (random() < 0.34 ? 1 : 0) : 2;
      const yaw = random() * 2 * Math.PI, scale = 0.73 + random() * 0.5;
      if (add(level ? MONTADO_FAR : MONTADO_MODELS[species], x, y, z, yaw,
        scale * width, undefined, 0, scale)) count++;
    }
  }
  return count;
}
