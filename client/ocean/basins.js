import { LC, TILE_SIZE } from '../../shared/enums.js';
import { MeshBatch } from '../ground/buffers.js';
import { triangulateRings } from '../ground/polygons.js';
import { KERB } from '../ground/styles.js';
import { terrainSampler } from '../ground/terrain.js';
import { basinGroundRange, ringBounds, ringContains, signedRingArea } from './basin-classification.js';
import { BASIN_SEAM_DATUMS } from './basin-ids.js';
import { WATER_PROFILE, isBasinFeature } from './water-optics.js';

export const BASIN_FREEBOARD = 0.15;
const RIM_WIDTH = 0.22;

const clippedEdge = (x, y, e, n, size) =>
  (x === e && (x === 0 || x === size)) || (y === n && (y === 0 || y === size));

function insetRing(ring, width, size, outer) {
  const orientation = Math.sign(signedRingArea(ring)) * (outer ? 1 : -1);
  const inset = [];
  for (let b = 0; b < ring.length; b += 2) {
    const a = (b + ring.length - 2) % ring.length, c = (b + 2) % ring.length;
    const x = ring[b], y = ring[b + 1];
    const dx = x - ring[a], dy = y - ring[a + 1];
    const ex = ring[c] - x, ey = ring[c + 1] - y;
    const lenA = Math.hypot(dx, dy), lenB = Math.hypot(ex, ey);
    if (!lenA || !lenB) return;
    const ax = -dy / lenA * orientation, ay = dx / lenA * orientation;
    const bx = -ey / lenB * orientation, by = ex / lenB * orientation;
    const wa = clippedEdge(ring[a], ring[a + 1], x, y, size) ? 0 : width;
    const wb = clippedEdge(x, y, ring[c], ring[c + 1], size) ? 0 : width;
    const determinant = ax * by - ay * bx;
    let u = (ax * wa + bx * wb) * 0.5, v = (ay * wa + by * wb) * 0.5;
    if (Math.abs(determinant) > 0.001) {
      u = (wa * by - wb * ay) / determinant;
      v = (ax * wb - bx * wa) / determinant;
      const miter = Math.min(1, width * 2.5 / Math.hypot(u, v));
      u *= miter;
      v *= miter;
    }
    inset.push(x + u, y + v);
  }
  const area = signedRingArea(inset), source = signedRingArea(ring);
  if (area * source > 0 && (outer ? Math.abs(area) < Math.abs(source) : Math.abs(area) > Math.abs(source))) {
    return inset;
  }
}

function rim(writer, ring, inset, height, bottom, size, outer) {
  const orientation = Math.sign(signedRingArea(ring)) * (outer ? 1 : -1);
  const top = height + BASIN_FREEBOARD;
  const vertex = (x, y, h, nx, ny, nz) => writer.vertex(x, y, h, nx, ny, nz, 0, 0, KERB.GRANITE);
  function face(a, b, c, d) {
    if (orientation < 0) writer.quad(a, d, c, b);
    else writer.quad(a, b, c, d);
  }
  for (let b = 0, a = ring.length - 2; b < ring.length; a = b, b += 2) {
    const x = ring[a], y = ring[a + 1], e = ring[b], n = ring[b + 1];
    if (clippedEdge(x, y, e, n, size)) continue;
    const u = inset[a], v = inset[a + 1], p = inset[b], q = inset[b + 1];
    const length = Math.hypot(e - x, n - y);
    if (!length) continue;
    const nx = (n - y) / length * orientation, nz = (e - x) / length * orientation;
    face(vertex(x, y, top, 0, 1, 0), vertex(e, n, top, 0, 1, 0),
      vertex(p, q, top, 0, 1, 0), vertex(u, v, top, 0, 1, 0));
    face(vertex(x, y, bottom, nx, 0, nz), vertex(e, n, bottom, nx, 0, nz),
      vertex(e, n, top, nx, 0, nz), vertex(x, y, top, nx, 0, nz));
    face(vertex(u, v, top, -nx, 0, -nz), vertex(p, q, top, -nx, 0, -nz),
      vertex(p, q, height - 0.015, -nx, 0, -nz), vertex(u, v, height - 0.015, -nx, 0, -nz));
  }
}

export function buildBasins(tile) {
  if (tile.level !== 0 || !tile.terrain?.heights?.length) return [];
  const size = tile.size ?? TILE_SIZE[0];
  let batch, sample;
  for (const basin of tile.areas ?? []) {
    if (!isBasinFeature(basin) || !basin.rings?.[0]?.length ||
        !basin.rings.every(ring => ring.every(Number.isFinite))) continue;
    let insets, water;
    for (const width of [RIM_WIDTH, RIM_WIDTH * 0.5, RIM_WIDTH * 0.125]) {
      insets = basin.rings.map((ring, i) => insetRing(ring, width, size, i === 0));
      if (insets.some(ring => !ring)) continue;
      water = triangulateRings(insets);
      if (water.indices.length) break;
    }
    if (!water?.indices.length) {
      // An extremely narrow remnant can have no valid inset.
      insets = basin.rings;
      water = triangulateRings(insets);
      if (!water.indices.length) continue;
    }
    batch ??= new MeshBatch(tile);
    sample ??= terrainSampler(tile);
    const datum = Number.isFinite(basin.z) ? basin.z : sample(water.points[0][0], water.points[0][1]);
    const [low, high] = basinGroundRange(basin.rings, sample, size / (tile.terrain.n - 1), datum);
    const surveyed = BASIN_SEAM_DATUMS.get(basin.id) / 100;
    const height = (Number.isFinite(surveyed) ? Math.max(high, surveyed) : high) + 0.095;
    const writer = batch.get('gnd.water'), first = writer.vertexCount;
    for (const [x, y] of water.points) writer.vertex(x, y, height, 0, 1, 0, 1.5, 1, WATER_PROFILE.BASIN);
    for (let i = 0; i < water.indices.length; i += 3) writer.triangle(first + water.indices[i],
      first + water.indices[i + 1], first + water.indices[i + 2]);
    for (let i = 0; i < insets.length; i++) {
      rim(batch.get('gnd.kerb'), basin.rings[i], insets[i], height, low - 0.06, size, i === 0);
    }
  }
  return batch?.finish() ?? [];
}

/** Restore the surrounding paving or ground cover beneath the stonework. */
export function basinLandcover(tile, landcover) {
  const { n, cls } = landcover ?? {};
  if (tile.level !== 0 || !n || !cls) return landcover;
  const step = (tile.size ?? TILE_SIZE[0]) / n;
  let result = cls;
  for (const basin of tile.areas ?? []) {
    if (!isBasinFeature(basin) || !basin.rings?.[0]) continue;
    const [ring, ...holes] = basin.rings;
    const [west, south, east, north] = ringBounds(ring);
    for (let y = Math.max(0, Math.floor(south / step)); y <= Math.min(n - 1, Math.floor(north / step)); y++) {
      for (let x = Math.max(0, Math.floor(west / step)); x <= Math.min(n - 1, Math.floor(east / step)); x++) {
        const index = y * n + x;
        if (cls[index] !== LC.WATER && cls[index] !== LC.DEFAULT) continue;
        const cx = (x + 0.5) * step, cy = (y + 0.5) * step;
        const inside = ringContains(ring, cx, cy) && !holes.some(hole => ringContains(hole, cx, cy));
        if (!inside && ![ring, ...holes].some(edge => nearBoundary(edge, cx, cy, step * Math.SQRT1_2))) continue;
        const cover = basinGroundCover(cls, n, x, y);
        if (cover !== cls[index]) {
          if (result === cls) result = new Uint8Array(cls);
          result[index] = cover;
        }
      }
    }
  }
  return result === cls ? landcover : { n, cls: result };
}

function basinGroundCover(cls, n, x, y) {
  const counts = new Map();
  let cover = LC.DEFAULT, weight = 0;
  for (let j = Math.max(0, y - 2); j <= Math.min(n - 1, y + 2); j++) {
    for (let i = Math.max(0, x - 2); i <= Math.min(n - 1, x + 2); i++) {
      const candidate = cls[j * n + i];
      if (candidate === LC.DEFAULT || candidate === LC.WATER || candidate === LC.SEA) continue;
      const vote = (counts.get(candidate) ?? 0) + 1 / ((x - i) ** 2 + (y - j) ** 2);
      counts.set(candidate, vote);
      if (vote > weight) {
        cover = candidate;
        weight = vote;
      }
    }
  }
  return cover;
}

function nearBoundary(ring, x, y, radius) {
  for (let b = 0, a = ring.length - 2; b < ring.length; a = b, b += 2) {
    const dx = ring[b] - ring[a], dy = ring[b + 1] - ring[a + 1], squared = dx * dx + dy * dy;
    const u = x - ring[a], v = y - ring[a + 1];
    const t = squared ? Math.min(1, Math.max(0, (u * dx + v * dy) / squared)) : 0;
    if ((u - dx * t) ** 2 + (v - dy * t) ** 2 <= radius * radius) return true;
  }
  return false;
}
