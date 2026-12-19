export { saoBras, guadalupe, seElvas } from './w345-r17.js';
import { parishNave, lagosPortal } from './w345-parishes.js';
import { portalegreFront, lagosUpper, lagosWindow } from './w345-squares.js';
import { figure, finial } from '../geometry.js';
import { archBay, cross, outline } from './structures.js';
import { archedDoor, axes, baseOf, box, faceProfile, pointFrame, position, roof, shell, window } from './wave4-geometry.js';
import { arched, shellFaces } from './w345-faces.js';
import { block, course, panel } from './w345-monuments.js';
import { light } from './w345-towers.js';
import { pier } from './w345-squares.js';

function front(part, x, z, width, yaw, ground = part.center[2]) {
  return { x, z, w: width, yaw: yaw * Math.PI / 180, y: ground };
}

function crossAt(g, material, frame, u, base, v, h) {
  box(g, material, frame, u, base, v, h * 0.13, h, h * 0.13);
  box(g, material, frame, u, base + h * 0.61, v, h * 0.62, h * 0.13, h * 0.13);
}

function pediment(g, frame, width, spring, rise, v, wall, trim, curved = true, ember70 = 0) {
  const h = width / 2;
  const outline = curved
    ? [[-h, spring], [-h * 0.7, spring + rise * 0.15], [-h * 0.46, spring + rise * 0.52],
      [-h * 0.28, spring + rise * 0.84], [0, spring + rise], [h * 0.28, spring + rise * 0.84],
      [h * 0.46, spring + rise * 0.52], [h * 0.7, spring + rise * 0.15], [h, spring]]
    : [[-h, spring], [0, spring + rise], [h, spring]];
  faceProfile(g, wall, frame, outline, v, 0.72);
  if (ember70) {
    // Ember S0 R70: a stepped lioz cornice with a dentil row inside
    // the recorded pediment base volume, clear of the raking chain.
    box(g, trim, frame, 0, spring - 0.16, v, width + 0.34, 0.14, 0.80);
    box(g, trim, frame, 0, spring - 0.01, v, width + 0.5, 0.16, 0.94);
    for (let k = 0; k < ember70; k++) {
      const u = (k + .5) * (width + 0.5) / ember70 - (width + 0.5) / 2;
      box(g, trim, frame, u, spring - 0.16, v + 0.41, 0.28, 0.15, 0.12);
    }
  } else {
    box(g, trim, frame, 0, spring - 0.16, v, width + 0.5, 0.31, 0.94);
  }
  g.chain(trim, outline.map(([u, y]) => position(frame, u, v + 0.41, y)), 0.19, 0.22);
}

function towerBandDentils(g, frame, u, v, level, width, countPerFace, trim) {
  const half = (width + 0.42) / 2, off = half - 0.06;
  for (const sign of [-1, 1]) {
    for (let k = 0; k < countPerFace; k++) {
      const t = countPerFace === 1 ? 0 : (k / (countPerFace - 1) - .5) * width * 0.78;
      box(g, trim, frame, u + t, level, v + sign * off, 0.30, 0.15, 0.12);
      box(g, trim, frame, u + sign * off, level, v + t, 0.12, 0.15, 0.30);
    }
  }
}

function lozenge(f, x, y, r) {
  const rim = [[x - r, y], [x, y - r], [x + r, y], [x, y + r]];
  f.opening([[rim, 0], [rim, .074, 'lioz']], 'lioz');
}

function carmoNave(g, part, height, rise, tier) {
  const base = part.center[2], top = base + height, fine = tier === 0;
  if (tier === 2) shell(g, 'white', part, top);
  else shellFaces(g, part, baseOf(part), top, 'white', (f, i) => {
    if (f.w < 2.8) return;
    course(f, top - .43, 'lioz', .18);
    if (i === 2 || i === 3) {
      const x = i === 2 ? f.w - 3.98 : 3.98;
      light(f, x, 5.96, 1.43, 2.55, fine, 'lioz', 'dark', true);
      panel(f, 'lioz', x - 1.13, 5.51, 2.26, .24);
      if (fine) {
        lozenge(f, x, 9.96, .55);
        for (const s of [-1, 1]) pier(f, x + s * 1.25, 1.18, 3.98);
      }
      return;
    }
    if (f.w < 5.4) return;
    const n = Math.floor(f.w / 5.15);
    for (let j = 0; j < n; j++) {
      const u = f.w * (j + .5) / n;
      light(f, u, top - 4.1, 1.03, 1.94, fine, 'lioz', 'dark', true);
    }
  });
  roof(g, 'tile', part, top, rise);
  return top;
}

function carmoBelfryBase(g, frame, u, y, v, w, h, tier) {
  block(g, frame, u, y, v, w, h, w, 'white', (f, i) => {
    const x = f.w / 2;
    if (i) {
      const shape = r => arched(x, y + h - 3.28, r, 1.4, .94, tier ? 5 : 10);
      f.opening([[shape(1.11), 0], [shape(.86), .14, 'lioz'], [shape(.86), .42, 'lioz']], 'dark');
      if (!tier) {
        f.bar('lioz', x - .78, y + h - 1.92, 1.56, .14, .42, .19);
        const bell = [[-.54, 0], [.54, 0], [.54, .12], [.36, .33], [.24, .92], [-.24, .92], [-.36, .33], [-.54, .12]];
        f.relief('lioz', bell.map(([a, b]) => [x + a, y + h - 2.84 + b]), .42, .13);
      }
    }
    if (i === 2) return;
    light(f, x, y + 12.56, .74, 1.39, !tier, 'lioz', 'dark', true);
    if (!i) {
      light(f, x, y + 5.73, 1.14, 2.38, !tier, 'lioz', 'dark');
      if (!tier) for (const s of [-1, 1]) pier(f, x + s * 1.4, y + .42, 10.5);
    }
  });
}

function tower(g, frame, {
  u, v, y, width, height, wall = 'white', trim = 'lioz', cap = 'dome', roofMaterial = 'tile', bellTier,
  tier, ember70 = false, ember72 = false,
}) {
  const top = y + height, bell = top - width * 0.72;
  if (bellTier<2) carmoBelfryBase(g,frame,u,y,v,width,height,bellTier);
  else box(g, wall, frame, u, y, v, width, height, width);
  let band = 0;
  for (const level of [bell - width * 0.25, top - 0.28]) {
    if (ember70 && tier < 2) {
      // Ember S0 R70: stepped lioz cornice inside the recorded band
      // volume, with corbel blocks under the upper fascia.
      box(g, trim, frame, u, level, v, width + 0.32, 0.14, width + 0.32);
      box(g, trim, frame, u, level + 0.15, v, width + 0.42, 0.14, width + 0.42);
      const n = (Array.isArray(ember70) ? ember70[band] : 0) + (ember72 && band === 0 ? 1 : 0);
      if (n) towerBandDentils(g, frame, u, v, level, width, n, trim);
    } else {
      box(g, trim, frame, u, level, v, width + 0.42, 0.29, width + 0.42);
    }
    band++;
  }
  for (const sign of [-1, 1]) {
    box(g, trim, frame, u + sign * (width / 2 - 0.15), y, v + width / 2 + 0.03, 0.27, height - 0.32, 0.17);
  }
  archedDoor(g, trim, 'dark', frame, u, bell, v + width / 2, width * 0.36, width * 0.31, width * 0.21);
  const [x, , z] = position(frame, u, v);
  if (cap === 'dome') {
    const r = width * 0.5;
    g.lathe(roofMaterial, x, top, z, [[r, 0], [r * 0.87, r * 0.31], [r * 0.62, r * 0.78],
      [r * 0.28, r * 1.21], [0, r * 1.5]], g.detail >= 2 ? 18 : 10);
    cross(g, trim, x, top + r * 1.38, z, width * 0.24);
  } else {
    for (const side of [-1, 1]) for (const back of [-1, 1]) {
      const [px, , pz] = position(frame, u + side * width * 0.43, v + back * width * 0.43);
      finial(g, trim, px, top, pz, width * 0.28, width * 0.1);
    }
  }
}

function nave(g, part, height, rise, wall = 'white', roofMaterial = 'tile') {
  const top = part.center[2] + height;
  shell(g, wall, part, top);
  roof(g, roofMaterial, part, top, rise);
  return top;
}

function pilasters(g, frame, trim, y0, top, xs) {
  for (const x of xs) {
    box(g, trim, frame, x, y0, 0.2, 0.46, top - y0, 0.46);
    box(g, trim, frame, x, y0, 0.26, 0.78, 0.47, 0.65);
    box(g, trim, frame, x, top - 0.37, 0.28, 0.76, 0.37, 0.66);
  }
}

function steps(g, material, frame, width, rise, count, ember70 = false) {
  for (let i = 0; i < count; i++) {
    const y = frame.y - rise * (i + 1);
    if (ember70) {
      // Ember S0 R70: white riser and lioz tread inside the recorded step volume.
      box(g, 'white', frame, 0, y, i * 0.31, width, rise + 0.02, 0.36);
      box(g, material, frame, 0, y + rise + 0.02, i * 0.31, width, 0.035, 0.36);
    } else {
      box(g, material, frame, 0, y, i * 0.31, width, rise + 0.055, 0.36);
    }
  }
}

export function portalegre(g, { main }, tier) {
  const f = front(main, -38.25, -2.8, 29.5, -90, -7.0);
  const top = main.center[2]+13.9;
  if (tier<2) portalegreFront(g,main,top,tier);
  else shell(g,'white',main,top);
  roof(g,'tile',main,top,3.9);
  const bellTop = 21.3;
  for (const side of [-1, 1]) {
    tower(g, f, { u: side * 12.35, v: -2.7, y: f.y, width: 7.65,
      height: bellTop - f.y, wall: 'white', cap: 'flat' });
    box(g, 'lioz', f, side * 11.9, f.y, 0.32, 1.02, 12.5, 1.3);
    for (const level of [f.y+.45,f.y+12.28,15.63]) {
      box(g,'lioz',f,side*12.35,level,-2.7,7.82,.33,7.82);
    }
    for(const offset of [-2.64,2.64]) {
      box(g,'lioz',f,side*12.35+offset,3.12,1.14,.37,11.48,.29);
    }
    // Ember R51: lioz corner pilasters running up each tower shaft
    // between the plinth and bell-stage bands (near/middle tiers).
    if (tier<2) for (const su of [-1,1]) for (const sv of [-1,1]) {
      if (sv===1 || (side===-1 && su===-1)) continue;
      box(g,'lioz',f,side*12.35+su*3.65,f.y+.8,-2.7+sv*3.65,.55,11,.55);
    }
  }
  pilasters(g, f, 'lioz', f.y, top - 1.1, [-8.65, -4.7, 4.7, 8.65]);
  pediment(g, f, 17.7, top - 1.0, 4.5, 0, 'white', 'lioz', false);
  crossAt(g, 'lioz', f, 0, top + 3.45, 0, 2);
}

export function santoAntonio(g, { marker, blockContext }, tier) {
  const [x, z, y] = marker.center;
  const f = { ...pointFrame([x - 8.1, z - 1.9, y + 0.12], -0.57 - Math.PI / 2), w: 12.2 };
  const churchBody = { ...blockContext, center: [x + 1, z + 4.3, y], box: [x + 1, z + 4.3, y],
    yaw: -32.6, width: 18.7, depth: 10.8,
    rings: [[[-8.75, -5.4], [8.75, -5.4], [8.75, 5.4], [-8.75, 5.4]]
      .map(([u, v]) => { const [px, , pz] = position(pointFrame([x + 1, z + 4.3, y], -0.57), u, v);
        return [px, pz, y]; })] };
  shell(g, 'white', churchBody, y + 9.6);
  roof(g, 'tile', churchBody, y + 9.6, 2.45);
  if (tier<2) lagosPortal(g,f,y,tier);
  else box(g, 'white', f, 0, y, -0.55, 11.75, 10.6, 0.95);
  for (const [u, h, w] of [[-5.0, 15.6, 2.95], [5.0, 13.1, 2.7]]) {
    tower(g, f, { u, v: -1.6, y, width: w, height: h });
  }
  pediment(g, f, 9.2, y + 10.0, 2.45, -0.04, 'white', 'lioz');
  crossAt(g, 'lioz', f, 0, y + 12.45, 0, 1.1);
}

export function slaveMarket(g, { main }, tier) {
  const y = main.center[2] - 0.45, upper = y + 3.72, eaves = y + 7.45;
  if (tier<2) lagosUpper(g,main,upper,eaves,tier);
  else outline(g, 'white', main, upper, eaves - upper);
  roof(g, 'tile', main, eaves, 1.78);
  for (const heading of [90, 180]) {
    const f = axes(main, heading);
    const bay = f.w / 2;
    for (const i of [-0.5, 0.5]) {
      const [x, , z] = position(f, bay * i, f.d / 2 - 0.43);
      archBay(g, 'lioz', { x, z, base: y, width: bay + 0.03, depth: 0.76,
        span: bay * 0.83, spring: 1.68, rise: 1.06, top: 3.77, yaw: f.yaw });
    }
    const windows = heading === 90 ? 2 : 4;
    for (let i = 0; i < windows; i++) {
      const u = f.w * ((i + 0.5) / windows - 0.5);
      if (tier<2) lagosWindow(g,f,u,upper+.92,f.d/2+.02,tier);
      else window(g, 'lioz', 'dark', f, u, upper + 0.92, f.d / 2 + 0.02, 1.05, 1.43);
    }
    box(g, 'white', f, 0, y, -f.d * 0.44, f.w - 0.2, 3.73, 1.06);
    box(g, 'lioz', f, 0, upper, f.d / 2 - 0.32, f.w + 0.05, 0.36, 0.9);
  }
}

export function portimaoChurch(g, { main }, tier) {
  const top = parishNave(g, main, 10.0, 4.65, 'portimaoChurch', tier);
  const f = front(main, 18.65, 1.5, 19.6, 90);
  // Ember R8 facade detail is in parishNave (w345-parishes.js):
  // front piers and dentils, side plinth courses and pilasters.
  pediment(g, f, 19, top - 0.2, 3.4, -0.28, 'white', 'lioz', false);
  tower(g, f, { u: -8.15, v: -10.5, y: f.y, width: 4.3, height: 17.0, cap: 'flat' });
  steps(g, 'lioz', f, 14.5, 0.17, 4);
  crossAt(g, 'lioz', f, 0, top + 3.15, 0, 1.34);
}

export function carmo(g, { main }, tier) {
  const top = carmoNave(g, main, 11.9, 3.0, tier);
  const f = front(main, 15.85, -1.5, 21.9, 90);
  for (const side of [-1, 1]) {
    tower(g, f, { u: side * 8.7, v: -2.48, y: f.y, width: 4.55, height: 19.7, bellTier: tier });
    finial(g, 'lioz', ...position(f, side * 5.75, 0.31, top + 0.2), 1.35, 0.37);
  }
  // Ember R10 front and tower detail is in parishNave (east-face
  // dentils) and carmoBelfry (string course and corbel panels),
  // recessed into the surveyed faces.
  pediment(g, f, 12.1, top - 0.15, 5.3, 0, 'white', 'lioz', true);
  crossAt(g, 'lioz', f, 0, top + 5.12, 0, 1.6);
  archedDoor(g, 'lioz', 'dark', f, 0, f.y + 0.15, 0.05, 2.6, 3.2, 0.76);
  pilasters(g, f, 'lioz', f.y, top - 0.2, [-5.9, -2.2, 2.2, 5.9]);
  window(g, 'lioz', 'dark', f, 0, f.y + 6.2, 0.08, 1.8, 2.6);
  const [x, y, z] = position(f, 0, 0.42, top + 1.6);
  figure(g, 'lioz', x, y, z, 1.22);
  steps(g, 'lioz', f, 11.6, 0.16, 3);
}

export function ossos(g, { main }, tier) {
  const top = parishNave(g, main, 4.6, 1.15, 'ossos', tier);
  const f = front(main, 0.15, 3.17, 7.3, 0);
  const y = f.y;
  box(g, 'lioz', f, 0, y + 0.02, 0.31, 2.47, 0.14, 0.59);
  crossAt(g, 'lioz', f, 0, top + 0.07, 0.0, 0.7);
}

export function cacelaChurch(g, p, tier) {
  const top = parishNave(g, p.main, 7.2, 2.45, 'cacelaChurch', tier);
  const f = front(p.main, -13.1, 2.65, 11.45, -90);
  const bell = axes(p.tower, 270);
  tower(g, bell, { u: 0, v: 0, y: baseOf(p.tower), width: 4.2, height: 11.65, cap: 'flat' });
  crossAt(g, 'lioz', f, 0, top + 1.1, 0, 0.91);
  steps(g, 'lioz', f, 4.45, 0.17, 5);
  // Ember R9 detail for this church is in parishNave
  // (w345-parishes.js): plinth, pilasters, quoins, sill panels
  // and front dentils, all inside the surveyed wall faces.
}

export function querenca(g, p, tier) {
  const { main } = p;
  const top = parishNave(g, main, 7.8, 2.32, 'querenca', tier);
  const f = front(main, -14.55, 0, 11.62, -90);
  const y = f.y;
  pediment(g, f, 10.33, top - 0.3, 2.55, 0, 'white', 'lioz');
  crossAt(g, 'lioz', f, 0, top + 2.07, 0, 0.89);
  tower(g, f, { u: -4.4, v: -2.1, y, width: 3.35, height: 11.4, cap: 'flat' });
  for (const part of [p.parish, p.touristOffice]) {
    parishNave(g,part,5.35,1.93,part===p.parish ? 'parish' : 'office',tier);
  }
  const [x, z, h] = p.cross.center;
  for (const [r, dy] of [[1.1, 0.18], [0.83, 0.42], [0.55, 0.65]]) {
    g.cylinder('lioz', x, h + dy - 0.19, z, r, 0.23, 8);
  }
  g.cylinder('lioz', x, h + 0.62, z, 0.16, 1.98, 10, 0.71);
  cross(g, 'lioz', x, h + 2.49, z, 0.78);
}

export function alvor(g, p, tier) {
  const top = parishNave(g, p.main, 8.7, 3.0, 'alvor', tier);
  const f = front(p.main, -16.3, -0.1, 15.6, -90);
  const y = f.y;
  pediment(g, f, 14.4, top - 0.2, 2.75, 0, 'white', 'lioz', true, tier === 0 ? 4 : 0);
  tower(g, f, { u: 6.3, v: -3.24, y, width: 4.18, height: 14.4, cap: 'flat', tier, ember70: tier === 0 ? [1, 0] : false });
  nave(g, p.shrine, 3.55, 1.4);
  crossAt(g, 'lioz', f, 0, top + 2.44, 0, 0.96);
  steps(g, 'lioz', f, 5.3, 0.17, 4, tier === 0);
  // Ember R9 detail for this church is in parishNave
  // (w345-parishes.js): plinth, pilasters, quoins, sill panels
  // and front dentils, all inside the surveyed wall faces.
}
