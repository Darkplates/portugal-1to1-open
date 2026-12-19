import { archCurve } from '../geometry.js';
import { box, position } from './wave4-geometry.js';
import { surface } from './structures.js';
import { drawFoundation, wallFoundation } from './wall-foundations.js';

export const lerp = (a, b, t) => a.map((value, i) => value + (b[i] - value) * t);

export function rail(g, material, points, { height = 1.05, spacing = 2, base = 0 } = {}) {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const length = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (length < 0.06) continue;
    for (const offset of g.detail ? [height, height * 0.52] : [height]) {
      g.beam(material, [a[0], a[1] + offset + base, a[2]],
        [b[0], b[1] + offset + base, b[2]], 0.065);
    }
    const count = Math.ceil(length / spacing);
    for (let j = 0; j < count; j++) {
      const [x, y, z] = lerp(a, b, j / count);
      g.box(material, x, y + base, z, 0.085, height, 0.085);
    }
  }
  const [x, y, z] = points.at(-1);
  g.box(material, x, y + base, z, 0.085, height, 0.085);
}

export function openingHead(g, material, frame, {
  x = 0, z = 0, spring, rise, opening, width, top, depth, pointed = false,
}) {
  const steps = g.detail < 2 ? 8 : 16;
  const arc = archCurve(opening, rise, pointed, steps).map(([x, y]) => [x, y + spring]);
  const outline = [[-width / 2, spring], ...arc, [width / 2, spring], [width / 2, top], [-width / 2, top]];
  const [px, , pz] = position(frame, x, z);
  g.profile(material, outline, pz, depth, frame.yaw, px);
}

export function brokenWall(g, material, part, height, thick = 0.65, replace) {
  for (const ring of part.rings) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length < 0.12) continue;
      const [x, z, y] = lerp(a, b, 0.5);
      const yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]);
      const section = height * (0.62 + 0.38 * Math.abs(Math.sin(i * 2.71 + part.osm[1])));
      const floor = Math.min(a[2], b[2], y) - 0.12;
      if (replace?.(i,{x,z,yaw},floor,length+thick*.25,y+section-floor,thick)) continue;
      const start = [a[0], floor, a[1]], end = [b[0], floor, b[1]];
      const profile = wallFoundation(g.landmarkId, start, end);
      if (profile) {
        drawFoundation(g, material, start, end, profile, y + section, thick, 'ruined curtain', thick * .25);
        continue;
      }
      g.traceFoundation?.({ role: 'ruined curtain', a: start, b: end });
      g.box(material, x, floor, z, length + thick * 0.25, y + section - floor, thick, yaw);
    }
  }
}

// Each band tapers independently to preserve the sedimentary shelves. The
// caller supplies the mapped rock outline and the modelled height of its crown.
export function rock(g, material, points, [cx, cz], bottom, height, phase, bands = g.detail < 2 ? 4 : 7) {
  const closed = Math.hypot(points[0][0] - points.at(-1)[0], points[0][1] - points.at(-1)[1]) < 0.03;
  const ring = closed ? points.slice(0, -1) : points;
  const signedArea = ring.reduce((sum, [x, z], i) => {
    const [u, v] = ring[(i + 1) % ring.length];
    return sum + x * v - z * u;
  }, 0);
  const boundary = signedArea > 0 ? [...ring].reverse() : ring;
  const positions = [], uvs = [];
  function vertex(x, y, z) {
    positions.push(x, y, z);
    uvs.push((x + z) / 5, y / 3);
  }
  const course = (index, band) => {
    const [x, z] = boundary[index];
    const t = band / bands;
    const taper = 1 - t * 0.37 + Math.sin(band * 2.2 + index * 0.51 + phase) * t * 0.09;
    return [cx + (x - cx) * taper, bottom + height * (t + Math.sin(index * 0.91 + phase) * t * 0.045),
      cz + (z - cz) * taper];
  };
  for (let i = 0; i < boundary.length; i++) {
    const next = (i + 1) % boundary.length;
    for (let j = 0; j < bands; j++) {
      const a = course(i, j), b = course(next, j), c = course(next, j + 1), d = course(i, j + 1);
      for (const p of [a, b, c, a, c, d]) vertex(...p);
    }
    for (const p of [course(i, bands), course(next, bands), [cx, bottom + height * 1.03, cz]]) vertex(...p);
  }
  surface(g, material, positions, uvs);
}

export function archRim(g, material, frame, x, z, spring, span, rise, thick, pointed = false) {
  const points = archCurve(span, rise, pointed, g.detail < 2 ? 8 : 16)
    .map(([u, y]) => position(frame, x + u, z, spring + y));
  g.chain(material, points, thick, thick, false);
}

export function deckBeam(g, material, a, b, width, depth) {
  const distance = Math.hypot(b[0] - a[0], b[2] - a[2]);
  if (distance < 0.06) return;
  const [x, y, z] = lerp(a, b, 0.5);
  const yaw = -Math.atan2(b[2] - a[2], b[0] - a[0]);
  box(g, material, { x, y, z, yaw }, 0, y - depth, 0, distance + 0.08, depth, width);
}
