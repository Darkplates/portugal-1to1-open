import { RF, ROAD } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';

const EPS = .00001;
const ROAD_CELL = 32;
const STREET_REACH = 22;
export const MAX_TOWN_FRONT = 9;
export const MIN_TWO_TOWN_BAYS = 10;
export const townBayCount = width => width < MIN_TWO_TOWN_BAYS ? 1 :
  Math.max(Math.ceil(width / MAX_TOWN_FRONT), Math.round(width / 7));

export function townRoads(roads = []) {
  const cells = new Map();
  for (const { cls, flags, pts } of roads) {
    if (cls < ROAD.PRIMARY || cls > ROAD.FOOTWAY || flags & (RF.TUNNEL | RF.BRIDGE)) continue;
    for (let i = 2; i < (pts?.length ?? 0); i += 2) {
      const ax = pts[i - 2], ay = pts[i - 1], bx = pts[i], by = pts[i + 1];
      const dx = bx - ax, dy = by - ay, length = Math.hypot(dx, dy);
      if (!Number.isFinite(length) || length < 1 || length > 1024) continue;
      const road = { ax, ay, dx, dy, length };
      for (let y = Math.floor((Math.min(ay, by) - STREET_REACH) / ROAD_CELL);
        y <= Math.floor((Math.max(ay, by) + STREET_REACH) / ROAD_CELL); y++) {
        for (let x = Math.floor((Math.min(ax, bx) - STREET_REACH) / ROAD_CELL);
          x <= Math.floor((Math.max(ax, bx) + STREET_REACH) / ROAD_CELL); x++) {
          const key = y * 65536 + x;
          const bin = cells.get(key);
          if (bin) bin.push(road);
          else cells.set(key, [road]);
        }
      }
    }
  }
  return (x, y) => cells.get(Math.floor(y / ROAD_CELL) * 65536 + Math.floor(x / ROAD_CELL));
}

function frontage(ring, roadsAt) {
  let best, bestScore = -Infinity;
  for (let i = 0; i < ring.length; i++) {
    const [x, y] = ring[i], [ex, ey] = ring[(i + 1) % ring.length];
    const dx = ex - x, dy = ey - y, width = Math.hypot(dx, dy);
    if (width < 4 || width * 2 <= bestScore) continue;
    const ux = dx / width, uy = dy / width;
    const mx = (x + ex) * .5, my = (y + ey) * .5;
    let street = 0;
    for (const { ax, ay, dx: rx, dy: ry, length } of roadsAt?.(mx, my) ?? []) {
      if (Math.abs(rx * ux + ry * uy) < .91 * length) continue;
      const ox = ax - mx, oy = ay - my;
      const t = Math.max(0, Math.min(1, -(ox * rx + oy * ry) / (length * length)));
      const sx = ox + t * rx, sy = oy + t * ry;
      if (uy * sx - ux * sy < 0) continue;
      street = Math.max(street, 1 - Math.hypot(sx, sy) / STREET_REACH);
    }
    const score = width * (1 + street);
    if (score > bestScore) { best = ux < 0 ? [-ux, -uy] : [ux, uy]; bestScore = score; }
  }
  return best;
}

function yAt(edge, u) {
  const [a, b] = edge;
  return a[1] + (b[1] - a[1]) * (u - a[0]) / (b[0] - a[0]);
}

function wallCuts(projected, cuts) {
  const counts = new Int32Array(projected.length * 2);
  const step = (cuts.at(-1) - cuts[0]) / (cuts.length - 1);
  let total = projected.length;
  for (let i = 0; i < projected.length; i++) {
    const start = projected[i][0], delta = projected[(i + 1) % projected.length][0] - start;
    if (Math.abs(delta) <= EPS) continue;
    const low = Math.min(start, start + delta) + Math.abs(delta) * EPS;
    const high = Math.max(start, start + delta) - Math.abs(delta) * EPS;
    let first = Math.max(0, Math.floor((low - cuts[0]) / step));
    let end = Math.min(cuts.length, Math.ceil((high - cuts[0]) / step) + 1);
    while (first < end && cuts[first] <= low) first++;
    while (end > first && cuts[end - 1] >= high) end--;
    counts[i * 2] = first;
    counts[i * 2 + 1] = Math.max(0, end - first);
    total += counts[i * 2 + 1];
  }
  return { counts, total };
}

function wallProfile(ring, projected, project, cuts, split, heightAt) {
  const result = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const start = projected[i][0], delta = projected[(i + 1) % projected.length][0] - start;
    const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
    result.push([...a, heightAt(a), 0, length]);
    const count = split.counts[i * 2 + 1], first = split.counts[i * 2];
    for (let k = 0; k < count; k++) {
      const t = (cuts[first + (delta < 0 ? count - k - 1 : k)] - start) / delta;
      const point = [a[0] + dx * t, a[1] + dy * t];
      result.push([...point, heightAt(point), t * length, length]);
    }
  }
  return result;
}

// Intersect the actual outline (including courts) with the sloping half-bays.
// Each sweep interval has fixed edge order, so its interior is a set of
// trapezoids. No roof crosses a courtyard or an indentation in the footprint.
export function townRoof(ring, holes, roadsAt, ground, eave, top, seed, triangleLimit, merge = false) {
  const direction = frontage(ring, roadsAt);
  if (!direction) return null;
  const [ux, uy] = direction;
  const project = ([x, y]) => x * ux + y * uy;
  const projectRing = contour => contour.map(p => [project(p), p[1] * ux - p[0] * uy]);
  const outer = projectRing(ring), outlines = [outer, ...holes.map(projectRing)];
  const vertices = outlines.flat();
  const min = Math.min(...outer.map(p => p[0])), max = Math.max(...outer.map(p => p[0]));
  const span = max - min, count = townBayCount(span);
  if (count < 2 || eave - ground < 1.8 || count > 110 || count * 4 > triangleLimit) return null;
  const width = span / count;
  const eaves = Array.from({ length: count }, (_, i) =>
    Math.min(eave, top - .80) - (hash32(seed, i, 0x726f6f66) % 4) / 3 * Math.min(2.75, (eave - ground) * .26));
  const cutHeights = [];
  for (let i = 0; i <= count; i++) {
    const low = Math.min(eaves[i - 1] ?? Infinity, eaves[i] ?? Infinity);
    cutHeights.push(low);
    if (i < count) cutHeights.push(Math.min(top, eaves[i] + Math.max(.80, width * .30)));
  }
  const cuts = cutHeights.map((_, i) => min + width * i * .5);
  const splits = outlines.map(contour => wallCuts(contour, cuts));
  let triangles = splits.reduce((sum, split) => sum + 2 * split.total, 0);
  if (triangles + count * 2 > triangleLimit) return null;
  function height(u) {
    const p = Math.max(0, Math.min(count * 2, (u - min) * 2 / width));
    const i = Math.min(cutHeights.length - 2, Math.floor(p));
    return cutHeights[i] + (cutHeights[i + 1] - cutHeights[i]) * (p - i);
  }
  const heightAt = p => height(project(p));
  const edges = outlines.flatMap(contour => contour.map((a, i) => [a, contour[(i + 1) % contour.length]]))
    .map(([a, b]) => a[0] < b[0] ? [a, b] : [b, a]).filter(([a, b]) => b[0] - a[0] > EPS)
    .sort(([a], [b]) => a[0] - b[0]);
  const events = [...cuts, ...vertices.map(p => p[0])].sort((a, b) => a - b);
  const point = (u, v) => [u * ux - v * uy, u * uy + v * ux, height(u)];
  const faces = [], faceBays = [], strips = [];
  function addStrip(a, b, low, high, bay) {
    const nearLow = yAt(low, a), nearHigh = yAt(high, a);
    const farLow = yAt(low, b), farHigh = yAt(high, b);
    const nearWidth = nearHigh - nearLow, farWidth = farHigh - farLow;
    if ((nearWidth + farWidth) * (b - a) <= 2 * EPS) return;
    const polygon = [];
    if (nearWidth > EPS) polygon.push(point(a, nearLow));
    polygon.push(point(b, farLow));
    if (farWidth > EPS) polygon.push(point(b, farHigh));
    polygon.push(point(a, nearHigh));
    if (polygon.length < 3) return;
    faces.push(polygon);
    faceBays.push(bay);
    triangles += polygon.length - 2;
  }
  let active = [], next = 0;
  for (let i = 1; i < events.length; i++) {
    const a = events[i - 1], b = events[i], middle = (a + b) * .5;
    if (b - a <= EPS) continue;
    let remaining = 0;
    for (const edge of active) if (edge[1][0] > middle) active[remaining++] = edge;
    active.length = remaining;
    while (next < edges.length && edges[next][0][0] < middle) {
      const edge = edges[next++];
      if (edge[1][0] > middle) active.push(edge);
    }
    active.sort((p, q) => yAt(p, middle) - yAt(q, middle));
    if (active.length % 2 !== 0) return null;
    const halfBay = Math.min(count * 2 - 1, Math.floor((middle - min) * 2 / width));
    for (let k = 1; k < active.length; k += 2) {
      const low = active[k - 1], high = active[k];
      if (merge) {
        // An event on a different courtyard arm should not cut this strip.
        // Keep only joins where the plane or one of its bounding edges changes.
        const previous = low.strip;
        if (previous?.high === high && previous.b === a && previous.halfBay === halfBay) previous.b = b;
        else strips.push(low.strip = { low, high, halfBay, a, b });
      } else addStrip(a, b, low, high, Math.floor(halfBay / 2));
      if (triangles > triangleLimit) return null;
    }
  }
  for (const { a, b, low, high, halfBay } of strips) {
    addStrip(a, b, low, high, Math.floor(halfBay / 2));
    if (triangles > triangleLimit) return null;
  }
  if (!faces.length) return null;
  const walls = wallProfile(ring, outer, project, cuts, splits[0], heightAt);
  const holeWalls = holes.map((hole, i) => wallProfile(hole, outlines[i + 1], project, cuts, splits[i + 1], heightAt));
  // A row shares an outline, but each half-bay has its own valley and ridge.
  // Use an interior point of the strip so a boundary never chooses its neighbour.
  function courseAt(face) {
    let mid = 0;
    for (const point of face) mid += project(point);
    const i = Math.max(0, Math.min(2*count-1, Math.floor((mid/face.length-min)*2/width)));
    return {eave:cutHeights[i+(i&1)], top:cutHeights[i+1-(i&1)]};
  }
  return { faces, faceBays, walls, holeWalls, heightAt, triangles, townBays: count, courseAt };
}
