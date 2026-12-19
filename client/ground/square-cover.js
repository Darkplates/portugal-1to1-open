import { AREA, ZONE } from '../../shared/enums.js';
import { triangulateRings } from './polygons.js';
import { ringBounds } from './urban-cover.js';
import { promenadeSandEdges } from './promenade-repairs.js';
import { turfArea } from './turf.js';

const PAVEMENT = new Set([AREA.PLAZA, AREA.FOOTWAY_AREA, AREA.ROAD_AREA, AREA.PARKING]);
const SOFT_MESH = new Set([AREA.SAND, AREA.BEACH, AREA.PITCH]);
const EPS = 1e-8;

const overlaps = (a, b) => a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;
const side = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);

export function isSquareHardscape(area) {
  return PAVEMENT.has(area.cls);
}

export function useSquareCover(tile, region) {
  return (tile.level ?? 0) === 0 && tile.zone === ZONE.MAINLAND && !region.lisbon;
}

function subtract(polygon, triangle) {
  const outside = [];
  for (let i = 0; i < 3; i++) {
    const a = triangle[i], b = triangle[(i + 1) % 3];
    const left = [], right = [];
    let p = polygon.at(-1), dp = side(a, b, p);
    for (const q of polygon) {
      const dq = side(a, b, q);
      if (dp > EPS && dq < -EPS || dp < -EPS && dq > EPS) {
        const t = dp / (dp - dq);
        const crossing = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
        left.push(crossing);
        right.push(crossing);
      }
      if (dq >= -EPS) left.push(q);
      if (dq <= EPS) right.push(q);
      p = q;
      dp = dq;
    }
    if (left.length < 3) return [polygon, ...outside];
    if (right.length >= 3) outside.push(right);
    polygon = left;
  }
  return outside;
}

function triangles(rings) {
  const { points, indices } = triangulateRings(rings);
  const result = [];
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [points[indices[i]], points[indices[i + 1]], points[indices[i + 2]]];
    result.push(side(a, b, c) > 0 ? [a, b, c] : [a, c, b]);
  }
  return result;
}

function triangleBounds(points) {
  return {
    minX: Math.min(...points.map(p => p[0])), maxX: Math.max(...points.map(p => p[0])),
    minY: Math.min(...points.map(p => p[1])), maxY: Math.max(...points.map(p => p[1])),
  };
}

/** Clip overlapping grass and sand meshes to the outside of mapped pavement. */
export function squareCoverClip(tile, region) {
  const areas = tile.areas;
  const soft = area => SOFT_MESH.has(area.cls) || turfArea(tile, area) !== 0;
  if (!useSquareCover(tile, region) || !areas?.some(soft)) return;
  const paved = areas.filter(area => area.rings?.[0] && isSquareHardscape(area)).map(area =>
    ({ rings: area.rings, bounds: ringBounds([area.rings[0]]) }));
  const walks = promenadeSandEdges(tile).map(rings => ({ rings, bounds: ringBounds([rings[0]]) }));
  if (!paved.length && !walks.length) return;
  return area => {
    if (!soft(area) || !area.rings?.[0]) return;
    const bounds = ringBounds([area.rings[0]]);
    const overlapping = paved.filter(patch => overlaps(bounds, patch.bounds));
    if (area.cls !== AREA.PITCH) for (const walk of walks) if (overlaps(bounds, walk.bounds)) overlapping.push(walk);
    if (!overlapping.length) return;
    let faces = triangles(area.rings);
    for (const patch of overlapping) {
      const cuts = patch.cuts ??= triangles(patch.rings).map(face => ({ face, bounds: triangleBounds(face) }));
      for (const cut of cuts) {
        faces = faces.flatMap(face => overlaps(triangleBounds(face), cut.bounds) ? subtract(face, cut.face) : [face]);
      }
    }
    const points = [], indices = [];
    for (const face of faces) {
      const start = points.length;
      for (let i = 1; i < face.length - 1; i++) {
        if (side(face[0], face[i], face[i + 1]) > EPS) indices.push(start, start + i, start + i + 1);
      }
      points.push(...face);
    }
    return { points, indices };
  };
}
