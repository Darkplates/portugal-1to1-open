export { duques, mateus } from './w343-palaces.js';
export { pilar as serraPilar, sameiro } from './w343-sanctuaries.js';
import { archCurve, figure } from '../geometry.js';
import {
  arcadeHead, bays, cornice, cross, dimensions, finial, hipRoof, mouldedArch, pitched, planStrip,
  pointedFront, portal, prism, quad, rectangle, ringRoof, rose, series, stairs, surfacePart, tower,
  triangle, window,
} from './geometry.js';
import { facades } from './wave4-architecture.js';

export function dragao(g, { parts: [bowl, podium] }, { heightM: h }) {
  prism(g, 'concrete', podium.rings, -.85, 6.3);
  prism(g, 'concrete', bowl.rings, 1, 3.1);
  const slices = [36, 48, 64, 80][g.detail];
  const tau = Math.PI * 2;
  const ellipse = (i, rx, rz, y) => {
    const theta = i * tau / slices;
    return [rx * Math.sin(theta), y, rz * Math.cos(theta)];
  };
  for (let tier = 0; tier < 7; tier++) {
    const height = 3.5 + tier * 2.5;
    const innerX = 44 + tier * 6.8, innerZ = 64 + tier * 5.2;
    for (let i = 0; i < slices; i++) {
      const m = (tier + Math.floor(i / 11)) % 4 ? 'blue' : 'white';
      quad(g, m, ellipse(i, innerX, innerZ, height), ellipse(i + 1, innerX, innerZ, height),
        ellipse(i + 1, innerX + 6.8, innerZ + 5.2, height + 1.2),
        ellipse(i, innerX + 6.8, innerZ + 5.2, height + 1.2));
    }
  }
  for (let i = 0; i < slices; i++) {
    const rise = n => 17.5 * Math.abs(Math.sin(n * tau / slices)) ** 1.35;
    const y = 26.5 + rise(i), nextY = 26.5 + rise(i + 1);
    const a = ellipse(i, 118, 119, y - 2.1), b = ellipse(i + 1, 118, 119, nextY - 2.1);
    const c = ellipse(i + 1, 54, 80, nextY), d = ellipse(i, 54, 80, y);
    // The daylight roof reads as pale infill between its exposed steel
    // frames. The soffit and the deep perimeter fascia are distinct.
    quad(g, 'white', d, c, b, a);
    const upper = [a[0], a[1] + .61, a[2]], next = [b[0], b[1] + .61, b[2]];
    quad(g, 'white', a, b, next, upper);
    quad(g, 'white', upper, next, c, d);
    if (i % 4 === 1) {
      const from = ellipse(i - .77, 108, 112, 3.07);
      const to = ellipse(i + .77, 108, 112, 3.07);
      const head = [from[0], 10.1, from[2]], other = [to[0], 10.1, to[2]];
      g.beam('concrete', from, head, .8);
      g.beam('concrete', to, other, .8);
      g.beam('concrete', head, other, .77);
    }
    if (i % 2 === 0) {
      g.beam('white', a, d, .44);
      g.beam('concrete', [a[0], 7, a[2]], a, 1.45);
    }
    if (g.detail >= 2) g.beam('blue', d, c, .29);
  }
  g.box('turf', 0, .35, 0, 68, .2, 105);
  for (const side of [-1, 1]) {
    g.box('white', side * 33.9, .56, 0, .13, .025, 105);
    g.box('white', 0, .56, side * 52.4, 68, .025, .13);
  }
  g.box('white', 0, .56, 0, 68, .027, .13);
  const ring = series(33, 0, tau / 32).map(a => [9.15 * Math.cos(a), .58, 9.15 * Math.sin(a)]);
  g.chain('white', ring, .095, .035);
}

function wallWalk(g, points, level, height, spacing, material = 'granite') {
  for (let i = 0; i < points.length - 1; i++) {
    const [x, z] = points[i], [nx, nz] = points[i + 1];
    const d = Math.hypot(nx - x, nz - z);
    if (d < .1) continue;
    g.box(material, (x + nx) / 2, level, (z + nz) / 2, d + .21, height, 1.2,
      -Math.atan2(nz - z, nx - x));
    const count = Math.max(1, Math.round(d / spacing));
    for (const t of series(count, .5 / count, 1 / count)) {
      g.box(material, x + (nx - x) * t, level + height, z + (nz - z) * t, .78, .82, .67);
    }
  }
}

export function coastalFort(g, { parts: [part] }, { heightM: h }) {
  const b = dimensions(part.bounds), ring = part.rings[0];
  prism(g, 'granite', part.rings, -1.05, h * .53);
  wallWalk(g, [...ring, ring[0]], h * .53, 1.05, 2.45);
  const points = [[b.left + 5, b.front - 9], [b.right - 4.4, b.front - 8.6],
    [b.left + 5.1, b.back + 8.4], [b.right - 7, b.back + 7]];
  for (const [x, z] of points) {
    g.cylinder('granite', x, h * .54, z, 1.23, h * .30, 12, .89);
    g.lathe('granite', x, h * .84, z, [[1.14, 0], [.86, .72], [.22, h * .15]], 12);
    g.box('dark', x, h * .66, z + 1.13, .22, .82, .17);
  }
  g.box('granite', b.x, 5.7, b.z - 1, 9.4, 2.2, 11);
  pitched(g, 'tile', 'granite', b.x, 7.9, b.z - 1, 10, 11.6, 2.1);
  portal(g, 'granite', 'dark', b.x, .2, b.front - .72, 2.35, 2.45, 1.12);
}

export function lighthouse(g, p, h, ocean) {
  const radius = ocean ? 3.05 : dimensions(p.bounds).w / 2;
  const stone = ocean ? 'granite' : 'white', sides = ocean ? 6 : 16;
  g.cylinder(stone, 0, 0, 0, radius, h * .18, sides, .95);
  g.cylinder(stone, 0, h * .18, 0, radius * .95, h * .64, sides, .65);
  g.cylinder(stone, 0, h * .82, 0, radius * .83, h * .045, sides);
  g.cylinder('glass', 0, h * .861, 0, radius * .59, h * .079, 12);
  for (const a of series(8, 0, Math.PI / 4)) {
    const x = Math.cos(a), z = Math.sin(a);
    g.cylinder('red', x * radius * .59, h * .86, z * radius * .59, .075, h * .083, 6);
    g.cylinder('red', x * radius * .82, h * .836, z * radius * .82, .045, h * .033, 6);
  }
  g.lathe('red', 0, h * .94, 0, [[radius * .69, 0], [radius * .53, h * .023], [.1, h * .06]], 16);
  for (const y of ocean ? [1.2] : [2, 12, 21, 31]) {
    window(g, stone, 'glass', 0, y, radius * (ocean ? .78 : .90 - y / h * .27), .55, 1.3, true);
  }
}

function bragaGalilee(g, x, tier) {
  const left = -8.13, right = 12.60, back = 25.90, front = 35.40, y = -.02, top = 11.12;
  const centerZ = (back + front) / 2;
  surfacePart(g, 'galilee', () => prism(g, 'granite',
    [[[-8.13, back], [-7.73, 35.27], [12.60, 35.53], [12.60, back]]], top - .38, top));
  g.box('granite', x, -2.35, centerZ, 20.05, y + 2.35, front - back);
  g.box('granite', left + .52, y, centerZ, .72, top - y - .25, front - back);
  g.box('granite', right - .45, y, centerZ, .72, top - y - .25, front - back);
  const spans = [[x - 6.35, 4.48, 4.3, 2.38], [x, 5.56, 4.1, 2.78], [x + 6.35, 4.48, 4.3, 2.38]];
  if (tier === 2) {
    let end = left + .13;
    for (const [px, span, spring, rise] of spans) {
      const start = px - span / 2;
      g.box('granite', (end + start) / 2, y, front - .59, start - end, top - y, 1.12);
      const profile = archCurve(span, rise, px !== x, 5);
      for (let j = 1; j < profile.length; j++) {
        const [u, a] = profile[j - 1], [v, b] = profile[j];
        const p = [px + u, spring + a, front - .025], q = [px + v, spring + b, front - .025];
        quad(g, 'granite', p, q, [q[0], top, q[2]], [p[0], top, p[2]]);
        quad(g, 'granite', [p[0], p[1], front - 1.11], [q[0], q[1], front - 1.11], q, p);
      }
      end = px + span / 2;
    }
    g.box('granite', (end + right) / 2, y, front - .59, right - end, top - y, 1.12);
    return;
  }
  let end = left + .13;
  for (const [px, span, spring, rise] of spans) {
    const lhs = px - span / 2;
    g.box('granite', (end + lhs) / 2, y, front - .56, lhs - end, top - y, 1.12);
    arcadeHead(g, px, spring, front, span, rise, top, 1.12, px !== x, tier === 0 ? 16 : 8);
    mouldedArch(g, { x: px, y, z: front + .04, span, spring: spring - y, rise,
      pointed: px !== x, infill: null, rim: .24, segments: tier === 0 ? 16 : 8 });
    end = px + span / 2;
    if (tier === 0) {
      for (const [u, archY] of archCurve(span * .94, rise, px !== x, 14)) {
        g.box('dark', px + u, y, front - .73, .055, spring + archY - y, .065);
      }
      for (const h of [2.4, 3.88]) g.box('dark', px, h, front - .74, span, .082, .10);
      if (px !== x) {
        for (const side of [-1, 1]) {
          const first = [px + span * .32 * side, spring + .65, front - .22];
          const crown = [px + span * .11 * side, spring + rise * .81, front - .22];
          g.chain('granite', [first, [px + span * .10 * side, spring + 1.12, front - .22], crown,
            [px + span * .20 * side, spring + rise * .64, front - .22], first], .135);
        }
      }
      // The four curved diagonals meet at one boss in each vaulted bay.
      const vault = (u, v) => [px + u * span * .54,
        4.92 + 3.65 * Math.sqrt(1 - Math.min(Math.abs(u), Math.abs(v)) ** 2), centerZ + v * 4.35];
      for (const u of series(8, -1, .25)) for (const v of series(8, -1, .25)) {
        quad(g, 'granite', vault(u, v), vault(u + .25, v), vault(u + .25, v + .25), vault(u, v + .25));
      }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const rib = series(9, 0, Math.PI / 16).map(a => [px + sx * span * .54 * Math.cos(a),
          4.75 + 3.65 * Math.sin(a), centerZ + sz * 4.35 * Math.cos(a)]);
        g.chain('granite', rib, .20);
      }
      g.ball('granite', px, 8.38, centerZ, .31, .23, .31);
    }
  }
  g.box('granite', (end + right) / 2, y, front - .56, right - end, top - y, 1.12);
  for (const px of [left + .9, x - 3.07, x + 3.07, right - .9]) {
    g.box('granite', px, y, front - .01, .89, 6.62, .70);
    // Ember r6: plinth block at the foot of each galilee pier.
    g.box('granite', px, y, front - .04, 1.18, 1.15, .88);
    g.box('granite', px, 4.12, front - .035, 1.06, .32, .78);
    g.box('granite', px, 6.57, front - .07, 1.18, .24, .84);
    g.box('granite', px, 8.85, front - .02, 1.22, .43, .95);
    if (tier === 0) {
      figure(g, 'granite', px, 6.95, front + .32, 1.47);
      g.cylinder('granite', px, 9.28, front + .10, .58, .77, 4, .14, Math.PI / 4);
    }
  }
  // Ember r6: entrance threshold step at the central galilee arch.
  if (tier === 0) g.box('granite', x, -2.35, front + .05, 4.6, .4, 1.0);
  g.box('granite', x, top - .1, front - .16, 20.8, .26, .64);
  g.box('granite', x, 12.37, front - .23, 20.65, .21, .46);
  // Ember s0 r53: dentil row on the galilee spandrel face under
  // the top cornice band.
  if (tier < 2) for (const px of series(tier ? 9 : 17, left + .8, tier ? 2.4 : 1.2))
    g.box('granite', px, 10.68, front + .02, .34, .3, .24);
  for (const px of series(tier === 0 ? 34 : 18, left + .24, 20.24 / (tier === 0 ? 33 : 17))) {
    g.box('granite', px, top + .17, front - .23, .20, 1.08, .27);
  }
}

function bragaBelfry(g, x, z, h, tier, side) {
  const w = 6.05, d = 6.54, shaftTop = 18.5;
  surfacePart(g, side < 0 ? 'galilee tower left' : 'galilee tower right', () =>
    prism(g, 'granite', [rectangle(x, z, w, d)], 10.36, shaftTop));
  for (const yy of [15.33, shaftTop, 25.36, 27.1]) {
    g.box('granite', x, yy, z, w + .42, .34, d + .44);
  }
  // Ember r6: slit lights with granite sills on the south shaft
  // face (corner quoins at the nearer tiers).
  for (const dx of [-1.45, 1.45]) {
    g.box('dark', x + dx, 13.0, z + d / 2 + .03, .5, 1.7, .14);
    g.box('granite', x + dx, 12.78, z + d / 2 + .05, .85, .22, .3);
    // Ember s0 r52: granite lintel over each belfry slit light.
    if (tier < 2) g.box('granite', x + dx, 14.76, z + d / 2 + .05, .85, .22, .3);
  }
  // Ember s0 r53: granite sill ledge under the south belfry arch
  // and a dentil row under its cap band (near tier).
  if (tier < 2) g.box('granite', x, 18.92, z + d / 2 + .02, 3.9, .26, .34);
  if (!tier) for (const px of series(9, x - 2.4, .6))
    g.box('granite', px, 25.06, z + d / 2 + .05, .3, .3, .24);
  if (tier < 2) for (const dx of [-2.6, 2.6]) {
    g.box('granite', x + dx, 10.5, z + d / 2 + .02, .5, 8.0, .2);
  }
  if (tier === 2) {
    g.box('granite', x, shaftTop, z, w, 6.86, d);
  } else {
    const spring = 22.45;
    for (const sign of [-1, 1]) {
      const faceZ = z + sign * d / 2;
      for (const dx of [-2.30, 2.30]) {
        g.box('granite', x + dx, shaftTop, faceZ - sign * .38, 1.45, 6.91, .76);
      }
      arcadeHead(g, x, spring, faceZ + (sign < 0 ? .76 : 0), 3.15, 1.55, 25.66, .76, false, tier === 0 ? 12 : 8);
      g.box('granite', x + sign * 2.59, shaftTop, z, .87, 6.90, d - 1.51);
    }
    g.cylinder('dark', x, 20.00, z + 1.94, .88, 1.68, tier === 0 ? 12 : 8, .55);
    g.beam('granite', [x - 1.59, 23.08, z + 1.94], [x + 1.59, 23.08, z + 1.94], .16);
    mouldedArch(g, { x, y: 19, z: z + d / 2 + .05, span: 3.15,
      spring: 3.45, rise: 1.55, rim: .22, infill: null });
  }
  // Shallow corniced pavilion cap with corner pinnacles and a slender finial.
  g.box('granite', x, 25.65, z, w, 1.5, d);
  g.cylinder('granite', x, 27.43, z, 2.42, 1.38, 8, .44, Math.PI / 8);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    g.cylinder('granite', x + sx * 2.52, 27.44, z + sz * 2.57, .41, 1.36, 4, .15, Math.PI / 4);
  }
  if (tier !== 2) {
    for (const sign of [-1, 1]) {
      g.box('granite', x, 28.08, z + sign * 2.57, 5.12, .17, .24);
      g.box('granite', x + sign * 2.52, 28.08, z, .24, .17, 5.22);
      const posts = tier === 0 ? 8 : 4;
      for (const offset of series(posts, -2.13, 4.26 / (posts - 1))) {
        g.box('granite', x + offset, 27.43, z + sign * 2.57, .14, .65, .19);
        g.box('granite', x + sign * 2.52, 27.43, z + offset, .19, .65, .14);
      }
      g.chain('granite', [[x - 2.52, 28.33, z - sign * 2.57], [x - 1.12, 29.1, z - sign * 1.14],
        [x, 29.47, z], [x + 1.12, 29.1, z + sign * 1.14], [x + 2.52, 28.33, z + sign * 2.57]], .18);
    }
  }
  cross(g, 'dark', x, h, z, 1.67);
  g.cylinder('granite', x, 28.77, z, .53, .58, 8, .65);
}

function bragaFrontispiece(g, x, z, tier) {
  g.box('granite', x, 10.3, z - .63, 8.55, 11.55, 1.6);
  g.box('granite', x, 20.9, z, 8.72, .68, 1.06);
  const crest = [21.58, 23.18, 24.31, 24.73, 24.47];
  for (const side of [-1, 1]) {
    const rim = crest.map((y, i) => [x + side * (4.15 - .74 * i), y]);
    g.profile('granite', [[x + side * 4.15, 21.3], [x + side * 1.19, 21.3], ...rim.reverse()], z, .98);
    g.chain('granite', rim.map(([u, y]) => [u, y, z + .49]), .33);
  }
  g.box('granite', x, 21.48, z, 2.32, 3.91, .84);
  g.box('granite', x, 25.37, z, 2.72, .34, .96);
  cross(g, 'granite', x, 27.8, z, 2.05);
  if (tier !== 2) {
    for (const px of [x - 1.95, x + 1.95]) {
      window(g, 'granite', 'dark', px, 13.2, z + .23, 1.53, 2.85);
      // Ember r6: granite sill under each frontispiece light.
      g.box('granite', px, 12.9, z + .3, 2.0, .24, .5);
      // Ember s0 r52: granite lintel over each frontispiece light.
      g.box('granite', px, 16.12, z + .3, 2.0, .24, .5);
      g.chain('granite', [[px - 1.02, 16.25, z + .32], [px - .53, 16.69, z + .32],
        [px, 16.78, z + .32], [px + .53, 16.69, z + .32], [px + 1.02, 16.25, z + .32]], .16);
    }
    // Ember r6: pilaster strips flanking the lights, a string
    // course across the front and a sill under the oculus arch.
    for (const side of [-1, 1]) g.box('granite', x + side * 3.55, 10.6, z + .28, .55, 9.8, .45);
    g.box('granite', x, 18.3, z + .3, 8.7, .34, .55);
    // Ember s0 r52: pilaster capitals and a dentil row under the
    // frontispiece string course (near tier).
    if (tier === 0) {
      for (const side of [-1, 1]) g.box('granite', x + side * 3.55, 19.95, z + .3, .85, .3, .55);
      for (const px of series(7, x - 3.6, 1.2)) g.box('granite', px, 17.92, z + .28, .42, .36, .45);
    }
    // Ember s0 r53: dentil row under the frontispiece cornice.
    if (tier < 2) for (const px of series(7, x - 3.6, 1.2))
      g.box('granite', px, 20.52, z + .5, .3, .32, .3);
    mouldedArch(g, { x, y: 21.91, z: z + .45, span: 1.62, spring: 1.87, rise: .62, rim: .18 });
    g.box('granite', x, 21.55, z + .55, 2.0, .22, .4);
    if (tier === 0) {
      figure(g, 'granite', x, 22.14, z + .56, 1.66);
      g.ball('granite', x, 18.95, z + .33, .85, 1.05, .28);
      g.chain('granite', [[x - 1.33, 18.10, z + .34], [x - .68, 17.89, z + .44],
        [x, 17.7, z + .5], [x + .68, 17.89, z + .44], [x + 1.33, 18.10, z + .34]], .19);
    }
  }
}

export function cathedral(g, { parts: [cathedral, chapel] }, { heightM: h }, tier) {
  const [ring] = cathedral.rings;
  const body = [[12.6, 25.91], ...ring.slice(1, -2)];
  const x = 2.2, front = 26.38;
  surfacePart(g, 'cathedral body', () => prism(g, 'granite', [body], -2.35, 10.7));
  const aisles = planStrip(body, 0, -15.42, 12.6);
  ringRoof(g, aisles, 0, x, 10.7, 2.4);
  const nave = planStrip(aisles, 0, x - 6.55, x + 6.55);
  prism(g, 'granite', [nave], 10.7, 17.22);
  ringRoof(g, nave, 0, x, 17.22, 4.98);
  const transept = planStrip(body, 1, 3.75, 12.05);
  prism(g, 'granite', [transept], 10.7, 14.42);
  ringRoof(g, transept, 1, 7.9, 14.42, 4.1);
  const eastRange = planStrip(body, 0, 12.6, 26);
  ringRoof(g, eastRange, 0, 18.6, 10.7, 3.72);
  const westRange = planStrip(body, 0, -31, -15.42);
  ringRoof(g, westRange, 0, -22.4, 10.7, 3.27);
  const choir = planStrip(planStrip(body, 1, -34.38, -23.55), 0, -8.7, 10.6);
  prism(g, 'granite', [choir], 10.7, 14.15);
  ringRoof(g, choir, 0, x, 14.15, 3.52);
  surfacePart(g, 'Capela dos Reis', () => {
    prism(g, 'granite', chapel.rings, 10.4, 12.80);
    ringRoof(g, chapel.rings[0], 0, chapel.at[0], 12.80, 2.53);
  });
  bragaGalilee(g, x, tier);
  bragaFrontispiece(g, x, front, tier);
  for (const side of [-1, 1]) bragaBelfry(g, x + side * 6.38, 22.84, h, tier, side);
  // Ember r6: lancet windows with granite sills in the aisle walls
  // running north-south (sparser at the middle tier).
  if (tier < 2) {
    const step = tier ? 7.5 : 4.6;
    for (const edge of facades({ rings: [body] })) {
      if (edge.w < 5 || Math.abs(edge.dz) < .65 || edge.z > 20 || edge.z < -26 || edge.x < -28) continue;
      const count = Math.floor((edge.w - 2) / step);
      for (let i = 0; i < count; i++) {
        const u = -edge.w / 2 + step / 2 + i * step;
        edge.box(g, 'dark', u, 3.4, .06, 1.15, 3.1, .14);
        edge.box(g, 'granite', u, 3.12, .12, 1.55, .26, .3);
        // Ember s0 r52: granite lintel over each aisle lancet and
        // pilaster strips between the lancets.
        edge.box(g, 'granite', u, 6.56, .1, 1.5, .24, .26);
        if (i) edge.box(g, 'granite', u - step / 2, .25, .08, .42, 6.3, .22);
        // Ember s0 r53: capital block on each aisle pilaster strip.
        if (i) edge.box(g, 'granite', u - step / 2, 6.18, .08, .66, .42, .3);
        // Ember s0 r52: granite jambs flanking each lancet (near tier).
        if (!tier) for (const s of [-1, 1])
          edge.box(g, 'granite', u + s * .68, 3.4, .08, .2, 3.1, .22);
      }
    }
  }
  if (tier !== 2) {
    mouldedArch(g, { x, y: 1.25, z: front + .18, span: 4.05, spring: 4.52, rise: 2.08, rim: .31 });
    for (const [u, z] of [[-5.8, -34.30], [x, -34.06], [6.2, -33.92]]) {
      mouldedArch(g, { x: u, y: 10.9, z: z - .04, span: 1.25, spring: 2.32, rise: .78,
        yaw: Math.PI, pointed: true, rim: .17 });
      // Ember s0 r53: granite sill ledge under each east chapel arch.
      if (tier < 2) g.box('granite', u, 10.62, z + .08, 1.95, .22, .3);
    }
  }
  // Ember s0 r70: Romanesque aisle buttress piers over the existing
  // pilaster strips, a granite plinth and eaves corbel tables. Long
  // trim stays clear of the east corner that sets the plan bound.
  const aisle = facades({ rings: [body] }).filter(edge =>
    edge.w >= 5 && Math.abs(edge.dz) >= .65 && edge.z <= 20 && edge.z >= -26 && edge.x >= -28);
  const safeCourse = edge => edge.x < 24.5;
  if (tier === 0) {
    const step = 4.6;
    for (const edge of aisle) {
      const count = Math.floor((edge.w - 2) / step);
      for (let i = 1; i < count; i++) {
        const u = -edge.w / 2 + i * step;
        edge.box(g, 'granite', u, -.02, .14, .9, .57, .38);
        edge.box(g, 'granite', u, .22, .12, .74, 6.2, .34);
        edge.box(g, 'granite', u, 6.42, .14, .92, .3, .4);
      }
      if (safeCourse(edge)) {
        edge.box(g, 'granite', 0, -.02, .12, edge.w, .55, .28);
        edge.box(g, 'granite', 0, 9.55, .08, edge.w, .24, .22);
        const dentils = Math.max(2, Math.round(edge.w / 3.8));
        for (let k = 0; k < dentils; k++) {
          const u = -edge.w / 2 + (k + .5) * edge.w / dentils;
          edge.box(g, 'granite', u, 9.72, .05, .34, .3, .16);
        }
      } else {
        for (let i = 0; i < count; i++) {
          const u = -edge.w / 2 + step / 2 + i * step;
          edge.box(g, 'granite', u, 9.72, .04, .34, .3, .14);
        }
      }
    }
  } else if (tier === 1) {
    for (const edge of aisle) {
      if (!safeCourse(edge)) continue;
      edge.box(g, 'granite', 0, -.02, .12, edge.w, .55, .28);
      edge.box(g, 'granite', edge.x < -10 ? -.2 : .2, 9.72, .05, .34, .3, .16);
    }
  } else {
    for (const edge of aisle) {
      if (!safeCourse(edge)) continue;
      edge.box(g, 'granite', 0, -.02, .12, edge.w, .55, .28);
      if (edge.w > 14.5) edge.box(g, 'granite', 0, 9.72, .05, .34, .3, .16);
    }
  }
}

export { theatro } from './w343-avenues.js';

export function tibaes(g, { parts }, { heightM: h }) {
  const [monastery, church] = parts;
  const m = dimensions(monastery.bounds), b = dimensions(church.bounds);
  prism(g, 'white', monastery.rings, -.6, 9.8);
  for (const x of [m.left + 6, m.right - 5]) {
    hipRoof(g, 'tile', x, 9.8, m.z, 11, m.d * .97, 3.55);
  }
  for (const z of [m.back + 6, m.front - 5]) {
    hipRoof(g, 'tile', m.x, 9.8, z, m.w * .87, 11, 3.7);
  }
  for (const hole of monastery.rings.slice(1)) {
    const points = hole.map(([x, z]) => [x, 6.4, z]);
    g.chain('granite', [...points, points[0]], .4, .44);
  }
  prism(g, 'white', church.rings, -.6, 16.5);
  pitched(g, 'tile', 'white', b.x, 16.5, b.z, b.w * .9, b.d, 5.1);
  pointedFront(g, 'granite', b.x, 16, b.front, b.w * .73, 5.5);
  for (const side of [-1, 1]) {
    tower(g, { stone: 'granite', dark: 'dark', x: b.x + side * 7.1, z: b.front - 5.8,
      w: 5.2, h, crown: 'dome' });
  }
  portal(g, 'granite', 'dark', b.x, .3, b.front + .16, 3.7, 4.2, 1.5);
}

export { luzia as santaLuzia } from './w343-orders-and-domes.js';

export { goncalo } from './w343-fronts.js';

export { lindoso } from './w343-gates.js';

export { braganca } from './w343-profiles.js';

export { remedios } from './w343-fronts.js';

export { miguel as saoMiguel } from './w343-avenues.js';
