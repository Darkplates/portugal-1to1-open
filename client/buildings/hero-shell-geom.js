// Geometry helpers for the hero-detail wall shell and roof (hero-shell.js, hero-shell-roof.js).
//
// Every point is in plan metres with height: [east, north, up]. Normals are given in the same
// frame and converted to the mesh frame (east, up, south) when a vertex is written. Faces are
// wound from the normal they are given, so callers only say which way a surface looks.

export const unitHash = (h) => (h >>> 0) / 4294967296;

// Smooth value noise in [0, 1] over plan and height, for mottling stone and render.
export function mottle(x, y, z, cell = .35) {
  const fx = x / cell, fy = y / cell, fz = z / cell;
  const ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
  const tx = fx - ix, ty = fy - iy, tz = fz - iz;
  const h = (a, b, c) => ((Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) >>> 0) % 1009 / 1008;
  const lerp = (a, b, t) => a + (b - a) * t * t * (3 - 2 * t);
  const plane = k => lerp(lerp(h(ix, iy, k), h(ix + 1, iy, k), tx), lerp(h(ix, iy + 1, k), h(ix + 1, iy + 1, k), tx), ty);
  return lerp(plane(iz), plane(iz + 1), tz);
}

export function mixHex(a, b, t) {
  const r = (a >> 16 & 255) * (1 - t) + (b >> 16 & 255) * t;
  const g = (a >> 8 & 255) * (1 - t) + (b >> 8 & 255) * t;
  const l = (a & 255) * (1 - t) + (b & 255) * t;
  return Math.round(r) << 16 | Math.round(g) << 8 | Math.round(l);
}

export function shadeHex(color, factor) {
  const f = Math.max(0, factor);
  const r = Math.min(255, Math.round((color >> 16 & 255) * f));
  const g = Math.min(255, Math.round((color >> 8 & 255) * f));
  const b = Math.min(255, Math.round((color & 255) * f));
  return r << 16 | g << 8 | b;
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export function normalize(v) {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l > 1e-9 ? [v[0] / l, v[1] / l, v[2] / l] : [0, 0, 1];
}

// A writer over one Mesh of build.js. `color` sets the colour of everything written until changed.
export class Writer {
  constructor(mesh) {
    this.mesh = mesh;
    this.color = 0xd8d0bc;
    this.triangles = 0;
  }

  vertex(p, n) {
    const i = this.mesh.count;
    this.mesh.vertex(p[0], p[1], p[2], n[0], n[2], -n[1], p[0] + p[2] * .37, p[1] + p[2] * .61);
    return i;
  }

  // `tint`, when set, darkens or lightens each vertex by its position (damp, soot, mottling).
  paint(start) {
    this.mesh.colorVertices(start, this.color);
    if (!this.tint) return;
    const { positions, colors } = this.mesh;
    for (let i = start; i < this.mesh.count; i++) {
      const f = this.tint(positions[i * 3], -positions[i * 3 + 2], positions[i * 3 + 1]);
      for (let k = 0; k < 3; k++) colors[i * 3 + k] = Math.max(0, Math.min(255, Math.round(colors[i * 3 + k] * f)));
    }
  }

  // A polygon fan (convex) with one normal; wound to face `n`.
  poly(points, n) {
    if (points.length < 3) return;
    const geometric = cross(sub(points[1], points[0]), sub(points[2], points[0]));
    const flip = dot(geometric, n) < 0;
    this.mesh.reserve(points.length, (points.length - 2) * 3);
    const start = this.mesh.count;
    for (const p of points) this.vertex(p, n);
    for (let i = 2; i < points.length; i++) {
      if (flip) this.mesh.tri(start, start + i, start + i - 1);
      else this.mesh.tri(start, start + i - 1, start + i);
    }
    this.triangles += points.length - 2;
    this.paint(start);
  }

  // A quad or polygon whose normal is taken from its own corners; `hint` picks the side.
  facet(points, hint) {
    let n = [0, 0, 0];
    for (let i = 1; i + 1 < points.length; i++) {
      const c = cross(sub(points[i], points[0]), sub(points[i + 1], points[0]));
      n = [n[0] + c[0], n[1] + c[1], n[2] + c[2]];
    }
    n = normalize(n);
    if (dot(n, hint) < 0) n = [-n[0], -n[1], -n[2]];
    this.poly(points, n);
  }

  // A strip of quads between two rows of points with per-vertex normals (smooth surfaces).
  // `side` is a vector the surface faces, used only to choose the winding.
  grid(rowA, rowB, normalsA, normalsB, side) {
    const n = rowA.length;
    if (n < 2) return;
    this.mesh.reserve(n * 2, (n - 1) * 6);
    const start = this.mesh.count;
    for (let i = 0; i < n; i++) { this.vertex(rowA[i], normalsA[i]); this.vertex(rowB[i], normalsB[i]); }
    const geometric = cross(sub(rowA[1], rowA[0]), sub(rowB[0], rowA[0]));
    const probe = side ?? normalsA[0];
    const flip = dot(geometric, probe) < 0;
    for (let i = 0; i + 1 < n; i++) {
      const a = start + i * 2, b = a + 1, c = a + 2, d = a + 3;
      if (flip) { this.mesh.tri(a, b, c); this.mesh.tri(c, b, d); }
      else { this.mesh.tri(a, c, b); this.mesh.tri(c, d, b); }
    }
    this.triangles += (n - 1) * 2;
    this.paint(start);
  }
}

// A wall frame: origin `a`, unit `u` along the wall, outward `o`, all in plan.
export function wallFrame(a, ux, uy) {
  return { a, ux, uy, ox: uy, oy: -ux };
}

export function at(w, u, d, z) {
  return [w.a[0] + w.ux * u + w.ox * d, w.a[1] + w.uy * u + w.oy * d, z];
}

// World normal for a (along, out, up) direction in a wall frame.
export function frameNormal(w, nu, nd, nz) {
  return normalize([w.ux * nu + w.ox * nd, w.uy * nu + w.oy * nd, nz]);
}

// Profile helpers. A profile is a list of strips; a strip is a list of [d, z] points that form a
// smooth surface. Strips meet at hard edges. Points run from the bottom at the wall, out, up and
// back to the wall at the top, so the material is always on the same side.
export const P = {
  line: (d0, z0, d1, z1) => [[d0, z0], [d1, z1]],
  // Arc around (cd, cz) of radius r from angle a0 to a1 (radians, 0 = outward, pi/2 = up).
  arc(cd, cz, r, a0, a1, steps = 6) {
    const out = [];
    for (let i = 0; i <= steps; i++) {
      const t = a0 + (a1 - a0) * i / steps;
      out.push([cd + Math.cos(t) * r, cz + Math.sin(t) * r]);
    }
    return out;
  },
};

// Builds a closed profile from a list of strips joined end to end.
export function profileFrom(strips) {
  return strips.filter(s => s.length >= 2);
}

function stripNormals(strip) {
  const segs = [];
  for (let i = 0; i + 1 < strip.length; i++) {
    const dd = strip[i + 1][0] - strip[i][0], dz = strip[i + 1][1] - strip[i][1];
    const l = Math.hypot(dd, dz) || 1;
    segs.push([dz / l, -dd / l]);
  }
  return strip.map((_, i) => {
    const a = segs[Math.max(0, i - 1)], b = segs[Math.min(segs.length - 1, i)];
    const n = [a[0] + b[0], a[1] + b[1]];
    const l = Math.hypot(n[0], n[1]) || 1;
    return [n[0] / l, n[1] / l];
  });
}

// Extrudes `profile` (strips of [d, z] offsets, z relative to `base`) along a wall frame from u0 to
// u1. `t0`/`t1` mitre the ends: a point at depth d starts at u0 - t0 * d and ends at u1 + t1 * d.
// Ends are capped on their mitre plane.
export function extrude(out, w, u0, u1, profile, base, { t0 = 0, t1 = 0, caps = true, z0 = 0, z1 = 0 } = {}) {
  if (u1 - u0 < .01) return;
  // z0 / z1: extra height at each end, for courses that follow a slope.
  for (const strip of profile) {
    const normals = stripNormals(strip);
    const rowA = strip.map(([d, z]) => at(w, u0 - t0 * d, d, base + z + z0));
    const rowB = strip.map(([d, z]) => at(w, u1 + t1 * d, d, base + z + z1));
    const na = normals.map(([nd, nz]) => frameNormal(w, 0, nd, nz));
    out.grid(rowA, rowB, na, na, na[0]);
  }
  if (!caps) return;
  // Caps: the profile is closed against the wall (d = 0) and is z-monotone strip by strip.
  const points = profile.flat();
  for (const [end, u, t] of [[0, u0, t0], [1, u1, t1]]) {
    const sign = end ? 1 : -1;
    const n = frameNormal(w, sign, -t, 0);
    const lift = end ? z1 : z0;
    for (let i = 0; i + 1 < points.length; i++) {
      const [da, za] = points[i], [db, zb] = points[i + 1];
      if (Math.abs(zb - za) < 1e-4 && Math.abs(db - da) < 1e-4) continue;
      const pu = d => end ? u + t * d : u - t * d;
      const quad = [at(w, pu(da), da, base + za + lift), at(w, pu(db), db, base + zb + lift),
        at(w, pu(0), 0, base + zb + lift), at(w, pu(0), 0, base + za + lift)];
      if (Math.abs(zb - za) < 1e-4) continue;
      out.facet(quad, n);
    }
  }
}

// A box against the wall frame: from u0..u1 along, d0..d1 out, z0..z1 up. The face against the
// wall (d0) is left open when `back` is false.
export function frameBox(out, w, u0, u1, d0, d1, z0, z1, { back = false, bottom = true } = {}) {
  if (u1 - u0 < .002 || d1 - d0 < .002 || z1 - z0 < .002) return;
  const p = (u, d, z) => at(w, u, d, z);
  out.facet([p(u0, d1, z0), p(u1, d1, z0), p(u1, d1, z1), p(u0, d1, z1)], frameNormal(w, 0, 1, 0));
  out.facet([p(u0, d0, z1), p(u0, d1, z1), p(u1, d1, z1), p(u1, d0, z1)], [0, 0, 1]);
  if (bottom) out.facet([p(u0, d0, z0), p(u1, d0, z0), p(u1, d1, z0), p(u0, d1, z0)], [0, 0, -1]);
  out.facet([p(u0, d0, z0), p(u0, d1, z0), p(u0, d1, z1), p(u0, d0, z1)], frameNormal(w, -1, 0, 0));
  out.facet([p(u1, d0, z0), p(u1, d0, z1), p(u1, d1, z1), p(u1, d1, z0)], frameNormal(w, 1, 0, 0));
  if (back) out.facet([p(u0, d0, z0), p(u0, d0, z1), p(u1, d0, z1), p(u1, d0, z0)], frameNormal(w, 0, -1, 0));
}

// A dressed block with chamfered arrises: the full face at depth d - c, the face proper inset by
// c at depth d. Sides run back to the wall plane so recessed joints read as gaps.
export function chamferBlock(out, w, u0, u1, z0, z1, d, c, sides = true) {
  if (u1 - u0 < .03 || z1 - z0 < .03) return;
  c = Math.min(c, (u1 - u0) * .3, (z1 - z0) * .3, d * .9);
  const p = (u, dd, z) => at(w, u, dd, z);
  const dc = d - c;
  const front = [p(u0 + c, d, z0 + c), p(u1 - c, d, z0 + c), p(u1 - c, d, z1 - c), p(u0 + c, d, z1 - c)];
  out.facet(front, frameNormal(w, 0, 1, 0));
  const ring = [p(u0, dc, z0), p(u1, dc, z0), p(u1, dc, z1), p(u0, dc, z1)];
  const dirs = [frameNormal(w, 0, 1, -1), frameNormal(w, 1, 1, 0), frameNormal(w, 0, 1, 1), frameNormal(w, -1, 1, 0)];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    out.facet([ring[i], ring[j], front[j], front[i]], dirs[i]);
  }
  if (!sides) return;
  const back = [p(u0, -.01, z0), p(u1, -.01, z0), p(u1, -.01, z1), p(u0, -.01, z1)];
  const sideDirs = [[0, 0, -1], frameNormal(w, 1, 0, 0), [0, 0, 1], frameNormal(w, -1, 0, 0)];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    out.facet([back[i], back[j], ring[j], ring[i]], sideDirs[i]);
  }
}

// A flat stone of any convex outline in the wall plane ([u, z] corners), raised to depth d with
// a chamfer of c (the face is the outline shrunk towards its centre).
export function wallSlab(out, w, outline, d, c) {
  const cu = outline.reduce((s, p) => s + p[0], 0) / outline.length;
  const cz = outline.reduce((s, p) => s + p[1], 0) / outline.length;
  const ring = outline.map(([u, z]) => at(w, u, d - c, z));
  const front = outline.map(([u, z]) => {
    const du = u - cu, dz = z - cz, l = Math.hypot(du, dz) || 1;
    const k = Math.max(0, 1 - c / l);
    return at(w, cu + du * k, d, cz + dz * k);
  });
  const back = outline.map(([u, z]) => at(w, u, -.01, z));
  out.facet(front, frameNormal(w, 0, 1, 0));
  const n = outline.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const eu = outline[j][0] - outline[i][0], ez = outline[j][1] - outline[i][1];
    // Outward in the wall plane for a counter-clockwise outline (u right, z up).
    const side = [ez, -eu];
    const hint = frameNormal(w, side[0], .4, side[1]);
    out.facet([ring[i], ring[j], front[j], front[i]], hint);
    out.facet([back[i], back[j], ring[j], ring[i]], frameNormal(w, side[0], 0, side[1]));
  }
}

// A cylinder (or tube section) between two points with radius r and n sides; capped ends optional.
export function cylinder(out, a, b, r, n = 8, { caps = true, r1 = r } = {}) {
  const axis = sub(b, a);
  const len = Math.hypot(...axis);
  if (len < 1e-4) return;
  const k = axis.map(v => v / len);
  const helper = Math.abs(k[2]) < .9 ? [0, 0, 1] : [1, 0, 0];
  const e1 = normalize(cross(k, helper)), e2 = cross(k, e1);
  const ringA = [], ringB = [], normals = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
    const dir = [e1[0] * c + e2[0] * s, e1[1] * c + e2[1] * s, e1[2] * c + e2[2] * s];
    normals.push(dir);
    ringA.push([a[0] + dir[0] * r, a[1] + dir[1] * r, a[2] + dir[2] * r]);
    ringB.push([b[0] + dir[0] * r1, b[1] + dir[1] * r1, b[2] + dir[2] * r1]);
  }
  out.grid(ringA, ringB, normals, normals, normals[0]);
  if (caps) {
    out.poly(ringB.slice(0, n), k);
    out.poly(ringA.slice(0, n).reverse(), [-k[0], -k[1], -k[2]]);
  }
}

// Plan box with an arbitrary heading (ux, uy), centred at (x, y), from z0 to z1.
export function planBox(out, x, y, ux, uy, length, width, z0, z1, { bottom = false } = {}) {
  const w = wallFrame([x - ux * length / 2 + uy * width / 2, y - uy * length / 2 - ux * width / 2], ux, uy);
  frameBox(out, w, 0, length, -width, 0, z0, z1, { back: true, bottom });
}

// Spans of [0, length] left after removing `blocks` ([from, to] pairs), at least `minimum` long.
export function remaining(length, blocks, minimum) {
  let spans = [[0, length]];
  for (const [from, to] of blocks) {
    const next = [];
    for (const [s0, s1] of spans) {
      if (to <= s0 || from >= s1) next.push([s0, s1]);
      else {
        if (from > s0) next.push([s0, from]);
        if (to < s1) next.push([to, s1]);
      }
    }
    spans = next;
  }
  return spans.filter(([s0, s1]) => s1 - s0 >= minimum);
}
