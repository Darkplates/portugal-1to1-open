import { shell } from './w344-faces.js';
import { archivolts, band, bays, wheel } from './w344-round3.js';
import { cornice } from './w344-round4.js';
import { triangle } from '../lisboa/geometry.js';

const sides = [-1, 1];
const stone = ['stone', 'trim', 'roof', 'detail'];
const roman = ['sandstone', 'lioz', 'tile', 'dark'];
const plaster = ['white', 'lioz', 'tile', 'dark'];

function plan(part, ring) {
  // Both halves use the same foundation datum at their shared seam.
  return part.points ? { ...part, points: [ring] } : { ...part, rings: [ring] };
}

function crossing(a, b, z) {
  const t = (z - a[1]) / (b[1] - a[1]);
  return [a[0] + (b[0] - a[0]) * t, z];
}

function pilasterCap(f, x, bottom, top, width) {
  f.pilaster(x, bottom, top - bottom, width);
  f.box(f.stone, x, top - .18, width * 1.48, .23, .052, 1);
}

function slope(f, key, a, b, peak, setback, range = 2) {
  const middle = (a[0] + b[0]) / 2;
  f.ribbon(key, [a, [middle, a[1]], b], [a, [middle, peak], b], setback, true, range);
}

function steppedButtress(f, x, width, height, { corbels = true, capRange = 1 } = {}) {
  f.box(f.wall, x, .18, width, height, .033);
  for (const [y, w, setback, range] of [[.18, 1.26, .023, 2], [height * .51, 1.13, .075, capRange],
    [height - .18, 1.12, .074, capRange]]) f.box(f.stone, x, y, width * w, .19, setback, range);
  if (corbels && f.detail) for (let y = .83; y < height - .35; y += 1.16) {
    f.box(f.stone, x, y, width * .81, .085, .024, 0);
  }
}

// Recessed lobes follow the photographed Manueline curtain arch. The
// approach retains the carved silhouette and the close range adds the knots.
function marvilaPortal(f) {
  const spring = 3.04;
  const shape = [[-1.42, 0], [-1.22, .43], [-.91, .61], [-.64, .5], [-.33, .71], [0, 1.25],
    [.33, .71], [.64, .5], [.91, .61], [1.22, .43], [1.42, 0]];
  const arc = (u, v) => shape.map(([x, y]) => [x * u, spring + y + v]);
  f.box(f.dark, 0, .38, 2.84, spring - .38, .32);
  f.ribbon(f.dark, arc(1, 0).map(([x]) => [x, spring]), arc(1, 0), .32);
  for (const [scale, y, depth, range] of [[1, 0, .224, 2], [1.13, .17, .134, 1],
    [1.28, .32, .073, 0]]) {
    f.ribbon(f.stone, arc(scale, y), arc(scale + .13, y + .17), depth, true, range);
  }
  for (const side of sides) {
    pilasterCap(f, side * 2.21, .22, 5.37, .31);
    slope(f, f.stone, [side * 2.21 - .24, 5.34], [side * 2.21 + .24, 5.34], 6.03, .097, 1);
    f.box(f.stone, side * 1.52, .38, .19, 2.66, .22, 1);
    if (f.detail) for (let i = 0; i < 10; i++) {
      f.box(f.stone, side * (2.21 + .093 * Math.sin(i * 1.7)), .6 + .44 * i, .28, .135, .062, 0);
    }
  }
  f.box(f.stone, 0, 4.58, .36, .51, .08, 1);
  f.box(f.dark, 0, .4, .11, 2.61, .27, 0);
}

export function marvila(g, [part], h) {
  const p = part.points[0];
  const seam = crossing(p[4], p[5], p[9][1]);
  const nave = plan(part, [...p.slice(0, 5), seam, p[9]]);
  const chancel = plan(part, [seam, ...p.slice(5, 10)]);
  const naveCentre = (p[9][0] + p[4][0]) / 2;
  const frontCentre = (p[2][0] + p[4][0]) / 2;
  shell(g, nave, 14.7, 3.1, [0, 1], {
    2: { span: 2, draw(f) {
      marvilaPortal(f);
      // Ember R4: grounded threshold steps at the Manueline portal, a
      // lioz sill under the upper light, pilaster strips between the
      // portal and the corner pilasters, and corbels under the band.
      f.box(f.stone, 0, .02, 3.6, .22, .07, 1);
      f.box(f.stone, 0, .2, 3.0, .16, .05, 1);
      f.opening(0, 8.53, 1.88, 2.34, .58);
      f.box(f.stone, 0, 8.24, 2.3, .18, .07, 1);
      for (const sign of sides) f.pilaster(sign * 4.35, .26, 7.9, .44);
      if (f.detail >= 2) bays(f, 1.7, x => f.box(f.stone, x, 13.62, .34, .3, .07, 0));
      // Ember s1-r70 (Marvila west front): a keystone closes the upper
      // light, plinth blocks ground the corner pilasters and threshold
      // cheeks flank the portal steps.
      f.box(f.stone, 0, 10.95, 0.42, 0.55, 0.08, 1);
      for (const sign of sides) f.box(f.stone, sign * 6.78, 0.1, 0.75, 0.36, 0.08, 1);
      for (const sign of sides) f.box(f.stone, sign * 1.75, 0.06, 0.35, 0.28, 0.07, 0);
      if (f.detail >= 2) for (const sign of sides) for (const x of [2.1])
        f.box(f.stone, sign * x, 14.5 + (17.5 - 14.5) * (1 - x / 7.02), 0.34, 0.32, 0.08, 0);
      band(f, 14.15, .31);
      for (const x of [-6.78, 6.78]) pilasterCap(f, x, .26, 14.63, .49);
      slope(f, f.wall, [-6.94, 14.5], [6.94, 14.5], 17.51, .209);
      f.ribbon(f.stone, [[-7.02, 14.53], [0, 17.52], [7.02, 14.53]],
        [[-7.02, 14.79], [0, 17.8], [7.02, 14.79]], .067, true);
      wheel(f, 12.64, .57, 6);
    } },
    5: {},
  }, f => {
    // Ember s1-r70: a plinth cap and string course tie the nave and
    // chancel wall faces between the buttress bays.
    f.box(f.stone, 0, 0.32, 2 * f.half, 0.4, 0.08, 1);
    f.box(f.stone, 0, 6.7, 2 * f.half, 0.18, 0.07, 1);
    bays(f, 8, (x, step) => {
      f.opening(x, 8.24, .93, 2.62, .62);
      if (f.half > 10) steppedButtress(f, x - 1.9, .51, 8.8);
      // Ember R4: lioz sills under the nave lights and trim strips at
      // the bay divisions of the whitewashed side walls.
      f.box(f.stone, x, 7.95, 1.35, .18, .07, 1);
      if (step > 3) f.box(f.stone, x - step / 2 + .28, .3, .4, 8.4, .09, 1);
      // Ember s1-r70: a transom lights each nave lancet and a cap
      // slab finishes the stepped buttress.
      f.box(f.stone, x, 9.9, 0.92, 0.16, 0.07, 1);
      if (f.half > 10) f.box(f.stone, x - 1.9, 8.94, 0.72, 0.24, 0.08, 1);
    });
    if (f.detail >= 2 && f.half > 2) bays(f, 1.9, x => f.box(f.stone, x, 13.35, .38, .32, .07, 0));
    cornice(f, 13.93);
  }, { palette: plaster, roofAtEaves: true, ridgeOffset: naveCentre - frontCentre });
  shell(g, chancel, 10.77, 2.1, [0, 1], { 5: {} }, f => {
    f.opening(0, 5.91, 1.04, 2.32, .57);
    // Ember R4: sill under the chancel light, corner pilasters closing
    // the end face, and corbels under its string course.
    f.box(f.stone, 0, 5.63, 1.45, .18, .07, 1);
    // Ember s1-r70: a keystone closes each chancel light, a second
    // sill lip steps below it and a plinth cap grounds the face.
    f.box(f.stone, 0, 8.48, 0.38, 0.52, 0.08, 1);
    f.box(f.stone, 0, 0.32, 2 * f.half, 0.4, 0.08, 1);
    if (f.half > 2.2) for (const sign of sides) f.pilaster(sign * (f.half - .35), .26, 5.4, .42);
    if (f.detail >= 2 && f.half > 1.8) bays(f, 1.7, x => f.box(f.stone, x, 9.78, .34, .3, .07, 0));
    band(f, 10.31, .29);
  }, { palette: plaster, roofAtEaves: true });

  // The present pyramidal bell stage occupies the northeast corner of the
  // front, within the main nave parcel and physically keyed to its roof.
  const [a, b] = [p[3], p[4]];
  const tower = [[b[0] - 3.93, a[1] - .13], [b[0] - .14, b[1] - .13],
    [b[0] - .14, b[1] - 4.2], [b[0] - 3.93, a[1] - 4.2]];
  const coped = plan(part, tower);
  shell(g, coped, 5.28, 0, [0, 1], {}, f => {
    f.opening(0, 2.16, 1.4, 1.64, .77, false);
    // Ember R4: sill under the belfry light, a base course at the roof
    // junction and corbels under the belfry band.
    // Ember s1-r70: a keystone closes the belfry light, plinth blocks
    // ground the corner pilasters and a plinth cap rings the shaft.
    f.box(f.stone, 0, 1.88, 1.82, .2, .07, 1);
    f.box(f.stone, 0, 4.2, 0.36, 0.44, 0.08, 1);
    for (const side of sides) f.box(f.stone, side * 1.1, 0.1, 0.38, 0.32, 0.08, 1);
    f.box(f.stone, 0, 0.62, 2 * f.half, 0.16, 0.07, 1);
    band(f, .3, .35, .07);
    if (f.detail >= 2) bays(f, 1.3, x => f.box(f.stone, x, 4.15, .34, .3, .07, 0));
    band(f, 4.68, .47, .071);
    for (const side of sides) f.pilaster(side * 1.16, 1.86, 2.77, .31);
    if (f.detail) {
      f.box(f.dark, 0, 2.22, .36, 1.43, .212, 1);
      f.box(f.dark, 0, 2.26, .68, .27, .212, 1);
    }
  }, { palette: plaster, lift: 12.21, openRoof: true, minFace: 3.3 });
  const tip = [(tower[0][0] + tower[2][0]) / 2, h, (tower[0][1] + tower[2][1]) / 2];
  for (const [i, [x, z]] of tower.entries()) {
    const [u, v] = tower.at(i - 1);
    triangle(g, 'tile', [u, 17.49, v], [x, 17.49, z], tip);
  }
}

export function alporao(g, [part], h) {
  const p = part.points[0];
  const nave = plan(part, p.slice(0, 6));
  const apse = plan(part, [p[0], ...p.slice(5)]);
  shell(g, nave, h - 3.2, 3.2, [0, 1], {
    2: { draw(f) {
      archivolts(f, .31, 1.72, 2.39, .86, 5);
      const hood = [[-2.51, 4.01], [0, 6.23], [2.51, 4.01]];
      f.ribbon(f.stone, hood, hood.map(([x, y]) => [x, y + .28]), .065, true);
      wheel(f, 8.26, 1.29, 8);
      for (const side of sides) steppedButtress(f, side * 4.25, 1.12, 9.91);
      // Ember R8: threshold steps at the Romanesque portal, a sill
      // under the wheel window, strips between portal and buttresses
      // and corbels below the front cornice at close range.
      f.box(f.stone, 0, .03, 3.4, .22, .07, 1);
      f.box(f.stone, 0, .21, 2.8, .17, .06, 1);
      f.box(f.stone, 0, 6.72, 2.5, .2, .08, 1);
      for (const side of sides) f.box(f.stone, side * 2.95, .3, .42, 9.5, .09, 1);
      cornice(f, 10.15);
      if (f.detail >= 2) bays(f, 1.8, x => f.box(f.stone, x, 9.82, .4, .32, .08, 0));
      if (f.detail) for (let i = 0; i < 7; i++) {
        const x = (i - 3) * .46;
        f.box(f.stone, x, 6.3 - Math.abs(x) * .47, .22, .18, .088, 0);
      }
    } },
    5: {},
  }, f => {
    if (f.half < 2) return;
    bays(f, 6.5, (x, step) => {
      f.opening(x, 5.91, .65, 2.24, .35);
      steppedButtress(f, x - step / 2 + .75, .87, 9.86);
      // Ember R8: sills under the nave lancets and a centre mullion
      // in each lancet at close range.
      f.box(f.stone, x, 5.66, 1.25, .19, .08, 1);
      if (f.detail >= 2) f.box(f.dark, x, 5.91, .08, 2.24, .24, 0);
    });
    // Ember R8: a granite plinth course and corbels under the nave
    // eaves band at close range.
    f.box(f.stone, 0, .32, 2 * f.half, .42, .08, 1);
    if (f.detail >= 2 && f.half > 2) bays(f, 1.9, x => f.box(f.stone, x, 9.95, .38, .32, .08, 0));
    band(f, 10.31, .22);
  }, { palette: roman, roofAtEaves: true });
  shell(g, apse, 9.49, 1.63, [0, 1], { 0: {} }, f => {
    f.opening(0, 4.99, Math.min(1.02, f.half * .77), 2.54, .7);
    // Ember R8: a sill under the apse light and corbels below its
    // eaves band at close range.
    f.box(f.stone, 0, 4.74, Math.min(1.55, f.half * 1.15), .2, .08, 1);
    if (f.detail >= 2) f.box(f.dark, 0, 4.99, .08, 2.54, .24, 0);
    if (f.half > .82) for (const side of sides) f.pilaster(side * (f.half - .18), .21, 8.89, .27);
    if (f.detail >= 2 && f.half > 1.2) bays(f, 1.6, x => f.box(f.stone, x, 8.52, .36, .3, .08, 0));
    band(f, 8.9, .22);
  }, { pointed: true, palette: roman, minFace: 2.28, roofAtEaves: true });
}

export function claraVelha(g, [part]) {
  const p = part.rings[0];
  const seamZ = -18.7;
  const east = crossing(p[3], p[4], seamZ), west = crossing(p[10], p[11], seamZ);
  const nave = plan(part, [...p.slice(0, 4), east, west, p[11]]);
  const chancel = plan(part, [east, ...p.slice(4, 11), west]);
  shell(g, nave, 13.68, part.h - 13.68, [0, 1], {
    0: { span: 2, draw(f) {
      archivolts(f, .34, 3.2, 3.15, 1.97, 4, true);
      wheel(f, 10.38, 2.01, 12);
      for (const side of sides) {
        steppedButtress(f, side * 7.07, 1.14, 12.71, { corbels: false, capRange: 0 });
        f.opening(side * 4.52, 6.16, .83, 3.34, 1.2);
      }
      if (f.detail >= 2) for (const x of [-4.5, -1.5, 1.5, 4.5]) f.box(f.stone, x, 12.9, .4, .32, .07, 0);
      const coping = [-9.17, 0, 9.17].map(x => [x, f.ceiling(x)-.035]);
      f.ribbon(f.stone, coping.map(([x, y]) => [x, y-.24]), coping, .082, true);
    } },
    4: {},
  }, f => {
    bays(f, 6.7, (x, step) => {
      f.opening(x, 6.01, 1.14, 4.32, 1.18);
      steppedButtress(f, x - step / 2 + .86, 1.09, 12.46, { corbels: false, capRange: 0 });
    });
  }, { pointed: true, palette: stone, roofAtEaves: true });
  shell(g, chancel, 11.13, 2.46, [0, 1], { 8: {} }, f => {
    f.opening(0, 4.86, Math.min(1.29, f.half), 4.02, .87, false);
    if (f.half > .86) {
      steppedButtress(f, f.half - .3, .56, 9.89, { corbels: false, capRange: 0 });
      steppedButtress(f, -.3 - f.half + .56, .56, 9.89, { corbels: false, capRange: 0 });
    }
  }, { pointed: true, palette: stone, minFace: 2.37, roofAtEaves: true });
}
