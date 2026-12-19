import { viseuCathedral, santaJoana } from './w344-round6.js';
import { guardaCathedral } from './w344-round5.js';
import { library, aveiroCathedral, goncalinho } from './w344-round4.js';
import { claraVelha } from './w344-round3.js';
import { withRanges } from './w344-faces.js';
import { battlements, finial, hipRoof, portal, series } from '../geometry.js';
import { arcade, at, footprint, gable, patternedFacade } from './geometry.js';

function cornice(f, w, h, d, z = 0) {
  f.box('trim', 0, h, z, w + 0.45, 0.32, d + 0.45);
}

function cross(f, x, y, z, h) {
  f.box('trim', x, y, z, h * 0.16, h, h * 0.16);
  f.box('trim', x, y + h * 0.57, z, h * 0.7, h * 0.14, h * 0.14);
}

function dome(f, x, y, z, radius, height, material = 'roof') {
  f.lathe(material, x, y, z, series(9, 0, Math.PI / 16).map(a =>
    [Math.cos(a) * radius, Math.sin(a) * height]), 20);
}

function pairedColumns(f, x, base, z, span, height, radius) {
  for (const side of [-1, 1]) {
    const px = x + side * span / 2;
    f.box('trim', px, base, z, radius * 2.95, height * 0.12, radius * 2.95);
    f.cylinder('trim', px, base + height * 0.08, z, radius, height * 0.84, 10, 0.85);
    f.box('trim', px, base + height * 0.9, z, radius * 2.6, height * 0.10, radius * 2.6);
  }
}

function bellTower(f, x, z, w, d, top, domeTop = false, fortified = false) {
  const shaft = top * (domeTop ? 0.76 : 0.89);
  f.box('stone', x, 0, z, w, shaft, d);
  f.box('trim', x, shaft - 0.6, z, w + 0.35, 0.48, d + 0.35);
  const bell = Math.min(w * 0.48, 2.15);
  portal(f, 'trim', 'detail', x, shaft - 4.1, z + d / 2 + 0.03, bell, 1.65, 0.75, fortified, 0.14);
  f.box('detail', x, shaft - 3.9, z - d / 2 - 0.04, bell, 2.3, 0.1);
  if (fortified) {
    battlements(f, 'stone', x, shaft - 0.02, z, w, d, 1.4, Math.max(0.55, top - shaft - 0.7));
  } else if (domeTop) {
    const drum = top * 0.065;
    f.cylinder('trim', x, shaft, z, w * 0.52, drum, 16, 0.93);
    dome(f, x, shaft + drum, z, w * 0.48, top - shaft - drum - 1);
    finial(f, 'trim', x, top - 1, z, 1, w * 0.1);
  } else {
    hipRoof(f, 'roof', x, shaft, z, w + 0.45, d + 0.45, top - shaft, 0.12);
  }
}

function church(g, p, design) {
  const { w, d, h } = p, f = at(g, p);
  const z = d / 2, body = h * design.eaves;
  const naveWidth = w * design.nave;
  footprint(g, p, 'stone', body, 'roof');
  gable(f, 'roof', 0, body - 0.03, -d * 0.07, naveWidth, d * 0.84, h * 0.13);
  const frontWidth = Math.min(w * 0.93, design.screen);
  f.box('stone', 0, 0, z - 1.05, frontWidth, body, 2.15);
  for (const side of [-1, 1]) {
    const x = side * naveWidth * 0.49;
    for (const dz of series(Math.max(3, Math.round(d / 7)), -d * 0.38, d / Math.max(4, Math.round(d / 6)))) {
      f.box('trim', x, 0, dz, 0.98, body * 0.83, 1.45);
      if (design.gothic) f.box('trim', x, body * 0.66, dz, 0.78, body * 0.28, 1.05);
    }
  }
  portal(f, 'trim', 'detail', 0, 0.28, z + 0.12, design.entry, body * 0.21, body * 0.13, design.gothic, 0.24);
  cornice(f, frontWidth, body - 0.15, 2.2, z - 1.05);
  return { f, z, body, frontWidth };
}

function romanesque(g, p) {
  const { f, z, body } = church(g, p, { eaves: 0.67, nave: 0.55, screen: 19, entry: 3.9 });
  const { h, d } = p;
  for (const side of [-1, 1]) {
    f.box('stone', side * 4.85, 0, z - 1.8, 2.05, body + 0.55, 3.8);
    f.box('trim', side * 3.9, 0.25, z + 0.5, 0.55, 8.5, 0.65);
  }
  portal(f, 'trim', 'detail', 0, body * 0.62, z + 0.15, 2.7, 2.3, 1.1, false, 0.25);
  f.box('stone', 0, body, -d * 0.11, 6.8, h - body - 1.55, 7.1);
  battlements(f, 'stone', 0, h - 1.56, -d * 0.11, 6.8, 7.1, 1.65, 1.05);
  battlements(f, 'stone', 0, body, z - 1.6, 18, 3.4, 1.6, 0.85);
  const side = at(g, { ...p, yaw: p.yaw + 90 });
  portal(side, 'trim', 'detail', -d * 0.1, 0.25, p.w * 0.43, 3, 3.4, 1.4, false, 0.2);
}

function chapel(g, p) {
  const f = at(g, p), { w, d, h } = p, z = d / 2;
  const body = h * 0.72;
  footprint(g, p, 'stone', body, 'roof');
  gable(f, 'roof', 0, body - 0.02, 0, w * 0.82, d * 0.92, h * 0.20, d >= w);
  portal(f, 'trim', 'detail', 0, 0.12, z + 0.06, Math.min(w * 0.42, 3.7), h * 0.20, h * 0.07, false, 0.18);
  pairedColumns(f, 0, 0, z, Math.min(6.6, w * 0.73), body * 0.86, 0.29);
  cross(f, 0, h * 0.92, 0, h * 0.08);
}

function claraNova(g, p) {
  chapel(g, p);
  const f = at(g, p);
  const d = p.d, w = p.w;
  for (const side of [-1, 1]) bellTower(f, side * w * 0.30, d * 0.31, w * 0.11, 6.4, p.h * 0.91, true);
  f.box('trim', 0, p.h * 0.42, d / 2 + 0.1, w * 0.52, 0.58, 0.7);
}

function cloister(g, p) {
  footprint(g, p, 'stone', p.h, 'roof');
  for (const ring of (p.rings?.slice(1) ?? [])) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const count = Math.floor(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3.3);
      for (let j = 0; j < count; j++) {
        const point = t => [a[0] + (b[0] - a[0]) * t, p.y, a[1] + (b[1] - a[1]) * t];
        const u = point(j / count), v = point((j + 1) / count);
        arcade(g, u, v, p.y + p.h, p.y + p.h * 0.44, 0.46, 'trim', true);
        g.cylinder('trim', u[0], p.y, u[2], 0.24, p.h * 0.5, 8);
      }
    }
  }
}

function institutional(g, p, floors) {
  footprint(g, p, 'stone', p.h, 'roof');
  patternedFacade(g, p, p.h, floors);
}

function university(g, p) {
  institutional(g, p, p.id === 201989127 ? 3 : 2);
  const f = at(g, p), z = p.d / 2;
  if (p.id === -2708767) {
    const court = at(g, { ...p, x: p.x, z: p.z - p.d * 0.30 });
    for (let i = -4; i <= 4; i++) {
      court.box('trim', i * 3.25, 0, 0, 0.62, 4.9, 0.62);
      if (i < 4) {
        const a = court.pos([i * 3.25, 0, 0]), b = court.pos([(i + 1) * 3.25, 0, 0]);
        arcade(g, a, b, p.y + 5.8, p.y + 3.4, 0.85, 'trim');
      }
    }
    court.box('trim', -1.6, 5.8, 0, 28.5, 0.45, 1.2);
  } else {
    hipRoof(f, 'roof', 0, p.h, 0, p.w * 0.91, p.d * 0.75, 2.2);
    portal(f, 'trim', 'detail', 1.8, 0.15, z, 3.6, 4.5, 1.65, false, 0.22);
  }
}

export const ARCHITECTURE_MODELS = {
  university, library: withRanges(library), chapel, romanesque, cloister, goncalinho: withRanges(goncalinho),
  monastery: (g, p) => institutional(g, p, 2),
  'clara-velha': withRanges(claraVelha), 'aveiro-cathedral': withRanges(aveiroCathedral), 'viseu-cathedral': withRanges(viseuCathedral),
  'guarda-cathedral': withRanges(guardaCathedral), 'clara-nova': claraNova, 'santa-joana': withRanges(santaJoana),
};
