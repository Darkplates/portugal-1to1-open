import { triangulatePolygon } from '../../buildings/polygon.js';
import { archCurve } from '../geometry.js';
import { emitSurface, quad, surface, triangle } from './w248-surfaces.js';

export const flat = z => (x, y, depth = 0) => [x, y, z + depth];
export const rect = (left, bottom, right, top) => [[left, bottom], [right, bottom], [right, top], [left, top]];

export function arched(x, sill, width, spring, rise, segments, pointed = false) {
  return [[x - width / 2, sill], [x + width / 2, sill],
    ...archCurve(width, rise, pointed, segments).map(([u, v]) => [x + u, sill + spring + v]).reverse()];
}

/** Batch facade panels, reveals and stonework by material. Local +Z faces the street. */
export function masonry(g) {
  const surfaces = new Map();
  function get(material) {
    if (!surfaces.has(material)) surfaces.set(material, surface());
    return surfaces.get(material);
  }
  function panel(material, at, shape, holes = [], depth = 0) {
    const mesh = triangulatePolygon(shape.flat(), holes.map(hole => hole.flat()));
    if (!mesh) throw new Error('Invalid surveyed facade profile');
    for (let i = 0; i < mesh.indices.length; i += 3) {
      const points = [0, 1, 2].map(j => at(...mesh.points[mesh.indices[i + j]], depth));
      triangle(get(material), ...points);
    }
  }
  function join(material, at, shape, front, back) {
    for (let i = 0; i < shape.length; i++) {
      const a = shape[i], b = shape[(i + 1) % shape.length];
      quad(get(material), at(...a, back), at(...b, back), at(...b, front), at(...a, front));
    }
  }
  function relief(material, at, shape, face = .09, back = -.03) {
    panel(material, at, shape, [], face);
    join(material, at, shape, face, back);
  }
  function opening(at, inner, outer, trim = 'basalt', fill = 'dark', recess = .24) {
    panel(trim, at, outer, [inner], .075);
    join(trim, at, outer, .075, -.025);
    join(trim, at, inner.slice().reverse(), .075, -recess);
    if (fill) panel(fill, at, inner, [], -recess);
  }
  function strip(material, at, shape, width, face = .12) {
    for (let i = 1; i < shape.length; i++) {
      const [x, y] = shape[i - 1], [u, v] = shape[i];
      const d = Math.hypot(u - x, v - y);
      if (d < .001) continue;
      const a = (v - y) * width / (2 * d), b = (x - u) * width / (2 * d);
      relief(material, at, [[x + a, y + b], [x - a, y - b], [u - a, v - b], [u + a, v + b]], face);
    }
  }
  function finish() {
    for (const [material, mesh] of surfaces) emitSurface(g, material, mesh, `W289 ${material} masonry`);
  }
  return { get, panel, opening, relief, strip, finish };
}

export function edgeFrame(a, b) {
  const [x, z] = a, dx = b[0] - x, dz = b[1] - z, width = Math.hypot(dx, dz);
  return { width, at: (u, y, depth = 0) => [x + (dx * u - dz * depth) / width, y, z + (dz * u + dx * depth) / width] };
}

/** Closed section only where it is visible. The stair can straddle the sampled ground. */
export function stair(mesh, at, width, start, end, lower, upper, count, footing = lower - .55) {
  const left = -width / 2, right = width / 2;
  for (let i = 0; i < count; i++) {
    const t = i / count, next = (i + 1) / count;
    const a = start + (end - start) * t, b = start + (end - start) * next;
    const y = lower + (upper - lower) * next, floor = lower + (upper - lower) * t;
    quad(mesh, at(left, y, a), at(right, y, a), at(right, y, b), at(left, y, b));
    quad(mesh, at(left, floor, a), at(right, floor, a), at(right, y, a), at(left, y, a));
    quad(mesh, at(left, footing, b), at(left, footing, a), at(left, y, a), at(left, y, b));
    quad(mesh, at(right, footing, a), at(right, footing, b), at(right, y, b), at(right, y, a));
  }
}
