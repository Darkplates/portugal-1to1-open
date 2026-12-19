import { triangulateRings } from '../../ground/polygons.js';
import { archCurve, finial, hipRoof, portal, rose, series } from '../geometry.js';
import { wallBase, wallFoot, withWallFoot } from './wall-ground.js';

export { finial, hipRoof, portal, rose, series };

export function dimensions([left, back, right, front]) {
  return { left, back, right, front, w: right - left, d: front - back,
    x: (left + right) / 2, z: (back + front) / 2 };
}

export function rectangle(x, z, w, d) {
  return [[x - w / 2, z - d / 2], [x - w / 2, z + d / 2],
    [x + w / 2, z + d / 2], [x + w / 2, z - d / 2]];
}

function area(ring) {
  return ring.reduce((sum, [x, z], i) => {
    const [nx, nz] = ring[(i + 1) % ring.length];
    return sum + x * nz - z * nx;
  }, 0) / 2;
}

export function triangle(g, material, a, b, c, uv) {
  if (!g.surfaces.has(material)) g.surfaces.set(material, { positions: [], uvs: [] });
  const { positions, uvs } = g.surfaces.get(material);
  positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  if (uv) {
    uvs.push(uv[0][0], uv[0][1], uv[1][0], uv[1][1], uv[2][0], uv[2][1]);
  } else {
    uvs.push((a[0] + a[2]) / 4, (a[0] - a[2] + a[1] * 2) / 8,
      (b[0] + b[2]) / 4, (b[0] - b[2] + b[1] * 2) / 8,
      (c[0] + c[2]) / 4, (c[0] - c[2] + c[1] * 2) / 8);
  }
}

export function quad(g, material, a, b, c, d, uv) {
  triangle(g, material, a, b, c, uv && [uv[0], uv[1], uv[2]]);
  triangle(g, material, a, c, d, uv && [uv[0], uv[2], uv[3]]);
}

export function flushSurfaces(g) {
  const { THREE } = g;
  for (const [material, { positions, uvs }] of g.surfaces) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.computeVertexNormals();
    g.mesh(material, geometry);
  }
}

// OSM outer rings are clockwise in X/Z after transforming the northing.
export function prism(g, material, rings, low, high) {
  const shells = [];
  for (const ring of rings) {
    if (area(ring) < 0 || !shells.length) shells.push([ring]);
    else shells.at(-1).push(ring);
    for (let i = 0; i < ring.length; i++) {
      const [x, z] = ring[i], [nx, nz] = ring[(i + 1) % ring.length];
      if (x === nx && z === nz) continue;
      quad(g, material, [x, low, z], [nx, low, nz], [nx, high, nz], [x, high, z],
        [[0, 0], [Math.hypot(nx - x, nz - z) / 4, 0], [Math.hypot(nx - x, nz - z) / 4, (high - low) / 4],
          [0, (high - low) / 4]]);
    }
  }
  for (const shell of shells) {
    const { points, indices } = triangulateRings(shell.map(ring => ring.flat()));
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = indices.slice(i, i + 3).map(index => points[index]);
      triangle(g, material, [a[0], high, a[1]], [c[0], high, c[1]], [b[0], high, b[1]]);
      triangle(g, material, [a[0], low, a[1]], [b[0], low, b[1]], [c[0], low, c[1]]);
    }
  }
}

export function foundedPrism(g, material, rings, low, high) {
  const at = ([x,z]) => [x,wallFoot(g,x,z,low,high),z];
  if (g.wallBase) for (const ring of rings) for (const [i, p] of ring.entries()) {
    wallBase(g,at(p),at(ring[(i+1)%ring.length]));
  }
  return withWallFoot(g,low,high,()=>prism(g,material,rings,low,high));
}

export function pitched(g, roof, wall, x, y, z, w, d, rise, alongX = false, yaw = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const at = (u, h, v) => {
    const a = alongX ? v : u, b = alongX ? -u : v;
    return [x + a * c + b * s, y + h, z + b * c - a * s];
  };
  const a = (alongX ? d : w) / 2, b = (alongX ? w : d) / 2;
  const nw = at(-a, 0, -b), ne = at(a, 0, -b), sw = at(-a, 0, b), se = at(a, 0, b);
  const nr = at(0, rise, -b), sr = at(0, rise, b);
  quad(g, roof, sw, sr, nr, nw);
  quad(g, roof, nr, sr, se, ne);
  triangle(g, wall, nw, nr, ne);
  triangle(g, wall, se, sr, sw);
}

export function cross(g, material, x, top, z, size) {
  const stem = size * 0.18;
  g.box(material, x, top - size, z, stem, size, stem);
  g.box(material, x, top - size * 0.38, z, size * 0.68, stem, stem);
}

export function window(g, frame, dark, x, y, z, w, h, mullion = false) {
  g.box(frame, x, y - 0.11, z, w + 0.24, h + 0.22, 0.21);
  g.box(dark, x, y, z + 0.12, w, h, 0.08);
  if (mullion && g.detail >= 2) {
    g.box(frame, x, y, z + 0.18, 0.09, h, 0.06);
    g.box(frame, x, y + h * 0.57, z + 0.18, w, 0.09, 0.06);
  }
}

export function bays(g, frame, dark, { x, z, w, levels, count, h, base = 1.2, mullion = true }) {
  const step = w / count;
  for (const y of series(levels, base, h)) {
    for (const px of series(count, x - w / 2 + step / 2, step)) {
      window(g, frame, dark, px, y, z, step * 0.48, h * 0.62, mullion);
    }
  }
}

export function cornice(g, m, x, z, width, depth, y, height = .36) {
  g.box(m, x, y, z, width, height, depth);
}

export function stairs(g, m, x, z, y, width, run, rise, count) {
  // Extend each tread under the one above, with the highest riser at -Z.
  const depth = run / count;
  for (let i = 0; i < count; i++) {
    const height = rise * (i + 1) / count;
    g.box(m, x, y + height - Math.min(1.6, height), z + run / 2 - (i + .5) * depth,
      width, Math.min(1.6, height), depth + .03);
  }
}

export function tower(g, { stone, dark, roof = stone, x, z, y = 0, w, d = w, h, crown = 'hip' }) {
  const shaft = h * 0.78;
  g.box(stone, x, y, z, w, shaft, d);
  cornice(g, stone, x, z, w * 1.1, d * 1.1, y + shaft * .71);
  cornice(g, stone, x, z, w * 1.13, d * 1.13, y + shaft);
  for (const side of [-1, 1]) {
    g.box(dark, x, y + shaft * 0.76, z + side * (d / 2 + .06), w * .42, h * .12, .14);
    g.box(dark, x + side * (w / 2 + .06), y + shaft * .76, z, .14, h * .12, d * .42);
  }
  if (crown === 'dome') {
    g.lathe(roof, x, y + shaft, z,
      [[w * .51, 0], [w * .5, h * .045], [w * .34, h * .14], [0, h * .19]], 16);
  } else if (crown === 'spire') {
    g.cylinder(roof, x, y + shaft, z, w * .68, h * .19, 4, .04, Math.PI / 4);
  } else {
    hipRoof(g, roof, x, y + shaft, z, w * 1.11, d * 1.11, h * .19, .13);
  }
  finial(g, stone, x, y + h * .97, z, h * .03, w * .11);
}

export function pointedFront(g, m, x, base, z, w, rise, depth = .35) {
  g.profile(m, [[x - w / 2, base], [x, base + rise], [x + w / 2, base]], z, depth);
}

export function archOpening(g, m, x, y, z, width, rise, top, depth, segments, stations) {
  const profile = archCurve(width, rise, false, segments)
    .map(([dx, dy]) => [x + dx, y + dy]);
  const upper = stations ? stations.slice().reverse().map(s => [s, top(s)]) :
    [[x + width / 2, top], [x - width / 2, top]];
  g.profile(m, [...profile, ...upper], z, depth);
}

/** Separate one surveyed part for inspection, keeping its faces batched by material. */
export function surfacePart(g, name, emit) {
  const surfaces = g.surfaces;
  const start = g.group.children.length;
  g.surfaces = new Map();
  emit();
  flushSurfaces(g);
  g.surfaces = surfaces;
  for (const mesh of g.group.children.slice(start)) mesh.name = name;
}

/** Clip a clockwise surveyed ring to a strip on X (0) or Z (1). */
export function planStrip(ring, axis, low, high) {
  function clip(points, edge, sign) {
    const clipped = [];
    for (let i = 0; i < points.length; i++) {
      const a = points[i], b = points[(i + 1) % points.length];
      const da = (a[axis] - edge) * sign, db = (b[axis] - edge) * sign;
      if (da >= 0) clipped.push(a);
      if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
        const t = da / (da - db);
        const p = a.map((v, k) => k === axis ? edge : v + t * (b[k] - v));
        clipped.push(p);
      }
    }
    return clipped;
  }
  return clip(clip(ring, low, 1), high, -1);
}

/** A two-slope roof cut to the survey with closed gables and metre UVs. */
export function ringRoof(g, ring, axis, ridge, eave, rise) {
  const edges = ring.map(point => point[axis]);
  const low = Math.min(...edges), high = Math.max(...edges);
  const at = point => {
    const offset = point[axis] - ridge;
    const span = offset < 0 ? ridge - low : high - ridge;
    return [point[0], eave + rise * (1 - (span > 0 ? Math.abs(offset) / span : 0)), point[1]];
  };
  for (const section of [planStrip(ring, axis, low, ridge), planStrip(ring, axis, ridge, high)]) {
    if (section.length < 3) continue;
    const { points, indices } = triangulateRings([section.flat()]);
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = indices.slice(i, i + 3).map(index => points[index]);
      triangle(g, 'tile', at(a), at(c), at(b), [a, c, b].map(([x, z]) => [x / 4, z / 4]));
    }
    for (let i = 0; i < section.length; i++) {
      const a = section[i], b = section[(i + 1) % section.length];
      if (a[axis] === ridge && b[axis] === ridge) continue;
      const baseA = [a[0], eave, a[1]], baseB = [b[0], eave, b[1]];
      const topA = at(a), topB = at(b);
      if (topB[1] > eave) triangle(g, 'granite', baseA, baseB, topB);
      if (topA[1] > eave) triangle(g, 'granite', baseA, topB, topA);
    }
  }
}

/** Four tile slopes in the existing surface batch. */
export function tiledHip(g, x, y, z, width, depth, rise) {
  const alongZ = depth >= width;
  const across = (alongZ ? width : depth) / 2;
  const half = (alongZ ? depth : width) / 2;
  const ridge = half - Math.min(across, half * .55);
  const at = (u, h, v) => alongZ ? [x + u, y + h, z + v] : [x + v, y + h, z - u];
  const nw = at(-across, 0, -half), ne = at(across, 0, -half);
  const sw = at(-across, 0, half), se = at(across, 0, half);
  const nr = at(0, rise, -ridge), sr = at(0, rise, ridge);
  const uv = points => points.map(([rx, , rz]) => [rx / 4, rz / 4]);
  for (const face of [[nw, sw, sr, nr], [ne, nr, sr, se]]) quad(g, 'tile', ...face, uv(face));
  for (const face of [[nw, nr, ne], [sw, se, sr]]) triangle(g, 'tile', ...face, uv(face));
}

/** A recessed-looking opening with a curved stone surround, facing the given yaw. */
export function mouldedArch(g, { x, y, z, span, spring, rise, pointed = false, yaw = 0, rim = .16,
  infill = 'dark', segments = 12 }) {
  const head = archCurve(span, rise, pointed, segments);
  const outline = [[-span / 2, 0], ...head.map(([u, v]) => [u, spring + v]), [span / 2, 0]];
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const at = ([u, v], offset = 0) => [x + c * u + s * offset, y + v, z - s * u + c * offset];
  if (infill) {
    for (let i = 1; i < outline.length - 1; i++) {
      triangle(g, infill, at(outline[0]), at(outline[i + 1]), at(outline[i]));
    }
  }
  g.chain('granite', outline.map(p => at(p, rim * .42)), rim);
}

/** Build the wall and reveal above a genuine arched opening. */
export function arcadeHead(g, x, spring, z, span, rise, top, depth, pointed, segments) {
  const curve = archCurve(span, rise, pointed, segments);
  const back = z - depth;
  for (let i = 1; i < curve.length; i++) {
    const [u, h] = curve[i - 1], [v, k] = curve[i];
    const a = x + u, b = x + v, ya = spring + h, yb = spring + k;
    quad(g, 'granite', [a, ya, z], [b, yb, z], [b, top, z], [a, top, z]);
    quad(g, 'granite', [b, yb, back], [a, ya, back], [a, top, back], [b, top, back]);
    quad(g, 'granite', [a, ya, back], [b, yb, back], [b, yb, z], [a, ya, z]);
  }
}
