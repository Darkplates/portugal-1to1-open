export { TERRACE_RISE } from './field-constants.js';
import { TERRACE_RISE } from './field-constants.js';
import { terrainSampler, terrainGrid } from '../ground/terrain.js';
import { hash32 } from '../../shared/hash.js';

const EPS = 0.015;

export function tileEdge(x, y, u, v, size) {
  return [0, size].some(edge =>
    (Math.abs(x - edge) < EPS && Math.abs(u - edge) < EPS) ||
    (Math.abs(y - edge) < EPS && Math.abs(v - edge) < EPS));
}

export function describeField(rings, size, id, fallbackAngle) {
  const outer = rings?.[0];
  if (!outer || outer.length < 6 || outer.length % 2) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let longest = 0, angle = fallbackAngle, doubleArea = 0;
  for (let i = 0, j = outer.length - 2; i < outer.length; j = i, i += 2) {
    const x = outer[i], y = outer[i + 1], u = outer[j], v = outer[j + 1];
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
    doubleArea += u * y - x * v;
    const lengthSq = (x - u) ** 2 + (y - v) ** 2;
    const candidate = (Math.atan2(y - v, x - u) + Math.PI) % Math.PI;
    if (!tileEdge(x, y, u, v, size) && (lengthSq > longest || (lengthSq === longest && candidate < angle))) {
      longest = lengthSq;
      angle = candidate;
    }
  }
  if (Math.abs(doubleArea) < 1 || maxX <= 0 || maxY <= 0 || minX >= size || minY >= size) return null;
  // Quantize once so the geometry and texture use identical bearings and row phases.
  const angleByte = Math.round(angle * 255 / Math.PI) % 255;
  return {
    rings: rings.filter(ring => ring?.length >= 6 && ring.length % 2 === 0 && ring.every(Number.isFinite)),
    minX: Math.max(0, minX), minY: Math.max(0, minY), maxX: Math.min(size, maxX), maxY: Math.min(size, maxY),
    angleByte, phaseByte: hash32(id, 391) % 255,
  };
}

export function contains(rings, x, y) {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const a = ring[i + 1], b = ring[j + 1];
      if ((a > y) !== (b > y) && x < ring[i] + (ring[j] - ring[i]) * (y - a) / (b - a)) inside = !inside;
    }
  }
  return inside;
}

// Intersect the actual ground triangles. This resolves saddle cells the same way as W06.
export function visitContours(tile, eligible, visit, rise = TERRACE_RISE, options) {
  const { n, heights } = terrainGrid(tile);
  const step = tile.size / (n - 1);
  const triangles = [[0, 1, 2], [1, 3, 2]];
  const sample = options?.orient === false ? null : terrainSampler(tile);
  const minRise = step * (options?.minGrade ?? 0.15);
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const x = step * i, y = step * j;
      if (!eligible(x + step / 2, y + step / 2)) continue;
      const corner = j * n + i;
      const z = [heights[corner], heights[corner + 1], heights[corner + n], heights[corner + n + 1]];
      if (options?.northGrade) {
        const bias = (tile.originY + y - options.northAnchor) * options.northGrade;
        z[0] += bias;
        z[1] += bias;
        z[2] += bias + step * options.northGrade;
        z[3] += bias + step * options.northGrade;
      }
      if (!z.every(Number.isFinite) || Math.max(...z) - Math.min(...z) < minRise) continue;
      const xs = [x, x + step, x, x + step], ys = [y, y, y + step, y + step];
      for (const triangle of triangles) {
        const values = triangle.map(k => z[k]);
        const min = Math.min(...values), max = Math.max(...values);
        const first = Math.ceil(min / rise) * rise;
        // A cap handles DEM spikes while bounding work independently of elevation range.
        for (let h = first, count = 0; h < max && count < 4; h += rise, count++) {
          const crossing = [];
          for (let k = 0; k < 3; k++) {
            const first = triangle[k], next = triangle[(k + 1) % 3];
            const a = Math.min(first, next), b = Math.max(first, next);
            if ((z[a] > h) === (z[b] > h)) continue;
            const t = (h - z[a]) / (z[b] - z[a]);
            crossing.push([xs[a] + (xs[b] - xs[a]) * t, ys[a] + (ys[b] - ys[a]) * t]);
          }
          if (crossing.length !== 2) continue;
          let [[ax, ay], [bx, by]] = crossing;
          const dx = bx - ax, dy = by - ay, length = Math.hypot(dx, dy);
          const mx = (ax + bx) / 2, my = (ay + by) / 2;
          if (length < 0.05 || !eligible(mx, my)) continue;
          if (!sample) {
            visit(ax, ay, bx, by, h);
            continue;
          }
          const delta = Math.min(1, step / 4) / length;
          const right = sample(mx + dy * delta, my - dx * delta);
          const left = sample(mx - dy * delta, my + dx * delta);
          if (right < left) [ax, ay, bx, by] = [bx, by, ax, ay];
          // Close geometry ends where it meets the uphill ground.
          const grade = Math.max(0.15, Math.abs(right - left) / (2 * delta * length));
          visit(ax, ay, bx, by, h, grade);
        }
      }
    }
  }
}
