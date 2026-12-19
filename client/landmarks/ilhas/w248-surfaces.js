import { triangulatePolygon } from '../../buildings/polygon.js';
import { emit } from './mesh.js';

export function heightOn(grid, x, z) {
  const { step, w, h, values } = grid;
  const u = Math.max(0, Math.min(w - 1, (x - grid.x) / step));
  const v = Math.max(0, Math.min(h - 1, (z - grid.z) / step));
  const i = Math.min(w - 2, Math.floor(u)), j = Math.min(h - 2, Math.floor(v));
  const at = i + w * j, tx = u - i, tz = v - j;
  const a = values[at] + (values[at + 1] - values[at]) * tx;
  const b = values[at + w] + (values[at + w + 1] - values[at + w]) * tx;
  return (a + (b - a) * tz) / 100;
}

export function surface() {
  return { positions: [], uvs: [] };
}

export function triangle(out, a, b, c) {
  for (const point of [a, b, c]) {
    out.positions.push(...point);
    out.uvs.push(point[0] * .38, (point[1] + point[2]) * .38);
  }
}

export function quad(out, a, b, c, d) {
  triangle(out, a, b, c);
  triangle(out, a, c, d);
}

export function emitSurface(g, material, out, name) {
  const mesh = emit(g, material, out.positions, out.uvs);
  if (mesh) mesh.name = name;
  return mesh;
}

/** Split a mapped top surface before grading it over a baked height lattice. */
export function polygonSurface(out, rings, height, spacing = Infinity) {
  const [outer, ...holes] = rings;
  const polygon = triangulatePolygon(outer.flat(), holes.map(hole => hole.flat()));
  if (!polygon) throw new Error('Invalid surveyed surface');
  const { indices, points } = polygon;
  const lift = ([x, z]) => [x, height(x, z), z];
  const faces = [];
  for (let i = 0; i < indices.length; i += 3) {
    faces.push([points[indices[i + 2]], points[indices[i + 1]], points[indices[i]]]);
  }
  while (faces.length) {
    const face = faces.pop();
    const lengths = face.map(([x, z], i) => {
      const [u, v] = face[(i + 1) % 3];
      return (x - u) ** 2 + (z - v) ** 2;
    });
    const i = lengths.indexOf(Math.max(...lengths));
    if (lengths[i] <= spacing ** 2) {
      triangle(out, ...face.map(lift));
      continue;
    }
    const a = face[i], b = face[(i + 1) % 3], c = face[(i + 2) % 3];
    const p = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    faces.push([a, p, c], [p, b, c]);
  }
}

export function rim(out, ring, top, bottom) {
  for (let i = 0; i < ring.length; i++) {
    const [x, z] = ring[i], [u, v] = ring[(i + 1) % ring.length];
    quad(out, [x, bottom(x, z), z], [u, bottom(u, v), v], [u, top(u, v), v], [x, top(x, z), z]);
  }
}

export function offsetLine(line, offset, rise) {
  return line.map(([x, z, y], i) => {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)];
    const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1;
    return [x - dz / length * offset, y + rise, z + dx / length * offset];
  });
}

export function rail(g, material, path, height = .9, spacing = 2.2, lowerRail = false) {
  const top = path.map(([x, y, z]) => [x, y + height, z]);
  g.chain(material, top, .062);
  if (lowerRail) g.chain(material, path.map(([x, y, z]) => [x, y + height * .48, z]), .049);
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    const count = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / spacing));
    for (let segment = 0; segment < count; segment++) {
      const t = segment / count;
      const at = a.map((v, axis) => v + (b[axis] - v) * t);
      g.box(material, ...at, .058, height, .058);
    }
  }
  g.box(material, ...path.at(-1), .058, height, .058);
}
