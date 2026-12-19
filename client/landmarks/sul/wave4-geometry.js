import { archCurve } from '../geometry.js';
import { triangulatePolygon } from '../../buildings/polygon.js';
import { merlonWall, outline, surface } from './structures.js';
import { wallFoundation } from './wall-foundations.js';

const DEG = Math.PI / 180;
const mix = (a, b, t) => a + (b - a) * t;

export function axes(part, heading) {
  const [x, z] = part.box;
  const angle = part.yaw * DEG;
  const quarter = heading === undefined ? 0 : Math.round((Math.PI - heading * DEG - angle) / (Math.PI / 2));
  const yaw = angle + quarter * Math.PI / 2;
  return { x, z, y: part.center[2], yaw, w: quarter % 2 ? part.depth : part.width,
    d: quarter % 2 ? part.width : part.depth };
}

// Coordinates in the local façade frame. Positive z points towards the street.
export function position(frame, u, v, y = frame.y) {
  const c = Math.cos(frame.yaw), s = Math.sin(frame.yaw);
  return [frame.x + c * u + s * v, y, frame.z - s * u + c * v];
}

export function box(g, material, frame, u, y, v, w, h, d) {
  const [x, base, z] = position(frame, u, v, y);
  g.box(material, x, base, z, w, h, d, frame.yaw);
}

export function pointFrame(point, yaw = 0) {
  const [x, z, y] = point;
  return { x, y, z, yaw };
}

export function closestSegment(points, [x, z], closed = false) {
  let best = null;
  const count = closed ? points.length : points.length - 1;
  for (let i = 0; i < count; i++) {
    const [ax, az, ay] = points[i];
    const [bx, bz, by] = points[(i + 1) % points.length];
    const dx = bx - ax, dz = bz - az, length = Math.hypot(dx, dz);
    if (length < 0.05) continue;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / length ** 2));
    const q = [ax + dx * t, az + dz * t, mix(ay, by, t)];
    const distance = Math.hypot(x - q[0], z - q[1]);
    if (!best || distance < best.distance) best = { i, t, distance, point: q, yaw: -Math.atan2(dz, dx) };
  }
  return best;
}

export function wall(g, material, part, height, thickness, crenels = false, replace) {
  const path = part.rings[0];
  const end = path.at(-1);
  const closed = Math.hypot(path[0][0] - end[0], path[0][1] - end[1]) < 0.05;
  merlonWall(g, material, closed ? path.slice(0, -1) : path, { height, thickness, relief: 1, crenels, closed, replace });
}

export function crown(g, material, part, top, crenels = true) {
  const path = part.rings[0].map(([x, z]) => [x, z, 0]);
  merlonWall(g, material, path, { height: 0.43, thickness: 0.48, base: top, closed: true, crenels, seat: 'wall top' });
}

export function baseOf(part) {
  return Math.min(part.center[2], ...part.rings[0].map(p => p[2])) - 0.25;
}

export function shell(g, material, part, top) {
  const base = baseOf(part);
  outline(g, material, part, base, top - base);
}

// Some OSM wall relations trace both sides of almost-touching curtains. If ear
// clipping rejects the polygon, cap its even-odd fill in strips between edges.
function scanCap(rings, top, vertex) {
  const edges = [], cuts = new Set();
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      cuts.add(a[1]);
      if (a[1] !== b[1]) edges.push(a[1] < b[1] ? [a, b] : [b, a]);
    }
  }
  const slice = ([[ax, az, ay], [bx, bz, by]], z) => {
    const t = (z - az) / (bz - az);
    return [mix(ax, bx, t), z, top(mix(ay, by, t))];
  };
  for (const [i, a] of edges.entries()) {
    for (let j = i + 1; j < edges.length; j++) {
      const b = edges[j];
      const start = Math.max(a[0][1], b[0][1]), end = Math.min(a[1][1], b[1][1]);
      if (end <= start) continue;
      const dx0 = slice(a, start)[0] - slice(b, start)[0];
      const dx1 = slice(a, end)[0] - slice(b, end)[0];
      if (dx0 * dx1 < 0) cuts.add(mix(start, end, dx0 / (dx0 - dx1)));
    }
  }
  const ordered = [...cuts].sort((a, b) => a - b);
  for (let i = 1; i < ordered.length; i++) {
    const start = ordered[i - 1], end = ordered[i], middle = (start + end) / 2;
    if (end - start < 1e-6) continue;
    const active = edges.filter(([a, b]) => a[1] < middle && b[1] > middle)
      .sort((a, b) => slice(a, middle)[0] - slice(b, middle)[0]);
    for (let j = 1; j < active.length; j += 2) {
      const left = active[j - 1], right = active[j];
      const a = slice(left, start), b = slice(left, end);
      const c = slice(right, end), d = slice(right, start);
      if (d[0] - a[0] > 1e-6) for (const p of [a, c, d]) vertex(...p);
      if (c[0] - b[0] > 1e-6) for (const p of [a, b, c]) vertex(...p);
    }
  }
}

export function drapedSolid(g, material, part, top, bottom, replace) {
  const [outer, ...holes] = part.rings.map(ring => ring.flatMap(([x, z]) => [x, z]));
  const triangulated = triangulatePolygon(outer, holes);
  const heights = new Map(part.rings.flat().map(([x, z, y]) => [x + '/' + z, y]));
  const positions = [], uvs = [];
  function vertex(x, z, y) {
    positions.push(x, y, z);
    uvs.push(x / 4, (z + y) / 4);
  }
  if (triangulated) {
    const { points, indices } = triangulated;
    for (let i = 0; i < indices.length; i += 3) {
      for (const index of [indices[i], indices[i + 2], indices[i + 1]]) {
        const [x, z] = points[index];
        vertex(x, z, top(heights.get(x + '/' + z) ?? part.center[2]));
      }
    }
  } else {
    scanCap(part.rings, top, vertex);
  }
  for (const ring of part.rings) {
    for (let i = 0; i < ring.length; i++) {
      const [x, z, y] = ring[i], [u, v, h] = ring[(i + 1) % ring.length];
      if (replace?.(ring,i)) continue;
      const a = [x, bottom(y), z], b = [u, bottom(h), v];
      const profile = wallFoundation(g.landmarkId, a, b) ?? [0, a[1], 1, b[1]];
      for (let j = 0; j < profile.length - 2; j += 2) {
        const section = k => {
          const t = profile[k];
          return [mix(x, u, t), profile[k + 1], mix(z, v, t), mix(top(y), top(h), t)];
        };
        const [px, py, pz, ph] = section(j);
        const [qx, qy, qz, qh] = section(j + 2);
        if (g.landmarkSite === 'muralhas-e-aqueduto-de-serpa' || g.landmarkSite === 'forte-de-sao-clemente') {
          g.traceFoundation?.({ role: 'draped wall', a: [px, py, pz], b: [qx, qy, qz] });
        }
        vertex(px, pz, py); vertex(qx, qz, qy); vertex(qx, qz, qh);
        vertex(px, pz, py); vertex(qx, qz, qh); vertex(px, pz, ph);
      }
    }
  }
  if (positions.length) surface(g, material, positions, uvs);
}

export function splitRidge(triangle, side, across) {
  const output = [];
  for (let i = 0; i < triangle.length; i++) {
    const a = triangle[i], b = triangle[(i + 1) % triangle.length];
    const v = across(a) * side, w = across(b) * side;
    if (v >= 0) output.push(a);
    if ((v > 0 && w < 0) || (v < 0 && w > 0)) {
      const t = v / (v - w);
      output.push([mix(a[0], b[0], t), mix(a[1], b[1], t)]);
    }
  }
  return output;
}

export function roof(g, material, part, eaves, rise) {
  const [outer, ...holes] = part.rings.map(ring => ring.flatMap(([x, z]) => [x, z]));
  const mesh = triangulatePolygon(outer, holes);
  if (!mesh) {
    outline(g, material, part, eaves - 0.06, 0.16);
    return;
  }
  const frame = axes(part);
  const s = Math.sin(frame.yaw), c = Math.cos(frame.yaw);
  const across = ([x, z]) => (x - frame.x) * s + (z - frame.z) * c;
  const y = point => eaves + rise * Math.max(0, 1 - Math.abs(across(point)) / Math.max(0.1, frame.d / 2));
  const positions = [], uvs = [];
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const triangle = mesh.indices.slice(i, i + 3).map(index => mesh.points[index]);
    for (const side of [-1, 1]) {
      const polygon = splitRidge(triangle, side, across);
      for (let k = 2; k < polygon.length; k++) {
        for (const p of [polygon[0], polygon[k], polygon[k - 1]]) {
          positions.push(p[0], y(p), p[1]);
          uvs.push(p[0] / 4, p[1] / 4);
        }
      }
    }
  }
  surface(g, material, positions, uvs);
  const edges = [], edgeUvs = [];
  for (const ring of part.rings) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const va = across(a), vb = across(b);
      const knots = [a];
      if (va * vb < 0) {
        const t = va / (va - vb);
        knots.push([mix(a[0], b[0], t), mix(a[1], b[1], t)]);
      }
      knots.push(b);
      for (let k = 1; k < knots.length; k++) {
        const [ax, az] = knots[k - 1], [bx, bz] = knots[k];
        const floor = eaves - 0.02, ay = y(knots[k - 1]), by = y(knots[k]);
        edges.push(ax, floor, az, bx, by, bz, ax, ay, az, ax, floor, az, bx, floor, bz, bx, by, bz);
        edgeUvs.push(0, 0, 1, (by - floor) / 4, 0, (ay - floor) / 4,
          0, 0, 1, 0, 1, (by - floor) / 4);
      }
    }
  }
  surface(g, material, edges, edgeUvs);
}

export function window(g, trim, dark, frame, x, y, z, w, h) {
  box(g, trim, frame, x, y - 0.12, z, w + 0.28, h + 0.24, 0.14);
  box(g, dark, frame, x, y, z + 0.09, w, h, 0.09);
  box(g, trim, frame, x, y - 0.15, z + 0.14, w + 0.36, 0.13, 0.22);
}

export function archedDoor(g, trim, dark, frame, x, base, z, width, spring, rise, pointed = false) {
  const depth = 0.13;
  const key = 'opening:' + [width, spring, rise, pointed].join(':');
  const profile = [[-width / 2, 0], ...archCurve(width, rise, pointed, g.detail < 2 ? 8 : 14)
    .map(([u, y]) => [u, spring + y]), [width / 2, 0]];
  if (!g.primitives.has(key)) g.primitives.set(key, g.extrude(profile, depth));
  g.instance(dark, key, position(frame, x, z, base), [1, 1, 1], frame.yaw);
  g.chain(trim, profile.map(([u, y]) => position(frame, x + u, z + depth, base + y)), 0.24, 0.19);
}

export function faceProfile(g, material, frame, points, z, depth, offset = 0) {
  const [x, , worldZ] = position(frame, offset, z);
  return g.profile(material, points, worldZ, depth, frame.yaw, x);
}

export function squareTower(g, part, wallMaterial, capMaterial, height, crenels = true) {
  const top = part.center[2] + height;
  shell(g, wallMaterial, part, top - 0.46);
  crown(g, capMaterial, part, top - 0.46, crenels);
}
