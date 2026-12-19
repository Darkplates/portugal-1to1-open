import { archCurve } from '../geometry.js';
import { prism, quad, triangle } from './geometry.js';

export function facade([a, b]) {
  const width = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const dx = (b[0] - a[0]) / width, dz = (b[1] - a[1]) / width;
  const x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2;
  const yaw = Math.atan2(-dz, dx);
  const at = (u, y, n = 0) => [x + dx * u - dz * n, y, z + dz * u + dx * n];
  return {
    width, yaw, at,
    box(g, material, u, y, n, w, h, d) {
      const [x, , z] = at(u, y, n);
      g.box(material, x, y, z, w, h, d, yaw);
    },
  };
}

export function arcade(g, edge, { spans, foot, spring, rise, top, depth, pointed, tier }) {
  const pitch = edge.width / spans.length;
  for (const [i, span] of spans.entries()) {
    const u = (i + .5) * pitch - edge.width / 2;
    const pier = (pitch - span) / 2;
    for (const side of [-1, 1]) {
      edge.box(g, 'granite', u + side * (span + pier) / 2, foot, -depth / 2, pier, top - foot, depth);
    }
    const curve = archCurve(span, rise, pointed, [16, 10, 6][tier]);
    for (let j = 1; j < curve.length; j++) {
      const [a, h] = curve[j - 1], [b, k] = curve[j];
      const frontA = edge.at(u + a, spring + h), frontB = edge.at(u + b, spring + k);
      const backA = edge.at(u + a, spring + h, -depth), backB = edge.at(u + b, spring + k, -depth);
      quad(g, 'granite', frontA, frontB, edge.at(u + b, top), edge.at(u + a, top));
      quad(g, 'granite', backB, backA, edge.at(u + a, top, -depth), edge.at(u + b, top, -depth));
      quad(g, 'granite', backA, backB, frontB, frontA);
    }
    if (tier < 2) {
      g.chain('granite', [[-span / 2, 0], ...curve, [span / 2, 0]].map(([x, y], j) =>
        edge.at(u + x, j === 0 || j === curve.length + 1 ? foot : spring + y, .045)), .18);
    }
  }
}

export function rail(g, edge, u, y, n, width, height, count, material = 'iron') {
  for (const h of [0, height]) edge.box(g, material, u, y + h, n, width, .055, .065);
  for (let i = 0; i <= count; i++) {
    edge.box(g, material, u + width * (i / count - .5), y, n, .055, height, .065);
  }
}

export function gable(g, edge, u, y, n, width, height, stone = 'granite', panel = stone) {
  const a = edge.at(u - width / 2, y, n), b = edge.at(u + width / 2, y, n);
  const apex = edge.at(u, y + height, n);
  const rear = [edge.at(u - width / 2, y, n - .27), edge.at(u + width / 2, y, n - .27),
    edge.at(u, y + height, n - .27)];
  triangle(g, panel, a, b, apex);
  triangle(g, panel, rear[1], rear[0], rear[2]);
  quad(g, stone, a, apex, rear[2], rear[0]);
  quad(g, stone, apex, b, rear[1], rear[2]);
  g.chain(stone, [a, apex, b, a], .14);
}

export function headedOpening(g, edge, { u = 0, y, n = .08, span, spring, rise, pointed, tier, frame = 'granite', pane = 'dark' }) {
  const curve = [[-span / 2, 0], ...archCurve(span, rise, pointed, [16, 10, 6][tier])
    .map(([x, h]) => [x, spring + h]), [span / 2, 0]];
  const points = curve.map(([x, h]) => edge.at(u + x, y + h, n));
  for (let i = 1; i < points.length - 1; i++) triangle(g, pane, points[0], points[i + 1], points[i]);
  g.chain(frame, curve.map(([x, h]) => edge.at(u + x, y + h, n + .055)), .16);
}

export function window(g, edge, u, y, width, height, tier, balcony = false) {
  edge.box(g, 'granite', u, y - .12, .06, width + .27, height + .25, .24);
  edge.box(g, 'dark', u, y, .195, width, height, .045);
  if (tier < 2) {
    edge.box(g, 'granite', u, y, .229, .08, height, .06);
    edge.box(g, 'granite', u, y + height * .47, .229, width, .08, .06);
  }
  if (balcony) {
    edge.box(g, 'granite', u, y - .23, .29, width + .54, .24, .65);
    rail(g, edge, u, y + .02, .62, width + .48, .79, tier === 0 ? 8 : 3);
  }
}

export function belfry(g, ring, { foot, top, crenellated, tier }) {
  const stage = top - (crenellated ? 5.3 : 5.05);
  const cap = stage + 3.65;
  const corners = ring.map((point, i) => facade([point, ring[(i + 1) % ring.length]]));
  for (const edge of corners) {
    edge.box(g, 'granite', 0, foot, -.19, edge.width, stage - foot, .38);
    edge.box(g, 'granite', 0, stage - .28, -.02, edge.width + .18, .28, .54);
    arcade(g, edge, { spans: [edge.width * .57], foot: stage, spring: stage + 2.15, rise: 1.15,
      top: cap, depth: .38, pointed: false, tier });
    edge.box(g, 'granite', 0, cap, -.04, edge.width + .18, .40, .52);
    if (crenellated) {
      edge.box(g, 'granite', 0, cap + .40, -.05, edge.width, .38, .38);
      for (const u of [-.36, 0, .36]) edge.box(g, 'granite', u * edge.width, cap + .78, -.05, .69, .79, .43);
    }
  }
  const x = ring.reduce((sum, p) => sum + p[0], 0) / ring.length;
  const z = ring.reduce((sum, p) => sum + p[1], 0) / ring.length;
  prism(g, 'granite', [ring], cap + .37, cap + .47);
  if (tier < 2) {
    g.lathe('bronze', x, stage + .65, z, [[.76, 0], [.69, .14], [.47, .29], [.38, 1.12], [.15, 1.27]], tier ? 8 : 14);
  }
  if (!crenellated) {
    for (const [px, pz] of ring) {
      const u = x + (px - x) * .86, v = z + (pz - z) * .86;
      g.cylinder('granite', u, cap + .42, v, .35, .29, 8);
      g.cylinder('granite', u, cap + .71, v, .30, .68, 8, .14);
    }
  } else {
    for (const [x, z] of ring) {
      g.cylinder('granite', x, top - 1.42, z, .34, 1.4, 4, .14, Math.PI / 4);
    }
  }
  return { edge: corners[1], stage };
}
