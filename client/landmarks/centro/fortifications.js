import { battlements, hipRoof, portal } from '../geometry.js';
import { at, footprint, gable, pathLength, polylinePosition } from './geometry.js';

function continuousWall(g, path, height, width) {
  const normal = (a, b) => {
    const x = b[2] - a[2], z = a[0] - b[0], span = Math.hypot(x, z);
    return span > 1e-6 ? [x / span, z / span] : [0, 0];
  };
  const closed = Math.hypot(path[0][0] - path.at(-1)[0], path[0][2] - path.at(-1)[2]) < 1e-5;
  const sections = path.map(([x, y, z], i) => {
    const point = path[i];
    const before = normal(path[i - 1] ?? (closed ? path.at(-2) : point), point);
    const after = normal(point, path[i + 1] ?? (closed ? path[1] : point));
    const a = before[0] + after[0], b = before[1] + after[1], span = Math.hypot(a, b);
    const [u, v] = span > 1e-5 ? [a / span, b / span] : after;
    return [[x + u * width / 2, y - .35, z + v * width / 2], [x - u * width / 2, y - .35, z - v * width / 2],
      [x + u * width / 2, y + height, z + v * width / 2], [x - u * width / 2, y + height, z - v * width / 2]];
  });
  for (let i = 1; i < sections.length; i++) {
    const faces = [['stone', 0, 4, 6, 2], ['stone', 1, 3, 7, 5], ['trim', 2, 6, 7, 3]];
    if (!closed && i === 1) faces.push(['stone', 0, 2, 3, 1]);
    if (!closed && i === sections.length - 1) faces.push(['stone', 4, 5, 7, 6]);
    g.facets([...sections[i - 1], ...sections[i]], faces);
  }
}

export function wall(g, path, height, {
  width = 2.2, crenellated = true, fitCorners = false, spacingScale = 1, rearMerlons = true, continuous = false,
} = {}) {
  if (continuous) continuousWall(g, path, height, width);
  else for (let i = 1; i < path.length; i++) {
    const [ax, ay, az] = path[i - 1], [bx, by, bz] = path[i];
    const length = Math.hypot(bx - ax, bz - az);
    if (length < 0.05) continue;
    const nx = (bz - az) / length * width / 2, nz = (ax - bx) / length * width / 2;
    const a = [ax + nx, ay - 0.35, az + nz], b = [bx + nx, by - 0.35, bz + nz];
    const c = [bx - nx, by - 0.35, bz - nz], d = [ax - nx, ay - 0.35, az - nz];
    const top = ([x, y, z]) => [x, y + height + 0.35, z];
    g.facets([a, b, c, d, top(a), top(b), top(c), top(d)],
      [['stone', 0, 1, 5, 4], ['stone', 1, 2, 6, 5], ['stone', 2, 3, 7, 6],
        ['stone', 3, 0, 4, 7], ['trim', 4, 5, 6, 7]]);
  }
  if (!crenellated) return;
  const length = pathLength(path), spacing = [3.2, 2.5, 2.15, 1.7][g.quality]*spacingScale;
  for (let t = 0.55; t < length - 0.55; t += spacing) {
    const [x, y, z] = polylinePosition(path, t);
    const [e, , n] = polylinePosition(path, t + 0.3);
    const yaw = Math.atan2(z - n, e - x);
    // At tight bends constrain the entire merlon to the half-width
    // disc at its station, including the two outer corners.
    const offset = fitCorners ? Math.sqrt((width/2)**2-.48**2)-.26 : width*.31;
    g.box('stone', x - Math.sin(yaw) * offset, y + height, z - Math.cos(yaw) * offset, 0.96, 0.75, 0.52, yaw);
    if (g.quality > 1 && rearMerlons) g.box('stone', x + Math.sin(yaw) * offset, y + height, z + Math.cos(yaw) * offset, 0.96, 0.65, 0.49, yaw);
  }
}

function keep(g, p) {
  const f = at(g, p), w = p.w || 7.5, d = Math.max(p.d || 7.5, w * 0.38);
  const merlon = Math.min(1.25, p.h * 0.085);
  const body = p.h - merlon - 0.5;
  if (p.rings) footprint(g, p, 'stone', body, 'trim');
  else f.box('stone', 0, 0, 0, w, body, d);
  battlements(f, 'stone', 0, body, 0, w, d, 1.65, merlon);
  for (const x of [-w * 0.22, w * 0.22]) {
    f.box('detail', x, body * 0.60, d / 2 + 0.01, 0.27, 1.25, 0.08);
  }
}

function clockTower(g, p, lucano = false) {
  const f = at(g, p), { w, d, h } = p;
  footprint(g, p, 'stone', h * 0.77);
  f.box('trim', 0, h * 0.64, 0, w + 0.38, 0.32, d + 0.38);
  portal(f, 'trim', 'detail', 0, h * 0.53, d / 2 + 0.05, w * 0.27, 0.95, 0.43, false, 0.15);
  hipRoof(f, 'roof', 0, h * 0.77, 0, w + 0.2, d + 0.2, h * (lucano ? 0.17 : 0.2), 0.12);
  if (lucano) {
    const z = d / 2 + 0.16;
    f.ball('trim', 0, h * 0.48, z, 0.65, 0.65, 0.14);
    f.beam('detail', [0, h * 0.48, z + 0.14], [0.28, h * 0.52, z + 0.14], 0.06);
    f.box('trim', 0, h * 0.94, 0, 0.22, h * 0.06, 0.22);
  }
}

function gate(g, p) {
  const f = at(g, p);
  const y = Math.max(4, p.h);
  for (const side of [-1, 1]) f.box('stone', side * 2.58, 0, 0, 1.9, y - 0.25, 4.5);
  const a = f.pos([-2.6, 0, 0]), b = f.pos([2.6, 0, 0]);
  // The actual portal remains open through the thickness of the wall.
  const profile = [[-2.6, 2.8], [-1.6, 2.8], [-1.45, 3.4], [-1, 3.85],
    [0, 4.12], [1, 3.85], [1.45, 3.4], [1.6, 2.8], [2.6, 2.8], [2.6, y], [-2.6, y]];
  f.profile('stone', profile, 0, 4.45);
  for (const point of [a, b]) g.cylinder('trim', point[0], p.y + y - 0.35, point[2], 0.6, 0.35, 8);
}

function obidos(g, p) {
  wall(g, p.path, 7, { width: 3 });
  const f = at(g, p);
  const z = p.d * 0.30;
  f.box('stone', -p.w * 0.13, 0, z - 1.8, p.w * 0.48, 10.2, 9.2);
  hipRoof(f, 'roof', -p.w * 0.13, 10.2, z - 1.8, p.w * 0.49, 9.5, 2.1);
  for (const side of [-1, 1]) {
    const x = side * p.w * 0.31;
    f.cylinder('stone', x, 0, z, 3.65, p.h - 1.15, 16, 0.88);
    for (let i = 0; i < 10; i++) {
      const a = i * Math.PI / 5;
      f.box('stone', x + Math.sin(a) * 2.96, p.h - 1.15, z + Math.cos(a) * 2.96, 0.93, 1.15, 0.72, a);
    }
  }
}

function belmonte(g, p) {
  wall(g, p.path, p.h, { width: 2.35 });
  const f = at(g, p);
  const x = -p.w * 0.30, z = -p.d * 0.30;
  f.box('stone', x, 0, z, 8.3, 12.7, 8.4);
  battlements(f, 'stone', x, 12.7, z, 8.3, 8.4, 1.55, 1.18);
  portal(f, 'trim', 'detail', x, 3.1, z + 4.27, 2.0, 2.15, 0.9, true, 0.22);
  f.box('stone', p.w * 0.20, 0, p.d * 0.19, 13, 9.5, 7.2);
  f.box('detail', p.w * 0.20, 5.3, p.d * 0.19 + 3.6, 2.3, 2.7, 0.12);
  f.box('trim', p.w * 0.20, 5.05, p.d * 0.19 + 3.74, 3.0, 0.22, 0.38);
}

function leiriaPalace(g, p) {
  const f = at(g, p);
  footprint(g, p, 'stone', p.h * 0.67, 'trim');
  f.box('stone', 0, 0, 0, p.w * 0.70, p.h * 0.72, p.d * 0.70);
  hipRoof(f, 'roof', 0, p.h * 0.72, 0, p.w * 0.73, p.d * 0.73, p.h * 0.10);
  const w = p.w * 0.78, z = p.d * 0.43;
  f.box('stone', 0, 0, z, w, p.h * 0.54, 2.7);
  for (let i = 0; i <= 8; i++) {
    const x = -w / 2 + w * i / 8;
    f.box('trim', x, p.h * 0.54, z, 0.68, p.h * 0.27, 2.3);
    if (i < 8) {
      const mid = x + w / 16;
      f.profile('trim', [[-w / 16, p.h * 0.71], [0, p.h * 0.82], [w / 16, p.h * 0.71],
        [w / 16, p.h * 0.88], [-w / 16, p.h * 0.88]], z, 2.3, 0, mid);
      f.box('trim', mid, p.h * 0.54, z + 0.95, w / 8, 0.75, 0.41);
    }
  }
  for (const side of [-1, 1]) {
    f.box('stone', side * p.w * 0.42, 0, z - 1.8, 5.8, p.h - 1.5, 6.7);
    battlements(f, 'stone', side * p.w * 0.42, p.h - 1.5, z - 1.8, 5.8, 6.7, 1.75, 1);
  }
}

function leiriaChurch(g, p) {
  const f = at(g, p);
  footprint(g, p, 'stone', p.h * 0.63, 'roof');
  gable(f, 'roof', 0, p.h * 0.63, 0, p.w * 0.93, p.d * 0.91, p.h * 0.24, false);
  portal(f, 'trim', 'detail', -p.w * 0.18, 0.12, p.d / 2 + 0.02, 2.8, 2.7, 1.35, true, 0.2);
}

function romanVilla(g, p, layout) {
  const f = at(g, p), { w, d, inner } = layout;
  for (const side of [-1, 1]) {
    f.box('stone', 0, 0, side * d / 2, w, p.h, 0.7);
    f.box('stone', side * w / 2, 0, 0, 0.7, p.h, d);
    if (!inner) continue;
    for (let i = 0; i < 7; i++) {
      const x = w * (i - 3) * 0.095;
      f.cylinder('trim', x, 0, side * d * 0.23, 0.31, p.h * 0.92, 8);
      if (i > 0) f.box('stone', x, 0, side * d * 0.38, 0.46, p.h * 0.58, d * 0.24);
    }
    f.box('trim', side * w * 0.23, 0.025, 0, w * 0.075, 0.10, d * 0.55);
  }
  if (inner) {
    f.box('roof', 0, 0.035, 0, w * 0.45, 0.12, d * 0.45);
    for (const side of [-1, 1]) f.box('detail', 0, 0.15, side * d * 0.14, w * 0.35, 0.055, d * 0.054);
    f.cylinder('trim', 0, 0.15, 0, 2.2, 0.40, 16);
  }
}

export const FORTIFICATION_MODELS = {
  wall: (g, p) => wall(g, p.path, p.h, { continuous: p.grounded27 }),
  keep, 'point-keep': keep, 'clock-tower': clockTower,
  lucano: (g, p) => clockTower(g, p, true),
  'town-gate': gate, 'obidos-keep': obidos, 'belmonte-wall': belmonte,
  'leiria-palace': leiriaPalace, 'leiria-church': leiriaChurch,
  'linhares-wall': (g, p) => wall(g, p.path, p.h, { width: 2.8 }),
  'pombal-wall': (g, p) => footprint(g, p, 'stone', p.h, 'trim'),
  'roman-wall': (g, p) => wall(g, p.path, p.h, { width: 2.4, crenellated: false }),
  'roman-foundation': (g, p) => footprint(g, p, 'stone', p.h, 'trim'),
  'roman-villa': (g, p) => romanVilla(g, p, { w: 23, d: 24.7, inner: true }),
  'roman-house': (g, p) => romanVilla(g, p, { w: 32, d: 34, inner: true }),
  'roman-forum': (g, p) => romanVilla(g, p, { w: 44, d: 28, inner: false }),
  'roman-baths': (g, p) => romanVilla(g, p, { w: 29, d: 35, inner: true }),
};
