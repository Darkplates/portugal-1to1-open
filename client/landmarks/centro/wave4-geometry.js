import { archCurve, finial, portal } from '../geometry.js';
import { signedArea, triangulatePolygon } from '../../buildings/polygon.js';
import { arcade, at, footprint, pathLength, polylinePosition } from './geometry.js';

const RAD = Math.PI / 180;
export const SEGMENTS = [6, 8, 12, 16];

export function plazaHeight({ x0, z0, step, nx, nz, heights }, x, z) {
  const u = Math.max(0, Math.min(nx - 1, (x - x0) / step));
  const v = Math.max(0, Math.min(nz - 1, (z - z0) / step));
  const column = Math.min(nx - 2, Math.floor(u)), row = Math.min(nz - 2, Math.floor(v));
  const a = u - column, b = v - row;
  const i = row * nx + column;
  return (heights[i] * (1 - a) + heights[i + 1] * a) * (1 - b) +
    (heights[i + nx] * (1 - a) + heights[i + nx + 1] * a) * b;
}

function ridgePoint(a, b, axis, offset) {
  const t = (offset - a[axis]) / (b[axis] - a[axis]);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function splitAtRidge(triangle, axis, offset, side) {
  const result = [];
  for (let i = 0; i < triangle.length; i++) {
    const a = triangle[i], b = triangle[(i + 1) % triangle.length];
    const inside = (a[axis] - offset) * side >= 0;
    if (inside) result.push(a);
    if (inside !== ((b[axis] - offset) * side >= 0)) result.push(ridgePoint(a, b, axis, offset));
  }
  return result;
}

/** A gabled roof clipped to the survey shells. The ridge splits each crossed triangle and wall. */
export function pitched(g, p, h, rise, ridgeAlongZ = p.d >= p.w, wall = 'stone', roof = 'roof') {
  footprint(g, p, wall, h);
  const a = p.yaw * RAD, c = Math.cos(a), s = Math.sin(a);
  const coord = ([x, z]) => {
    const dx = x - p.x, dz = z - p.z;
    return ridgeAlongZ ? dx * c + dz * s : -dx * s + dz * c;
  };
  const span = (ridgeAlongZ ? p.w : p.d) / 2;
  const eave = p.y + h;
  const top = ([x, z]) => [x, eave + rise * Math.max(0, 1 - Math.abs(coord([x, z])) / span), z];
  const axis = ridgeAlongZ ? 0 : 1;
  const f = at(g, p);
  const frame = ([x, z]) => {
    const dx = x - p.x, dz = z - p.z;
    return [dx * c + dz * s, -dx * s + dz * c];
  };
  const toTop = ([x, z]) => {
    const [u, , v] = f.pos([x, 0, z]);
    return top([u, v]);
  };
  const shells = [];
  for (const ring of p.rings) {
    if (signedArea(ring) < 0 || !shells.length) shells.push([ring]);
    else shells.at(-1).push(ring);
  }
  for (const [outer, ...holes] of shells) {
    const cap = triangulatePolygon(outer.map(frame), holes.map(ring => ring.map(frame)));
    if (!cap) continue;
    for (let i = 0; i < cap.indices.length; i += 3) {
      const triangle = cap.indices.slice(i, i + 3).map(index => cap.points[index]);
      for (const side of [-1, 1]) {
        const face = splitAtRidge(triangle, axis, 0, side);
        for (let j = 1; j < face.length - 1; j++) {
          const vertices = [face[0], face[j + 1], face[j]];
          if (Math.abs(signedArea(vertices)) > 1e-6) g.triangle(roof, ...vertices.map(toTop));
        }
      }
    }
    for (const ring of [outer, ...holes]) {
      const vertices = ring.map(frame);
      for (let i = 0; i < vertices.length; i++) {
        const a = vertices[i], b = vertices[(i + 1) % vertices.length];
        const edge = a[axis] * b[axis] < 0 ? [a, ridgePoint(a, b, axis, 0), b] : [a, b];
        for (let j = 1; j < edge.length; j++) {
          const u = toTop(edge[j - 1]), v = toTop(edge[j]);
          const baseU = [u[0], eave, u[2]], baseV = [v[0], eave, v[2]];
          const length = Math.hypot(u[0] - v[0], u[2] - v[2]) / 3;
          if (u[1] - eave > 0.001) g.triangle(wall, baseU, u, v, [[0, 0], [0, (u[1] - eave) / 3], [length, (v[1] - eave) / 3]]);
          if (v[1] - eave > 0.001) g.triangle(wall, baseU, v, baseV, [[0, 0], [length, (v[1] - eave) / 3], [length, 0]]);
        }
      }
    }
  }
}

export function cross(f, x, y, z, h, m = 'trim') {
  f.box(m, x, y, z, h * 0.14, h, h * 0.14);
  f.box(m, x, y + h * 0.64, z, h * 0.63, h * 0.13, h * 0.14);
}

export function pilaster(f, x, y, z, h, w, m = 'trim') {
  f.box(m, x, y, z, w, h, w * 0.68);
  f.box(m, x, y, z, w * 1.36, Math.min(0.42, h * 0.13), w);
  f.box(m, x, y + h - Math.min(0.4, h * 0.15), z, w * 1.4, Math.min(0.4, h * 0.15), w);
}

export function belfry(f, x, z, w, d, h, { roof = 'roof', cap = 'dome', clock = false } = {}) {
  const eave = h * 0.79;
  f.box('stone', x, 0, z, w, eave, d);
  for (const y of [eave * 0.44, eave * 0.70, eave - 0.28]) f.box('trim', x, y, z, w + 0.32, 0.34, d + 0.32);
  portal(f, 'trim', 'detail', x, h * 0.58, z + d / 2 + 0.04, w * 0.48, h * 0.10, h * 0.05, false, 0.18);
  if (clock) {
    f.ball('trim', x, h * 0.46, z + d / 2 + 0.06, w * 0.17, w * 0.17, 0.12);
    f.beam('detail', [x, h * 0.46, z + d / 2 + 0.17], [x + w * 0.1, h * 0.49, z + d / 2 + 0.17], 0.075);
  }
  if (cap === 'cone') {
    f.cylinder(roof, x, eave, z, w * 0.57, h - eave - 0.45, 8, 0.06);
  } else {
    cupola(f, roof, x, eave, z, w * 0.52, h - eave - 0.45, 12);
  }
  cross(f, x, h - 0.45, z, 0.45);
}

export function cupola(f, material, x, y, z, radius, h, n) {
  f.lathe(material, x, y, z, [[radius, 0], [radius * 1.02, h * 0.18], [radius * 0.93, h * 0.43],
    [radius * 0.71, h * 0.72], [radius * 0.41, h * 0.94], [0, h]], n);
}

export function openGate(f, w, d, h, span, spring, rise, pointed = false) {
  const sides = (w - span) / 2;
  for (const side of [-1, 1]) f.box('stone', side * (w + span) / 4, 0, 0, sides, spring, d);
  const arch = archCurve(span, rise, pointed, 12).map(([x, y]) => [x, spring + y]);
  f.profile('stone', [[-w / 2, spring], ...arch, [w / 2, spring], [w / 2, h], [-w / 2, h]], 0, d);
  for (const side of [-1, 1]) {
    const z = side * (d / 2 + 0.035);
    const outline = [[-span / 2, 0], ...arch, [span / 2, 0]].map(([x, y]) => [x, y, z]);
    f.chain('trim', outline, 0.25, 0.18);
  }
}

export function arcadedCourt(g, p, h, pointed = false) {
  footprint(g, p, 'stone', h);
  for (const ring of p.rings.filter(ring => signedArea(ring) > 0)) {
    for (let i = 0; i < ring.length; i++) {
      const [x0, z0] = ring[i], [x1, z1] = ring[(i + 1) % ring.length];
      const count = Math.floor(Math.hypot(x1 - x0, z1 - z0) / 4.1);
      const along = t => [x0 + (x1 - x0) * t, p.y, z0 + (z1 - z0) * t];
      for (let j = 0; j < count; j++) {
        const a = along(j / count), b = along((j + 1) / count);
        const yaw = Math.atan2(a[2] - b[2], b[0] - a[0]);
        // Bring the colonnade inside the courtyard, clear of the bearing wall.
        const shift = ([x, y, z]) => [x + Math.sin(yaw) * 0.47, y, z + Math.cos(yaw) * 0.47];
        const aa = shift(a), bb = shift(b);
        arcade(g, aa, bb, p.y + h * 0.48, p.y + h * 0.24, 0.74, 'trim', pointed);
        g.box('trim', aa[0], p.y, aa[2], 0.6, h * 0.26, 0.8, yaw);
      }
      g.chain('roof', [[x0, p.y + h + 0.04, z0], [x1, p.y + h + 0.04, z1]], 0.34, 0.76);
    }
  }
}

export function railing(g, path, height, spacing, material = 'detail') {
  const raised = path.map(([x, y, z]) => [x, y + height, z]);
  g.chain(material, raised, 0.09, 0.09);
  const distance = pathLength(path);
  const count = Math.max(1, Math.ceil(distance / spacing));
  for (let i = 0; i <= count; i++) {
    const [x, y, z] = polylinePosition(path, i * distance / count);
    g.box(material, x, y, z, 0.095, height, 0.095);
  }
}

export function gabledScreen(f, w, eave, apex, z, depth, material = 'trim') {
  f.profile(material, [[-w / 2, eave], [w / 2, eave], [0, apex]], z, depth);
  f.chain('trim', [[-w / 2, eave, z + depth / 2], [0, apex, z + depth / 2],
    [w / 2, eave, z + depth / 2]], 0.36);
}

export function pinnacles(f, w, y, z, h) {
  for (const side of [-1, 1]) finial(f, 'trim', side * w / 2, y, z, h, h * 0.17);
}
