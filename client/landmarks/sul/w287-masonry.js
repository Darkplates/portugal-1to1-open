import { archCurve } from '../geometry.js';
import { triangulatePolygon } from '../../buildings/polygon.js';
import { Masonry, distance, inset, mix, ordered } from './w240-masonry.js';

const at = ([x, z], y) => [x, y, z];

export function wallShell(m, material, rings, top, skip = () => false, roof = material) {
  const [outside, ...courts] = rings.map(ordered);
  const floor = triangulatePolygon(outside.flatMap(p => p.slice(0, 2)),
    courts.map(ring => ring.flatMap(p => p.slice(0, 2))));
  if (!floor) throw new RangeError('Invalid courtyard outline');
  const { points, indices } = floor;
  for (let i = 0; i < indices.length; i += 3) {
    m.triangle(roof, at(points[indices[i]], top), at(points[indices[i + 2]], top), at(points[indices[i + 1]], top));
  }
  for (const ring of [outside, ...courts.map(r => r.toReversed())]) {
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length];
      if (!skip(a, b)) m.quad(material, at(a, a[2] - 1), at(a, top), at(b, top), at(b, b[2] - 1));
    });
  }
}

export function crown(m, stone, trace, floor, top, tier) {
  const ring = ordered(trace), back = inset(ring, .52);
  m.solid(stone, trace, floor, top);
  ring.forEach((a, i) => {
    const j = (i + 1) % ring.length, b = ring[j];
    m.course(stone, a, b, back[i], back[j], top, top, top + .34, top + .34);
    m.merlons(stone, a, b, top + .34, top + .34, tier === 2 ? 3.2 : 2.45, .95);
  });
}

export function edgeFrame(a, b) {
  const length = distance(a, b), dx = (b[0] - a[0]) / length, dz = (b[1] - a[1]) / length;
  const yaw = -Math.atan2(dz, dx);
  return {
    length, yaw,
    at(u, y, recess = 0) { return [a[0] + dx * u - dz * recess, y, a[1] + dz * u + dx * recess]; },
  };
}

export function band(m, material, frame, u, base, span, spring, rise, rim, steps, pointed = false, inset = -.04) {
  const inner = archCurve(span, rise, pointed, steps);
  const outer = archCurve(span + 2 * rim, rise + rim, pointed, steps);
  const { at } = frame;
  for (let i = 1; i < inner.length; i++) {
    const [a, b] = [inner[i - 1], inner[i]], [c, d] = [outer[i - 1], outer[i]];
    const pa = at(u + a[0], base + spring + a[1], inset), pb = at(u + b[0], base + spring + b[1], inset);
    const pc = at(u + c[0], base + spring + c[1], inset), pd = at(u + d[0], base + spring + d[1], inset);
    m.quad(material, pa, pc, pd, pb);
  }
  const g = m.builder;
  for (const side of [-1, 1]) {
    const [x, y, z] = at(u + side * (span + rim) / 2, base, inset);
    g.box(material, x, y, z, rim, spring, .1, frame.yaw);
  }
}

export function window(g, frame, u, bottom, width, height, trim, dark = 'dark') {
  const { at, yaw } = frame;
  g.box(trim, ...at(u, bottom - .14, -.04), width + .28, height + .27, .16, yaw);
  g.box(dark, ...at(u, bottom, -.136), width, height, .045, yaw);
  g.box(trim, ...at(u, bottom - .20, -.10), width + .40, .15, .31, yaw);
}

export function arcadeCourt(m, stone, ring, top, tier) {
  const inward = ordered(ring).toReversed();
  for (let i = 0; i < inward.length; i++) {
    const a = inward[i], b = inward[(i + 1) % inward.length];
    const length = distance(a, b), bays = Math.max(1, Math.round(length / 2.7));
    for (let j = 0; j < bays; j++) {
      const start = mix(a, b, j / bays), end = mix(a, b, (j + 1) / bays);
      const base = (start[2] + end[2]) / 2;
      if (length / bays < 1.35) {
        const f = edgeFrame(start, end);
        m.quad(stone, f.at(0, base - .3), f.at(0, top), f.at(f.length, top), f.at(f.length, base - .3));
        continue;
      }
      m.gate(stone, [start, end], { width: length / bays * .70, base, spring: 1.82,
        rise: .43, top, depth: .38, segments: [9, 6, 4][tier] });
    }
  }
}

export { Masonry };
