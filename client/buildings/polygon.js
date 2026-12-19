export const EPS = 1e-8;

export function turn(a, b, c) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function same(a, b) {
  return Math.abs(a[0] - b[0]) <= EPS && Math.abs(a[1] - b[1]) <= EPS;
}

export function signedArea(points) {
  let twiceArea = 0;
  for (let i = 2; i < points.length; i++) twiceArea += turn(points[0], points[i - 1], points[i]);
  return twiceArea * .5;
}

export function cleanRing(ring, clockwise = false) {
  if (!ring?.length) return null;
  const flat = typeof ring[0] === 'number';
  if (flat && ring.length % 2 !== 0) return null;
  const points = [];
  for (let i = 0; i < ring.length; i += flat ? 2 : 1) {
    const x = flat ? ring[i] : ring[i]?.[0];
    const y = flat ? ring[i + 1] : ring[i]?.[1];
    if (!Number.isFinite(x) || !Number.isFinite(y) ||
        !Number.isFinite(Math.fround(x)) || !Number.isFinite(Math.fround(y))) return null;
    const point = [x, y];
    if (!points.length || !same(points.at(-1), point)) points.push(point);
  }
  if (points.length > 1 && same(points[0], points.at(-1))) points.pop();
  for (let i = 0; points.length > 2 && i < points.length;) {
    const a = points[(i + points.length - 1) % points.length];
    const b = points[i];
    const c = points[(i + 1) % points.length];
    if (same(a, b) || (Math.abs(turn(a, b, c)) <= EPS &&
        (b[0] - a[0]) * (b[0] - c[0]) + (b[1] - a[1]) * (b[1] - c[1]) <= EPS)) {
      points.splice(i, 1);
      i = Math.max(0, i - 1);
    } else i++;
  }
  if (points.length < 3) return null;
  const area = signedArea(points);
  if (!Number.isFinite(area) || Math.abs(area) <= EPS) return null;
  if ((area < 0) !== clockwise) points.reverse();
  return points;
}

export function isConvex(points) {
  return points.every((point, i) => turn(points[(i + points.length - 1) % points.length], point,
    points[(i + 1) % points.length]) > EPS);
}

function onSegment(a, b, c) {
  return Math.abs(turn(a, b, c)) <= EPS &&
    c[0] >= Math.min(a[0], b[0]) - EPS && c[0] <= Math.max(a[0], b[0]) + EPS &&
    c[1] >= Math.min(a[1], b[1]) - EPS && c[1] <= Math.max(a[1], b[1]) + EPS;
}

function intersects(a, b, c, d) {
  if (Math.max(a[0], b[0]) + EPS < Math.min(c[0], d[0]) ||
      Math.max(c[0], d[0]) + EPS < Math.min(a[0], b[0]) ||
      Math.max(a[1], b[1]) + EPS < Math.min(c[1], d[1]) ||
      Math.max(c[1], d[1]) + EPS < Math.min(a[1], b[1])) return false;
  const abC = turn(a, b, c), abD = turn(a, b, d);
  const cdA = turn(c, d, a), cdB = turn(c, d, b);
  if (((abC > EPS && abD < -EPS) || (abC < -EPS && abD > EPS)) &&
      ((cdA > EPS && cdB < -EPS) || (cdA < -EPS && cdB > EPS))) return true;
  return onSegment(a, b, c) || onSegment(a, b, d) || onSegment(c, d, a) || onSegment(c, d, b);
}

function contains(points, x, y) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[j], b = points[i];
    if ((a[1] > y) !== (b[1] > y) && x < a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1])) inside = !inside;
  }
  return inside;
}

export { contains as containsPoint, intersects as intersectsSegments };

function simple(points) {
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 2; j < points.length; j++) {
      if (i === 0 && j === points.length - 1) continue;
      if (intersects(points[i], points[i + 1], points[j], points[(j + 1) % points.length])) return false;
    }
  }
  return true;
}

function crosses(first, second) {
  for (let i = 0; i < first.length; i++) {
    for (let j = 0; j < second.length; j++) {
      if (intersects(first[i], first[(i + 1) % first.length], second[j], second[(j + 1) % second.length])) return true;
    }
  }
  return false;
}

// A trim strip needs two valid, strictly nested contours. Its faces are
// emitted edge by edge, so validating it does not require bridging the rings.
export function validInsetRing(outer, inner) {
  return simple(inner) && contains(outer, ...inner[0]) &&
    signedArea(outer) - Math.abs(signedArea(inner)) > EPS && !crosses(outer, inner);
}

function validBridge(h, p, outer, holes, path) {
  if (same(h, p)) return false;
  const x = (h[0] + p[0]) * .5, y = (h[1] + p[1]) * .5;
  if (!contains(outer, x, y) || holes.some(hole => contains(hole, x, y))) return false;
  for (const ring of [path, ...holes]) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      if ((same(a, p) || same(a, h) || same(b, p) || same(b, h)) &&
          !onSegment(h, p, same(a, p) || same(a, h) ? b : a)) continue;
      if (intersects(h, p, a, b)) return false;
    }
  }
  return true;
}

// Splice each clockwise hole into a counter-clockwise walk using two coincident
// bridge edges. Ear clipping ignores duplicate bridge endpoints in ear containment.
function bridgeHoles(outer, holes) {
  const entries = holes.map(hole => {
    let left = 0;
    for (let i = 1; i < hole.length; i++) {
      if (hole[i][0] < hole[left][0] || (hole[i][0] === hole[left][0] && hole[i][1] < hole[left][1])) left = i;
    }
    return { hole, left };
  }).sort((a, b) => a.hole[a.left][0] - b.hole[b.left][0]);
  let path = outer;
  for (const { hole, left } of entries) {
    const h = hole[left];
    let best = -1, distance = Infinity;
    for (let i = 0; i < path.length; i++) {
      const p = path[i];
      const d = (p[0] - h[0]) ** 2 + (p[1] - h[1]) ** 2;
      if (d >= distance || !validBridge(h, p, outer, holes, path)) continue;
      // Duplicated path vertices occur at bridge junctions. Use the occurrence
      // whose local interior wedge contains the direction of the new bridge.
      const before = path[(i + path.length - 1) % path.length];
      const after = path[(i + 1) % path.length];
      const leftBefore = turn(before, p, h) >= -EPS, leftAfter = turn(p, after, h) >= -EPS;
      if (!(turn(before, p, after) > EPS ? leftBefore && leftAfter : leftBefore || leftAfter)) continue;
      best = i;
      distance = d;
    }
    if (best < 0) return null;
    path = [...path.slice(0, best + 1), ...hole.slice(left), ...hole.slice(0, left + 1), ...path.slice(best)];
  }
  return path;
}

function clipEars(path, indicesByPoint) {
  const next = new Int32Array(path.length);
  const previous = new Int32Array(path.length);
  for (let i = 0; i < path.length; i++) {
    next[i] = (i + 1) % path.length;
    previous[i] = (i + path.length - 1) % path.length;
  }
  const indices = [];
  let remaining = path.length, i = 0, stalled = 0;
  while (remaining > 2) {
    const ai = previous[i], ci = next[i];
    const a = path[ai], b = path[i], c = path[ci];
    const orientation = turn(a, b, c);
    let ear = orientation > EPS;
    if (ear) {
      const left = Math.min(a[0], b[0], c[0]), right = Math.max(a[0], b[0], c[0]);
      const bottom = Math.min(a[1], b[1], c[1]), top = Math.max(a[1], b[1], c[1]);
      // The containment predicates permit EPS of signed area error. A
      // nearly degenerate ear can turn that into a wide positional margin.
      const margin = 2 * EPS / orientation;
      const xSlack = (right - left) * margin, ySlack = (top - bottom) * margin;
      for (let j = next[ci]; j !== ai; j = next[j]) {
        const p = path[j];
        if (p[0] < left - xSlack || p[0] > right + xSlack ||
            p[1] < bottom - ySlack || p[1] > top + ySlack) continue;
        if (same(p, a) || same(p, b) || same(p, c)) continue;
        if (turn(a, b, p) >= -EPS && turn(b, c, p) >= -EPS && turn(c, a, p) >= -EPS) {
          ear = false;
          break;
        }
      }
    }
    const collinear = Math.abs(orientation) <= EPS && onSegment(a, c, b);
    if (ear || collinear) {
      if (ear) indices.push(indicesByPoint.get(a), indicesByPoint.get(b), indicesByPoint.get(c));
      next[ai] = ci;
      previous[ci] = ai;
      remaining--;
      stalled = 0;
    } else if (++stalled >= remaining) return null;
    i = ci;
  }
  return indices;
}

export function triangulateRings(outer, holes = []) {
  if (outer.length <= 4 && !holes.length && isConvex(outer)) {
    return { points: outer, indices: outer.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2] };
  }
  if (!simple(outer)) return null;
  if (!holes.length && isConvex(outer)) {
    const indices = [];
    for (let i = 2; i < outer.length; i++) indices.push(0, i - 1, i);
    return { points: outer, indices };
  }
  let area = signedArea(outer);
  for (let i = 0; i < holes.length; i++) {
    const hole = holes[i];
    if (!simple(hole) || !contains(outer, ...hole[0]) || crosses(outer, hole)) return null;
    for (let j = 0; j < i; j++) {
      const other = holes[j];
      if (crosses(hole, other) || contains(hole, ...other[0]) || contains(other, ...hole[0])) return null;
    }
    area += signedArea(hole);
  }
  if (area <= EPS) return null;
  const path = holes.length ? bridgeHoles(outer, holes) : outer;
  if (!path) return null;
  const points = holes.length ? outer.concat(...holes) : outer;
  const indices = clipEars(path, new Map(points.map((point, i) => [point, i])));
  if (!indices?.length) return null;
  let covered = 0;
  for (let i = 0; i < indices.length; i += 3) {
    covered += turn(points[indices[i]], points[indices[i + 1]], points[indices[i + 2]]) * .5;
  }
  return Math.abs(area - covered) <= Math.max(EPS, area * 1e-7) ? { points, indices } : null;
}

export function triangulatePolygon(ring, holes = []) {
  const outer = cleanRing(ring);
  if (!outer) return null;
  return triangulateRings(outer, holes.map(hole => cleanRing(hole, true)).filter(Boolean));
}
