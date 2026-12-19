const EPS = 1e-8;

function cross(a, b, c) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function same(a, b) {
  return a[0] === b[0] && a[1] === b[1];
}

function between(a, b, p) {
  return p[0] >= Math.min(a[0], b[0]) - EPS && p[0] <= Math.max(a[0], b[0]) + EPS
    && p[1] >= Math.min(a[1], b[1]) - EPS && p[1] <= Math.max(a[1], b[1]) + EPS;
}

function cleanRing(flat, ccw) {
  const ring = [];
  for (let i = 0; i + 1 < (flat?.length ?? 0); i += 2) {
    const point = [flat[i], flat[i + 1]];
    if (!point.every(Number.isFinite)) return [];
    if (!ring.length || !same(ring.at(-1), point)) ring.push(point);
  }
  if (ring.length > 1 && same(ring[0], ring.at(-1))) ring.pop();
  for (let i = 0; ring.length >= 3 && i < ring.length; i++) {
    const a = ring.at(i - 1);
    const b = ring[i];
    const c = ring[(i + 1) % ring.length];
    if (Math.abs(cross(a, b, c)) <= EPS && between(a, c, b)) {
      ring.splice(i, 1);
      i = Math.max(-1, i - 2);
    }
  }
  let twiceArea = 0;
  for (let i = 1; i + 1 < ring.length; i++) twiceArea += cross(ring[0], ring[i], ring[i + 1]);
  if (Math.abs(twiceArea) <= EPS) return [];
  return (twiceArea > 0) === ccw ? ring : ring.reverse();
}

function inside(x, y, ring) {
  let contained = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) contained = !contained;
  }
  return contained;
}

function indexRing(ring) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of ring) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  // Use a bounded number of rows for long rings. Preserve the same ray test
  // within the row, including its half-open convention at vertices.
  const rows = new Array(32);
  const rowOf = y => Math.min(rows.length - 1, Math.floor((y - minY) / (maxY - minY) * rows.length));
  if (ring.length > 32) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const ay = ring[i][1], by = ring[j][1];
      if (ay === by) continue;
      for (let row = rowOf(Math.min(ay, by)); row <= rowOf(Math.max(ay, by)); row++) {
        (rows[row] ??= []).push(i);
      }
    }
  }
  return { ring, minX, minY, maxX, maxY, contains(x, y) {
    if (x < minX || x > maxX || y < minY || y >= maxY) return false;
    if (ring.length <= 32) return inside(x, y, ring);
    let contained = false;
    for (const i of rows[rowOf(y)] ?? []) {
      const a = ring[i], b = ring[i === 0 ? ring.length - 1 : i - 1];
      if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) contained = !contained;
    }
    return contained;
  } };
}

function blocked(a, b, ring) {
  const minX = Math.min(a[0], b[0]) - EPS, maxX = Math.max(a[0], b[0]) + EPS;
  const minY = Math.min(a[1], b[1]) - EPS, maxY = Math.max(a[1], b[1]) + EPS;
  let c = ring.at(-1), ac = cross(a, b, c);
  for (let i = 0; i < ring.length; i++) {
    const d = ring[i];
    const ad = cross(a, b, d);
    if (Math.abs(ad) <= EPS && !same(a, d) && !same(b, d) && between(a, b, d)) return true;
    if (ac * ad < 0 &&
        (c[0] >= minX || d[0] >= minX) && (c[0] <= maxX || d[0] <= maxX) &&
        (c[1] >= minY || d[1] >= minY) && (c[1] <= maxY || d[1] <= maxY) &&
        cross(c, d, a) * cross(c, d, b) < 0 &&
        !same(a, c) && !same(a, d) && !same(b, c) && !same(b, d)) return true;
    c = d;
    ac = ad;
  }
  return false;
}

function bridgeIndices(polygon, hole, visible) {
  let best = Infinity;
  let polygonIndex = -1;
  let holeIndex = -1;
  for (let j = 0; j < hole.length; j++) {
    const a = hole[j];
    for (let i = 0; i < polygon.length; i++) {
      const b = polygon[i];
      const dx = a[0] - b[0];
      const dy = a[1] - b[1];
      const distance = dx * dx + dy * dy;
      if (distance >= best) continue;
      if (visible && distance > 0 && !visible(a, b)) continue;
      best = distance;
      polygonIndex = i;
      holeIndex = j;
    }
  }
  return { polygonIndex, holeIndex, distance: best };
}

function bridge(polygon, outer, holes, hole) {
  function visible(a, b) {
    const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2;
    if (!outer.contains(x, y)) return false;
    const minX = Math.min(a[0], b[0]), maxX = Math.max(a[0], b[0]);
    const minY = Math.min(a[1], b[1]), maxY = Math.max(a[1], b[1]);
    for (const other of holes) {
      if (minX > other.maxX + EPS || maxX < other.minX - EPS ||
          minY > other.maxY + EPS || maxY < other.minY - EPS) continue;
      if (other.contains(x, y) || blocked(a, b, other.ring)) return false;
    }
    return !blocked(a, b, polygon);
  }
  // Try the closest pair first. If it is visible, the full search would
  // select the same pair, including its traversal-order tie break.
  let { polygonIndex, holeIndex, distance } = bridgeIndices(polygon, hole);
  if (polygonIndex < 0) return null;
  if (distance > 0 && !visible(hole[holeIndex], polygon[polygonIndex])) {
    ({ polygonIndex, holeIndex, distance } = bridgeIndices(polygon, hole, visible));
  }
  if (polygonIndex < 0) return null;
  const walk = hole.slice(holeIndex).concat(hole.slice(0, holeIndex));
  // Clipping may leave a hole vertex exactly on the outer boundary.
  if (distance === 0) return polygon.slice(0, polygonIndex).concat(walk, polygon.slice(polygonIndex));
  return polygon.slice(0, polygonIndex + 1).concat(walk, [walk[0]], polygon.slice(polygonIndex));
}

function earClip(outer, holes) {
  const empty = { points: [], indices: [] };
  let points = outer;
  if (holes.length) {
    const indexedOuter = indexRing(outer), indexedHoles = holes.map(indexRing);
    for (const hole of holes) {
      points = bridge(points, indexedOuter, indexedHoles, hole);
      if (!points) return empty;
    }
  }
  const n = points.length;
  const previous = new Int32Array(n);
  const next = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    previous[i] = (i + n - 1) % n;
    next[i] = (i + 1) % n;
  }
  const indices = [];
  let remaining = n;
  let current = 0;
  let rejected = 0;
  while (remaining > 2 && rejected < remaining) {
    const p = previous[current];
    const q = next[current];
    const a = points[p];
    const b = points[current];
    const c = points[q];
    const turn = cross(a, b, c);
    let ear = turn > EPS;
    if (ear) {
      const minX = Math.min(a[0], b[0], c[0]), maxX = Math.max(a[0], b[0], c[0]);
      const minY = Math.min(a[1], b[1], c[1]), maxY = Math.max(a[1], b[1], c[1]);
      for (let i = next[q]; i !== p; i = next[i]) {
        const d = points[i];
        if (d[0] < minX || d[0] > maxX || d[1] < minY || d[1] > maxY) continue;
        if (!same(a, d) && !same(b, d) && !same(c, d)
          && cross(a, b, d) >= -EPS && cross(b, c, d) >= -EPS && cross(c, a, d) >= -EPS) {
          ear = false;
          break;
        }
      }
    }
    if (ear || (Math.abs(turn) <= EPS && between(a, c, b))) {
      if (ear) indices.push(p, current, q);
      next[p] = q;
      previous[q] = p;
      remaining--;
      rejected = 0;
    } else {
      rejected++;
    }
    current = q;
  }
  return remaining === 2 ? { points, indices } : empty;
}

function sharesBoundary(outer, hole) {
  for (let i = 0; i < outer.length; i++) {
    const a = outer.at(i - 1);
    const b = outer[i];
    const axis = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]) ? 0 : 1;
    const min = Math.min(a[axis], b[axis]), max = Math.max(a[axis], b[axis]);
    for (let j = 0; j < hole.length; j++) {
      const c = hole[j === 0 ? hole.length - 1 : j - 1];
      const d = hole[j];
      if (c[axis] <= min && d[axis] <= min || c[axis] >= max && d[axis] >= max) continue;
      if (Math.abs(cross(a, b, c)) > EPS || Math.abs(cross(a, b, d)) > EPS) continue;
      const lo = Math.max(min, Math.min(c[axis], d[axis]));
      const hi = Math.min(max, Math.max(c[axis], d[axis]));
      if (hi - lo > EPS) return true;
    }
  }
  return false;
}

function openBoundary(outer, clippedHoles) {
  const rings = [outer, ...clippedHoles];
  const vertices = new Map();
  for (const point of rings.flat()) {
    const key = point.join(',');
    if (!vertices.has(key)) vertices.set(key, { point, outgoing: new Set() });
  }
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring.at(i - 1);
      const b = ring[i];
      const axis = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]) ? 0 : 1;
      const order = Math.sign(b[axis] - a[axis]);
      const edge = [...vertices.values()].filter(({ point }) => between(a, b, point) && Math.abs(cross(a, b, point)) <= EPS);
      edge.sort((u, v) => order * (u.point[axis] - v.point[axis]));
      for (let j = 1; j < edge.length; j++) {
        const from = edge[j - 1];
        const to = edge[j];
        if (!to.outgoing.delete(from)) from.outgoing.add(to);
      }
    }
  }
  const boundaries = [];
  for (const start of vertices.values()) {
    while (start.outgoing.size) {
      const ring = [];
      let vertex = start;
      do {
        ring.push(vertex.point);
        const next = vertex.outgoing.values().next().value;
        if (!next) return [];
        vertex.outgoing.delete(next);
        vertex = next;
      } while (vertex !== start);
      if (ring.length >= 3) boundaries.push(ring);
    }
  }
  return boundaries;
}

/** Ear clipping with disjoint holes and holes opened by clipping against the tile. */
export function triangulateRings(rings) {
  const outer = cleanRing(rings?.[0], true);
  if (outer.length < 3) return { points: [], indices: [] };
  const holes = rings.slice(1).map(ring => cleanRing(ring, false)).filter(ring => ring.length >= 3);
  if (!holes.length) return earClip(outer, holes);
  const clipped = [];
  const interior = [];
  for (const hole of holes) (sharesBoundary(outer, hole) ? clipped : interior).push(hole);
  if (!clipped.length) return earClip(outer, interior);
  const points = [];
  const indices = [];
  for (const boundary of openBoundary(outer, clipped)) {
    const component = earClip(boundary, interior.filter(hole => inside(hole[0][0], hole[0][1], boundary)));
    const offset = points.length;
    for (const point of component.points) points.push(point);
    for (const index of component.indices) indices.push(index + offset);
  }
  return { points, indices };
}

/** Recover tagged pavement whose clipped hole boundaries touch or cross. */
export function triangulateClippedPavement(rings) {
  const normal = triangulateRings(rings);
  if (normal.indices.length) return normal;
  const edges = [], stops = new Set();
  for (const [index, ring] of rings.entries()) {
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const x = ring[j], y = ring[j + 1], bx = ring[i], by = ring[i + 1];
      if (!Number.isFinite(x + y + bx + by) || y === by) continue;
      const slope = (bx - x) / (by - y);
      stops.add(y);
      stops.add(by);
      edges.push({ index, y0: Math.min(y, by), y1: Math.max(y, by), slope, intercept: x - slope * y });
    }
  }
  for (let i = 0; i < edges.length; i++) {
    const a = edges[i];
    for (let j = 0; j < i; j++) {
      const b = edges[j], divisor = a.slope - b.slope;
      if (Math.abs(divisor) <= EPS) continue;
      const y = (b.intercept - a.intercept) / divisor;
      if (y > Math.max(a.y0, b.y0) + EPS && y < Math.min(a.y1, b.y1) - EPS) stops.add(y);
    }
  }
  const ordered = [...stops].sort((a, b) => a - b);
  const at = (edge, y) => edge.intercept + y * edge.slope;
  const points = [], indices = [];
  for (let i = 1; i < ordered.length; i++) {
    const y = ordered[i - 1], n = ordered[i], middle = (y + n) / 2;
    if (n - y <= EPS) continue;
    const row = edges.filter(e => middle > e.y0 && middle < e.y1)
      .sort((a, b) => at(a, middle) - at(b, middle));
    const open = new Set();
    for (let j = 1; j < row.length; j++) {
      const a = row[j - 1], b = row[j];
      if (!open.delete(a.index)) open.add(a.index);
      if (!open.has(0) || open.size !== 1 || at(b, middle) - at(a, middle) <= EPS) continue;
      const k = points.length;
      points.push([at(a, y), y], [at(b, y), y], [at(b, n), n], [at(a, n), n]);
      if (points[k + 1][0] - points[k][0] > EPS) indices.push(k, k + 1, k + 2);
      if (points[k + 2][0] - points[k + 3][0] > EPS) indices.push(k, k + 2, k + 3);
    }
  }
  return { points, indices };
}
