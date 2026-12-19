import { triangulatePolygon } from '../buildings/polygon.js';

const LINEAR = Uint8Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return Math.round(255 * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
});

export function shade(rgb, factor) {
  const c = value => Math.min(255, Math.round(value * factor));
  return (c(rgb >> 16) << 16) | (c((rgb >> 8) & 255) << 8) | c(rgb & 255);
}

export function point(f, u, h, v) {
  return [f.x + u * f.tx + v * f.nx, h, -(f.y + u * f.ty + v * f.ny)];
}

export class Batch {
  positions = [];
  normals = [];
  colors = [];
  indices = [];
  rotors = [];
  rotor = null;
  masonry = [];
  stone = 0;

  get triangles() { return this.indices.length / 3; }

  checkpoint() { return [this.positions.length, this.indices.length, this.rotors.length]; }

  restore([vertices, indices, rotors]) {
    this.positions.length = this.normals.length = this.colors.length = vertices;
    this.indices.length = indices;
    this.rotors.length = rotors;
    this.masonry.length = Math.min(this.masonry.length, vertices / 3);
  }

  withStone(stone, emit) {
    const previous = this.stone;
    this.stone = stone;
    try { return emit(); }
    finally { this.stone = previous; }
  }

  face(color, vertices, triangles) {
    const [a, b, c] = vertices;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const length = Math.hypot(nx, ny, nz);
    if (!Number.isFinite(length) || length < 1e-8) return;
    const start = this.positions.length / 3;
    const r = LINEAR[color >> 16], g = LINEAR[(color >> 8) & 255], b0 = LINEAR[color & 255];
    for (const vertex of vertices) {
      this.positions.push(...vertex);
      this.normals.push(nx / length, ny / length, nz / length);
      this.colors.push(r, g, b0);
      if (this.rotor) this.rotors.push(...this.rotor);
      if (this.stone) this.masonry[this.positions.length / 3 - 1] = this.stone;
    }
    if (triangles) {
      for (const i of triangles) this.indices.push(start + i);
    } else {
      for (let i = 1; i < vertices.length - 1; i++) this.indices.push(start, start + i, start + i + 1);
    }
  }

  finish(key, stoneOrigin) {
    const mesh = { key, positions: Float32Array.from(this.positions), normals: Float32Array.from(this.normals),
      colors: Uint8Array.from(this.colors), indices: Uint32Array.from(this.indices) };
    if (this.rotors.length) {
      const pivot = new Float32Array(this.rotors.length * 2 / 3);
      const axis = new Float32Array(this.rotors.length / 3);
      for (let i = 0, j = 0; i < this.rotors.length; i += 6, j++) {
        pivot.set(this.rotors.slice(i, i + 4), j * 4);
        axis[j * 2] = this.rotors[i + 4];
        axis[j * 2 + 1] = this.rotors[i + 5];
      }
      mesh.attrs = {
        aHeritagePivot: { array: pivot, itemSize: 4 },
        aHeritageAxis: { array: axis, itemSize: 2 },
      };
    }
    if (stoneOrigin) {
      const stones = new Float32Array(this.positions.length);
      const [x, z] = stoneOrigin;
      for (let i = 0; i < this.masonry.length; i++) {
        if (!this.masonry[i]) continue;
        const k = i * 3;
        stones[k] = this.masonry[i];
        stones[k + 1] = x;
        stones[k + 2] = z;
      }
      (mesh.attrs ??= {}).aHeritageStone = { array: stones, itemSize: 3 };
    }
    return mesh;
  }
}

export function box(batch, f, u0, u1, h0, h1, v0, v1, color) {
  if (u1 <= u0 || h1 <= h0 || v1 <= v0) return;
  const a = point(f, u0, h0, v0), b = point(f, u1, h0, v0);
  const c = point(f, u1, h1, v0), d = point(f, u0, h1, v0);
  const e = point(f, u0, h0, v1), g = point(f, u1, h0, v1);
  const j = point(f, u1, h1, v1), k = point(f, u0, h1, v1);
  batch.face(color, [e, g, j, k]);
  batch.face(color, [b, a, d, c]);
  batch.face(shade(color, 0.98), [a, e, k, d]);
  batch.face(shade(color, 0.98), [g, b, c, j]);
  batch.face(shade(color, 1.025), [k, j, c, d]);
  batch.face(color, [a, b, g, e]);
}

/** Extrude a CCW profile in the façade plane. */
export function prism(batch, f, profile, back, front, color, concave = false) {
  const a = profile.map(([u, h]) => point(f, u, h, back));
  const b = profile.map(([u, h]) => point(f, u, h, front));
  const n = profile.length;
  if (concave) {
    const triangulation = triangulatePolygon(profile.flat());
    if (!triangulation) return;
    const vertices = triangulation.points;
    const frontPoints = vertices.map(([u, h]) => point(f, u, h, front));
    const backPoints = vertices.map(([u, h]) => point(f, u, h, back));
    // Faces of a concave profile share a normal fixed by the first ear.
    for (let i = 0; i < triangulation.indices.length; i += 3) {
      const [j, k, l] = triangulation.indices.slice(i, i + 3);
      batch.face(color, [frontPoints[j], frontPoints[k], frontPoints[l]]);
      batch.face(color, [backPoints[l], backPoints[k], backPoints[j]]);
    }
  } else {
    batch.face(color, b);
    batch.face(color, [...a].reverse());
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    batch.face(shade(color, 0.97), [a[i], a[j], b[j], b[i]]);
  }
}

export function lathe(batch, f, profile, sides, color, u = 0, v = 0) {
  for (let j = 1; j < profile.length; j++) {
    const [r0, h0] = profile[j - 1], [r1, h1] = profile[j];
    if (r0 === 0 && r1 === 0) continue;
    for (let i = 0; i < sides; i++) {
      const a = i * Math.PI * 2 / sides, b = (i + 1) * Math.PI * 2 / sides;
      const p = (r, h, t) => point(f, u + r * Math.cos(t), h, v + r * Math.sin(t));
      const A = p(r0, h0, a), B = p(r0, h0, b), C = p(r1, h1, b), D = p(r1, h1, a);
      const tint = shade(color, 0.96 + (i % 5) * 0.017);
      if (r0 === 0) batch.face(tint, [A, D, C]);
      else if (r1 === 0) batch.face(tint, [A, C, B]);
      else batch.face(tint, [A, D, C, B]);
    }
  }
}

export function beam(batch, f, ax, ay, bx, by, width, back, front, color) {
  const length = Math.hypot(bx - ax, by - ay);
  if (length < 0.001) return;
  const dx = (by - ay) * width / (2 * length), dy = (ax - bx) * width / (2 * length);
  prism(batch, f, [[ax + dx, ay + dy], [bx + dx, by + dy], [bx - dx, by - dy], [ax - dx, ay - dy]],
    back, front, color);
}

export function arch(batch, f, u, spring, radius, thickness, back, front, color, steps) {
  for (let i = 0; i < steps; i++) {
    const a = i * Math.PI / steps, b = (i + 1) * Math.PI / steps;
    const at = (r, t) => [u + r * Math.cos(t), spring + r * Math.sin(t)];
    // Adjacent voussoirs share the radial cut. Only expose the two springing ends.
    const corners = [at(radius, a), at(radius + thickness, a), at(radius + thickness, b), at(radius, b)];
    const p = corners.map(([x, h]) => point(f, x, h, front));
    const q = corners.map(([x, h]) => point(f, x, h, back));
    const tint = shade(color, 0.96 + (i % 3) * 0.035);
    batch.face(tint, p);
    batch.face(tint, [q[3], q[2], q[1], q[0]]);
    for (let j = 0; j < 4; j++) {
      if ((j === 0 && i) || (j === 2 && i < steps - 1)) continue;
      const k = (j + 1) % 4;
      batch.face(tint, [q[j], q[k], p[k], p[j]]);
    }
  }
}
