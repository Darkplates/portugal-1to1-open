import { bounds, quad, shells, triangle } from './geometry.js';
import { frontOf, planStrips } from './wave8-geometry.js';

export function grade(g, part) {
  return g.geographicElevation ? part.y : 0;
}

export function footing(g, part) {
  return g.geographicElevation ? part.foot : 0;
}

export function edgeBetween(a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  return { x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2,
    w: Math.hypot(dx, dz), yaw: -Math.atan2(dz, dx) };
}

export function frontAt(g, part, index) {
  const ring = part.points[0];
  return frontOf(g, part, edgeBetween(ring[index], ring[(index + 1) % ring.length]));
}

export function roofAxis(ring) {
  let longest = 0, angle = 0;
  for (const [i, a] of ring.entries()) {
    const b = ring.at(i - 1), dx = a[0] - b[0], dz = a[1] - b[1];
    const length = dx * dx + dz * dz;
    if (length <= longest) continue;
    longest = length;
    angle = Math.atan2(dz, dx);
  }
  return angle;
}

/** Vertical walls and a ridged roof along the actual plan, including holes. */
export function pitched(g, part, wall, roof, base, eave, rise, angle, roofOnly=false) {
  if (g.commonEnvelopes === false) return;
  const surfaces = g.commonEnvelopes ?? g;
  const bottom = roofOnly ? eave : base;
  angle ??= rise ? roofAxis(part.points[0]) : 0;
  const [ox, oz] = part.at, c = Math.cos(angle), s = Math.sin(angle);
  const flatten = ([x, z]) => [c * (x - ox) + s * (z - oz), -s * (x - ox) + c * (z - oz)];
  const place = ([u, v], y) => [ox + c * u - s * v, y, oz + s * u + c * v];
  for (const group of shells(part)) {
    const rings = group.map(ring => ring.map(flatten));
    const { z: ridge, d } = bounds(rings[0]);
    const top = ([u, v]) => place([u, v], eave + rise * (1 - 2 * Math.abs(v - ridge) / d));
    for (const ring of rings) for (const [i, b] of ring.entries()) {
      const a = ring.at(i - 1);
      const t = (ridge - a[1]) / (b[1] - a[1]);
      if (rise && t > 0 && t < 1) {
        const mid = [a[0] + (b[0] - a[0]) * t, ridge];
        quad(surfaces, wall, place(a, bottom), place(mid, bottom), top(mid), top(a));
        quad(surfaces, wall, place(mid, bottom), place(b, bottom), top(b), top(mid));
      } else {
        quad(surfaces, wall, place(a, bottom), place(b, bottom), top(b), top(a));
      }
    }
    for (const strip of planStrips(rings, rise ? ridge : undefined)) {
      const [a, b, c, d] = strip.map(top);
      triangle(surfaces, roof, a, b, c);
      triangle(surfaces, roof, a, c, d);
    }
  }
}

export function wallTrace(g, points, stone, width, height, bottom = 0.30) {
  const ends = points.map(([x, z, y], i) => {
    const a = points[Math.max(0, i - 1)], b = points[Math.min(i + 1, points.length - 1)];
    const dx = b[0] - a[0], dz = b[1] - a[1], radius = width / (2 * Math.hypot(dx, dz));
    const level = y;
    return [
      [x - dz * radius, level - bottom, z + dx * radius],
      [x + dz * radius, level - bottom, z - dx * radius],
      [x + dz * radius, level + height, z - dx * radius],
      [x - dz * radius, level + height, z + dx * radius],
    ];
  });
  for (let i = 1; i < ends.length; i++) {
    const [al, ar, br, bl] = ends[i - 1];
    const [cl, cr, dr, dl] = ends[i];
    quad(g, stone, al, cl, dl, bl);
    quad(g, stone, cr, ar, br, dr);
    quad(g, stone, bl, dl, dr, br);
  }
  quad(g, stone, ...ends[0].slice().reverse());
  quad(g, stone, ...ends.at(-1));
}

export function circularRing(x, z, radius, sides) {
  return Array.from({ length: sides }, (_, i) => {
    const angle = 2 * Math.PI * i / sides;
    return [x + radius * Math.cos(angle), z + radius * Math.sin(angle)];
  });
}
