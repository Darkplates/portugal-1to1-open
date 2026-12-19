import { finial } from '../geometry.js';
import { mulberry32 } from '../../../shared/hash.js';
import { axes, archedDoor, box, position, roof, shell, window } from '../sul/wave4-geometry.js';
import { archRim, brokenWall, deckBeam, lerp, openingHead, rail, rock } from '../sul/wave7-geometry.js';
import { cross, outline } from '../sul/structures.js';
import { emit, footprint } from './mesh.js';

function monte(g, { parts: { descent, ticket } }) {
  const path = descent.rings[0];
  const [a, b] = [path[0], path.at(-1)].sort((a, b) => b[2] - a[2]);
  const yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
  // The two-seat sledge in the Madeira Ethnographic Museum is 1.64 × 0.82 × 0.756 m.
  for (const [x, z, y, angle] of [[-0.7, -0.5, 0, yaw], [1.32, 0.25, 0, yaw + 0.1],
    [0.2, 2.74, ticket.center[2], yaw - 0.04]]) {
    const frame = { x, z, y, yaw: angle };
    const anchor = (u, v, h) => position(frame, u, v, y + h);
    for (const side of [-1, 1]) {
      const u = side * 0.36;
      g.chain('wood', [anchor(u, -0.78, 0.045), anchor(u, 0.61, 0.045),
        anchor(u, 0.76, 0.13), anchor(u, 0.81, 0.25)], 0.10, 0.08);
      for (const v of [-0.46, 0.48]) g.beam('wood', anchor(u, v, 0.085), anchor(u, v, 0.29), 0.075);
      g.beam('wicker', anchor(u, -0.54, 0.68), anchor(u, 0.57, 0.55), 0.080, 0.075, true);
      const courses = g.detail < 2 ? 3 : 7;
      for (let i = 0; i < courses; i++) {
        const height = 0.31 + 0.25 * i / courses;
        g.beam(i % 2 ? 'wood' : 'wicker', anchor(u, -0.55, height),
          anchor(u, 0.58, height - 0.05), 0.035, 0.045, true);
      }
    }
    box(g, 'wicker', frame, 0, y + 0.27, 0, 0.80, 0.11, 1.15);
    box(g, 'red', frame, 0, y + 0.39, -0.20, 0.68, 0.09, 0.36);
    box(g, 'wicker', frame, 0, y + 0.30, -0.57, 0.80, 0.40, 0.08);
    g.beam('wicker', anchor(-0.36, 0.77, 0.17), anchor(0.36, 0.77, 0.17), 0.046, 0.046, true);
  }
}

function poolSurface(g, part, material, y) {
  const [x, z] = part.center;
  const rings = part.rings.map(ring => ring.map(point => point.slice(0, 2)));
  const [left, right] = [Math.min, Math.max].map(fn => fn(...rings.flat().map(p => p[0])) - x);
  const [near, far] = [Math.min, Math.max].map(fn => fn(...rings.flat().map(p => p[1])) - z);
  const first = g.group.children.length;
  footprint(g, { rings, x, z, box: [left, near, right, far], role: 'pool' }, null, material, y, y);
  for (const mesh of g.group.children.slice(first)) mesh.userData.terrainSurface = true;
}

function oval(x, z, rx, rz, count = 18) {
  return Array.from({ length: count }, (_, i) => {
    const angle = -Math.PI * 2 * i / count;
    return [x + rx * Math.cos(angle), z + rz * Math.sin(angle), 0];
  });
}

function cascade(g, material, x, y, z, width, drop, drift, segments) {
  const positions = [], uvs = [];
  function node(t, side) {
    const spread = (0.32 + t * 0.68) * width * side / 2;
    return [x + spread + Math.sin(t * 8 + x) * width * 0.12, y - drop * t, z + drift * t * t];
  }
  for (let i = 0; i < segments; i++) {
    const t0 = i / segments, t1 = (i + 1) / segments;
    const a = node(t0, -1), b = node(t0, 1), c = node(t1, -1), d = node(t1, 1);
    for (const p of [a, c, b, b, c, d, b, c, a, d, c, b]) {
      positions.push(...p);
      uvs.push(p[0] / 3, p[1] / 2);
    }
  }
  const mesh = emit(g, material, positions, uvs);
  mesh.userData.terrainSurface = true;
}

function fontes(g) {
  const basin = oval(0, 2.1, 8.6, 5.3);
  poolSurface(g, { rings: [basin], center: [0, 2.1] }, 'water', 0.12);
  const rng = mulberry32(333732579);
  for (let i = 0; i < 13; i++) {
    const angle = -Math.PI * (0.12 + 0.75 * i / 12);
    const x = Math.cos(angle) * 10, z = 2.4 + Math.sin(angle) * 7.6;
    const h = 10 + Math.sin(Math.PI * i / 12) * 11.6 + rng() * 2.1;
    const width = 2.0 + rng() * 1.8;
    rock(g, i % 4 === 1 ? 'scrub' : 'basalt', oval(x, z - 1.2, width, 3.75, 8), [x, z - 1.2], -0.65, h, i);
    if (g.detail >= 2 || i % 2 === 0) {
      const drop = Math.max(4, h * (0.56 + 0.39 * rng()));
      cascade(g, 'foam', x + (rng() - 0.5) * 0.5, drop + 0.14, z + 1.07,
        0.23 + rng() * 0.6, drop, 1.5, g.detail < 2 ? 4 : 8);
    }
  }
}

function guindaste(g, { parts: { deckWest, deckEast } }) {
  for (const part of [deckWest, deckEast]) {
    const line = part.rings[0];
    const [a, b] = [...line].sort((a, b) => b[2] - a[2]);
    // Both glass fingers are cantilevered from the surveyed landward point.
    const y = Math.max(a[2], b[2]) + 0.22;
    const span = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const dx = (b[0] - a[0]) / span, dz = (b[1] - a[1]) / span;
    const width = 2.32;
    deckBeam(g, 'glass', [a[0], y, a[1]], [b[0], y, b[1]], width, 0.12);
    for (const side of [-1, 1]) {
      const u = -dz * side * width / 2, v = dx * side * width / 2;
      const start = [a[0] + u, y, a[1] + v], end = [b[0] + u, y, b[1] + v];
      g.beam('iron', start, end, 0.18);
      rail(g, 'iron', [start, end], { height: 1.05, spacing: 1.5 });
      g.beam('iron', [start[0], y - 1.22, start[2]], [end[0], y - 0.16, end[2]], 0.22);
    }
    const tip = side => [b[0] - dz * side * width / 2, y + 1.05, b[1] + dx * side * width / 2];
    g.beam('iron', tip(-1), tip(1), 0.075);
    if (g.detail) {
      for (const t of [0.25, 0.5, 0.75]) {
        const [x, z] = lerp(a, b, t);
        g.beam('iron', [x - dz * width / 2, y - 0.15, z + dx * width / 2],
          [x + dz * width / 2, y - 0.15, z - dx * width / 2], 0.1);
      }
    }
  }
}

function balcoes(g, { parts: { approach } }) {
  const path = approach.rings[0];
  const towardPath = [path[0], path.at(-1)].sort((a, b) => Math.hypot(...a.slice(0, 2)) - Math.hypot(...b.slice(0, 2)))[1];
  const frame = { x: 0, z: 0, yaw: Math.atan2(-towardPath[0], -towardPath[1]) };
  const edge = [[-3.7, -2.35], [-4.25, 0.1], [-3.28, 2.42], [-1.25, 3.48],
    [1.5, 3.55], [3.65, 2.1], [4.1, -0.08], [3.3, -2.2]];
  const ring = edge.map(([x, z]) => {
    const p = position(frame, x, z, 0);
    return [p[0], p[2], p[1]];
  });
  outline(g, 'basalt', { rings: [ring] }, -0.55, 0.66);
  const ledge = ring.map(([x, z]) => [x, 0.22, z]);
  g.chain('basalt', ledge, 0.32, 0.32);
  rail(g, 'iron', ledge, { height: 0.95, spacing: 1.2 });
  if (g.detail) {
    for (const u of [-2.15, 2.15]) {
      box(g, 'basalt', frame, u, 0.04, -0.6, 1.58, 0.46, 0.31);
      box(g, 'ruin', frame, u, 0.50, -0.6, 1.65, 0.14, 0.42);
    }
  }
}

function caldeiraVelha(g, { parts: { main, waterfall, lowerPool } }) {
  const y = Math.min(...main.rings[0].map(point => point[2])) + 0.72;
  const lower = Math.max(...lowerPool.rings[0].map(point => point[2])) + 0.11;
  poolSurface(g, main, 'ochreWater', y);
  poolSurface(g, lowerPool, 'ochreWater', lower);
  const closed = [...lowerPool.rings[0], lowerPool.rings[0][0]].map(([x, z]) => [x, lower + 0.12, z]);
  g.chain('basalt', closed, 0.31, 0.53);
  const [x, z, ground] = waterfall.center;
  const height = Math.max(5, ground + 5.8 - y);
  for (const offset of [-2.4, 0, 2.5]) {
    const ring = oval(x + offset, z - 0.9, 2.4, 2.0, 10);
    rock(g, offset === 0 ? 'basalt' : 'scrub', ring, [x + offset, z - 0.9], y - 0.5, height, offset);
  }
  cascade(g, 'foam', x, y + height, z + 0.68, 0.8, height, 1.0, 8);
  if (g.detail) cascade(g, 'foam', x + 0.77, y + height * 0.63, z + 0.73, 0.32, height * 0.63, 0.94, 5);
}

function mosteiros(g, { parts }) {
  const heights = { main: 29, west: 31, south: 14, east: 13 };
  for (const [role, part] of Object.entries(parts)) {
    rock(g, 'basalt', part.rings[0], part.center, -1.6, heights[role], role.length,
      g.detail < 2 ? 4 : 8);
  }
}

function ferraria(g, { parts: { main } }) {
  // The ocean owns the surface. Keep the inlet open between the irregular
  // basalt ledges, with the access ladder and tether ropes above the tide.
  const frame = axes(main), { w, d } = frame;
  const inside = (x, z) => position(frame, x, z, 0);
  const row = [[-1, 0.22, 3.4], [-1, -0.03, 2.6], [-1, -0.23, 3.1], [-1, -0.45, 2.3],
    [1, 0.41, 2.3], [1, 0.12, 3.05], [1, -0.17, 2.5], [1, -0.43, 2.0]];
  for (const [side, along, h] of row) {
    const [x, , z] = inside(side * w * 0.44, along * d);
    const ring = oval(x, z, 3.3, 5.25, 9);
    rock(g, 'basalt', ring, [x, z], -0.65, h, along);
  }
  for (const along of [-0.18, 0.11]) {
    const point = (side, y) => position(frame, side * w * 0.32, along * d, y);
    const [left, right] = [-1, 1].map(side => point(side, 1.13));
    const mid = lerp(left, right, 0.5);
    mid[1] -= 0.23;
    g.chain('wood', [left, mid, right], 0.036, 0.036, true);
    for (const point of [left, right]) g.beam('iron', [point[0], 0.48, point[2]], point, 0.08);
  }
  for (const side of [-1, 1]) {
    const u = w * 0.32 + side * 0.29;
    g.beam('iron', position(frame, u, d * 0.37, -0.2), position(frame, u, d * 0.37, 2.45), 0.063);
  }
  for (let y = -0.07; y < 2.35; y += 0.26) {
    g.beam('iron', position(frame, w * 0.32 - 0.29, d * 0.37, y),
      position(frame, w * 0.32 + 0.29, d * 0.37, y), 0.044);
  }
}

function caldeiraFaial(g, { parts: { tunnel }, patch }, _entry, _detail, preview) {
  const points = tunnel.rings[0];
  const a = points[0], b = points.at(-1);
  const yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
  for (const [x, z, y] of [a, b]) {
    const frame = { x, y, z, yaw };
    openingHead(g, 'basalt', frame, { spring: y + 1.05, rise: 1.15,
      opening: 2.35, width: 3.55, top: y + 2.88, depth: 0.9 });
    for (const side of [-1, 1]) {
      box(g, 'basalt', frame, side * 1.46, y - 0.4, 0, 0.60, 1.46, 1.05);
    }
    archRim(g, 'ruin', frame, 0, 0.51, y + 1.05, 2.35, 1.15, 0.2);
  }
  const rim = [[-4.1, 0.18, -1.94], [-3.32, 0.2, -3.4], [2.4, 0.16, -3.65], [3.8, 0, -2.13]];
  g.chain('basalt', rim, 0.42, 0.43);
  rail(g, 'iron', rim, { height: 0.96, spacing: 1.37 });
  if (!preview) return;
  const { half, step, heights } = patch;
  const n = 1 + 2 * half / step;
  const stride = g.detail ? 1 : 2;
  const point = (i, j) => [i * step - half, heights[j * n + i] - 0.10, j * step - half];
  const positions = [], uvs = [];
  for (let j = 0; j + stride < n; j += stride) {
    for (let i = 0; i + stride < n; i += stride) {
      const a = point(i, j), b = point(i + stride, j), c = point(i, j + stride), d = point(i + stride, j + stride);
      for (const p of [a, c, b, b, c, d]) {
        positions.push(...p);
        uvs.push(p[0] / 10, p[2] / 10);
      }
    }
  }
  emit(g, 'scrub', positions, uvs).userData.terrainSurface = true;
}

function oitoArcos(g, { parts: { main } }) {
  const path = main.rings[0];
  const start = path[0], end = path.at(-1);
  const w = Math.hypot(end[0] - start[0], end[1] - start[1]);
  const yaw = -Math.atan2(end[1] - start[1], end[0] - start[0]);
  const [x, z] = lerp(start, end, 0.5);
  const frame = { x, z, yaw };
  const width = w / 8;
  const deck = u => {
    const fraction = u / w + 0.5;
    const middle = Math.hypot(path[1][0] - start[0], path[1][1] - start[1]) / w;
    const [a, b] = fraction <= middle ? [main.deck[0], main.deck[1]] : [main.deck[1], main.deck[2]];
    const t = fraction <= middle ? fraction / middle : (fraction - middle) / (1 - middle);
    return a + (b - a) * t;
  };
  for (let i = 0; i < 8; i++) {
    const u = (i - 3.5) * width;
    const t = deck(u - width / 2) - 0.58;
    const spring = t - 4.65;
    const rise = 3.67;
    openingHead(g, 'basalt', frame, { x: u, spring, rise, opening: width * 0.79,
      width, top: t + 0.56, depth: 8.02 });
    const pier = width * 0.15;
    box(g, 'basalt', frame, u - width / 2, -3.6, 0, pier, spring + 3.62, 8.45);
    if (i === 7) box(g, 'basalt', frame, u + width / 2, -3.6, 0, pier, spring + 3.62, 8.45);
    for (const side of [-1, 1]) {
      archRim(g, 'ruin', frame, u, side * 4.07, spring, width * 0.79, rise, 0.27);
      const points = [u - width / 2, u + width / 2].map(a =>
        position(frame, a, side * 3.97, deck(a) + 0.81));
      g.beam('ruin', points[0], points[1], 0.42, 0.22);
    }
  }
}

function matriz(g, { parts: { main } }) {
  const frame = axes(main), { w, d } = frame;
  shell(g, 'basalt', main, 10.75);
  roof(g, 'tile', main, 10.75, 3.65);
  const face = d / 2;
  const width = w * 0.57;
  const [gableX, , gableZ] = position(frame, 0, face + 0.43, 0);
  g.profile('basalt', [[-width / 2, 9.2], [width / 2, 9.2], [width / 2, 10.9], [0, 15.65],
    [-width / 2, 10.9]], gableZ, 0.57, frame.yaw, gableX);
  for (const u of [-0.37, 0, 0.37]) {
    archedDoor(g, 'ruin', 'dark', frame, width * u, 0.03, face + 0.42,
      u === 0 ? 2.65 : 1.35, u === 0 ? 2.32 : 1.80, u === 0 ? 1.77 : 0.96, true);
  }
  window(g, 'ruin', 'dark', frame, 0, 6.7, face + 0.47, 1.44, 2.13);
  const side = w * 0.35;
  box(g, 'basalt', frame, side, -0.1, face - 3.9, 5.35, 18.3, 5.05);
  archedDoor(g, 'ruin', 'dark', frame, side, 14.36, face - 1.32, 1.67, 1.5, 0.8, true);
  box(g, 'ruin', frame, side, 18.12, face - 3.9, 5.64, 0.55, 5.39);
  const [x, , z] = position(frame, side, face - 3.9, 0);
  finial(g, 'basalt', x, 18.67, z, 2.15, 1.38);
  const [crossX, , crossZ] = position(frame, 0, face + 0.25, 0);
  cross(g, 'ruin', crossX, 15.47, crossZ, 1.2);
}

function ribeirinha(g, { parts: { main, tower } }) {
  const frame = axes(main);
  brokenWall(g, 'ruin', main, 4.1, 0.84);
  const { w, d } = frame;
  const x = -w * 0.04, z = d * 0.33;
  const y = 0.01;
  for (const side of [-1, 1]) {
    box(g, 'ruin', frame, x + side * 1.81, y - 0.3, z, 1.12, 8.4 + side * 0.45, 4.75);
    box(g, 'ruin', frame, x + side * 1.48, 7.95 + side * 0.45, z, 1.32, 0.58, 4.1);
  }
  openingHead(g, 'ruin', frame, { x, z, spring: 4.9, rise: 1.65, opening: 2.45,
    width: 4.76, top: 7.65, depth: 0.72 });
  for (const ratio of [-0.33, 0.30]) {
    window(g, 'white', 'dark', frame, w * ratio, 1.38, d * 0.5, 0.78, 1.07);
  }
  const [e, n, base] = tower.center;
  g.cylinder('white', e, base, n, 0.20, 4.62, 8);
  g.cylinder('red', e, base + 4.57, n, 0.39, 0.43, 10, 0.83);
}

function cima(g, { parts }) {
  for (const role of ['northWing', 'southWing', 'eastWing']) {
    const part = parts[role], eave = part.center[2] + 3.4;
    shell(g, 'white', part, eave);
    roof(g, 'tile', part, eave, 1.35);
    const frame = axes(part);
    for (const t of [-0.29, 0, 0.29]) window(g, 'basalt', 'glass', frame, frame.w * t,
      frame.y + 0.8, frame.d / 2, 0.62, 1.34);
  }
  const part = parts.main;
  const frame = axes(part);
  shell(g, 'white', part, 10.4);
  box(g, 'basalt', frame, 0, 10.32, 0, frame.w + 0.6, 0.48, frame.d + 0.6);
  g.cylinder('white', 0, 10.75, 0, 1.93, 0.61, 12);
  g.cylinder('glass', 0, 11.35, 0, 1.50, 2.18, g.detail < 2 ? 8 : 16);
  g.cylinder('tile', 0, 13.45, 0, 1.67, 1.16, 16, 0.14);
  finial(g, 'basalt', 0, 14.54, 0, 0.47, 0.10);
  for (const y of [2.0, 5.15, 7.87]) window(g, 'basalt', 'glass', frame, 0, y, frame.d / 2, 0.67, 1.12);
}

export const wave7Models = {
  'carros-de-cesto-do-monte': [monte, ['wood', 'wicker', 'red']],
  'levada-das-25-fontes': [fontes, ['water', 'basalt', 'scrub', 'foam']],
  'miradouro-do-guindaste': [guindaste, ['glass', 'iron']],
  'miradouro-dos-balcoes': [balcoes, ['basalt', 'iron', 'ruin']],
  'caldeira-velha': [caldeiraVelha, ['ochreWater', 'basalt', 'scrub', 'foam']],
  'ilheus-dos-mosteiros': [mosteiros, ['basalt']],
  'ponta-da-ferraria': [ferraria, ['basalt', 'iron', 'wood']],
  'caldeira-do-faial': [caldeiraFaial, ['scrub', 'basalt', 'ruin', 'iron']],
  'ponte-dos-oito-arcos': [oitoArcos, ['basalt', 'ruin']],
  'igreja-de-sao-miguel-arcanjo': [matriz, ['basalt', 'dark', 'tile', 'ruin']],
  'farol-da-ribeirinha': [ribeirinha, ['ruin', 'white', 'dark', 'red']],
  'farol-do-ilheu-de-cima': [cima, ['basalt', 'white', 'tile', 'glass']],
};
