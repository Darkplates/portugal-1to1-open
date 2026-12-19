import { triangulateRings } from '../../ground/polygons.js';
import { archCurve, battlements, finial, hipRoof, portal, series } from '../geometry.js';
import { improveLongTriangles } from './triangulation-quality.js';

export const TAU = Math.PI * 2;
export const SIDES = [-1, 1];
export const circle = (count, fn) => series(count, 0, TAU / count).map(fn);
export const choose = (parts, role) => parts.filter(part => part.role === role);
export const one = (parts, role) => parts.find(part => part.role === role);
const capRepairs = new Set([
  'sao-vicente-de-fora', 'palacio-de-sao-bento', 'gare-do-oriente',
  'estacao-de-santa-apolonia', 'museu-nacional-dos-coches', 'altice-arena',
]);

export function bounds(points) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of points) {
    x0 = Math.min(x0, x); z0 = Math.min(z0, z);
    x1 = Math.max(x1, x); z1 = Math.max(z1, z);
  }
  return { x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, x0, x1, z0, z1 };
}

export function signedArea(ring) {
  return ring.reduce((area, [x, z], i) => {
    const [ex, ez] = ring[(i + 1) % ring.length];
    return area + (x * ez - z * ex) / 2;
  }, 0);
}

export function shells(part) {
  const groups = [];
  for (const ring of part.points) {
    if (signedArea(ring) < 0 || !groups.length) groups.push([ring]);
    else groups.at(-1).push(ring);
  }
  return groups;
}

export function triangle(g, key, a, b, c) {
  if (!g.surfaces.has(key)) g.surfaces.set(key, { positions: [], uvs: [] });
  const { positions, uvs } = g.surfaces.get(key);
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  if (Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) < 1e-7) return;
  for (const p of [a, b, c]) {
    positions.push(...p);
    uvs.push((p[0] + p[2] * 0.73) / 4, (p[1] + p[2] * 0.59) / 4);
  }
}

export function quad(g, key, a, b, c, d) {
  triangle(g, key, a, b, c);
  triangle(g, key, a, c, d);
}

export function flushSurfaces(g) {
  for (const [key, { positions, uvs }] of g.surfaces) {
    if (!positions.length) continue;
    if (capRepairs.has(g.landmarkId)) improveLongTriangles(positions, uvs);
    const { BufferGeometry, Float32BufferAttribute } = g.THREE;
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
    geometry.computeVertexNormals();
    g.mesh(key, geometry);
  }
  g.surfaces.clear();
}

export function cap(g, key, rings, y) {
  const { points, indices } = triangulateRings(g.flattenSurveyRings ? rings.map(ring => ring.flat()) : rings);
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.slice(i, i + 3).map(index => points[index]);
    const vertices = [a, b, c].map(([x, z]) => [x, typeof y === 'function' ? y(x, z) : y, z]);
    if (signedArea([a, b, c]) > 0) vertices.reverse();
    triangle(g, key, ...vertices);
  }
}

function perimeter(g, material, ring, y0, top) {
  for (let i = 0; i < ring.length; i++) {
    const [x, z] = ring[i], [ex, ez] = ring[(i + 1) % ring.length];
    quad(g, material, [x, y0, z], [ex, y0, ez], [ex, top(ex, ez), ez], [x, top(x, z), z]);
  }
}

/** Footprint-conforming walls and roof. The top may vary across the survey. */
export function solid(g, part, sides, y, height, roof = sides, roofRise = 0) {
  const plan = bounds(part.points.flat());
  const top = (x, z) => y + height + roofRise * (1 - Math.min(1, Math.abs(
    plan.d > plan.w ? (x - plan.x) / (plan.w / 2) : (z - plan.z) / (plan.d / 2),
  )));
  for (const rings of shells(part)) {
    for (const ring of rings) perimeter(g, sides, ring, y, top);
    cap(g, roof, rings, top);
  }
}

export function facade(part) {
  // Choose the most prominent elevation across the forward half of the plan.
  const ring = part.points[0];
  const box = bounds(ring);
  let best = { x: box.x, z: box.z1, w: box.w, yaw: 0 }, score = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x, z] = ring[i], [ex, ez] = ring[(i + 1) % ring.length];
    const dx = ex - x, dz = ez - z, midZ = (z + ez) / 2;
    if (dx <= 0 || Math.abs(dz) > dx * 0.25 || midZ < box.z - box.d * 0.12) continue;
    const weight = dx * (0.65 + 0.35 * (midZ - box.z0) / box.d);
    if (weight <= score) continue;
    score = weight;
    best = { x: (x + ex) / 2, z: midZ, w: Math.hypot(dx, dz), yaw: -Math.atan2(dz, dx) };
  }
  return best;
}

export function windows(g, part, key, levels, { from = 2.2, spacing = 3.6, pitch = 3.4, width = 1.25, height = 1.8, frame } = {}) {
  if (g.detail === 0) return;
  for (const group of shells(part)) for (const ring of group) {
    for (let i = 0; i < ring.length; i++) {
      const [x, z] = ring[i], [ex, ez] = ring[(i + 1) % ring.length];
      const dx = ex - x, dz = ez - z, length = Math.hypot(dx, dz);
      if (length < width * 2.7) continue;
      const count = Math.max(1, Math.floor(length / (pitch * (g.detail === 1 ? 1.5 : 1))));
      const yaw = -Math.atan2(dz, dx);
      for (let j = 0; j < count; j++) {
        const t = (j + 0.5) / count;
        const px = x + dx * t - dz / length * 0.068;
        const pz = z + dz * t + dx / length * 0.068;
        for (let floor = 0; floor < levels; floor++) {
          const y = from + floor * spacing;
          if (frame && g.detail >= 2) {
            g.box(frame, px, y - 0.12, pz, width + 0.29, height + 0.24, 0.12, yaw);
          }
          g.box(key, px - dz / length * 0.065, y, pz + dx / length * 0.065, width, height, 0.079, yaw);
        }
      }
    }
  }
}

export function bands(g, part, key, heights, width = 0.24) {
  for (const rings of shells(part)) for (const ring of rings) {
    for (const y of heights) {
      const path = ring.map(([x, z]) => [x, y, z]);
      g.chain(key, [...path, path[0]], width, width);
    }
  }
}

export function pediment(g, key, x, y, z, width, rise, depth, broken = false) {
  const half = width / 2;
  const points = broken
    ? [[-half, y], [-half * 0.14, y + rise], [half * 0.14, y + rise], [half, y]]
    : [[-half, y], [0, y + rise], [half, y]];
  g.profile(key, points, z, depth, 0, x);
  g.chain(key, points.map(([px, py]) => [px + x, py, z + depth * 0.48]), 0.29);
  g.box(key, x, y - 0.33, z, width * 1.06, 0.38, depth * 1.15);
}

export function columns(g, key, x, y, z, span, height, count, radius, sides = 12) {
  for (let i = 0; i < count; i++) {
    const px = x + (i / (count - 1) - 0.5) * span;
    g.box(key, px, y, z, radius * 2.65, 0.43, radius * 2.65);
    g.cylinder(key, px, y + 0.43, z, radius, height - 0.77, sides, 0.83);
    g.box(key, px, y + height - 0.34, z, radius * 2.62, 0.34, radius * 2.62);
  }
}

export function steps(g, key, x, z, width, height, depth, count = 8) {
  for (let i = 0; i < count; i++) {
    g.box(key, x, 0, z + depth * (i + 0.5) / count, width, height * (1 - i / count), depth / count + 0.015);
  }
}

export function cross(g, key, x, y, z, height) {
  g.box(key, x, y, z, height * 0.09, height, height * 0.09);
  g.box(key, x, y + height * 0.61, z, height * 0.61, height * 0.08, height * 0.08);
}

export function dome(g, key, ribs, x, y, z, radius, rise, { ribCount = 8, tip = 0.12, segments = 10 } = {}) {
  const outline = series(segments + 1, 0, Math.PI / (2 * segments)).map(t => [
    radius * (tip + (1 - tip) * Math.cos(t)), rise * Math.sin(t),
  ]);
  g.lathe(key, x, y, z, outline, 12 + g.detail * 8);
  if (g.detail > 0 && ribs) for (const angle of series(ribCount, 0, TAU / ribCount)) {
    g.chain(ribs, outline.map(([r, h]) => [x + r * Math.cos(angle), y + h, z + r * Math.sin(angle)]),
      Math.max(0.055, radius * 0.015), Math.max(0.055, radius * 0.015));
  }
}

export function drum(g, key, glass, x, y, z, r, h, count = 8) {
  g.cylinder(key, x, y, z, r, h, count * 2);
  for (let i = 0; i < count; i++) {
    const a = i * TAU / count + Math.PI / (count * 2);
    const edge = r * 0.986;
    g.box(glass, x + Math.sin(a) * edge, y + h * 0.21, z + Math.cos(a) * edge, r * 0.31, h * 0.57, 0.16, a);
  }
  g.cylinder(key, x, y + h - 0.32, z, r * 1.055, 0.32, count * 2);
}

export function tower(g, stone, dark, roof, x, z, width, depth, y, height, capHeight = 0) {
  const wall = height - capHeight;
  g.box(stone, x, y, z, width, wall * 0.72, depth);
  g.box(stone, x, y + wall * 0.71, z, width * 1.07, 0.45, depth * 1.07);
  g.box(dark, x, y + wall * 0.73, z, width * 0.75, wall * 0.25, depth * 0.75);
  for (const a of SIDES) for (const b of SIDES) {
    g.box(stone, x + a * width * 0.39, y + wall * 0.73, z + b * depth * 0.39,
      width * 0.23, wall * 0.27, depth * 0.23);
  }
  g.box(stone, x, y + wall * 0.96, z, width * 1.09, wall * 0.04, depth * 1.09);
  if (capHeight) hipRoof(g, roof, x, y + wall, z, width * 1.02, depth * 1.02, capHeight, 0);
}

export function clock(g, stone, dark, x, y, z, r) {
  const face = circle(24, a => [x + r * Math.cos(a), y + r * Math.sin(a)]);
  g.profile(stone, face, z, 0.18);
  if (g.detail === 0) return;
  for (const a of series(12, 0, TAU / 12)) {
    g.beam(dark, [x + r * 0.72 * Math.cos(a), y + r * 0.72 * Math.sin(a), z + 0.12],
      [x + r * 0.89 * Math.cos(a), y + r * 0.89 * Math.sin(a), z + 0.12], r * 0.045);
  }
  g.chain(dark, [[x - r * 0.54, y - r * 0.21, z + 0.14], [x, y, z + 0.14],
    [x + r * 0.49, y + r * 0.49, z + 0.14]], r * 0.065);
}

export function ramparts(g, key, line, y, h, width, crenellated = true) {
  let offset = 0;
  for (let i = 1; i < line.length; i++) {
    const [x, z] = line[i - 1], [ex, ez] = line[i];
    const length = Math.hypot(ex - x, ez - z);
    if (length < 0.03) continue;
    const base = typeof y === 'function' ? y((x + ex) / 2, (z + ez) / 2) : y;
    const yaw = -Math.atan2(ez - z, ex - x);
    g.box(key, (x + ex) / 2, base, (z + ez) / 2, length + width * 0.16, h, width, yaw);
    if (crenellated) {
      const step = g.detail >= 2 ? 2 : 3.1;
      for (let d = offset; d < length; d += step) {
        g.box(key, x + (ex - x) * d / length, base + h, z + (ez - z) * d / length, 1.04, 0.95, width * 0.64, yaw);
      }
      offset = (offset - length % step + step) % step;
    }
  }
}

export function fortifiedTower(g, stone, part, y, h) {
  solid(g, part, stone, y, h - 1.55);
  const ring = part.points[0];
  ramparts(g, stone, [...ring, ring[0]], y + h - 1.55, 0.6, 0.53);
}

export { archCurve, battlements, finial, hipRoof, portal, series };
