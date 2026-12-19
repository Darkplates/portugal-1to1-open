import { figure } from '../geometry.js';
import { facades } from './wave4-architecture.js';
import { archedBay, storey } from './w343-recesses.js';
import {
  bays, cross, dimensions, finial, foundedPrism, hipRoof, mouldedArch, pitched, planStrip, pointedFront, portal,
  prism, quad, rectangle, ringRoof, rose, series, stairs, surfacePart, tiledHip, tower, triangle, window,
} from './geometry.js';

export function saoBento(g, { parts }, _, tier) {
  const [whole, south, north, hall, ...pavilions] = parts;
  const { x, z, w, d, left, right, back, front } = dimensions(hall.bounds);
  for (const [part, y] of [[south, 0], [north, 1.1]]) {
    const wing = dimensions(part.bounds);
    prism(g, 'granite', part.rings, y - .5, y + 10);
    pitched(g, 'tile', 'granite', wing.x, y + 10, wing.z, wing.w, wing.d, 3.2);
    const inside = wing.x < 0 ? wing.right : wing.left;
    for (const pz of series(12, wing.back + 6, (wing.d - 12) / 11)) {
      g.box('iron', inside, y + 2.4, pz, .22, 3.25, 2.45);
    }
  }
  // The ticket hall has a floor, open doors, panelled side walls and a coffered ceiling.
  g.box('granite', x, -.5, z, w, .58, d);
  g.box('granite', x, 12.2, z, w, .6, d);
  // The upper row faces the square, with a continuous stone attic above
  // the recessed windows. The hall ceiling and passage below are intact.
  g.box('granite', x, 12.8, z - .36, w, 3.1, d - .72);
  const atticBay = w / 5;
  for (const px of series(5, left + atticBay / 2, atticBay)) {
    g.box('iron', px, 13.14, front - .32, atticBay * .46, 1.77, .24);
    g.box('granite', px - atticBay / 2 + .34, 12.8, front - .34, .68, 3.1, .68);
  }
  g.box('granite', right - .34, 12.8, front - .34, .68, 3.1, .68);
  g.box('granite', x, 12.8, front - .29, w, .34, .58);
  g.box('granite', x, 14.91, front - .29, w, .99, .58);
  hipRoof(g, 'tile', x, 15.9, z, w + .8, d + .7, 3.2);
  for (const wall of [back, front]) {
    const doorStep = w / 5;
    const sill = wall === front ? front : back - .5;
    for (let i = 0; i <= 5; i++) {
      g.box('granite', left + i * doorStep, 0, sill, 1.2, 12.2, .82);
    }
    g.box('granite', x, 5.2, sill, w, 1.1, .9);
    g.box('granite', x, 6.3, sill, w, 3.8, .68);
    g.box('granite', x, 10.1, sill, w, 2.2, .9);
    for (const px of series(5, left + doorStep / 2, doorStep)) {
      if (wall === front) window(g, 'granite', 'iron', px, 6.35, sill + .55, 2.7, 3.4, true);
      else {
        g.box('iron', px, 6.35, sill - .36, 2.7, 3.4, .11);
        g.box('granite', px, 6.35, sill - .43, .12, 3.4, .1);
      }
    }
  }
  for (const [side, tx] of [[1, left], [-1, right]]) {
    g.box('granite', tx, 0, z, .6, 12.2, d);
    for (const pz of series(3, z - d * .3, d * .3)) {
      const shift = side * .34, y = 2.45, pw = d * .27, ph = 5.65;
      const a = [tx + shift, y, pz - side * pw / 2], b = [tx + shift, y, pz + side * pw / 2];
      quad(g, 'azulejo', b, a, [a[0], y + ph, a[2]], [b[0], y + ph, b[2]],
        [[0, 0], [1, 0], [1, 1], [0, 1]]);
      g.beam('granite', [tx + side * .38, 8.3, pz - pw / 2], [tx + side * .38, 8.3, pz + pw / 2], .4);
    }
  }
  for (const px of series(7, left + 2.5, (w - 5) / 6)) {
    g.box('granite', px, 11.84, z, .37, .34, d - .4);
  }
  for (const pavilion of pavilions) {
    const form = dimensions(pavilion.bounds);
    if (pavilion.id === 1363395865) foundedPrism(g, 'granite', pavilion.rings, -.5, 17.4);
    else prism(g, 'granite', pavilion.rings, -.5, 17.4);
    hipRoof(g, 'tile', form.x, 17.4, form.z, form.w + .65, form.d + .65, 6.3, .25);
    bays(g, 'granite', 'iron', { ...form, z: form.front, count: 2, levels: 3, h: 4.7 });
    // At long range the pavilion clocks still read against the tile roofs.
    // The frontage builder adds the larger mouldings at the other tiers.
    if (tier === 2) {
      g.box('granite', form.x, 17.4, form.front - .86, 4.1, 2.45, 1.72);
      g.box('iron', form.x - .055, 18.06, form.front - .035, .11, 1.11, .069);
      g.box('iron', form.x + .26, 18.62, form.front - .035, .51, .11, .069);
    }
  }
  // Low platform canopies beneath the two long arms.
  const station = dimensions(whole.bounds);
  for (const px of [-12, 12]) {
    g.box('iron', px, 5.2, (station.back + back) / 2, 9.5, .25, back - station.back);
    for (const pz of series(10, station.back + 7, (back - station.back - 14) / 9)) {
      g.cylinder('iron', px, 0, pz, .15, 5.3, 8);
    }
  }
}

export { cityHall } from './w343-squares.js';

export function tiledChurch(g, placement, h, style) {
  const part = placement.parts[0], b = dimensions(part.bounds);
  const wall = 'granite';
  const eaves = h * (style === 'gothic' ? .74 : .58);
  const span = style === 'gothic' ? b.w * .71 : b.w * .84;
  prism(g, wall, part.rings, -.5, eaves);
  pitched(g, 'tile', wall, b.x, eaves, b.z, span, b.d, h * .17);
  const front = b.front + .13;
  if (style === 'almas' || style === 'ildefonso') {
    g.box('azulejo', b.x, .85, front, span, eaves - 1.55, .28);
  }
  if (style === 'almas' || style === 'carmo') {
    // Both street elevations use individual blue-and-white picture fields.
    const wallX = style === 'almas' ? b.left : b.right;
    const sign = style === 'almas' ? -1 : 1;
    const start = b.front - b.d * .11, end = b.back + b.d * .18;
    const width = Math.abs(start - end) / (style === 'carmo' ? 1 : 2);
    for (const z of style === 'carmo' ? [(start + end) / 2] : [start - width / 2, end + width / 2]) {
      g.box(wall, wallX + sign * .07, .55, z, .23, eaves - .82, width + .48);
      g.box('azulejo', wallX + sign * .235, 1.05, z, .12, eaves - 1.95, width);
    }
  }
  const crown = style === 'gothic' ? .20 : .23;
  pointedFront(g, wall, b.x, eaves - .6, front, span, h * crown);
  portal(g, wall, 'dark', b.x, .25, front + .32, span * .31, eaves * .25, eaves * .13,
    style === 'gothic', .32);
  if (style === 'gothic') {
    rose(g, wall, 'dark', b.x, eaves * .76, front + .35, span * .15);
  } else {
    window(g, wall, 'dark', b.x, eaves * .66, front + .24, span * .2, eaves * .2, true);
    for (const side of [-1, 1]) {
      g.box(wall, b.x + side * span * .41, .5, front + .26, span * .067, eaves, .8);
      finial(g, wall, b.x + side * span * .42, eaves, front, h * .12, .39);
    }
  }
  if (style === 'ildefonso' || style === 'almas') {
    const sides = style === 'almas' ? [-1] : [-1, 1];
    for (const side of sides) {
      tower(g, { stone: wall, dark: 'dark', x: b.x + side * span * .41,
        z: front - span * .13, w: span * .26, h, crown: 'dome' });
    }
    stairs(g, wall, b.x, front + 1.3, -.35, span * .88, 2.7, .85, 7);
  } else {
    cross(g, wall, b.x, h, front, style === 'gothic' ? 2 : 1.6);
  }
}

export { carmo } from './w343-silhouettes.js';

export function lello(g, { parts: [part] }, { heightM: h }) {
  const b = dimensions(part.bounds);
  prism(g, 'lioz', part.rings, -.4, h * .67);
  pitched(g, 'tile', 'lioz', b.x, h * .67, b.z, b.w, b.d, 2.4);
  const front = b.front + .13;
  pointedFront(g, 'lioz', b.x, h * .66, front, b.w, h * .29);
  portal(g, 'lioz', 'dark', b.x, .05, front + .27, b.w * .67, 2.65, 1.65, true, .19);
  g.box('dark', b.x, 4.63, front + .28, b.w * .82, .54, .12);
  for (const px of series(3, b.x - b.w * .26, b.w * .26)) {
    portal(g, 'lioz', 'dark', px, 6, front + .35, b.w * .21, 2.75, .85, true, .15);
  }
  for (const side of [-1, 1]) {
    const px = b.x + side * b.w * .46;
    g.box('lioz', px, 0, front + .3, .33, h * .85, .45);
    finial(g, 'lioz', px, h * .85, front, h * .10, .34);
    figure(g, 'granite', b.x + side * b.w * .29, 10.35, front + .48, 1.75, side);
  }
  finial(g, 'lioz', b.x, h * .95, front, h * .05, .24);
}

function franciscoFront(g, x, z, h, tier) {
  const y = 18.2, half = 6.1;
  const gable = g.profile('granite', [[x - half, y], [x, h - 1], [x + half, y]], z, .24);
  gable.name = 'west gable';
  cross(g, 'granite', x, h, z - .12, 1.18);
  const radius = 3.1, roseY = 15.1;
  if (tier === 2) {
    // Keep the Gothic rose and the two-level Baroque portal visible in
    // the coarse tier, using the existing stone box and surface batches.
    g.box('granite', x, roseY - 1.45, z + .012, 4.65, 2.90, .11, 0, .24);
    for (const sign of [-1, 1]) {
      g.box('granite', x, roseY + sign * 1.8875 - .4375, z + .012, 2.90, .875, .11, 0, .24);
    }
    for (let i = 0; i < 8; i++) {
      const on = (j, r) => [x + r * Math.cos(j * Math.PI / 4), roseY + r * Math.sin(j * Math.PI / 4), z + .068];
      quad(g, 'granite', on(i, 2.52), on(i, 2.85), on(i + 1, 2.85), on(i + 1, 2.52));
    }
    g.box('granite', x, 1.08, z + .105, 2.72, 4.52, .16, 0, .24);
    for (const dx of [-2.4, 2.4]) g.box('granite', x + dx, 1.09, z + .075, .71, 5.62, .31);
    g.box('granite', x, 6.6, z + .025, 6.2, .53, .35);
    // Ember s0 r70: granite sill band under the far simplified rose.
    g.box('granite', x, 11.68, z + .08, 6.9, .3, .22);
    return;
  }
  if (tier === 0) {
    rose(g, 'granite', 'dark', x, roseY, z + .16, radius);
    g.group.children.at(-1).name = 'west rose';
  } else {
    const disc = series(16, 0, Math.PI / 8).map(a => [x + radius * Math.cos(a), roseY + radius * Math.sin(a)]);
    g.profile('dark', disc, z + .16, .08).name = 'west rose';
    const rim = (i, r) => [x + r * Math.cos(i * Math.PI / 8), roseY + r * Math.sin(i * Math.PI / 8), z + .202];
    for (let i = 0; i < 16; i++) {
      quad(g, 'granite', rim(i, 2.53), rim(i, 3.08), rim(i + 1, 3.08), rim(i + 1, 2.53));
    }
  }
  // Radial stone bars connect the rose hub to the frame. Near panels
  // trace the cusped lobes without another set of instanced trim pieces.
  const wheel = (angle, r) => [x + r * Math.cos(angle), roseY + r * Math.sin(angle), z + .201];
  for (let i=0;i<8;i++) {
    const theta=i*Math.PI/4;
    quad(g,'granite',wheel(theta-.09,.52),wheel(theta-.031,2.55),
      wheel(theta+.031,2.55),wheel(theta+.09,.52));
    if (tier === 0) {
      const petal = (k, r) => [x + 1.62 * Math.cos(theta) + r * Math.cos(theta + k * Math.PI / 4),
        roseY + 1.62 * Math.sin(theta) + r * Math.sin(theta + k * Math.PI / 4), z + .202];
      for (let k = 0; k < 8; k++) {
        const outer = k % 2 ? .56 : .69, next = k % 2 ? .69 : .56;
        quad(g, 'granite', petal(k, outer), petal(k + 1, next), petal(k + 1, next - .12), petal(k, outer - .12));
      }
    }
  }
  surfacePart(g, 'west portal', () => {
    mouldedArch(g, { x, y: 1.05, z: z + .18, span: 2.85, spring: 4.05, rise: 1.17, rim: .22 });
  });
  g.box('granite', x, 6.86, z + .31, 7.25, .48, .73);
  g.box('granite', x, 7.34, z + .32, 7.65, .25, .9);
  for (const side of [-1, 1]) {
    for (const offset of [2.05, 2.97]) {
      const px = x + side * offset;
      g.box('granite', px, 1.04, z + .29, .75, .48, .77);
      g.cylinder('granite', px, 1.52, z + .35, .29, 5.02, tier === 0 ? 12 : 8);
      g.box('granite', px, 6.54, z + .35, .72, .32, .73);
      if (tier === 0) {
        const helix = series(33, 0, 1 / 32).map(t => [px + .28 * Math.cos(t * 8 * Math.PI),
          1.55 + t * 4.96, z + .35 + .28 * Math.sin(t * 8 * Math.PI)]);
        g.chain('granite', helix, .10, .10, true);
      }
    }
    g.chain('granite', [[x + side * 3.75, 7.7, z + .42], [x + side * 2.9, 8.56, z + .42],
      [x + side * 1.35, 8.9, z + .42]], .32);
  }
  mouldedArch(g, { x, y: 8.1, z: z + .29, span: 1.8, spring: 2, rise: .55 });
  // Ember r8: granite string course under the gable, a sill ledge
  // under the rose, the portal threshold and dentils under the
  // portal entablature, all inside the existing frontage envelope.
  g.box('granite', x, 17.85, z + .06, 11.6, .32, .2);
  g.box('granite', x, 11.68, z + .08, 6.9, .3, .22);
  g.box('granite', x, .62, z + .12, 3.2, .28, .3);
  for (const dx of series(9, x - 3.4, .85))
    g.box('granite', dx, 6.55, z + .15, .32, .26, .25);
  if (tier === 0) {
    figure(g, 'granite', x, 8.38, z + .49, 1.62);
    g.chain('granite', [[x - half, y, z + .15], [x, h - 1, z + .15], [x + half, y, z + .15]], .31);
  }
  // Ember s0 r70: granite hood jambs and lintel framing the rose,
  // plus a granite centre post inside the portal (nearer tiers).
  g.box('granite', x, 18.12, z + .14, 7.4, .34, .36);
  for (const side of [-1, 1])
    g.box('granite', x + side * 3.45, 11.85, z + .14, .5, 6.25, .34);
  g.box('granite', x, 1.05, z + .24, .17, 4.05, .2);
  if (tier === 0) {
    // Gable corbels under the raking coping and shoulder caps.
    for (const side of [-1, 1]) {
      for (const t of [.28, .52, .76]) {
        const px = x + side * half * (1 - t);
        const py = y + (h - 1 - y) * t;
        g.box('granite', px, py - .22, z + .12, .34, .42, .36);
      }
      g.box('granite', x + side * half, y - .34, z + .12, .58, .42, .36);
    }
  }
}

function franciscoFlanks(g, tier) {
  const buttresses = [[-11.5, 20], [-11.5, 11], [-11.5, 2], [-11.5, -7], [-11.5, -15],
    [9.7, 20], [9.7, 11], [9.7, 6], [9.7, -5], [16.5, -12.9]];
  for (const [x, z] of buttresses) {
    const y = x > 15 ? 16.4 : 10.2;
    const side = Math.sign(x);
    g.box('granite', x + .24 * side, -3.85, z, 1.24, y * .60 + 3.85, 1.50);
    g.box('granite', x + .06 * side, y * .60, z, .90, y * .40, 1.39);
    // Ember r8: buttress cap slabs at the nearer tiers.
    if (tier < 2) g.box('granite', x + .12 * side, y * .6 - .12, z, 1.14, .26, 1.56);
    // Ember s0 r70: granite plinth block at the buttress foot.
    if (!tier) {
      const wide = x > 15 ? 1.24 : 1.46, deep = x > 15 ? 1.50 : 1.72;
      g.box('granite', x + .24 * side, -.6, z, wide, 1.55, deep);
    }
    // Ember s0 r59: weathering ledge near each buttress head
    // (near tier).
    if (!tier) g.box('granite', x + .08 * side, y - .95, z, 1.0, .24, 1.45);
    // Ember s0 r60: granite cap slab closing each buttress head
    // under the eaves (near tier).
    if (!tier) g.box('granite', x + .1 * side, y - .62, z, 1.04, .28, 1.48);
  }
  for (const x of [-5.35, 8.85]) {
    g.box('granite', x, -.55, 24.9, 1.38, 13.2, 1.18);
    g.box('granite', x, 12.65, 24.75, 1.12, 4.9, .88);
  }
  if (tier > 0) return;
  for (const side of [-1, 1]) {
    const yaw = side * Math.PI / 2;
    for (const z of [-5.8, 7.7, 15.5, 21.5]) {
      mouldedArch(g, { x: side < 0 ? -11.54 : 9.79, y: 5.1, z, span: 1.04,
        spring: 2.65, rise: .85, yaw, pointed: true });
      // Ember r8: granite sills under the aisle lancets.
      g.box('granite', side < 0 ? -11.62 : 9.87, 4.85, z, .2, .22, 1.35);
      // Ember s0 r59: granite hood lintels over the aisle
      // lancets (near tier).
      g.box('granite', side < 0 ? -11.62 : 9.87, 8.78, z, .2, .24, 1.35);
      // Ember s0 r60: granite centre mullion, transom bar and
      // jamb strips framing each aisle lancet (near tier).
      g.box('granite', side < 0 ? -11.61 : 9.86, 5.1, z, .14, 3.05, .14);
      g.box('granite', side < 0 ? -11.61 : 9.86, 6.9, z, .14, .14, 1.0);
      for (const off of [-.6, .6])
        g.box('granite', side < 0 ? -11.62 : 9.87, 5.1, z + off, .16, 2.65, .16);
    }
    for (const z of [-12.4, -4.4, 3.6, 11.6, 19.6]) {
      mouldedArch(g, { x: side < 0 ? -4.46 : 7.78, y: 13.2, z, span: 1.08,
        spring: 2.34, rise: .8, yaw, pointed: true });
      // Ember r8: granite sills under the clerestory lancets.
      g.box('granite', side < 0 ? -4.54 : 7.86, 12.95, z, .2, .22, 1.4);
      // Ember s0 r59: granite hood lintels over the clerestory
      // lancets (near tier).
      g.box('granite', side < 0 ? -4.54 : 7.86, 16.52, z, .2, .24, 1.4);
      // Ember s0 r60: granite centre mullion and transom bar in
      // each clerestory lancet (near tier).
      g.box('granite', side < 0 ? -4.53 : 7.85, 13.2, z, .14, 2.9, .14);
      g.box('granite', side < 0 ? -4.53 : 7.85, 14.9, z, .14, .14, 1.04);
    }
  }
  // Ember s0 r59: granite dentil row under the nave eaves over
  // the clerestory faces (near tier).
  for (const side of [-1, 1]) for (const z of series(24, -16, 40 / 23))
    g.box('granite', side < 0 ? -4.54 : 7.86, 10.32, z, .2, .3, .5);
  mouldedArch(g, { x: 16.58, y: 7.8, z: -13.1, span: 2.4, spring: 4.7, rise: 1.75,
    yaw: Math.PI / 2, pointed: true, rim: .20 });
  mouldedArch(g, { x: 13.84, y: .9, z: .9, span: 2.35, spring: 2.8, rise: 1.55,
    yaw: Math.PI / 2, pointed: true, rim: .23 });
  // Ember s0 r60: granite sill under the chevet chapel arch and a
  // threshold step at the side door arch (near tier).
  g.box('granite', 16.68, 7.55, -13.1, .2, .22, 2.7);
  g.box('granite', 13.94, .62, .9, .3, .28, 2.6);
}

export function saoFrancisco(g, { parts: [church, annex, bellTower] }, { heightM: h }, tier) {
  const [ring] = church.rings;
  const chevetStart = -19.35, axis = 1.65;
  const main = planStrip(ring, 1, chevetStart, church.bounds[3]);
  const chevet = planStrip(ring, 1, church.bounds[1], chevetStart);
  surfacePart(g, 'church body', () => prism(g, 'granite', [main], -3.85, 10.7));
  surfacePart(g, 'chevet', () => {
    for (const [left, right, eave, rise] of [[-12, -4.6, 10.3, 2.6], [-4.6, 4.65, 13.6, 4.1], [4.65, 12, 10.3, 2.6]]) {
      const chapel = planStrip(chevet, 0, left, right);
      prism(g, 'granite', [chapel], -3.85, eave);
      ringRoof(g, chapel, 0, (left + right) / 2, eave, rise);
    }
  });
  ringRoof(g, main, 0, axis, 10.7, 2.65);
  const nave = planStrip(main, 0, axis - 6.1, axis + 6.1);
  prism(g, 'granite', [nave], 10.7, 18.2);
  ringRoof(g, nave, 0, axis, 18.2, h - 19.2);
  const crossing = planStrip(main, 1, -15.95, -9.97);
  prism(g, 'granite', [crossing], 10.7, 16.5);
  ringRoof(g, crossing, 1, -12.96, 16.5, 5.05);
  if (tier !== 2) franciscoFlanks(g, tier);
  franciscoFront(g, axis, 25.15, h, tier);
  if (tier !== 2) {
    for (const [x, z, dx, dz, top] of [[-8.5, -23.02, -.35, -.30, 8.5], [-2.64, -26.39, -.13, -.48, 11],
      [1.39, -26.4, .14, -.48, 11], [7.28, -22.85, .36, -.34, 8.5]]) {
      g.box('granite', x + dx, -3.85, z + dz, .95, top * .64 + 3.25, .98);
      g.box('granite', x, top * .64 - .6, z, .82, top * .36, .86);
    }
  }
  const a = dimensions(annex.bounds), b = dimensions(bellTower.bounds);
  surfacePart(g, 'bell tower annex', () => {
    prism(g, 'granite', annex.rings, -.8, 12.55);
    ringRoof(g, annex.rings[0], 1, a.z, 12.55, 2.45);
  });
  surfacePart(g, 'bell tower', () => prism(g, 'granite', bellTower.rings, 12.42, 19.05));
  g.box('granite', b.x, 18.86, b.z, b.w, .45, b.d);
  // Ember s0 r70: granite corner pilaster strips on the tower shaft
  // and pinnacles at the four roof corners (near tier).
  if (tier < 2) {
    for (const sx of [-1, 1]) for (const sz of [-1, 1])
      g.box('granite', b.x + sx * (b.w / 2 - .2), 12.5, b.z + sz * (b.d / 2 - .2), .42, 6.5, .42);
  }
  if (tier === 0) {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const px = b.x + sx * (b.w / 2 - .48), pz = b.z + sz * (b.d / 2 - .48);
      g.box('granite', px, 19.15, pz, .42, 1.85, .42);
      g.box('granite', px, 21.0, pz, .56, .24, .56);
    }
  }
  // Ember s0 r59: granite string bands round the bell-tower
  // shaft, clear of the belfry arches (nearer tiers).
  if (tier < 2) for (const y of [13.6, 18.42])
    g.box('granite', b.x, y, b.z, b.w + .3, .28, b.d + .3);
  ringRoof(g, bellTower.rings[0], 0, b.x, 19.3, 2.12);
  if (tier !== 2) {
    mouldedArch(g, { x: b.x, y: 14.72, z: 33.44, span: 2.10, spring: 2.4, rise: 1.05, rim: .22 });
    mouldedArch(g, { x: b.x, y: 14.72, z: 27.68, span: 2.10, spring: 2.4, rise: 1.05, rim: .22, yaw: Math.PI });
    g.cylinder('dark', b.x, 15.38, 33.54, .58, .92, 12, .63);
    for (const x of [a.x - 4.4, a.x, a.x + 4.4]) window(g, 'granite', 'dark', x, 8.65, 36.35, 1.45, 2.4);
    // Ember r8: granite sills and lintels on the annex windows.
    for (const x of [a.x - 4.4, a.x, a.x + 4.4]) {
      g.box('granite', x, 8.42, 36.38, 1.85, .22, .24);
      g.box('granite', x, 11.12, 36.38, 1.85, .2, .24);
    }
  }
}

function bolsaDome(g, court, crown, tier) {
  const [ring] = court.rings;
  const [cx, , cz] = court.at;
  // Two points per court edge, cut back by equal fractions at all four corners.
  const rim = ring.flatMap((p, i) => {
    const q = ring[(i + 1) % ring.length];
    return [.29, .71].map(t => p.map((a, k) => .99 * (a + (q[k] - a) * t) + .01 * court.at[k * 2]));
  });
  const tiers = [[21.16, 1], [22.7, 1], [24.55, .91], [26.15, .66], [crown, .25]];
  const levels = tier === 2 ? [tiers[0], tiers[1], tiers[3], tiers[4]] : tiers;
  surfacePart(g, 'octagonal court dome', () => {
    for (let i = 0; i < rim.length; i++) {
      const j = (i + 1) % rim.length;
      const at = (point, [y, scale]) => [cx + (point[0] - cx) * scale, y, cz + (point[1] - cz) * scale];
      // The alternating facets form an octagon with diagonals at the court corners.
      for (let k = 1; k < levels.length; k++) {
        const a = at(rim[i], levels[k - 1]), b = at(rim[j], levels[k - 1]);
        const c = at(rim[j], levels[k]), d = at(rim[i], levels[k]);
        quad(g, 'glass', a, b, c, d);
        if (tier !== 2) {
          g.beam('dark', a, d, .12);
          g.beam('dark', d, c, .105);
          if (tier === 0) {
            const mix = (p, q, t) => p.map((v, axis) => v + (q[axis] - v) * t);
            for (const t of [.25, .50, .75]) g.beam('dark', mix(a, b, t), mix(d, c, t), .064);
          }
        }
      }
      const a = at(rim[i], levels.at(-1)), b = at(rim[j], levels.at(-1));
      triangle(g, 'glass', a, b, [cx, crown, cz]);
    }
  });
  // The cut corners bear on squinches at roof level, leaving the hall open below.
  for (let i = 0; i < ring.length; i++) {
    const a = rim[i * 2], b = rim[(2 * i + 7) % 8], p = ring[i];
    triangle(g, 'granite', [a[0], 21.18, a[1]], [b[0], 21.18, b[1]], [p[0], 21.18, p[1]]);
  }
}

function bolsaClock(g, x, z, tier) {
  surfacePart(g, 'clock tower', () => {
    prism(g, 'granite', [rectangle(x, z, 7.25, 5.35)], 20.8, 29.8);
  });
  g.box('granite', x, 26.45, z, 7.58, .38, 5.65);
  g.box('granite', x, 29.63, z, 7.72, .52, 5.76);
  const at = z + 2.70;
  if (tier !== 2) {
    for (const dx of [-2.64, 2.64]) {
      g.box('granite', x + dx, 26.7, at, .46, 2.92, .37);
      g.box('granite', x + dx, 26.7, z - 2.72, .46, 2.92, .37);
    }
    for (const side of [-1, 1]) {
      const faceZ = z + side * 2.73;
      const disc = series(24, 0, Math.PI / 12).map(a => [x + 1.09 * Math.cos(a), 28.19 + 1.09 * Math.sin(a)]);
      g.profile('dark', disc, faceZ, .065).name = 'clock dial';
      for (const a of series(12, 0, Math.PI / 6)) {
        const point = r => [x + r * Math.cos(a), 28.19 + r * Math.sin(a), faceZ + side * .06];
        g.beam('granite', point(.83), point(.96), .055);
      }
      g.beam('granite', [x, 28.19, faceZ + side * .07], [x + .42, 28.54, faceZ + side * .07], .07);
      g.beam('granite', [x, 28.19, faceZ + side * .07], [x - .35, 28.82, faceZ + side * .07], .054);
    }
  }
  // Ember s0 r59: granite corner quoins up the clock-tower shaft
  // (near tier).
  if (tier === 0) for (const sx of [-1, 1]) for (const sz of [-1, 1])
    g.box('granite', x + sx * 3.5, 20.8, z + sz * 2.55, .48, 9.0, .48);
  g.lathe('dark', x, 30.15, z, [[2.56, 0], [2.50, .35], [2.13, 1.02], [1.32, 1.66], [.30, 2.05]], tier === 0 ? 16 : 8);
  g.cylinder('dark', x, 32.17, z, .29, .65, 8, .45);
  g.box('dark', x, 32.82, z, .11, .68, .11);
}

function bolsaPortico(g, x, z, tier) {
  const partWidth = 13.1;
  g.box('granite', x, -1.08, z - .36, partWidth, 8.33, 1.13);
  if (tier !== 2) {
    for (const px of [x - 3.74, x, x + 3.74]) {
      mouldedArch(g, { x: px, y: .32, z: z + .24, span: 2.74, spring: 4.38, rise: 1.37, rim: .30 });
    }
    for (const dx of [-3.74, 0, 3.74]) {
      window(g, 'granite', 'dark', x + dx, 9.35, z + .14, 2.15, 4.93, false);
      g.box('granite', x + dx, 14.53, z + .23, 2.66, .29, .38);
    }
    // Ember r6: dark lanterns hanging from granite brackets under
    // each portico arch.
    for (const dx of [-3.74, 0, 3.74]) {
      g.box('dark', x + dx, 5.5, z + .78, .34, .85, .34);
      g.beam('granite', [x + dx, 6.35, z + .3], [x + dx, 6.35, z + .85], .06);
    }
    const treads = tier === 0 ? 10 : 5;
    const run = 3.18, depth = run / treads;
    for (let i = 0; i < treads; i++) {
      const t = i / treads;
      const top = -1.57 + 1.89 * (i + 1) / treads;
      g.box('granite', x + .24 * (1 - t), -3.55, z + .25 + run - (i + .5) * depth,
        partWidth - .7, top + 3.55, depth);
    }
  }
  g.box('granite', x, 7.23, z + .44, partWidth + .45, .57, 2.02);
  g.box('granite', x, 16.37, z + .44, partWidth + .74, 1.30, 2.13);
  // Ember s0 r59: granite dentil row under the portico cornice
  // (near tier), inside the existing portico frontage.
  if (tier === 0) for (const u of series(15, x - 6.3, .9))
    g.box('granite', u, 16.03, z + 1.56, .3, .32, .18);
  for (const offset of [-5.20, -1.73, 1.73, 5.20]) {
    const px = x + offset, columnZ = z + .86;
    g.box('granite', px, 7.8, columnZ, 1.16, .37, 1.16);
    if (tier !== 2) {
      g.cylinder('granite', px, 8.17, columnZ, .49, 7.79, tier === 0 ? 16 : 8, .83);
    } else g.box('granite', px, 8.17, columnZ, .86, 7.79, .86);
    g.box('granite', px, 15.96, columnZ, 1.07, .42, 1.07);
  }
  const y = 17.67, hip = 7.05, peak = 21.12, front = z + 1.46;
  if (tier === 2) {
    pointedFront(g, 'granite', x, y, front, hip * 2, peak - y, .73);
    return;
  }
  // Masonry around the oculus is triangulated by the same arch pairs as the window.
  g.box('granite', x, y, front, hip * 2, .27, .73);
  g.profile('granite', [[x - hip, y + .23], [x - 1.05, y + .23], [x - 1.05, 20.61]], front, .73);
  g.profile('granite', [[x + hip, y + .23], [x + 1.05, 20.61], [x + 1.05, y + .23]], front, .73);
  g.profile('granite', [[x - 1.05, 20.61], [x, peak], [x + 1.05, 20.61]], front, .73);
  const eye = [x, 19.18], r = .69;
  const circle = series(17, 0, Math.PI / 8).map(a =>
    [eye[0] + r * Math.cos(a), eye[1] + r * Math.sin(a)]);
  surfacePart(g, 'pierced pediment', () => {
    for (let i = 1; i < circle.length; i++) {
      const [a, b] = [circle[i - 1], circle[i]];
      const corner = ([u, v]) => {
        const dx = u - x, dy = v - eye[1];
        const t = 1 / Math.max(Math.abs(dx) / 1.05, dy / 1.43, -dy / 1.29);
        return [x + dx * t, eye[1] + dy * t, front];
      };
      quad(g, 'granite', [...a, front], corner(a), corner(b), [...b, front]);
    }
  });
  g.chain('granite', [[x - hip, y + .2, front + .3], [x, peak, front + .3],
    [x + hip, y + .2, front + .3]], .37);
}

function bolsaFrontBays(g, tier) {
  for (const [left, right, z0, z1] of [[-28.08, -6.17, 32.38, 32.08], [6.63, 27.4, 31.84, 31.41]]) {
    const front = x => z0 + (z1 - z0) * (x - left) / (right - left);
    for (const y of [1.04, 6.82, 12.48, 19.30, 20.65]) {
      g.beam('granite', [left, y, z0], [right, y, z1], y === 20.65 ? .64 : .30, .67);
    }
    if (tier === 2) {
      // The piano nobile must still read above the rusticated base.
      for (const x of series(4, left + 2.78, (right - left - 5.56) / 3)) {
        g.box('dark', x, 7.67, front(x) + .09, 1.87, 3.54, .23);
        g.box('granite', x, 7.43, front(x) + .21, 2.31, .27, .54);
      }
      continue;
    }
    for (const x of series(4, left + 2.78, (right - left - 5.56) / 3)) {
      for (const [y, w, h] of [[2.08, 1.45, 2.45], [7.6, 1.9, 3.55], [13.35, 1.6, 2.76], [17.34, 1.32, 1.12]]) {
        const z = front(x);
        window(g, 'granite', 'dark', x, y, z + .06, w, h, false);
        // Ember r6: granite sills and lintels on the upper lights.
        if (y > 12) {
          g.box('granite', x, y - .42, z + .2, w + .55, .24, .55);
          g.box('granite', x, y + h + .18, z + .16, w + .5, .22, .42);
        }
        // Ember s0 r59: granite sills and lintels on the rusticated
        // ground-floor lights of the front bays (near tier).
        if (y === 2.08 && tier === 0) {
          g.box('granite', x, y - .13, z + .36, w + .54, .23, .79);
          g.box('granite', x, y + h + .14, z + .2, w + .46, .22, .45);
        }
        if (y === 7.6) {
          g.box('granite', x, y - .13, z + .36, w + .54, .23, .79);
          g.box('granite', x, y + h + .14, z + .2, w + .46, .22, .45);
          // Ember s0 r61: granite corbel carrying each piano-nobile
          // sill, between the belt course and the sill (nearer tiers).
          if (tier < 2) g.box('granite', x, y - .68, z + .3, .24, .5, .5);
          const crest = y + h + .33;
          g.chain('granite', [[x - w * .64, crest, z + .24], [x, crest + .61, z + .24],
            [x + w * .64, crest, z + .24]], .20, .52);
          g.box('granite', x, crest - .11, z + .19, w * 1.35, .17, .50);
          if (tier === 0) {
            for (const u of series(6, x - .78, .312)) g.box('dark', u, y + .07, z + .71, .052, .82, .05);
            g.box('dark', x, y + .89, z + .71, 1.83, .052, .058);
          }
        }
      }
    }
    // Ember r6: granite pilaster strips between the front bays and
    // a plinth course along the rusticated base.
    const winXs = series(4, left + 2.78, (right - left - 5.56) / 3);
    for (const px of [left + 1.3, (winXs[0] + winXs[1]) / 2, (winXs[1] + winXs[2]) / 2,
      (winXs[2] + winXs[3]) / 2, right - 1.3]) {
      g.box('granite', px, .75, front(px) + .14, .52, 19.15, .44);
      // Ember s0 r61: granite capital block on each front pilaster
      // at the first-floor belt course (near tier).
      if (tier === 0) g.box('granite', px, 11.9, front(px) + .18, .68, .55, .55);
    }
    // Ember s0 r61: granite corner capital blocks closing the two
    // front ranges at the top belt (near tier).
    if (tier === 0) for (const cx of [left + .35, right - .35])
      g.box('granite', cx, 19.2, front(cx) + .2, .7, .6, .5);
    g.beam('granite', [left + .3, .8, z0 + .1], [right - .3, .8, z1 + .1], .28, .6);
    if (tier !== 0) continue;
    for (const y of series(7, 1.25, .77)) {
      const row = series(9, left + .08, (right - left - .16) / 9);
      for (const x of row) g.box('granite', x + 1.13, y, front(x + 1.13) + .04, 2.24, .65, .21);
    }
    g.beam('granite', [left, 22.05, z0 - .10], [right, 22.05, z1 - .10], .22, .33);
    for (const x of series(23, left + .42, (right - left - .84) / 22)) {
      g.box('granite', x, 20.94, front(x) - .10, .23, 1.05, .26);
    }
  }
}

export function bolsa(g, { parts: [palace, court, range] }, { heightM: h }, tier) {
  const [outer, hole] = palace.rings;
  surfacePart(g, 'palace outline', () => prism(g, 'granite', [outer, hole], -3.75, 7.16));
  // The building part maps the main upper storeys. The remainder is the lower south range.
  surfacePart(g, 'palace upper range', () => prism(g, 'granite', [range.rings[0], hole], 7.16, 21.16));
  const southWing = planStrip(outer, 0, palace.bounds[0], -28.12);
  prism(g, 'granite', [southWing], 7.16, 16.6);
  ringRoof(g, southWing, 0, -31.4, 16.6, 2.05);
  for (const [x, z, w, d, rise] of [[-20.32, 7.5, 14.7, 47.55, 3.9], [20.1, -3.4, 11.6, 67, 3.58],
    [.04, 25.12, 26, 12, 3.05], [-.65, -15.68, 23.8, 16, 3.32]]) {
    tiledHip(g, x, 21.16, z, w, d, rise);
  }
  bolsaDome(g, court, h, tier);
  bolsaFrontBays(g, tier);
  bolsaPortico(g, .28, 32.46, tier);
  bolsaClock(g, .28, 29.0, tier);
  if (tier === 0) {
    for (const [x, z, count, step, yaw] of [[-28.13, -12, 8, 5.5, -Math.PI / 2],
      [26.43, -36.8, 12, 5.65, Math.PI / 2]]) {
      for (const pz of series(count, z, step)) {
        for (const y of [7.45, 13.48]) {
          mouldedArch(g, { x, y, z: pz, span: 1.48, spring: 2.14, rise: .52, rim: .1, yaw, segments: 6 });
          // Ember r6: dark window and granite sill inside each
          // side arch outline.
          const out = x < 0 ? -1 : 1;
          g.box('dark', x + out * .07, y + .3, pz, .2, 1.9, 1.25);
          g.box('granite', x + out * .12, y + .02, pz, .32, .26, 1.7);
          // Ember s0 r59: granite lintel over each side arch
          // window (near tier).
          g.box('granite', x + out * .12, y + 2.82, pz, .3, .24, 1.7);
        }
      }
    }
    // Ember r6: string courses tying the side windows together.
    g.beam('granite', [-28.32, 12.45, -11], [-28.32, 12.45, 27], .22);
    g.beam('granite', [26.62, 12.45, -35], [26.62, 12.45, 25], .22);
  }
}

export function marketEntrances(main) {
  const b = dimensions(main.bounds);
  const sides = facades(main).filter(edge => edge.w > 7);
  return [
    [b.x, b.back], [b.left, -2.9], [b.right, -2.6],
  ].map(([x, z]) => sides.reduce((nearest, edge) =>
    !nearest || Math.hypot(edge.x - x, edge.z - z) < Math.hypot(nearest.x - x, nearest.z - z)
      ? edge : nearest, null));
}

export function bolhao(g, { parts }, { heightM: h }, tier) {
  const main = parts[0], b = dimensions(main.bounds);
  const entries = marketEntrances(main);
  let frontBay = 0;
  storey(g,main,'granite',-.75,12.5,wall=>{
    const {edge, width, panel} = wall;
    if (!entries.some(entry => entry.x === edge.x && entry.z === edge.z)) {
      // Ember s0-r58: framed upper sash windows on the blank
      // south front, between the three market portals (iron
      // lights all tiers, granite sill at nearer and far tiers,
      // granite lintel at the near tier).
      if (Math.abs(edge.dx) > .9 && edge.z > b.z) {
        const count = Math.floor(width / 9.5), pitch = count ? width / count : width;
        for (let i = 0; i < count; i++) {
          const u = (i + .5) * pitch - width / 2, bay = frontBay++;
          if (tier === 2) quad(g, 'iron', wall.at(u - .85, 8.3, .24), wall.at(u + .85, 8.3, .24),
            wall.at(u + .85, 10.4, .24), wall.at(u - .85, 10.4, .24));
          else if (tier !== 1 || bay % 3 === 0) panel('iron', u, 8.3, 1.7, 2.1, .12);
          if (!tier) panel('granite', u, 8.02, 2.1, .28, .24);
          if (!tier) panel('granite', u, 10.68, 2.1, .26, .24);
          if (tier === 2) panel('granite', u, 8.02, 2.1, .28, .24);
          if (tier === 2) panel('granite', u, 10.68, 2.1, .26, .24);
        }
        return true;
      }
      return false;
    }
    const opening = Math.min(4.55,width*.68);
    const sill = edge.z < -55 ? .68 : .24;
    const openingWall = tier < 2 ? wall : {
      ...wall,
      panel(material,u,y,w,high,depth) {
        if (material !== 'iron') {
          panel(material,u,y,w,high,depth);
          return;
        }
        const {at} = wall;
        quad(g,material,at(u-w/2,y,.24),at(u+w/2,y,.24),
          at(u+w/2,y+high,.24),at(u-w/2,y+high,.24));
      },
    };
    archedBay(g,openingWall,'granite','iron',0,sill,opening,3.25,.84,tier === 0 ? 8 : 5,.24);
    for (const sign of [-1,1]) {
      panel('granite',sign*(opening/2+.24),sill-.14,.39,4.35,.265);
      panel('granite',sign*(opening/2+.24),sill+4.18,.63,.24,.27);
    }
    panel('granite',0,sill+4.52,opening+1.25,.24,.26);
    return true;
  });
  g.box('granite', b.x, -.67, b.z, b.w * .74, .55, b.d * .82);
  for (const side of [-1, 1]) {
    const x = b.x + side * b.w * .395;
    hipRoof(g, 'tile', x, 12.5, b.z, b.w * .19, b.d * .92, 3.7);
    const limit = g.detail === 0 ? 14 : 24;
    for (const pz of series(limit, b.back + 7, (b.d - 14) / (limit - 1))) {
      g.cylinder('iron', x - side * b.w * .14, .2, pz, .15, 6.1, 8);
      g.box('glass', x - side * b.w * .14, 6.15, pz, 4.9, .18, b.d / limit * .98);
      g.box('granite', x - side * b.w * .18, .4, pz, 2.3, .85, 2.9);
    }
  }
  for (const z of [b.back + 4.4, b.front - 4.4]) {
    hipRoof(g, 'tile', b.x, 12.5, z, b.w * .94, 8.6, 3.8);
  }
  // Ember r6: granite ventilation stacks with stone caps standing
  // on the two longitudinal roof ridges.
  for (const side of [-1, 1]) for (const dz of [-18, 18]) {
    const x = b.x + side * b.w * .395;
    g.box('granite', x, 15.2, b.z + dz, .85, 1.6, .85);
    g.box('granite', x, 16.8, b.z + dz, 1.15, .22, 1.15);
  }
  for (const p of parts.slice(1)) prism(g, 'iron', p.rings, 1, 1.5);
  for (const px of series(3, b.x - 6, 6)) {
    portal(g, 'granite', 'iron', px, .1, b.front + .18, 3.35, 3, 1.68);
  }
  pointedFront(g, 'granite', b.x, 12.5, b.front, 18, h - 12.5);
}

export function storefront(g, { parts: [part] }, h, kind) {
  const b = dimensions(part.bounds), front = b.front + .13;
  const main = kind === 'majestic' ? 'lioz' : 'white';
  const trim = kind === 'majestic' ? 'granite' : 'azulejo';
  prism(g, main, part.rings, -.35, h * .82);
  pitched(g, 'tile', main, b.x, h * .82, b.z, b.w, b.d, h * .18);
  for (const side of [-1, 1]) {
    g.box(trim, b.x + side * b.w * .39, .15, front, b.w * .15, h * .46, .22);
    if (kind === 'majestic') figure(g, main, b.x + side * b.w * .39, 3.8, front + .38, 1.52, side);
  }
  portal(g, trim, 'dark', b.x, .2, front + .36, b.w * .53, 2.7, .8);
  g.box('dark', b.x, 4.06, front + .32, b.w * .7, .59, .21);
  bays(g, main, 'dark', { x: b.x, z: front, w: b.w * .79, levels: 2, count: 3, h: 2.6, base: 5.6 });
}

export { pinhao } from './w343-r23.js';
