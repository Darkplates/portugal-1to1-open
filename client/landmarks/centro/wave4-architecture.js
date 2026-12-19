import { tomarChurch, tomarShaft } from './w344-round8.js';
import { seia, lorvao } from './w344-round7.js';
import { sanctuary } from './w344-round6.js';
import { graca, ermida, covilha } from './w344-round5.js';
import { idanhaCathedral } from './w344-buildings.js';
import { withRanges } from './w344-faces.js';
import { figure, finial, portal, rose } from '../geometry.js';
import { arcade, at, footprint, gable, patternedFacade } from './geometry.js';
import { arcadedCourt, belfry, cross, cupola, gabledScreen, openGate, pilaster, pinnacles, pitched, SEGMENTS } from './wave4-geometry.js';
import { tomarHall } from './w265-town-halls.js';

function wing(g, p, floors = 2) {
  pitched(g, p, p.h * 0.81, p.h * 0.19);
  patternedFacade(g, p, p.h * 0.81, floors, p.h * 0.53 / floors);
}

function alcobacaChurch(g, p) {
  const f = at(g, p), z = p.d / 2;
  footprint(g, p, 'stone', 15, 'roof');
  f.box('stone', -0.5, 14.95, 13, 23.8, 8.3, 73);
  gable(f, 'roof', -0.5, 23.2, 13, 23.8, 73, 5.5);
  f.box('stone', 0, 14.95, -20.6, 55, 6.7, 18);
  gable(f, 'roof', 0, 21.6, -20.6, 55, 18, 4.9, false);
  f.cylinder('stone', -0.6, 14.9, -35.6, 12.8, 6.75, 12, 0.96);
  f.cylinder('roof', -0.6, 21.65, -35.6, 12.5, 4.3, 12, 0.05);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 8; i++) {
      f.box('trim', side * 13.65, 0, 41 - i * 6.2, 1.25, 16, 1.8);
      const flank = at(g, { ...p, yaw: p.yaw + side * 90 });
      portal(flank, 'trim', 'detail', -side * (41 - i * 6.2), 17.1, 12.33, 1.05, 2.45, 0.65, true, 0.12);
    }
    belfry(f, side * 10.1, z - 2.4, 5.3, 5.9, p.h - 0.2, { roof: 'trim' });
    for (const x of [side * 7.3, side * 12.5]) pilaster(f, x, 0.25, z + 0.42, 15.9, 0.91);
    f.profile('trim', [[side * 4.2, 20], [side * 7.9, 18.2], [side * 8.9, 15.5], [side * 4.2, 15.5]], z + 0.56, 1);
    figure(f, 'trim', side * 6.4, 10.1, z + 0.93, 1.8);
  }
  f.box('trim', -0.45, 0, z - 0.9, 26.4, 16.4, 2.2);
  f.box('trim', -0.45, 16.38, z - 0.0, 18.4, 8.9, 1.4);
  gabledScreen(f, 18.4, 25.2, 29.6, z, 1.15);
  cross(f, -0.45, 29.6, z, 2.1);
  for (let i = 0; i < 4; i++) portal(f, 'trim', 'detail', -0.45, 0.28 + i * 0.08, z + 0.30 + i * 0.14,
    5.9 - i * 0.34, 4.35 - i * 0.11, 3.4 - i * 0.11, true, 0.22);
  rose(f, 'stone', 'detail', -0.45, 20.25, z + 0.83, 3.45);
  for (const y of [8.6, 15.8, 25]) f.box('trim', -0.45, y, z + 0.1, y === 25 ? 18.8 : 26.8, 0.45, 1.4);
  for (let i = 0; i < 7; i++) f.box('trim', 0, i * 0.12, z + 3.2 - i * 0.43, 26.3, 0.14, 0.48);
}

function alcobacaFront(g, p) {
  wing(g, p, 3);
  const f = at(g, p);
  // The range's rectilinear front is broken by rusticated portals and its cornice.
  const z = p.d / 2;
  for (const x of [-p.w * 0.39, p.w * 0.39]) {
    if (g.quality > 0) pilaster(f, x, 0, z - 0.1, p.h * 0.81, 0.92);
  }
}

function cloister(g, p) {
  arcadedCourt(g, p, p.h, true);
  if (p.rings.length > 1 || p.w < 18 || p.d < 18) return;
  // The open side of the U-shaped Dinis gallery is the church wall.
  const f = at(g, p);
  const north = -p.d * 0.32;
  for (let i = 0; i < 9; i++) {
    const x = (i - 4.5) * 4.1;
    const a = f.pos([x, 0, north]), b = f.pos([x + 4.1, 0, north]);
    arcade(g, a, b, p.y + 5.4, p.y + 2.4, 0.82, 'trim', true);
    f.box('trim', x, 0, north, 0.58, 2.5, 0.75);
    f.box('detail', x + 2.05, 2.3, north - 0.39, 3.12, 2.45, 0.10);
  }
}

function chimney(g, p) {
  const f = at(g, p);
  f.box('stone', 0, 13.8, 0, 4.2, 7.0, 4.0);
  f.box('trim', 0, 20.65, 0, 4.55, 0.38, 4.28);
  f.box('stone', 0, 21, 0, 3.42, 1.7, 3.24);
  f.box('trim', 0, 22.7, 0, 3.9, 0.3, 3.7);
  f.box('detail', 0, 22.99, 0, 2.98, 0.02, 2.9);
}

function churchShell(g, p, eave, rise) {
  pitched(g, p, eave, rise, true);
  return at(g, p);
}

function tomarBelfry(g, p) {
  const f = at(g, p), { w, d, h } = p;
  const plinth = 18.05, spring = 22.50, cornice = 24.9, radius = 3.72;
  tomarShaft(g,p);
  const octagon = Array.from({ length: 8 }, (_, i) => {
    const theta = (i + .5) * Math.PI / 4;
    return [radius * Math.cos(theta), radius * Math.sin(theta)];
  });
  f.cylinder('stone', 0, plinth - .04, 0, radius + .08, 1.32, 8, .97, Math.PI / 8);
  f.cylinder('trim', 0, 19.25, 0, radius + .1, .27, 8, 1, Math.PI / 8);
  for (let i = 0; i < 8; i++) {
    const [x, z] = octagon[i], [nx, nz] = octagon[(i + 1) % 8];
    f.box('stone', (x * .91 + nx * .09), 19.45, (z * .91 + nz * .09), .56, spring - 19.45, .62);
    f.box('stone', (x * .09 + nx * .91), 19.45, (z * .09 + nz * .91), .56, spring - 19.45, .62);
    // Ember R5: dressed pier bases at the foot of the octagon and a
    // springing ledge under each bell-stage arcade.
    f.box('trim', x, 19.42, z, .74, .42, .74);
    f.beam('trim', [x, spring, z], [nx, spring, nz], .34, .3);
    arcade(g, f.pos([x, 0, z]), f.pos([nx, 0, nz]), p.y + cornice, p.y + spring, .66, 'stone', true);
    f.beam('trim',[x,cornice,z],[nx,cornice,nz],0.28,0.27);
    f.box('trim', x, cornice, z, .40, 1.14, .40);
    f.beam('trim', [x, cornice + .91, z], [nx, cornice + .91, nz], .18, .24);
    if (g.quality > 0) for (const t of [.25, .5, .75]) {
      f.box('trim', x + (nx - x) * t, cornice + .11, z + (nz - z) * t, .135, .80, .135);
    }
    // Ember s0-r71: stepped stone finials crown the eight octagon
    // corner posts above the balustrade, sharpening the belfry skyline.
    if (g.quality >= 2) {
      f.box('trim', x, cornice + 1.14, z, .46, .16, .46);
      f.box('trim', x, cornice + 1.3, z, .26, .48, .26);
    }
  }
  f.cylinder('trim', 0, cornice, 0, radius, .43, 8, .87, Math.PI / 8);
  f.cylinder('stone', 0, cornice + .25, 0, radius * .78, h - cornice - 1.02, 8, .025, Math.PI / 8);
  cross(f, 0, h - .8, 0, .8);
}

function threeBay(f, { x = 0, z, w, h, baroque = false }) {
  for (const side of [-1, 1]) {
    pilaster(f, x + side * w * 0.47, 0, z + 0.03, h * 0.58, w * 0.043);
    pilaster(f, x + side * w * 0.20, 0.12, z + 0.21, h * 0.53, w * 0.044);
    portal(f, 'trim', 'detail', x + side * w * 0.33, 0.20, z + 0.1, w * 0.11, h * 0.14, h * 0.045);
    portal(f, 'trim', 'detail', x + side * w * 0.31, h * 0.33, z + 0.1, w * 0.095, h * 0.11, h * 0.043);
  }
  portal(f, 'trim', 'detail', x, 0.17, z + 0.16, w * 0.20, h * 0.21, h * 0.052);
  portal(f, 'trim', 'detail', x, h * 0.34, z + 0.16, w * 0.14, h * 0.13, h * 0.044);
  f.box('trim', x, h * 0.56, z, w + 0.35, 0.52, 0.83);
  if (baroque) {
    f.profile('trim', [[-w * 0.40, h * 0.57], [-w * 0.27, h * 0.66], [-w * 0.17, h * 0.85],
      [0, h * 0.92], [w * 0.17, h * 0.85], [w * 0.27, h * 0.66], [w * 0.40, h * 0.57]], z, 0.76, 0, x);
    pinnacles(f, w * 0.86, h * 0.57, z, h * 0.105);
  }
}

function seNova(g, p) {
  // The OSM multipolygon maps the whole Jesuit college, with the church projecting south.
  arcadedCourt(g, p, 13.2);
  const f = at(g, p), x = -9.1, z = 59.15;
  f.box('stone', x, 0, 37.5, 28.9, 20, 42);
  gable(f, 'roof', x, 19.98, 36.5, 25.5, 40, 4.9);
  f.box('stone', x, 0, z - 1.36, 29.2, 22.4, 2.9);
  threeBay(f, { x, z: z + 0.18, w: 29, h: 32 });
  f.box('trim', x, 21.9, z - 0.7, 16.2, 5.7, 1.55);
  f.profile('trim', [[-8.1, 27.5], [0, 31.7], [8.1, 27.5]], z, 0.72, 0, x);
  cross(f, x, 31.7, z, 2.3);
  for (const side of [-1, 1]) {
    f.box('stone', x + side * 9.6, 12, 30, 5, 11, 5);
    cupola(f, 'roof', x + side * 9.6, 23, 30, 2.6, 3, SEGMENTS[g.quality]);
    figure(f, 'stone', x + side * 4.7, 23.55, z + 0.6, 1.55);
  }
  f.cylinder('stone', x, 19.98, 23.5, 6.3, 5.6, 12);
  cupola(f, 'roof', x, 25.55, 23.5, 6.6, 5.1, SEGMENTS[g.quality]);
  finial(f, 'trim', x, 30.65, 23.5, 1.83, 0.44);
}

function thermalHospital(g, p) {
  wing(g, p, 3);
  const f = at(g, p), z = p.d / 2 - 0.3, w = Math.min(p.w * 0.82, 43);
  const bays = 9;
  f.box('trim', 0, 8.5, z, w, 0.35, 0.62);
  f.box('trim', 0, 13.2, z, w, 0.46, 0.87);
  for (let i = 0; i < bays; i++) {
    const x = (i - 4) * w / bays;
    portal(f, 'trim', 'detail', x, 0.2, z + 0.10, 2.34, 3.03, 0.88, false, 0.30);
    f.box('trim', x, 5.5, z, 1.63, 2.2, 0.25);
    f.box('detail', x, 5.66, z + 0.14, 1.11, 1.9, 0.13);
  }
  gabledScreen(f, 13.1, 13.6, 17.4, z, 0.78);
  f.ball('stone', 0, 15.15, z + 0.42, 0.68, 0.54, 0.13);
}

function populo(g, p) {
  const f = churchShell(g, p, 10.6, 3.25), z = p.d / 2;
  belfry(f, -p.w * 0.30, z - 2.65, 4.4, 5.1, p.h, { roof: 'trim' });
  portal(f, 'trim', 'detail', 1.55, 0.15, z + 0.11, 2.2, 2.2, 1.15, true, 0.27);
  rose(f, 'trim', 'detail', 1.55, 7.5, z + 0.12, 0.88);
  cross(f, 1.55, 13.8, z, 1.1);
}

function vistaChapel(g, p) {
  const f = churchShell(g, p, 11.9, 3.7), z = p.d / 2;
  threeBay(f, { z: z + 0.02, w: 10.3, h: 17.5, baroque: true });
  cross(f, 0, 16.8, z, 1.2);
  f.box('trim', 0, 0.02, z + 0.34, 10.5, 0.25, 1.12);
}

function smallChurch(g, p, pointed = false) {
  const f = churchShell(g, p, p.h * 0.73, p.h * 0.21), z = p.d / 2;
  portal(f, 'trim', 'detail', 0, 0.12, z + 0.065, Math.min(3.2, p.w * 0.26), p.h * 0.17, p.h * 0.06, pointed, 0.2);
  cross(f, 0, p.h * 0.94, z, p.h * 0.06);
}

function almedina(g, p) {
  const f = at(g, p);
  openGate(f, p.w, p.d, p.h, 3.5, 3.4, 2.1, true);
  for (const z of [-p.d / 2, p.d / 2]) f.box('trim', 0, p.h - 0.24, z, p.w + 0.4, 0.26, 0.43);
  for (const x of [-2.4, 2.4]) portal(f, 'trim', 'detail', x, p.h - 3.8, p.d / 2 + 0.04, 0.92, 1.48, 0.36);
  f.box('trim', 0, 6.3, p.d / 2 + 0.12, 1.1, 1.25, 0.23);
}

export const WAVE4_ARCHITECTURE = {
  'alcobaca-church': alcobacaChurch, 'alcobaca-front': alcobacaFront, cloister,
  'abbey-wing': (g, p) => wing(g, p), kitchen: (g, p) => wing(g, p, 1), chimney,
  'tomar-church': withRanges(tomarChurch), 'tomar-belfry': withRanges(tomarBelfry), 'tomar-hall': tomarHall,
  graca: withRanges(graca), 'santa-maria-castelo': (g, p) => smallChurch(g, p, true),
  'simple-belfry': (g, p) => belfry(at(g, p), 0, 0, p.w, p.d, p.h),
  'thermal-hospital': thermalHospital, populo, ermida: withRanges(ermida), 'se-nova': seNova, almedina,
  'almedina-annex': (g, p) => wing(g, p, 1), barbaca: (g, p) => openGate(at(g, p), p.w, p.d, p.h, 2.8, 2.35, 1.38),
  'vista-chapel': vistaChapel, 'vista-tower': (g, p) => belfry(at(g, p), 0, 0, p.w, p.d, p.h, { roof: 'trim' }),
  'rodrigo-church': smallChurch, 'marialva-church': smallChurch, 'roman-chapel': smallChurch,
  'idanha-cathedral': withRanges(idanhaCathedral), 'covilha-tile-church': withRanges(covilha), seia: withRanges(seia), 'nazare-sanctuary': withRanges(sanctuary), lorvao: withRanges(lorvao),
};
