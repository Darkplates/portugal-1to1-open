import { LC, ZONE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { coastBox, coarseCoastForZone } from '../ground/coast-source.js';
import { COVER } from './biomes.js';

const REACH = 96;
const MOUTH_SPACING = 28;
const TRACE_STEP = 6;
const DRY_EDGE = 6;
const OFFSET_STEP = 0.06;
const WIDTH_STEP = 0.42;
const SHORE_FINE = 14;
const SHORE_STEP = (REACH - SHORE_FINE) / (31 - SHORE_FINE);
const TURN = 2 * Math.PI;
export const HALOPHYTE_VARIANT = 2;

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const fract = x => x - Math.floor(x);
const mod = (x, n) => x - n * Math.floor(x / n);
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

function coastInRange(tile) {
  if (tile.landcover?.cls.includes(LC.SEA)) return true;
  const { zone, originX, originY, size } = tile;
  const coast = coarseCoastForZone(zone);
  if (!coast) return false;
  // The mainland's estuaries and barrier lagoons extend well inland of
  // their mouths. The islands have a much narrower coastal lowland belt.
  const reach = zone === ZONE.MAINLAND ? 12000 : 1500;
  const edges = coast.edges(coastBox(originX, originY, size, reach));
  const e = originX + size / 2, n = originY + size / 2;
  const limit = reach + size * Math.SQRT1_2;
  for (const { x, y, bx, by } of edges) {
    const dx = bx - x, dy = by - y;
    const length2 = dx * dx + dy * dy;
    const t = length2 ? clamp(((e - x) * dx + (n - y) * dy) / length2, 0, 1) : 0;
    if ((e - x - t * dx) ** 2 + (n - y - t * dy) ** 2 <= limit ** 2) return true;
  }
  return false;
}

function waterDistances(landcover, size) {
  const { n, cls } = landcover;
  if (!cls.includes(LC.SEA) && !cls.includes(LC.WATER)) return;
  const step = size / n, diagonal = Math.SQRT2 * step, stride = n + 2;
  const field = new Float32Array(stride ** 2).fill(REACH);
  for (let row = 0; row < n; row++) {
    const from = row * n, to = (row + 1) * stride + 1;
    for (let col = 0; col < n; col++) if (waterCell(cls[from + col])) field[to + col] = 0;
  }
  // Two sweeps give the eight-neighbour distance to the nearest water seed
  // at baked resolution. The saturated border removes bounds checks from
  // the inner loop without contributing water seeds.
  for (const sign of [1, -1]) {
    const first = sign > 0 ? 1 : n, stop = sign > 0 ? n + 1 : 0;
    const previousRow = sign * stride;
    for (let row = first; row !== stop; row += sign) {
      const base = row * stride;
      const end = base + stop;
      let behind = REACH;
      for (let index = base + first; index !== end; index += sign) {
        let d = field[index];
        if (d > 0) {
          const previous = index - previousRow;
          d = Math.min(d, behind + step, field[previous] + step,
            field[previous - 1] + diagonal, field[previous + 1] + diagonal);
          field[index] = d;
        }
        behind = Math.fround(d);
      }
    }
  }
  const distance = new Float32Array(cls.length);
  for (let row = 0; row < n; row++) {
    const start = (row + 1) * stride + 1;
    distance.set(field.subarray(start, start + n), row * n);
  }
  return distance;
}

function waterCell(lc) {
  return lc === LC.SEA || lc === LC.WATER;
}

// A world-aligned jittered lattice selects irregularly spaced mouths from
// actual water contacts. Choose the closest bank cell in each lattice square.
function creekMouths(tile, mask, distance, side, cell) {
  const { originX, originY, size, zone } = tile;
  const mouths = new Map();
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
    const index = j * side + i;
    if (distance[index] !== cell || mask[index * 4 + 1] !== COVER.TIDAL_MARSH) continue;
    const x = (i + 0.5) * cell, y = (j + 0.5) * cell;
    if (Math.min(x, y, size - x, size - y) < DRY_EDGE) continue;
    const e = originX + x, n = originY + y;
    const u = Math.floor(e / MOUTH_SPACING), v = Math.floor(n / MOUTH_SPACING);
    const key = `${u}/${v}`;
    const previous = mouths.get(key);
    const seed = previous?.seed ?? hash32(zone, u, v);
    const targetE = (u + 0.15 + 0.70 * (seed & 255) / 255) * MOUTH_SPACING;
    const targetN = (v + 0.15 + 0.70 * (seed >>> 8 & 255) / 255) * MOUTH_SPACING;
    const rank = (e - targetE) ** 2 + (n - targetN) ** 2;
    if (!previous || rank < previous.rank) mouths.set(key, { i, j, x, y, seed, rank });
  }
  return [...mouths.values()].sort((a, b) => a.seed - b.seed);
}

function paintCreeks(tile, mask, distance, side, cell) {
  const { originX, originY, size } = tile;
  const mouths = creekMouths(tile, mask, distance, side, cell);
  if (!mouths.length) return;
  const closest = new Float32Array(side ** 2).fill(Infinity);
  const at = (x, y) => Math.floor(y / cell) * side + Math.floor(x / cell);
  const tidal = (x, y) => mask[at(x, y) * 4 + 1] === COVER.TIDAL_MARSH;
  function shore(x, y) {
    const u = clamp(x / cell - 0.5, 0, side - 1), v = clamp(y / cell - 0.5, 0, side - 1);
    const i = Math.floor(u), j = Math.floor(v), k = j * side + i;
    const dx = i < side - 1 ? 1 : 0, dy = j < side - 1 ? side : 0;
    return mix(mix(distance[k], distance[k + dx], u - i),
      mix(distance[k + dy], distance[k + dy + dx], u - i), v - j);
  }
  function paint({ x, y }, { x: nx, y: ny }, width, endWidth) {
    const dx = nx - x, dy = ny - y, length2 = dx * dx + dy * dy;
    const invLength2 = 1 / length2;
    const normal = Math.round(Math.atan2(dx, -dy) * (32 / TURN)) & 31;
    const pad = 7;
    const loX = Math.max(0, Math.floor((Math.min(x, nx) - pad) / cell));
    const hiX = Math.min(side - 1, Math.floor((Math.max(x, nx) + pad) / cell));
    const loY = Math.max(0, Math.floor((Math.min(y, ny) - pad) / cell));
    const hiY = Math.min(side - 1, Math.floor((Math.max(y, ny) + pad) / cell));
    for (let j = loY; j <= hiY; j++) for (let i = loX; i <= hiX; i++) {
      const index = j * side + i, k = index * 4;
      if (mask[k + 1] !== COVER.TIDAL_MARSH) continue;
      const u = (i + 0.5) * cell - x, v = (j + 0.5) * cell - y;
      const t = clamp((u * dx + v * dy) * invLength2, 0, 1);
      const rx = u - t * dx, ry = v - t * dy, d2 = rx * rx + ry * ry;
      if (d2 >= Math.min(pad * pad, closest[index])) continue;
      closest[index] = d2;
      // Inside a segment use its normal, including across the centreline.
      // At a cap, the endpoint gives the outward distance gradient.
      const end = (t === 0 || t === 1) && d2 > 1e-8;
      const bearing = end ? Math.round(Math.atan2(ry, rx) * (32 / TURN)) & 31 : normal;
      const offset = (end || v * dx >= u * dy ? 1 : -1) * Math.sqrt(d2);
      const halfWidth = Math.round(mix(width, endWidth, t) / WIDTH_STEP);
      if (mask[k + 3] === 255) {
        const d = mask[k] * REACH / 255;
        const shoreByte = Math.round(d <= SHORE_FINE ? d : SHORE_FINE + (d - SHORE_FINE) / SHORE_STEP);
        const shoreAngle = Math.round((mask[k + 2] - 1) * 8 / 254) & 7;
        mask[k] = shoreByte + 32 * shoreAngle;
      }
      mask[k + 2] = bearing + 32 * halfWidth;
      mask[k + 3] = 127 + Math.round(offset / OFFSET_STEP);
    }
  }
  function trace(start, length, bend, phase) {
    const path = [start];
    let { x, y } = start;
    let d = shore(x, y);
    for (let k = 0; k < length; k += TRACE_STEP) {
      const gx = shore(x + cell, y) - shore(x - cell, y);
      const gy = shore(x, y + cell) - shore(x, y - cell);
      if (Math.abs(gx) + Math.abs(gy) < 0.5) break;
      const e = originX + x, n = originY + y;
      const warp = 1.65 * (marshNoise(e * 0.022 + phase, n * 0.022) - 0.5) +
        0.94 * (marshNoise(e * 0.076, n * 0.076 + phase) - 0.5);
      const heading = Math.atan2(gy, gx) + clamp(warp + bend * (0.50 + 0.50 * Math.exp(-k / 20)), -1.30, 1.30);
      const nx = x + TRACE_STEP * Math.cos(heading), ny = y + TRACE_STEP * Math.sin(heading);
      if (Math.min(nx, ny, size - nx, size - ny) < DRY_EDGE ||
          !tidal(nx, ny) || !tidal((x + nx) / 2, (y + ny) / 2)) break;
      const next = shore(nx, ny);
      if (next < d + TRACE_STEP * 0.14 || next >= REACH - 2) break;
      path.push({ x: nx, y: ny });
      x = nx; y = ny; d = next;
    }
    return path;
  }
  function paintPath(path, width) {
    const last = path.length - 1;
    const profile = i => width * (1 - 0.48 * i / last) * Math.min(1, (last - i) / 2);
    for (let i = 0; i < last; i++) paint(path[i], path[i + 1], profile(i), profile(i + 1));
  }
  const accepted = [];
  for (const mouth of mouths) {
    const { i, j, x, y, seed } = mouth;
    if (accepted.some(p => (p.x - x) ** 2 + (p.y - y) ** 2 < 14 ** 2)) continue;
    accepted.push(mouth);
    const index = j * side + i;
    // The distance is one cardinal step. Begin inside that mapped water cell.
    const dx = i > 0 && distance[index - 1] === 0 ? -cell : i < side - 1 && distance[index + 1] === 0 ? cell : 0;
    const dy = dx ? 0 : j > 0 && distance[index - side] === 0 ? -cell : cell;
    const phase = (seed >>> 16) / 891;
    const width = 1.85 + 0.70 * (seed & 255) / 255;
    const trunk = trace(mouth, 64 + (seed >>> 23) * 0.29, 0, phase);
    trunk.unshift({ x: x + dx, y: y + dy });
    const forkAt = 3 + (seed >>> 21 & 3);
    for (let k = forkAt; k < trunk.length - 2; k += 4 + (seed >>> 18 & 3)) {
      const sign = (seed >>> k & 1) ? 1 : -1;
      const branch = trace(trunk[k], 18 + (seed >>> 12 & 31) * 0.68, sign * 1.02, phase);
      paintPath(branch, width * 0.59);
      if (branch.length >= 5 && (seed >>> (k + 5) & 1)) {
        paintPath(trace(branch[2], 15 + (seed >>> 13 & 15), -sign * 0.39, phase + 1.2), width * 0.37);
      }
    }
    paintPath(trunk, width);
  }
}

// In tidal texels R stores shore distance. A marks a plain shore texel (255)
// or stores the signed offset at the texel centre. B holds the shore direction
// in plain texels. In channel texels, B holds the normal and half-width, and
// R packs shore distance and direction. Other covers keep RGBA.
export function applyTidalMarsh(tile, mask, side, sample) {
  const { landcover, size } = tile;
  if (!landcover?.cls || !coastInRange(tile)) return;
  const distance = waterDistances(landcover, size);
  const n = landcover.n, cell = size / side, step = size / n;
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
    const k = (j * side + i) * 4;
    if (mask[k + 1] !== COVER.MARSH) continue;
    const x = (i + 0.5) * cell, y = (j + 0.5) * cell;
    const col = Math.floor(x / step), row = Math.floor(y / step);
    const at = row * n + col;
    const h = sample(x, y), d = distance?.[at] ?? REACH;
    if (h > 5 || (h > 3.2 && d > 64)) continue;
    const east = col < n - 1 ? 1 : 0, west = col > 0 ? 1 : 0;
    const north = row < n - 1 ? n : 0, south = row > 0 ? n : 0;
    const dx = distance ? distance[at + east] - distance[at - west] : 0;
    const dy = distance ? distance[at + north] - distance[at - south] : 0;
    mask[k] = d === REACH ? 255 : Math.round(clamp((d - step * 0.5) / REACH, 0, 1) * 255);
    mask[k + 1] = COVER.TIDAL_MARSH;
    mask[k + 2] = cell === step && Math.abs(dx) + Math.abs(dy) > 0.01
      ? 1 + Math.round(mod(Math.atan2(dy, dx), TURN) / TURN * 254) : 0;
    mask[k + 3] = 255;
  }
  if (distance && side === n && cell === 4) paintCreeks(tile, mask, distance, side, cell);
}

// The renderer and scatter reconstruct the same cross-section from one texel.
export function sampleTidalMarsh(mask, side, size, x, y, footprint = 0) {
  const cell = size / side;
  const i = clamp(Math.floor(x / cell), 0, side - 1), j = clamp(Math.floor(y / cell), 0, side - 1);
  const k = (j * side + i) * 4;
  const shoreByte = mask[k], packed = mask[k + 2], offset = mask[k + 3];
  const channel = offset < 255, width = channel ? (packed >>> 5) * WIDTH_STEP : 0;
  const u = x - (i + 0.5) * cell, v = y - (j + 0.5) * cell;
  const shoreAngle = channel ? (shoreByte >>> 5) * TURN / 8 : (packed - 1) * TURN / 254;
  const shoreOffset = channel || packed > 0 ? Math.cos(shoreAngle) * u + Math.sin(shoreAngle) * v : 0;
  const shoreCode = shoreByte & 31;
  const shoreCentre = channel ? shoreCode + Math.max(0, shoreCode - SHORE_FINE) * (SHORE_STEP - 1) : shoreByte * REACH / 255;
  const shore = clamp(shoreCentre + shoreOffset, 0, REACH);
  const direction = (packed & 31) * TURN / 32;
  const cross = channel ? Math.abs((offset - 127) * OFFSET_STEP + Math.cos(direction) * u + Math.sin(direction) * v) : 20;
  const gap = cross - width;
  const bank = Math.min(2.15, width * 1.6);
  const clearance = Math.min(gap - bank, shore - 4.5);
  const aa = 0.21 + footprint * 0.65;
  const creek = (1 - smooth(-aa, aa, gap)) * smooth(0, 0.45, width);
  const mud = 1 - smooth(-aa, aa, clearance);
  const highMarsh = smooth(8, 68, shore) * (0.56 + 0.44 * smooth(2.0, 4.0, cross));
  return { creek, mud, vegetation: 1 - mud, clearance, highMarsh, direction, shore, width };
}

function marshHash(x, y) {
  x = mod(x, 289);
  y = mod(mod((34 * x + 1) * x, 289) + y, 289);
  return mod(mod((34 * y + 1) * y, 289), 41) / 41;
}

function marshNoise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), u = smooth(0, 1, fract(x)), v = smooth(0, 1, fract(y));
  return mix(mix(marshHash(i, j), marshHash(i + 1, j), u),
    mix(marshHash(i, j + 1), marshHash(i + 1, j + 1), u), v);
}

export const TIDAL_MARSH_GLSL = /* glsl */ `
vec3 lsMarshFields(vec4 data, vec2 tileUv, float cell, float footprint) {
  float shoreByte = floor(data.r * 255.0 + 0.5);
  float packed = floor(data.b * 255.0 + 0.5), offset = floor(data.a * 255.0 + 0.5);
  bool channel = offset < 255.0;
  float width = channel ? floor(packed / 32.0) * ${WIDTH_STEP} : 0.0;
  vec2 texelOffset = (fract(tileUv) - 0.5) * cell;
  float shoreAngle = 6.28318530718 * (channel ? floor(shoreByte / 32.0) / 8.0 : (packed - 1.0) / 254.0);
  float shoreOffset = channel || packed > 0.0 ? dot(vec2(cos(shoreAngle), sin(shoreAngle)), texelOffset) : 0.0;
  float shoreCode = mod(shoreByte, 32.0);
  float shoreCentre = channel ? shoreCode + max(0.0, shoreCode - ${SHORE_FINE}.0) * ${SHORE_STEP - 1} : ${REACH}.0 * data.r;
  float shore = clamp(shoreCentre + shoreOffset, 0.0, ${REACH}.0);
  float angle = 6.28318530718 * mod(packed, 32.0) / 32.0;
  float crossCreek = channel ? abs((offset - 127.0) * ${OFFSET_STEP} +
    dot(vec2(cos(angle), sin(angle)), texelOffset)) : 20.0;
  float gap = crossCreek - width;
  float bank = min(2.15, width * 1.6);
  float aa = 0.21 + footprint * 0.65;
  float creek = (1.0 - smoothstep(-aa, aa, gap)) * smoothstep(0.0, 0.45, width);
  float mud = 1.0 - smoothstep(-aa, aa, min(gap - bank, shore - 4.5));
  float highMarsh = smoothstep(8.0, 68.0, shore) * (0.56 + 0.44 * smoothstep(2.0, 4.0, crossCreek));
  return vec3(creek, mud, highMarsh);
}
`;
