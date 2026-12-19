import { foundations } from './wall-foundation-data.js';
import { Masonry } from './w240-masonry.js';

export function wallKey(a, b) {
  return [a[0], a[2], b[0], b[2]].map(n => Math.round(n * 100)).join(',');
}

export function wallFoundation(id, a, b) {
  return foundations[id]?.[wallKey(a, b)];
}

export function traceRingFootings(g, role, ring, floor) {
  if (!g.traceFoundation) return;
  for (const [i, a] of ring.entries()) {
    const b = ring[(i + 1) % ring.length];
    g.traceFoundation({ role, a: [a[0], floor, a[1]], b: [b[0], floor, b[1]] });
  }
}

export function drawFoundation(g, material, a, b, profile, top, width, role = 'curtain', overlap = .13) {
  g.foundationMesh ??= new Masonry(g);
  const mesh = g.foundationMesh;
  const length = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const ox = -(b[2] - a[2]) / length * width / 2;
  const oz = (b[0] - a[0]) / length * width / 2;
  const count = profile.length / 2;
  const sample = i => {
    const t = profile[i * 2], y = profile[i * 2 + 1];
    const u = t + (i === 0 ? -overlap / (2 * length) : i === count - 1 ? overlap / (2 * length) : 0);
    return [a[0] + (b[0] - a[0]) * u, y, a[2] + (b[2] - a[2]) * u];
  };
  const crown = p => [p[0], Math.max(top, p[1] + .6), p[2]];
  const side = (p, sign) => [p[0] + ox * sign, p[1], p[2] + oz * sign];
  const flatCrown = Array.from({ length: count }, (_, i) => profile[i * 2 + 1])
    .every(h => h + .6 <= top);
  if (flatCrown) {
    const start = crown(sample(0)), end = crown(sample(count - 1));
    mesh.quad(material, side(end, 1), side(end, -1), side(start, -1), side(start, 1));
  }
  for (let i = 1; i < count; i++) {
    const p = sample(i - 1), q = sample(i);
    const hi = crown(p), hj = crown(q);
    mesh.quad(material, side(q, 1), side(hj, 1), side(hi, 1), side(p, 1));
    mesh.quad(material, side(p, -1), side(hi, -1), side(hj, -1), side(q, -1));
    if (!flatCrown) mesh.quad(material, side(hj, 1), side(hj, -1), side(hi, -1), side(hi, 1));
    if (i === 1) mesh.quad(material, side(p, 1), side(hi, 1), side(hi, -1), side(p, -1));
    if (i === count - 1) mesh.quad(material, side(q, -1), side(hj, -1), side(hj, 1), side(q, 1));
    g.traceFoundation?.({ role, a: p, b: q, top, material });
  }
}
