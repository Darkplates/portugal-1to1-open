import { archCurve, battlements, hipRoof, portal, series } from '../geometry.js';
import { drawFoundation, wallFoundation } from './wall-foundations.js';

export function frame(part) {
  const ring = part.rings[0];
  const xs = ring.map(point => point[0]), zs = ring.map(point => point[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  const z0 = Math.min(...zs), z1 = Math.max(...zs);
  return { x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, x0, x1, z0, z1 };
}

export function at(part) {
  const [x, z, y] = part.rings[0][0];
  return { x, y, z };
}

export function outline(g, material, part, y, height, includeHoles = true) {
  const { THREE } = g;
  const [outer, ...holes] = part.rings;
  const points = ring => ring.map(([x, z]) => new THREE.Vector2(x, -z));
  const shape = new THREE.Shape(points(outer));
  shape.closePath();
  if (includeHoles) {
    for (const ring of holes) {
      const hole = new THREE.Path(points(ring));
      hole.closePath();
      shape.holes.push(hole);
    }
  }
  const mesh = g.mesh(material, new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
}

export function cross(g, material, x, y, z, h) {
  g.box(material, x, y, z, h * 0.13, h, h * 0.13);
  g.box(material, x, y + h * 0.61, z, h * 0.65, h * 0.13, h * 0.13);
}

export function merlonWall(g, material, points, {
  height = 6, thickness = 1.8, closed = false, crenels = true, base = 0, relief = 0,
  topLimit = Infinity, replace, seat = 'terrain',
} = {}) {
  const n = closed ? points.length : points.length - 1;
  const walk = g.fortCurtains && crenels && thickness >= 1.3;
  // Closed traces use their winding. Open stretches face away from the
  // model's central datum, so separate spans agree along the approach.
  const insideOnLeft = walk && points.slice(0, n).reduce((area, [x, z], i) => {
    const [ex, ez] = points[(i + 1) % points.length];
    return area + x * ez - z * ex;
  }, 0) > 0;
  for (let i = 0; i < n; i++) {
    const [x, z, y] = points[i];
    const [endX, endZ, endY] = points[(i + 1) % points.length];
    const dx = endX - x, dz = endZ - z, length = Math.hypot(dx, dz);
    if (length < 0.12) continue;
    const yaw = -Math.atan2(dz, dx);
    const count = relief ? Math.max(1, Math.ceil(length / 12)) : 1;
    const topAt = t => Math.min(base + (y + (endY - y) * t) * relief + height, topLimit);
    const footProfiles = [];
    for (let j = 0; j < count; j++) {
      const t = (j + 0.5) / count;
      const bottom = base + (y + (endY - y) * t) * relief;
      const top = Math.min(bottom + height, topLimit);
      if (top <= bottom) continue;
      const a = [x + dx * j / count, bottom - .25, z + dz * j / count];
      const b = [x + dx * (j + 1) / count, bottom - .25, z + dz * (j + 1) / count];
      if (replace?.(i, j, count, material, x + dx*t, bottom-.25, z + dz*t,
        length/count+.13, top-bottom+.25, thickness, yaw)) continue;
      const profile = seat === 'terrain' && wallFoundation(g.landmarkId, a, b);
      if (profile) {
        drawFoundation(g, material, a, b, profile, top, thickness);
        footProfiles[j] = profile;
        continue;
      }
      if (seat === 'terrain') g.traceFoundation?.({ role: 'curtain', a, b, top, material });
      g.box(material, x + dx * t, bottom - 0.25, z + dz * t, length / count + 0.13, top - bottom + 0.25, thickness, yaw);
    }
    if (!crenels) continue;
    const spacing = [5.4, 3.8, 2.85, 2.8][g.detail];
    for (let s = spacing / 2; s < length; s += spacing) {
      const t = s / length;
      const top = topAt(t);
      const w = Math.min(1.05, spacing * 0.4);
      if (!walk) {
        g.box(material, x + dx * t, top, z + dz * t, w, 0.95, thickness * 0.57, yaw);
        continue;
      }
      // Use the crest of the actual tread under the merlon. With the lip
      // near the outer edge, the inner half stays open as a wall walk.
      const station = (Math.floor(t * count) + .5) / count;
      const profile = footProfiles[Math.floor(t * count)];
      const at = (t * count) % 1;
      const profileIndex = profile ? profile.findIndex((value, i) => i % 2 === 0 && value >= at) : -1;
      const grade = profileIndex > 0 ? profile[profileIndex - 1] +
        (profile[profileIndex + 1] - profile[profileIndex - 1]) *
        (at - profile[profileIndex - 2]) / (profile[profileIndex] - profile[profileIndex - 2]) : -Infinity;
      const seated = Math.max(topAt(station), grade + .6);
      const lip = Math.min(.50, thickness * .32);
      const offset = (thickness / 2 - lip / 2 - .025) * (insideOnLeft ? -1 : 1);
      const merlonHeight = Math.min(1.3, Math.max(.60, top + .975 - seated));
      g.box(material, x + dx * t - dz / length * offset, seated - .025,
        z + dz * t + dx / length * offset, Math.min(w, 2 * (length - s) + .1),
        merlonHeight, lip, yaw);
    }
  }
}

export function squareKeep(g, stone, trim, dark, x, y, z, w, d, h, {
  turrets = false, pyramids = false, machicolations = true, body,
} = {}) {
  const deck = y + h - (turrets ? 2.3 : 1.6);
  if (body) body(g, stone, x, y, z, w, deck - y, d);
  else g.box(stone, x, y, z, w, deck - y, d);
  if (machicolations) {
    g.box(trim, x, deck - 1.35, z, w + 0.9, 0.7, d + 0.9);
    for (const side of [-1, 1]) {
      for (let dx = -w / 2 + 0.7; dx < w / 2; dx += g.detail ? 1.45 : 2.9) {
        g.box(trim, x + dx, deck - 2.15, z + side * (d / 2 + 0.16), 0.45, 0.95, 0.68);
      }
      for (let dz = -d / 2 + 0.7; dz < d / 2; dz += g.detail ? 1.45 : 2.9) {
        g.box(trim, x + side * (w / 2 + 0.16), deck - 2.15, z + dz, 0.68, 0.95, 0.45);
      }
    }
  }
  battlements(g, trim, x, deck, z, w + 0.45, d + 0.45, g.detail ? 2.15 : 3.5);
  if (turrets) {
    for (const dx of [-w / 2, w / 2]) {
      for (const dz of [-d / 2, d / 2]) {
        g.cylinder(trim, x + dx, deck - 1.1, z + dz, 0.92, 3.4, 10);
      }
    }
  }
  if (pyramids) {
    for (const dx of [-w / 2, w / 2]) g.cylinder(trim, x + dx, deck + 1.1, z + d / 2, 0.62, 0.5, 4, 0);
  }
  if (body) return;
  for (const ratio of [0.26, 0.52, 0.78]) {
    g.box(dark, x + (ratio - 0.5) * w, y + ratio * h, z + d / 2 + 0.03, 0.24, 1.3, 0.11);
    g.box(dark, x - w / 2 - 0.03, y + ratio * h, z - (ratio - 0.5) * d, 0.11, 1.25, 0.24);
  }
}

export function roundTower(g, stone, trim, x, y, z, r, h, tapered = false, body) {
  const seats = g.detail < 2 ? 8 : 12;
  if (body) body(g,x,y,z,r,h-1,seats);
  else g.cylinder(stone, x, y, z, r, h - 1, seats, tapered ? 0.86 : 1);
  const rim = r * (tapered ? 0.9 : 1.02);
  g.cylinder(trim, x, y + h - 1, z, rim, 0.36, seats);
  for (const a of series(seats, 0, 2 * Math.PI / seats)) {
    g.box(trim, x + Math.sin(a) * rim * 0.92, y + h - 0.7, z + Math.cos(a) * rim * 0.92,
      0.68, 0.7, 0.45, a);
  }
}

export function tallRoof(g, material, x, y, z, w, d, h, pointed = false) {
  if (!pointed) return hipRoof(g, material, x, y, z, w, d, h, 0.91);
  const sides = g.detail < 2 ? 8 : 12;
  g.lathe(material, x, y, z, [[w * 0.51, 0], [w * 0.45, h * 0.2], [w * 0.2, h * 0.72], [0, h]], sides);
}

export function windowRow(g, trim, dark, x, y, z, width, count, h, arched = false) {
  const bay = width / count;
  for (const position of series(count, x - width / 2 + bay / 2, bay)) {
    const ww = Math.min(bay * 0.58, h * 0.75);
    if (arched && g.detail >= 2) {
      portal(g, trim, dark, position, y, z + 0.12, ww, h * 0.67, h * 0.33, false, 0.15);
    } else {
      g.box(trim, position, y - 0.12, z, ww + 0.36, h + 0.24, 0.22);
      g.box(dark, position, y, z + 0.13, ww, h, 0.11);
    }
    g.box(trim, position, y - 0.16, z + 0.09, ww + 0.52, 0.15, 0.36);
  }
}

export function belfry(g, wall, trim, dark, roof, x, y, z, w, d, h, {
  cap = 'dome', clock = false, openings = 1,
} = {}) {
  const roofH = cap === 'flat' ? 0.8 : Math.min(w * 0.8, h * 0.28);
  const body = h - roofH;
  g.box(wall, x, y, z, w, body, d);
  for (const band of [y + body * 0.67, y + body - 0.4]) {
    g.box(trim, x, band, z, w + 0.6, 0.38, d + 0.6);
  }
  windowRow(g, trim, dark, x, y + body * 0.72, z + d / 2 + 0.02, w * 0.87, openings, body * 0.21, true);
  if (clock) {
    const cy = y + body * 0.56, r = w * 0.145;
    g.ball(trim, x, cy, z + d / 2 + 0.07, r * 1.13, r * 1.13, 0.11);
    g.ball(wall, x, cy, z + d / 2 + 0.17, r, r, 0.07);
    g.beam(dark, [x, cy, z + d / 2 + 0.24], [x + r * 0.35, cy + r * 0.64, z + d / 2 + 0.24], 0.09);
  }
  if (cap === 'flat') {
    g.box(trim, x, y + body, z, w + 0.85, roofH, d + 0.85);
  } else {
    const r = Math.min(w, d) * 0.54;
    g.lathe(roof, x, y + body, z, [[r, 0], [r * 0.94, roofH * 0.28], [r * 0.68, roofH * 0.68],
      [r * 0.37, roofH * 0.82], [0, roofH]], g.detail >= 2 ? 16 : 8);
  }
}

// Open arch geometry with the intrados exposed and no filled doorway.
export function archBay(g, material, {
  x = 0, z = 0, base = 0, width, depth, span, spring, rise, top, pointed = false, yaw = 0, scale = [1, 1],
  foundation = false, footingDepth = [0, 0],
}) {
  if (g.rawFoundations) footingDepth = [0, 0];
  const jamb = (u, v) => [x + u * scale[0] * Math.cos(yaw) + v * Math.sin(yaw),
    base - footingDepth[u < 0 ? 0 : 1], z - u * scale[0] * Math.sin(yaw) + v * Math.cos(yaw)];
  if (foundation) for (const side of [-1, 1]) g.traceFoundation?.({
    role: 'arch jamb', a: jamb(side * (width + span) / 4, -depth / 2),
    b: jamb(side * (width + span) / 4, depth / 2), gate: true,
  });
  const key = 'bay:' + [width, span, spring, rise, top, pointed, ...footingDepth].map(value =>
    typeof value === 'number' ? value.toFixed(5) : value).join(':');
  if (!g.primitives.has(key)) {
    const opening = archCurve(span, rise, pointed, [6, 9, 14, 20][g.detail])
      .map(([px, py]) => [px, spring + py]);
    const corners = [[-width / 2, 0], ...opening, [width / 2, 0], [width / 2, top], [-width / 2, top]];
    if (spring > 0) {
      corners.splice(1, 0, [-span / 2, 0]);
      corners.splice(corners.length - 3, 0, [span / 2, 0]);
      for (const p of corners) if (!p[1]) p[1] = -footingDepth[p[0] < 0 ? 0 : 1];
    }
    g.primitives.set(key, g.extrude(corners, 1));
  }
  g.instance(material, key, [x - depth / 2 * Math.sin(yaw), base, z - depth / 2 * Math.cos(yaw)], [...scale, depth], yaw);
}

export function surface(g, material, positions, uvs) {
  const { THREE } = g;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return g.mesh(material, geometry);
}
