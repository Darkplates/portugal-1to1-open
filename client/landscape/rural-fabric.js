import { AREA, LC, ROAD, RF, ZONE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { rasterRings } from '../ground/urban-cover.js';
import { BIOME, COVER as C } from './biomes.js';
import { contains } from './fields.js';

// Scatter variants only. The ground mask retains the original crop and spacing.
export const CHERRY = 42, POPLAR = 43, WILLOW = 44;

export function northernValleys(region) {
  return region.biome === BIOME.MINHO && region.lon >= -8.58 && region.lon <= -8.08 &&
    region.lat >= 41.08 && region.lat <= 41.56;
}

// In the Sousa and Tâmega valleys the residential tint often fills whole
// blocks between villages. Prefer mapped surfaces and never plant a street.
export function valleyCover(tile, mask, side, blocked) {
  const cell = tile.size / side;
  const occupied = blocked ? blocked.slice() : new Uint8Array(side * side);
  for (const a of tile.areas ?? []) {
    if (!a.rings?.length) continue;
    const bare = a.cls === AREA.CONSTRUCTION || /brownfield|construction|estaleiro/i.test(a.name ?? '');
    if (!bare && [AREA.GRASS, AREA.GARDEN, AREA.PARK, AREA.FARMLAND].includes(a.cls)) continue;
    rasterRings(a.rings, occupied, side, cell, bare ? 3 : 2);
  }
  let changed = false;
  for (let k = 0; k < occupied.length; k++) {
    const off = k * 4, lc = mask[off], kind = mask[off + 1];
    if (occupied[k] === 3 && (kind === C.GRASS || kind === C.CORN)) mask[off + 1] = C.NONE;
    if (occupied[k] || !(kind === C.GRASS || kind === C.NONE &&
        (lc === LC.RESIDENTIAL || lc === LC.BUILTUP))) continue;
    const e = tile.originX + (k % side + 0.5) * cell;
    const n = tile.originY + (Math.floor(k / side) + 0.5) * cell;
    // Stagger the short field edges on a grid continuous across tile seams.
    const band = Math.floor((e + n * 0.28) / 61);
    const parcel = Math.floor((n - e * 0.28 + hash32(band, 27) % 70) / 89);
    const seed = hash32(band, parcel);
    mask[off + 1] = C.GRASS;
    mask[off + 2] = 22 + seed % 120;
    mask[off + 3] = 16 + (seed >>> 9) % 236;
    changed = true;
  }
  return changed;
}

const orchardHint = /cerej|cherr|prunus avium/;
export function cherryBelt(region, field) {
  return region.biome === BIOME.BEIRAS && (orchardHint.test(field?.hint ?? '') ||
    region.lon > -7.61 && region.lon < -7.29 && region.lat > 40.065 && region.lat < 40.23 &&
    !field?.hint);
}

// Spend existing crop or shrub records on linear features. Compact each
// source bucket once, retaining the relative order of every untouched row.
export function ruralEdges(tile, region, M, bucket, stride, fields, at, blocked, mask, sample, slopeAt) {
  const north = northernValleys(region);
  const river = region.leziria && region.biome === BIOME.RIBATEJO;
  const west = region.lon < -9.05 && region.lat > 39 && region.lat < 39.56;
  const douro = region.biome === BIOME.DOURO;
  const upland = region.biome === BIOME.TRAS_OS_MONTES || douro;
  if (tile.zone !== ZONE.MAINLAND || !(north || river || west || upland)) return;
  const crops = bucket[M.CROP], scrub = bucket[M.SCRUB];
  const source = upland && scrub.length ? scrub : douro ? bucket[M.VINE] : crops;
  const available = source.length;
  if (!available) return;
  const used = new Set(), stations = [];
  const inside = (x, y, margin) => x >= margin && y >= margin && x < tile.size - margin && y < tile.size - margin;
  const kindAt = (x, y) => mask[at(x, y) * 4 + 1];
  function exchange(model, x, y, angle, width, height, depth, variant, radius, grade = 0) {
    if (used.size >= 96 || !inside(x, y, radius) || blocked[at(x, y)] ||
        stations.some(p => (p.x - x) ** 2 + (p.y - y) ** 2 < (p.radius + radius) ** 2)) return;
    let slot = -1, nearest = 80 ** 2;
    for (let i = 0; i < available; i += stride) {
      if (used.has(i) || river && source[i + 7] === C.RICE ||
          source === bucket[M.VINE] && source[i + 7] !== C.VINE) continue;
      const d = (source[i] - x) ** 2 + (source[i + 2] + y) ** 2;
      if (d < nearest) { nearest = d; slot = i; }
    }
    if (slot < 0) return;
    used.add(slot);
    stations.push({ x, y, radius });
    bucket[model].push(x, sample(x, y), -y, angle, width, height, depth, variant, source[slot + 8], grade);
  }
  if (river) for (const line of tile.roads ?? []) {
    if (![ROAD.DRAIN, ROAD.CANAL].includes(line.cls) || line.flags & RF.TUNNEL) continue;
    const pts = line.pts, offset = Math.max(3, (line.width || 2) / 2 + 2.4);
    let next = 4;
    for (let i = 2; i < pts.length; i += 2) {
      const dx = pts[i] - pts[i - 2], dy = pts[i + 1] - pts[i - 1], len = Math.hypot(dx, dy);
      for (; next < len; next += 9) {
        const x = pts[i - 2] + (next * dx - offset * dy) / len;
        const y = pts[i - 1] + (next * dy + offset * dx) / len;
        if (!inside(x, y, 4) || ![C.WHEAT, C.RICE, C.GRASS, C.CORN].includes(kindAt(x, y)) || slopeAt(x, y) > 0.14) continue;
        const seed = hash32(Math.round(tile.originX + x), Math.round(tile.originY + y));
        if (seed % 11 === 0) continue;
        const yaw = Math.atan2(dy, dx);
        if (seed % 5 === 0) exchange(M.TALL_TREE, x, y, yaw, 7.3, 6.8 + seed % 3, 6.9, WILLOW, 3.8);
        else exchange(M.CYPRESS, x, y, yaw, 3.8, 12 + seed % 6, 3.4, POPLAR, 2.1);
      }
      next -= len;
    }
  }
  if (north || upland) for (const f of fields) {
    if (!(north ? f.kind === C.CORN : [LC.GRASS, LC.ORCHARD, LC.VINEYARD, LC.FARMLAND].includes(f.lc))) continue;
    const ring = f.rings[0];
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const dx = ring[i] - ring[j], dy = ring[i + 1] - ring[j + 1], len = Math.hypot(dx, dy);
      if (len < 14 || dx === 0 && (ring[i] === 0 || ring[i] === tile.size) ||
          dy === 0 && (ring[i + 1] === 0 || ring[i + 1] === tile.size)) continue;
      const c = dx / len, s = dy / len, step = north ? 6 : 3.6;
      for (let d = step / 2; d + step / 2 <= len; d += step) {
        const e = ring[j] + d * c, n = ring[j + 1] + d * s;
        const side = contains(f.rings, e - 2 * s, n + 2 * c) ? 2 : -2;
        const x = e - side * s, y = n + side * c;
        if (!inside(x, y, 3) || !contains(f.rings, x, y) || slopeAt(x, y) > 0.38) continue;
        const angle = Math.atan2(dy, dx);
        if (north && kindAt(x, y) === C.CORN) {
          if (bucket[M.TRELLIS].some((v, k, a) => k % stride === 0 && (v - x) ** 2 + (a[k + 2] + y) ** 2 < 15)) continue;
          exchange(M.TRELLIS, x, y, angle, 5.65, 2.25, 1.48, C.TRELLIS, 2.7,
            (sample(x + 2.8 * c, y + 2.8 * s) - sample(x - 2.8 * c, y - 2.8 * s)) / 5.6);
        } else if (upland && kindAt(x, y) === f.kind) {
          exchange(M.SCRUB, x, y, angle, 4.1, 1.2 + hash32(f.id, Math.round(d)) % 6 * 0.12, 1.9, 0, 1.55);
        }
      }
    }
  }
  // Where no rings survive, require a straight run of at least three
  // contiguous L0 cells. Never follow a tile cut or an isolated mask pixel.
  if ((north || upland) && !fields.some(f => f.lc === LC.FARMLAND || f.lc === LC.ORCHARD || f.lc === LC.VINEYARD)) {
    const step = tile.size / Math.sqrt(mask.length / 4);
    for (const vertical of [true, false]) for (let a = step; a < tile.size; a += step) {
      for (let b = 1.5 * step; b < tile.size - step; b += step) {
        const x = vertical ? a : b, y = vertical ? b : a;
        const near = (across, along) => vertical ? kindAt(x + across, y + along) : kindAt(x + along, y + across);
        const left = near(-1, 0), right = near(1, 0);
        if (left === right || left === C.NONE || right === C.NONE) continue;
        const planted = k => north ? k === C.CORN : douro ? k === C.VINE : k === C.CHESTNUT || k === C.ALMOND;
        if (!planted(left) && !planted(right)) continue;
        if (near(-1, step) !== left || near(-1, -step) !== left ||
            near(1, step) !== right || near(1, -step) !== right || slopeAt(x, y) > 0.44) continue;
        const yaw = vertical ? Math.PI / 2 : 0, half = step / 2;
        const grade = vertical ? (sample(x, y + half) - sample(x, y - half)) / step :
          (sample(x + half, y) - sample(x - half, y)) / step;
        if (north) exchange(M.TRELLIS, x, y, yaw, step, 2.25, 1.5, C.TRELLIS, 1.95, grade);
        else if (douro) exchange(M.SCRUB, x, y, yaw, step * 1.16, 1.37, 1.65, 0, 1.95);
        else exchange(M.WALL, x, y, yaw, step, 0.95, 0.52, 0, 1.95, grade);
      }
    }
  }
  if (west) for (const f of fields) {
    if (f.lc !== LC.FARMLAND || f.kind !== C.WHEAT || f.hint || f.areaSize > 35000 ||
        f.areaSize < 1400 || hash32(f.id, 405) % 5 !== 0) continue;
    const angle = f.angleByte * Math.PI / 255, c = Math.cos(angle), s = Math.sin(angle);
    const x = (f.minX + f.maxX) / 2, y = (f.minY + f.maxY) / 2;
    if (slopeAt(x, y) > 0.045 || !inside(x, y, 13)) continue;
    let lo = Infinity, hi = -Infinity, clear = true;
    for (let u = -10; u <= 10; u += 2) for (let v = -5; v <= 5; v += 2) {
      const e = x + u * c - v * s, n = y + u * s + v * c;
      if (!contains(f.rings, e, n) || blocked[at(e, n)] || kindAt(e, n) !== C.WHEAT) clear = false;
      const h = sample(e, n);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
    if (clear && hi - lo < 0.58) exchange(M.GREENHOUSE, x, y, angle, 18, 3.3, 8.5, C.GREENHOUSE, 10);
  }
  if (!used.size) return;
  let next = 0;
  for (let i = 0; i < source.length; i += stride) {
    if (used.has(i)) continue;
    if (next !== i) source.copyWithin(next, i, i + stride);
    next += stride;
  }
  source.length = next;
}
