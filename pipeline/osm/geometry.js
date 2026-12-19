import { project, zoneForLonLat } from '../../shared/geo.js';
import { DEGREE_SCALE } from './nodes.js';

export function intersectsBounds(a, b) {
  return a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
}

export function extendBounds(target, bounds) {
  target[0] = Math.min(target[0], bounds[0]);
  target[1] = Math.min(target[1], bounds[1]);
  target[2] = Math.max(target[2], bounds[2]);
  target[3] = Math.max(target[3], bounds[3]);
  return target;
}

export function boundsOf(paths) {
  const bounds = [Infinity, Infinity, -Infinity, -Infinity];
  for (const path of paths) {
    for (const [x, y] of path) {
      bounds[0] = Math.min(bounds[0], x);
      bounds[1] = Math.min(bounds[1], y);
      bounds[2] = Math.max(bounds[2], x);
      bounds[3] = Math.max(bounds[3], y);
    }
  }
  return bounds;
}

export function nodeZone(nodes, index) {
  return zoneForLonLat(nodes.lons[index] / DEGREE_SCALE, nodes.lats[index] / DEGREE_SCALE);
}

export function projectNode(nodes, index, zone) {
  const [x, y] = project(zone, nodes.lons[index] / DEGREE_SCALE, nodes.lats[index] / DEGREE_SCALE);
  const cx = Math.round(x * 100);
  const cy = Math.round(y * 100);
  return Number.isSafeInteger(cx) && Number.isSafeInteger(cy) ? [cx, cy] : null;
}

export function samePoint(a, b) {
  return a[0] === b[0] && a[1] === b[1];
}

export function projectPath(nodes, indices, zone) {
  const path = [];
  for (const index of indices) {
    const point = projectNode(nodes, index, zone);
    if (!point) return null;
    if (!path.length || !samePoint(path[path.length - 1], point)) path.push(point);
  }
  return path;
}

export function toMetres(path) {
  return path.map(([x, y]) => [x === 0 ? 0 : x / 100, y === 0 ? 0 : y / 100]);
}

function orient(a, b, c) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function withinSegment(a, b, p) {
  return p[0] >= Math.min(a[0], b[0]) && p[0] <= Math.max(a[0], b[0]) &&
         p[1] >= Math.min(a[1], b[1]) && p[1] <= Math.max(a[1], b[1]);
}

export function segmentsIntersect(a, b, c, d) {
  if (Math.max(a[0], b[0]) < Math.min(c[0], d[0]) || Math.max(c[0], d[0]) < Math.min(a[0], b[0]) ||
      Math.max(a[1], b[1]) < Math.min(c[1], d[1]) || Math.max(c[1], d[1]) < Math.min(a[1], b[1])) return false;
  const o1 = orient(a, b, c), o2 = orient(a, b, d);
  const o3 = orient(c, d, a), o4 = orient(c, d, b);
  if (o1 === 0 && withinSegment(a, b, c)) return true;
  if (o2 === 0 && withinSegment(a, b, d)) return true;
  if (o3 === 0 && withinSegment(c, d, a)) return true;
  if (o4 === 0 && withinSegment(c, d, b)) return true;
  return ((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0));
}

function adjacent(i, j, count) {
  const gap = Math.abs(i - j);
  return gap === 1 || gap === count - 1;
}

function edgesOf(ring, source) {
  return ring.map((a, i) => {
    const b = ring[(i + 1) % ring.length];
    return { a, b, i, source, min: Math.min(a[0], b[0]), max: Math.max(a[0], b[0]) };
  });
}

function sweepIntersects(edges, compare) {
  edges.sort((a, b) => a.min - b.min);
  const active = [];
  for (const edge of edges) {
    let kept = 0;
    for (const other of active) {
      if (other.max < edge.min) continue;
      if (compare(edge, other) && segmentsIntersect(edge.a, edge.b, other.a, other.b)) return true;
      active[kept++] = other;
    }
    active.length = kept;
    active.push(edge);
  }
  return false;
}

function selfIntersects(ring) {
  const n = ring.length;
  if (n <= 24) {
    for (let i = 0; i < n; i++) {
      for (let j = i + 2; j < n; j++) {
        if (!adjacent(i, j, n) && segmentsIntersect(ring[i], ring[(i + 1) % n], ring[j], ring[(j + 1) % n])) return true;
      }
    }
    return false;
  }

  // Compare only edges with overlapping x bounds on long rings.
  return sweepIntersects(edgesOf(ring, 0), (a, b) => !adjacent(a.i, b.i, n));
}

export function signedDoubleArea(ring) {
  let area = 0;
  for (let i = 1; i + 1 < ring.length; i++) area += orient(ring[0], ring[i], ring[i + 1]);
  return area;
}

/** Validate a centimetre ring, remove the closing vertex and retain its anchor. */
export function normalizeRing(path, clockwise = false) {
  if (!path || path.length < 4 || !samePoint(path[0], path[path.length - 1])) return null;
  const ring = path.slice(0, -1);
  const area = signedDoubleArea(ring);
  if (!Number.isFinite(area) || area === 0) return null;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], c = ring[(i + 2) % ring.length];
    if (orient(a, b, c) === 0 && (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) < 0) return null;
  }
  if (selfIntersects(ring)) return null;
  if ((area < 0) !== clockwise) return [ring[0], ...ring.slice(1).reverse()];
  return ring;
}

export function pointPosition(point, ring, tolerance = 0) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j], b = ring[i];
    const cross = orient(a, b, point);
    if (cross === 0 && withinSegment(a, b, point)) return 0;
    if (tolerance > 0 && Math.abs(cross) <= tolerance * Math.hypot(b[0] - a[0], b[1] - a[1]) &&
        point[0] >= Math.min(a[0], b[0]) - tolerance && point[0] <= Math.max(a[0], b[0]) + tolerance &&
        point[1] >= Math.min(a[1], b[1]) - tolerance && point[1] <= Math.max(a[1], b[1]) + tolerance) return 0;
    if ((a[1] > point[1]) !== (b[1] > point[1]) && (cross > 0) === (b[1] > a[1])) inside = !inside;
  }
  return inside ? 1 : -1;
}

export function boundariesIntersect(a, b) {
  if (a.length * b.length > 1024) {
    return sweepIntersects(edgesOf(a, 0).concat(edgesOf(b, 1)), (first, second) => first.source !== second.source);
  }
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < b.length; j++) {
      if (segmentsIntersect(a[i], a[(i + 1) % a.length], b[j], b[(j + 1) % b.length])) return true;
    }
  }
  return false;
}

export function assignHoles(outers, inners) {
  const groups = outers.map(({ ring, members }) => ({
    ring, members, bounds: boundsOf([ring]), area: signedDoubleArea(ring), holes: [],
  }));
  let invalid = 0;
  for (const { ring } of inners) {
    const bounds = boundsOf([ring]);
    let owner;
    for (const group of groups) {
      const outer = group.bounds;
      if ((!owner || group.area < owner.area) && outer[0] <= bounds[0] && outer[1] <= bounds[1] &&
          outer[2] >= bounds[2] && outer[3] >= bounds[3] && pointPosition(ring[0], group.ring) === 1 &&
          !boundariesIntersect(ring, group.ring)) owner = group;
    }
    if (!owner || owner.holes.some(hole => intersectsBounds(bounds, hole.bounds) &&
        (pointPosition(ring[0], hole.ring) >= 0 || pointPosition(hole.ring[0], ring) >= 0 ||
         boundariesIntersect(ring, hole.ring)))) {
      invalid++;
      continue;
    }
    owner.holes.push({ ring, bounds });
  }
  return { groups, invalid };
}

export function representativePoint(path, polygon) {
  if (!polygon) return path[Math.floor(path.length / 2)];
  const origin = path[0];
  let sum = 0, x = 0, y = 0;
  for (let i = 1; i + 1 < path.length; i++) {
    const a = path[i], b = path[i + 1];
    const cross = orient(origin, a, b);
    sum += cross;
    x += cross * ((a[0] - origin[0]) + (b[0] - origin[0]));
    y += cross * ((a[1] - origin[1]) + (b[1] - origin[1]));
  }
  return sum ? [origin[0] + x / (3 * sum), origin[1] + y / (3 * sum)] : origin;
}
