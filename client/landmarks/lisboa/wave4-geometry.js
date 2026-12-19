import { triangulateRings } from '../../ground/polygons.js';
import { spandrel } from '../geometry.js';
import { bounds, quad, shells, signedArea, solid, triangle } from './geometry.js';

export { facade as front } from './geometry.js';

function ridgePoint(a, b, axis, ridge) {
  const t = (ridge - a[axis]) / (b[axis] - a[axis]);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

/** Split surveyed roof triangles at the ridge, even across a concave plan. */
export function roofed(g, part, wall, roof, base, eave, rise, axis) {
  const box = bounds(part.points.flat());
  axis ??= box.d >= box.w ? 0 : 1;
  const ridge = axis === 0 ? box.x : box.z;
  const half = (axis === 0 ? box.w : box.d) / 2;
  if (half < 0.05 || rise <= 0) {
    solid(g, part, wall, base, eave, roof);
    return;
  }
  const roofY = ([x, z]) => base + eave + rise * (1 - Math.abs([x, z][axis] - ridge) / half);
  const top = p => [p[0], roofY(p), p[1]];
  const bottom = ([x, z]) => [x, base, z];
  for (const rings of shells(part)) {
    for (const ring of rings) for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      if ((a[axis] - ridge) * (b[axis] - ridge) < 0) {
        const mid = ridgePoint(a, b, axis, ridge);
        quad(g, wall, bottom(a), bottom(mid), top(mid), top(a));
        quad(g, wall, bottom(mid), bottom(b), top(b), top(mid));
      } else {
        quad(g, wall, bottom(a), bottom(b), top(b), top(a));
      }
    }
    const { points, indices } = triangulateRings(g.flattenSurveyRings ? rings.map(ring => ring.flat()) : rings);
    for (let i = 0; i < indices.length; i += 3) {
      const corners = indices.slice(i, i + 3).map(index => points[index]);
      if (signedArea(corners) > 0) corners.reverse();
      for (const side of [-1, 1]) {
        const face = [];
        for (let j = 0; j < corners.length; j++) {
          const a = corners[j], b = corners[(j + 1) % corners.length];
          const da = (a[axis] - ridge) * side, db = (b[axis] - ridge) * side;
          if (da >= 0) face.push(top(a));
          if (da * db < 0) face.push(top(ridgePoint(a, b, axis, ridge)));
        }
        for (let j = 1; j + 1 < face.length; j++) triangle(g, roof, face[0], face[j], face[j + 1]);
      }
    }
  }
}

/** Close the underside of an elevated volume. */
export function soffit(g, part, material, y) {
  for (const rings of shells(part)) {
    const { points, indices } = triangulateRings(g.flattenSurveyRings ? rings.map(ring => ring.flat()) : rings);
    for (let i = 0; i < indices.length; i += 3) {
      const face = indices.slice(i, i + 3).map(index => points[index]);
      if (signedArea(face) < 0) face.reverse();
      triangle(g, material, ...face.map(([x, z]) => [x, y, z]));
    }
  }
}

export function bays(g, face, { count, base, height, material, trim, width = 0.54, fill = 0.9 }) {
  const pitch = face.w * fill / count;
  const c = Math.cos(face.yaw), s = Math.sin(face.yaw);
  for (let i = 0; i < count; i++) {
    const dx = (i - (count - 1) / 2) * pitch;
    const x = face.x + c * dx, z = face.z - s * dx;
    if (trim) g.box(trim, x + s * 0.08, base - 0.1, z + c * 0.08, pitch * width + 0.25, height + 0.2, 0.24, face.yaw);
    g.box(material, x + s * 0.23, base, z + c * 0.23, pitch * width, height, 0.12, face.yaw);
  }
}

export function arcade(g, stone, x, z, width, count, base, height, depth) {
  const bay = width / count, span = bay * 0.77;
  const spring = base + height * 0.52, rise = height * 0.29;
  for (let i = 0; i <= count; i++) {
    g.box(stone, x - width / 2 + i * bay, base, z, bay - span, spring - base + 0.08, depth);
    if (i < count) spandrel(g, stone, x - width / 2 + (i + 0.5) * bay, spring, z,
      span, rise, bay, base + height, depth);
  }
}

export function railing(g, metal, path, base, height = 1.05) {
  const y = ([x, z]) => typeof base === 'function' ? base(x, z) : base;
  for (const fraction of [0.2, 0.98]) {
    g.chain(metal, path.map(p => [p[0], y(p) + height * fraction, p[1]]), 0.08);
  }
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    const segments = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (g.detail >= 2 ? 0.45 : 1.5));
    for (let j = 0; j < segments; j++) {
      const t = j / segments;
      const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      g.box(metal, p[0], y(p), p[1], 0.065, height, 0.065);
    }
  }
  const end = path.at(-1);
  g.box(metal, end[0], y(end), end[1], 0.09, height, 0.09);
}

export function frustum(g, material, x, z, base, width, depth, height, ratio) {
  const bottom = [[-1, -1], [-1, 1], [1, 1], [1, -1]];
  const layer = (y, s) => bottom.map(([dx, dz]) => [x + dx * width / 2 * s, y, z + dz * depth / 2 * s]);
  const a = layer(base, 1), b = layer(base + height, ratio);
  for (let i = 0; i < a.length; i++) {
    const j = (i + 1) % a.length;
    quad(g, material, a[i], a[j], b[j], b[i]);
  }
  quad(g, material, ...b);
}

export function ringAt(x, z, width, depth) {
  return [[x - width / 2, z - depth / 2], [x - width / 2, z + depth / 2],
    [x + width / 2, z + depth / 2], [x + width / 2, z - depth / 2]];
}

export function boxPlan(part, ring = 0) {
  return bounds(part.points[ring]);
}
