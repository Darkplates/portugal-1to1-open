import { cleanRing, triangulateRings } from '../../buildings/polygon.js';
import { planStrips } from '../lisboa/wave8-geometry.js';
import { at } from './geometry.js';

export function edgeFrame(g, a, b, y) {
  const [x, z] = a;
  const dx = b[0] - x, dz = b[1] - z;
  return at(g, { x: x + dx / 2, z: z + dz / 2, y, yaw: Math.atan2(dz, dx) * 180 / Math.PI });
}

export function insetFromEdge(a, b, distance) {
  const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
  return [(a[0] + b[0]) / 2 + dz * distance / length, (a[1] + b[1]) / 2 - dx * distance / length];
}

export function slab(g, material, rings, elevation) {
  const clean = rings.map((ring, i) => cleanRing(ring, i > 0));
  if (!clean.every(Boolean)) return;
  const cap = triangulateRings(clean[0], clean.slice(1));
  if (!cap) {
    // Surveyed ward holes may touch. The monotone strips handle shared vertices
    // without forcing a bridge between the inner and outer contours.
    for (const strip of planStrips(clean)) {
      g.quad(material, ...strip.map(([x, z]) => [x, elevation(x, z), z]));
    }
    return;
  }
  for (let i = 0; i < cap.indices.length; i += 3) {
    const [a, b, c] = cap.indices.slice(i, i + 3).map(index => {
      const [x, z] = cap.points[index];
      return [x, elevation(x, z), z];
    });
    g.triangle(material, a, c, b);
  }
}

export function edgeWall(g, material, a, b, bottomA, bottomB, topA, topB, scale = 3) {
  const [x, z] = a, [u, v] = b, length = Math.hypot(u - x, v - z) / scale;
  g.quad(material, [x, bottomA, z], [u, bottomB, v], [u, topB, v], [x, topA, z],
    [[0, bottomA / scale], [length, bottomB / scale], [length, topB / scale], [0, topA / scale]]);
}

export function pitched(g, part, wall, roof, base, eave, rise, angle) {
  const [ox, oz] = part.at, c = Math.cos(angle), s = Math.sin(angle);
  const rings = part.rings.map(ring => ring.map(([x, z]) =>
    [c * (x - ox) + s * (z - oz), -s * (x - ox) + c * (z - oz)]));
  const elevations = rings[0].map(([, v]) => v);
  const span = Math.max(...elevations) - Math.min(...elevations);
  const ridge = (Math.max(...elevations) + Math.min(...elevations)) / 2;
  const point = ([u, v]) => [ox + c * u - s * v, oz + s * u + c * v];
  const top = ([, v]) => eave + rise * (1 - 2 * Math.abs(v - ridge) / span);
  const emitWall = (a, b) => {
    const p = point(a), q = point(b), topA = top(a), topB = top(b);
    const footing = part.footing?.(p, q);
    const bottomA = footing ? Math.min(topA - .1, footing[0][1] - .26) : base;
    const bottomB = footing ? Math.min(topB - .1, footing.at(-1)[1] - .26) : base;
    edgeWall(g, wall, p, q, bottomA, bottomB, topA, topB);
  };
  for (const ring of rings) for (const [i, a] of ring.entries()) {
    const b = ring[(i + 1) % ring.length];
    const t = (ridge - a[1]) / (b[1] - a[1]);
    if (t > 0 && t < 1) {
      const mid = [a[0] + (b[0] - a[0]) * t, ridge];
      emitWall(a, mid);
      emitWall(mid, b);
    } else emitWall(a, b);
  }
  for (const strip of planStrips(rings, ridge)) {
    const vertices = strip.map(p => {
      const [x, z] = point(p);
      return [x, top(p), z];
    });
    const uv = strip.map(([u, v]) => [u / 2.4, v / 2.1]);
    g.quad(roof, ...vertices, uv);
  }
}

export function shortTrees(g, trees, tier, forest = false) {
  const step = tier === 2 ? 2 : 1;
  for (let i = 0; i < trees.length; i += step) {
    const [x, y, z] = trees[i];
    const height = (forest ? 7.6 : 3.8) + (i * 5 % 7) * (forest ? .65 : .41);
    const radius = height * (forest ? .26 : .34);
    g.cylinder('bark', x, y - .42, z, height * .028, height * .67, 6, .65);
    g.cylinder('leaf', x, y + height * .28, z, radius * .72, height * .36, 8, 1.24);
    g.cylinder('leaf', x, y + height * .64, z, radius * .89, height * .34, 8, .26);
    if (tier === 0) {
      const bias = i % 2 ? 1 : -1;
      g.cylinder('leaf', x + bias * radius * .51, y + height * .47, z + radius * .33,
        radius * .64, height * .29, 8, .55);
    }
  }
}
