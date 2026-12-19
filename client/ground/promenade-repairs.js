import { AREA, SURF, ZONE } from '../../shared/enums.js';
import { promenadeGrades } from './promenade-grades-data.js';
import { lateralX, lateralY, offsetPolyline } from './lines.js';
import { triangulateClippedPavement } from './polygons.js';
import { roadWidth } from './styles.js';
import { contains, ringBounds } from './water-footprint.js';

const grades = new Map(promenadeGrades.map(row => [row.id, row]));
const sandEdges = new Set([490148435, 493052372, 1580608833, 1580608860, 1580608793, 1580608826,
  1182209293, 1182209278]);
const caparicaPaving = new Set([490148435, 493052372, 1193594663]);
const CASCAIS_PAREDAO = 1454967053;
const CASCAIS_BASE = 2.31;
const cascaisRoutes = new Set([1138379604, 495845273, 451689175]);

function heightAt(points, east, north) {
  let best = Infinity, z;
  for (let i = 1; i < points.length; i++) {
    const [e, n, h] = points[i - 1], [ex, ny, nh] = points[i];
    const dx = ex - e, dy = ny - n, span = dx * dx + dy * dy;
    if (span < 0.0001) continue;
    const t = Math.max(0, Math.min(1, ((east - e) * dx + (north - n) * dy) / span));
    const distance = (east - e - dx * t) ** 2 + (north - n - dy * t) ** 2;
    if (distance < best) {
      best = distance;
      z = h + (nh - h) * t;
    }
  }
  return best < 0.25 ? z : undefined;
}

export function promenadeGrade(tile, road) {
  const profile = grades.get(road.id);
  if (!profile || profile.zone !== tile.zone || !road.z?.length) return;
  const [west, south, east, north] = profile.bounds;
  const { originX: ox, originY: oy, size } = tile;
  if (ox + size < west || ox > east || oy + size < south || oy > north) return;
  const pts = [], z = [];
  for (let i = 1; i < road.z.length; i++) {
    const j = 2 * i - 2, x = road.pts[j], y = road.pts[j + 1], dx = road.pts[j + 2] - x, dy = road.pts[j + 3] - y;
    const count = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 1.5));
    for (let k = i === 1 ? 0 : 1; k <= count; k++) {
      const t = k / count, e = x + dx * t, n = y + dy * t;
      const baked = road.z[i - 1] + t * (road.z[i] - road.z[i - 1]);
      pts.push(e, n);
      z.push(heightAt(profile.points, ox + e, oy + n) ?? baked);
    }
  }
  return { ...road, pts, z, waterfrontDeck: true, waterfrontRaised: true, promenadeSupport: profile.surface };
}

export function promenadeDeck(tile, area) {
  if (tile.zone === ZONE.MAINLAND && tile.originY === -106496 &&
      (tile.originX === -110592 || tile.originX === -110080) &&
      area.id === CASCAIS_PAREDAO && area.cls === AREA.PLAZA) {
    return { ...area, deckFloor: CASCAIS_BASE, promenadeWall: true };
  }
}

// Area 1454967053 is paving_stones. The line features also describe the
// concrete approaches and the 2.2 m paved cycle route above the apron.
export function cascaisPaving(tile, road) {
  if (!road.promenadeSupport || tile.zone !== ZONE.MAINLAND || !cascaisRoutes.has(road.id)) return;
  const areas = (tile.areas ?? []).filter(area => area.id === CASCAIS_PAREDAO && promenadeDeck(tile, area));
  const apron = areas.map(({ rings }) => ({ ...ringBounds(rings), rings }));
  return (a, b) => Math.max(a.h, b.h) <= CASCAIS_BASE + 0.075 &&
    apron.some(area => contains(area, (a.x + b.x) / 2, (a.y + b.y) / 2));
}

export function promenadePavement(tile, area, rings) {
  if (tile.zone === ZONE.MAINLAND && area.id === -2030804 && area.cls === AREA.PLAZA) {
    return triangulateClippedPavement(rings);
  }
}

export function promenadeSandEdges(tile, caparica = false) {
  if (tile.zone !== ZONE.MAINLAND) return [];
  const ways = caparica ? caparicaPaving : sandEdges;
  const edges = [];
  for (const road of tile.roads ?? []) {
    if (!ways.has(road.id) || road.surface === SURF.SAND) continue;
    const half = roadWidth(road, 'road') / 2;
    const { sections } = offsetPolyline(road.pts, road.z, half);
    for (let i = 1; i < sections.length; i++) {
      const a = sections[i - 1], b = sections[i];
      const ring = [lateralX(a, -half), lateralY(a, -half), lateralX(b, -half), lateralY(b, -half),
        lateralX(b, half), lateralY(b, half), lateralX(a, half), lateralY(a, half)];
      edges.push([ring]);
    }
  }
  return edges;
}

export function promenadeWall(writer, area, size, height, ground) {
  for (const ring of area.rings) for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const ax = ring[j], ay = ring[j + 1], bx = ring[i], by = ring[i + 1];
    const dx = bx - ax, dy = by - ay, length = Math.hypot(dx, dy);
    const seam = (a, b) => a === b && (a <= 0.001 || a >= size - 0.001);
    if (length < 0.02 || seam(ax, bx) || seam(ay, by)) continue;
    const count = Math.ceil(length / 1.4);
    for (let k = 0; k < count; k++) {
      const u = k / count, v = (k + 1) / count;
      const x = ax + dx * u, y = ay + dy * u, e = ax + dx * v, n = ay + dy * v;
      const low = Math.min(height, ground(x, y) - 0.05), end = Math.min(height, ground(e, n) - 0.05);
      if (Math.max(height - low, height - end) < 0.06) continue;
      const normalX = dy / length, normalZ = dx / length;
      const p = writer.vertex(x, y, height, normalX, 0, normalZ, 0, 0, 0, 1);
      writer.vertex(x, y, low, normalX, 0, normalZ, 0, 0, 0, 1);
      writer.vertex(e, n, end, normalX, 0, normalZ, 0, 0, 0, 1);
      writer.vertex(e, n, height, normalX, 0, normalZ, 0, 0, 0, 1);
      writer.quad(p, p + 1, p + 2, p + 3);
    }
  }
}
