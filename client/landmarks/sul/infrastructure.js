import { series } from '../geometry.js';
import { bridgeDeckHeight, bridgeGradeProfile } from '../bridge-decks.js';
import { frame, surface } from './structures.js';

export { aguaDePrata, amoreira } from './w345-r20.js';

export function taviraBridge(g, { main }, tier = 0) {
  const grades = bridgeGradeProfile('ponte-antiga-de-tavira');
  const trace = [[-50.23, -2.07], ...main.rings[0].map(([x, z]) => [x, z]).sort((a, b) => a[0] - b[0])];
  const leftBank = trace[0][0], firstArch = trace[1][0], rightBank = trace.at(-1)[0];
  const halfWidth = x => 3.225 - .725 * Math.max(0, (firstArch - x) / (firstArch - leftBank));
  const top = x => bridgeDeckHeight(grades, x);
  const at = (x, y, offset) => [x, y, bridgeDeckHeight(trace, x) + offset];
  const batches = new Map();
  function quad(material, a, b, c, d, paving = false) {
    if (!batches.has(material)) batches.set(material, { positions: [], uvs: [] });
    const { positions, uvs } = batches.get(material);
    for (const vertices of [[a, b, c], [a, c, d]]) {
      if (vertices.some((p, i) => p.every((v, j) => Math.abs(v - vertices[(i + 1) % 3][j]) < 1e-6))) continue;
      for (const [x, y, z] of vertices) {
        positions.push(x, y, z);
        uvs.push(paving ? x / 1.5 : (x + .4 * z) / 3, paving ? z / 1.5 : (y + .16 * z) / 3);
      }
    }
  }
  const masonry = (x0, x1, base0, base1) => {
    const a = halfWidth(x0), b = halfWidth(x1), y0 = top(x0), y1 = top(x1);
    quad('sandstone', at(x0, base0, a), at(x1, base1, b), at(x1, y1, b), at(x0, y0, a));
    quad('sandstone', at(x1, base1, -b), at(x0, base0, -a), at(x0, y0, -a), at(x1, y1, -b));
    quad('sandstone', at(x0, base0, -a), at(x1, base1, -b), at(x1, base1, b), at(x0, base0, a));
  };
  const widths = [9.5, 10.7, 12.1, 12.6, 12.2, 11.6, 10.0];
  const total = widths.reduce((sum, width) => sum + width, 0);
  const bays = widths.map(width => width * (rightBank - firstArch) / total);
  let edge = firstArch;
  const pierXs = [];
  masonry(leftBank, firstArch, 3.8, -.2);
  for (let i = 0; i < bays.length; i++) {
    const width = bays[i], x = edge + width / 2, half = .365 * width;
    const spring = Math.min(1.95, top(x) - width * .235 - .62), rise = width * .235;
    const start = x - half, end = x + half;
    const subdivisions = tier === 0 ? [8, 12, 16, 20][g.detail] : tier === 1 ? 8 : 4;
    masonry(edge, start, -.2, -.2);
    masonry(end, edge + width, -.2, -.2);
    for (const [station, direction] of [[start, -1], [end, 1]]) {
      const w = halfWidth(station) * direction;
      quad('sandstone', at(station, -.2, -w), at(station, -.2, w), at(station, spring, w), at(station, spring, -w));
    }
    let s0 = start, h0 = spring;
    for (let j = 1; j <= subdivisions; j++) {
      const angle = Math.PI * j / subdivisions;
      const s1 = x - half * Math.cos(angle), h1 = spring + rise * Math.sin(angle);
      masonry(s0, s1, h0, h1);
      if (tier === 0) {
        const outer = (station, height, side) => at(station, height, side * (halfWidth(station) + .035));
        const startAngle = Math.PI * (j - 1 + .025) / subdivisions;
        const endAngle = Math.PI * (j - .025) / subdivisions;
        const voussoir = (angle, extended, side) => outer(x - (half + extended) * Math.cos(angle),
          spring + (rise + extended) * Math.sin(angle) + .024, side);
        for (const side of [-1, 1]) {
          const points = [voussoir(startAngle, 0, side), voussoir(endAngle, 0, side),
            voussoir(endAngle, .25, side), voussoir(startAngle, .25, side)];
          quad('sandstone', ...(side > 0 ? points : points.reverse()));
        }
      }
      s0 = s1; h0 = h1;
    }
    if (i > 0) {
      pierXs.push(edge);
      for (const side of [-1, 1]) {
        const [, , z] = at(edge, 0, side * 3.42);
        g.cylinder('sandstone', edge, -.2, z, 2.02, top(edge) - .31, 3, .64, side * Math.PI / 2);
        // Tapered cap continues the cutwater triangle up to the deck edge.
        if (tier < 2) g.cylinder('sandstone', edge, top(edge) - .51, z, 1.29, .51, 3, .64, side * Math.PI / 2);
      }
    }
    edge += width;
  }
  // The crossing's surface and parapet caps share the same surveyed profile.
  const steps = [46, 22, 8][tier];
  const stations = [...new Set([...grades.map(([x]) => x), ...trace.map(([x]) => x),
    leftBank + 1.15, rightBank - 1.15,
    ...series(steps + 1, leftBank, (rightBank - leftBank) / steps)])].sort((a, b) => a - b);
  const section = x => {
    const w = halfWidth(x), h = top(x);
    const wall = .78 * Math.min(1, (x - leftBank) / 1.15, (rightBank - x) / 1.15);
    return { x, w, h, wall };
  };
  quad('sandstone', at(leftBank, 3.8, -halfWidth(leftBank)), at(leftBank, 3.8, halfWidth(leftBank)),
    at(leftBank, top(leftBank), halfWidth(leftBank)), at(leftBank, top(leftBank), -halfWidth(leftBank)));
  quad('sandstone', at(rightBank, -.2, halfWidth(rightBank)), at(rightBank, -.2, -halfWidth(rightBank)),
    at(rightBank, top(rightBank), -halfWidth(rightBank)), at(rightBank, top(rightBank), halfWidth(rightBank)));
  for (let i = 1; i < stations.length; i++) {
    const a = section(stations[i - 1]), b = section(stations[i]);
    quad('bridgePaving', at(a.x, a.h, -a.w), at(a.x, a.h, a.w), at(b.x, b.h, b.w), at(b.x, b.h, -b.w), true);
    for (const side of [-1, 1]) {
      const a0 = side * (a.w - .37), b0 = side * (b.w - .37);
      const a1 = side * a.w, b1 = side * b.w;
      const ah = a.h + a.wall, bh = b.h + b.wall;
      const strip = (material, points, paving = false) => quad(material, ...(side > 0 ? points : points.reverse()), paving);
      strip('sandstone', [at(a.x, a.h, a1), at(b.x, b.h, b1), at(b.x, bh, b1), at(a.x, ah, a1)]);
      strip('sandstone', [at(b.x, b.h, b0), at(a.x, a.h, a0), at(a.x, ah, a0), at(b.x, bh, b0)]);
      strip('lioz', [at(a.x, ah, a0), at(a.x, ah, a1), at(b.x, bh, b1), at(b.x, bh, b0)], true);
    }
  }
  // Ember R1: lioz string course below the deck, alternating sandstone
  // coping blocks on the parapet and corbelled refuge seats over the
  // piers. Same batches and surveyed profile; far tier unchanged.
  if (tier < 2) {
    const Q = (material, points, reverse) => quad(material, ...(reverse ? points.reverse() : points));
    const stringStride = tier === 0 ? (g.detail < 2 ? 3 : 2) : 3;
    const copingStride = tier === 0 ? (g.detail < 2 ? 4 : 2) : 4;
    for (let i = 1; i < stations.length; i++) {
      const a = section(stations[i - 1]), b = section(stations[i]);
      const ah = a.h + a.wall, bh = b.h + b.wall;
      for (const side of [-1, 1]) {
        if (i % stringStride === 0) {
          Q('lioz', [at(a.x, a.h - 1.18, side * (a.w + .03)), at(b.x, b.h - 1.18, side * (b.w + .03)),
            at(b.x, b.h - .82, side * (b.w + .03)), at(a.x, a.h - .82, side * (a.w + .03))], side < 0);
        }
        if (i % copingStride === 0) {
          Q('sandstone', [at(a.x, ah, side * (a.w - .30)), at(b.x, bh, side * (b.w - .30)),
            at(b.x, bh, side * (b.w + .05)), at(a.x, ah, side * (a.w + .05))], side > 0);
          Q('sandstone', [at(a.x, ah - .22, side * (a.w + .05)), at(b.x, bh - .22, side * (b.w + .05)),
            at(b.x, bh, side * (b.w + .05)), at(a.x, ah, side * (a.w + .05))], side < 0);
        }
      }
    }
    if (tier === 0 && g.detail === 3) for (const x0 of pierXs) for (const side of [-1, 1]) {
      const h = top(x0), w = halfWidth(x0), face = side * w, out = side * (w + .55);
      Q('sandstone', [at(x0 - 1, h + .45, face), at(x0 + 1, h + .45, face),
        at(x0 + 1, h + .45, out), at(x0 - 1, h + .45, out)], side > 0);
      Q('sandstone', [at(x0 - 1, h + .27, out), at(x0 + 1, h + .27, out),
        at(x0 + 1, h + .45, out), at(x0 - 1, h + .45, out)], side < 0);
      for (const dx of [-.55, .55]) {
        const xp = x0 + dx;
        quad('sandstone', at(xp, h - .35, face), at(xp, h + .45, out), at(xp, h + .27, out), at(xp, h - .35, face));
      }
    }
  }
  for (const [material, { positions, uvs }] of batches) surface(g, material, positions, uvs);
}

export { guadianaBridge } from './w345-r19.js';
