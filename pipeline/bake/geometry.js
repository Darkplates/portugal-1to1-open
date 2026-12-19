const EPS = 1e-8;

export function bounds(points) {
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const [x, y] of points) {
    box.minX = Math.min(box.minX, x);
    box.minY = Math.min(box.minY, y);
    box.maxX = Math.max(box.maxX, x);
    box.maxY = Math.max(box.maxY, y);
  }
  return box;
}

export function overlaps(a, b) {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
}

export function contains(box, x, y) {
  return x >= box.minX && x < box.maxX && y >= box.minY && y < box.maxY;
}

export function cleanPoints(points, closed = false) {
  if (!Array.isArray(points)) return [];
  const result = [];
  for (const p of points) {
    if (!Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) return [];
    const previous = result.at(-1);
    if (!previous || p[0] !== previous[0] || p[1] !== previous[1]) result.push(p);
  }
  if (closed && result.length > 1 && result[0][0] === result.at(-1)[0] &&
      result[0][1] === result.at(-1)[1]) result.pop();
  return result;
}

function ringMetrics(ring) {
  if (ring.length === 0) return { area: 0, perimeter: 0, centroid: [0, 0] };
  const [ox, oy] = ring[0];
  let twiceArea = 0, cx = 0, cy = 0, perimeter = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const ax = ring[j][0] - ox, ay = ring[j][1] - oy;
    const bx = ring[i][0] - ox, by = ring[i][1] - oy;
    const cross = ax * by - bx * ay;
    twiceArea += cross;
    cx += (ax + bx) * cross;
    cy += (ay + by) * cross;
    perimeter += Math.hypot(bx - ax, by - ay);
  }
  const centroid = Math.abs(twiceArea) > EPS ?
    [ox + cx / (3 * twiceArea), oy + cy / (3 * twiceArea)] : [ox, oy];
  return { area: twiceArea / 2, perimeter, centroid };
}

export function normalizeRings(raw) {
  if (!Array.isArray(raw)) return [];
  const rings = [];
  for (let i = 0; i < raw.length; i++) {
    const ring = cleanPoints(raw[i], true);
    const { area } = ringMetrics(ring);
    if (ring.length < 3 || Math.abs(area) <= EPS) {
      if (i === 0) return [];
      continue;
    }
    if ((area > 0) !== (i === 0)) ring.reverse();
    rings.push(ring);
  }
  return rings;
}

// W01 flattens multipolygon relations into alternating CCW shells and CW holes.
// The tile contract needs one shell per output feature, with its own holes.
export function splitPolygonRings(raw) {
  if (!Array.isArray(raw)) return [];
  const first = cleanPoints(raw[0], true);
  if (ringMetrics(first).area <= EPS) {
    const rings = normalizeRings(raw);
    return rings.length ? [rings] : [];
  }
  const shells = [], holes = [];
  for (const points of raw) {
    const ring = cleanPoints(points, true);
    const { area } = ringMetrics(ring);
    if (area > EPS) shells.push({ rings: [ring], area });
    else if (area < -EPS) holes.push(ring);
  }
  for (const hole of holes) {
    let enclosing;
    for (const shell of shells) {
      if ((!enclosing || shell.area < enclosing.area) && pointInPolygon(shell.rings.slice(0, 1), ...hole[0])) {
        enclosing = shell;
      }
    }
    if (enclosing) enclosing.rings.push(hole);
  }
  return shells.map(shell => shell.rings);
}

export function polygonMetrics(rings) {
  const outer = ringMetrics(rings[0]);
  const [ox, oy] = outer.centroid;
  let area = outer.area, x = 0, y = 0;
  for (const ring of rings.slice(1)) {
    const hole = ringMetrics(ring);
    area += hole.area;
    x += (hole.centroid[0] - ox) * hole.area;
    y += (hole.centroid[1] - oy) * hole.area;
  }
  return { area, perimeter: outer.perimeter, centroid: area > EPS ? [ox + x / area, oy + y / area] : outer.centroid };
}

export function pointInPolygon(rings, x, y) {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, ay] = ring[j], [bx, by] = ring[i];
      if ((ay > y) !== (by > y) && x < ax + ((y - ay) * (bx - ax)) / (by - ay)) inside = !inside;
    }
  }
  return inside;
}

// Liang–Barsky parameters. Preserve exact endpoints when no clipping is needed.
export function clipSegment(a, b, box) {
  const [ax, ay] = a, dx = b[0] - ax, dy = b[1] - ay;
  if (dx === 0 && dy === 0) return null;
  let enter = 0, leave = 1;
  for (const [p, q] of [[-dx, ax - box.minX], [dx, box.maxX - ax],
    [-dy, ay - box.minY], [dy, box.maxY - ay]]) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const t = q / p;
    if (p < 0) enter = Math.max(enter, t);
    else leave = Math.min(leave, t);
    if (enter >= leave) return null;
  }
  return [enter, leave];
}

const interpolate = (a, b, t) => t === 0 ? a : t === 1 ? b : a + (b - a) * t;

// Use arc length on the original line so elevations and tree spacing do not reset at seams.
export function lineDistances(pts) {
  const distances = new Float64Array(pts.length);
  for (let i = 1; i < pts.length; i++) {
    distances[i] = distances[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  }
  return distances;
}

export function clipLine(pts, box, distances = lineDistances(pts)) {
  const pieces = [];
  let last = null;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const range = clipSegment(a, b, box);
    if (!range || (a[0] === box.maxX && b[0] === box.maxX) ||
        (a[1] === box.maxY && b[1] === box.maxY)) {
      last = null;
      continue;
    }
    const [t0, t1] = range;
    const makePoint = t => [
      Math.max(box.minX, Math.min(box.maxX, interpolate(a[0], b[0], t))),
      Math.max(box.minY, Math.min(box.maxY, interpolate(a[1], b[1], t))),
      interpolate(distances[i - 1], distances[i], t),
    ];
    if (!last || t0 > 0) {
      last = [makePoint(t0)];
      pieces.push(last);
    }
    last.push(makePoint(t1));
    if (t1 < 1) last = null;
  }
  return pieces;
}

// Sutherland–Hodgman clips each ring against the four inclusive half-planes.
export function clipPolygon(rings, box) {
  const clipped = rings.map(ring => {
    let points = ring;
    for (const [axis, edge, sign] of [[0, box.minX, 1], [0, box.maxX, -1],
      [1, box.minY, 1], [1, box.maxY, -1]]) {
      if (points.length === 0) break;
      const input = points;
      points = [];
      let a = input.at(-1);
      for (const b of input) {
        const aInside = sign * (a[axis] - edge) >= 0;
        const bInside = sign * (b[axis] - edge) >= 0;
        if (aInside !== bInside) {
          const other = 1 - axis, t = (edge - a[axis]) / (b[axis] - a[axis]);
          const intersection = [0, 0];
          intersection[axis] = edge;
          intersection[other] = interpolate(a[other], b[other], t);
          points.push(intersection);
        }
        if (bInside) points.push(b);
        a = b;
      }
    }
    return points;
  });
  const result = normalizeRings(clipped);
  return result.length && polygonMetrics(result).area > EPS ? result : [];
}

// Sutherland–Hodgman can join disconnected fragments by tracing a clip edge
// in both directions. Split boundary edges at all contacts, cancel those
// retraced edges, then reconstruct one shell with holes per component.
export function clipAreaFragments(rings, box) {
  const clipped = clipPolygon(rings, box).map(ring => cleanPoints(ring.map(([x, y]) =>
    [Math.round(x * 100) / 100, Math.round(y * 100) / 100]), true));
  if (!clipped.length) return [];
  const sides = [
    { axis: 0, edge: box.minX }, { axis: 0, edge: box.maxX },
    { axis: 1, edge: box.minY }, { axis: 1, edge: box.maxY },
  ];
  for (const side of sides) {
    const { axis, edge } = side;
    side.cuts = [...new Set(clipped.flatMap(ring => ring.filter(p => p[axis] === edge)
      .map(p => p[1 - axis])))].sort((a, b) => a - b);
  }
  const nodes = new Map(), remaining = new Set();
  function node(point) {
    const key = point.join(',');
    let result = nodes.get(key);
    if (!result) {
      result = { point, next: new Map() };
      nodes.set(key, result);
    }
    return result;
  }
  function edge(a, b) {
    const from = node(a), to = node(b);
    if (from === to) return;
    const reverse = to.next.get(from);
    if (reverse) {
      to.next.delete(from);
      remaining.delete(reverse);
    } else if (!from.next.has(to)) {
      const step = { from, to };
      from.next.set(to, step);
      remaining.add(step);
    }
  }
  for (const ring of clipped) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      let a = ring[j];
      const b = ring[i];
      const side = sides.find(({ axis, edge }) => a[axis] === edge && b[axis] === edge);
      if (side) {
        const { axis, cuts } = side, other = 1 - axis;
        const start = a[other], end = b[other];
        const between = cuts.filter(cut => cut > Math.min(start, end) && cut < Math.max(start, end));
        if (start > end) between.reverse();
        for (const cut of between) {
          const point = [...a];
          point[other] = cut;
          edge(a, point);
          a = point;
        }
      }
      edge(a, b);
    }
  }
  const shells = [], holes = [];
  while (remaining.size) {
    let step = remaining.values().next().value;
    const path = [step.from], at = new Map([[step.from, 0]]);
    while (step) {
      remaining.delete(step);
      step.from.next.delete(step.to);
      const end = step.to, previous = at.get(end);
      if (previous !== undefined) {
        const loop = path.slice(previous).map(node => node.point);
        const area = ringMetrics(loop).area;
        if (area > EPS) shells.push(loop);
        else if (area < -EPS) holes.push(loop);
        while (path.length > previous + 1) at.delete(path.pop());
      } else {
        at.set(end, path.length);
        path.push(end);
      }
      step = end.next.values().next().value;
    }
  }
  return shells.length ? splitPolygonRings([...shells, ...holes]) : [];
}

function distanceSq(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length)) : 0;
  return (p[0] - a[0] - dx * t) ** 2 + (p[1] - a[1] - dy * t) ** 2;
}

export function simplifyRing(ring, tolerance = 1) {
  const points = [...ring, ring[0]];
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [start, end] = stack.pop();
    let furthest = -1, max = tolerance ** 2;
    for (let i = start + 1; i < end; i++) {
      const distance = distanceSq(points[i], points[start], points[end]);
      if (distance > max) {
        furthest = i;
        max = distance;
      }
    }
    if (furthest >= 0) {
      keep[furthest] = 1;
      stack.push([start, furthest], [furthest, end]);
    }
  }
  const simplified = normalizeRings([ring.filter((_, i) => keep[i])]);
  return simplified[0] ?? ring;
}

export function localPoints(points, x, y) {
  const local = new Float32Array(points.length * 2);
  for (let i = 0; i < points.length; i++) {
    local[2 * i] = points[i][0] - x;
    local[2 * i + 1] = points[i][1] - y;
  }
  return local;
}

// An index with a separate list for features too large to replicate in many buckets.
export class SpatialIndex {
  #step;
  #bins = new Map();
  #large = [];
  #items;

  constructor(items, step = 128) {
    this.#items = items;
    this.#step = step;
    for (const item of items) {
      const [x0, y0, x1, y1] = this.#range(item.box);
      if ((x1 - x0 + 1) * (y1 - y0 + 1) > 64) {
        this.#large.push(item);
        continue;
      }
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const key = `${x},${y}`;
          const bin = this.#bins.get(key);
          if (bin) bin.push(item);
          else this.#bins.set(key, [item]);
        }
      }
    }
  }

  #range({ minX, minY, maxX, maxY }) {
    return [minX, minY, maxX, maxY].map(value => Math.floor(value / this.#step));
  }

  search(box) {
    const [x0, y0, x1, y1] = this.#range(box);
    const result = [];
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > this.#bins.size) {
      return this.#items.filter(item => overlaps(box, item.box));
    }
    const seen = new Set();
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        for (const item of this.#bins.get(`${x},${y}`) ?? []) {
          if (!seen.has(item) && overlaps(box, item.box)) {
            seen.add(item);
            result.push(item);
          }
        }
      }
    }
    for (const item of this.#large) if (overlaps(box, item.box)) result.push(item);
    return result;
  }
}
