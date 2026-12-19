import { figure } from './geometry.js';
import { along, dressedArch, facade, openArch, outerWalls } from './icon-geometry.js';
import { volume } from './gothic.js';
import { surfaceBatch } from './landmark-surfaces.js';
import { belemPlan } from './w231-plans.js';

const STONE = 'lioz', TRIM = 'marble', SHADE = 'dark';
const towerCentre = [-.38, -13.86];
const yardCorners = [[-12.72, -10.22], [-12.72, 13.66], [-5.26, 19.93], [4.34, 20.09],
  [11.98, 13.83], [12.01, -10.51]];

function merlons(wall, y, detail, every = 1.65) {
  const count = Math.max(1, Math.round(wall.width / every));
  const pitch = wall.width / count;
  wall.box(TRIM, 0, y, 0, wall.width + .13, .22, .57);
  for (let i = 0; i < count; i++) {
    const x = (i + .5) * pitch - wall.width / 2;
    if (detail === 2) {
      wall.box(STONE, x, y + .20, 0, .90, .91, .54);
      continue;
    }
    wall.profile(STONE, x, y + .19, 0,
      [[-.46, 0], [.46, 0], [.46, .71], [.30, .91], [0, 1.05], [-.30, .91], [-.46, .71]], .53);
    if (detail) continue;
    wall.profile(TRIM, x, y + .36, .275, [[-.25, .48], [.25, .48], [.21, .19],
      [.11, .04], [0, 0], [-.11, .04], [-.21, .19]], .052);
    // The flared arms and smaller inset cross read as separate cuts in the shield.
    const cross = [[-.062, .36], [.062, .36], [.036, .235], [.19, .263], [.19, .147], [.036, .173],
      [.058, .042], [-.058, .042], [-.036, .173], [-.19, .147], [-.19, .263], [-.036, .235]];
    wall.profile(STONE, x, y + .40, .312, cross, .038);
    wall.box(TRIM, x, y + .497, .337, .034, .217, .024);
    wall.box(TRIM, x, y + .585, .337, .205, .032, .024);
  }
}

function rope(wall, base, detail) {
  wall.box(TRIM, 0, base, .055, wall.width + .15, .12, .17);
  if (detail) return;
  const length = wall.width / Math.round(wall.width / .32);
  for (let x = -wall.width / 2 + length * .35; x < wall.width / 2 - .09; x += length) {
    wall.beam(STONE, [x, base + .007, .149], [x + length * .52, base + .12, .147], .039, .030);
  }
}

function turrets(g, detail) {
  const domes = surfaceBatch();
  const keep = [[-6.57,-20.12], [5.82,-20.14], [5.82,-7.66], [-6.57,-7.66]];
  // Expose the sentry drums above the bastion merlons. Keep the surveyed
  // centres, outer radii and highest point of the four tower cupolas.
  const stacks = [...yardCorners.map(p => [p, 6.42, 5.02, 1.02]), ...keep.map(p => [p, 23.55, 6.15, .96])];
  const sides = [24, 12, 8][detail];
  for (const [[x, z], base, height, radius] of stacks) {
    const stem = height - 2.15;
    g.cylinder(TRIM, x, base - .48, z, radius * 1.03, .57, 8, 1);
    g.cylinder(STONE, x, base, z, radius, stem, 8);
    g.cylinder(TRIM, x, base + stem - .15, z, radius * 1.10, .22, 8);
    const profile = [[1.05, 0], [1.04, .50], [.94, .94], [.67, 1.29], [.25, 1.58], [.055, 1.77]];
    const at = (i, [r, h]) => {
      const a = i * Math.PI * 2 / sides;
      const rib = detail === 0 && i % 3 === 0 ? 1.085 : 1;
      return [x + Math.sin(a) * r * radius * rib, base + stem + h, z + Math.cos(a) * r * radius * rib];
    };
    for (let i = 0; i < sides; i++) for (let j = 1; j < profile.length; j++) {
      domes.face(at(i, profile[j - 1]), at(i + 1, profile[j - 1]), at(i + 1, profile[j]), at(i, profile[j]));
    }
    g.cylinder(TRIM, x, base + height - .39, z, radius * .14, .39, 8, .36);
    if (detail === 2) continue;
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2, outside = radius * .99;
      facade(g, x + Math.sin(a) * outside, z + Math.cos(a) * outside, a)
        .box(SHADE, 0, base + stem * .49, 0, .28, stem * .38, .09);
    }
  }
  domes.finish(g, 'Ribbed sentry cupolas', STONE);
}

function armillarySpheres(g, wall) {
  const bands = surfaceBatch();
  for (const x of [-2.0, 2.0]) for (const tilt of [0, Math.PI / 3, -Math.PI / 3]) {
    const ring = (a, r) => wall.point(x + r * Math.cos(a), 19.15 + r * Math.sin(a) * Math.cos(tilt),
      .40 + r * Math.sin(a) * Math.sin(tilt));
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6, b = a + Math.PI / 6;
      const p = [ring(a, .46), ring(b, .46), ring(b, .39), ring(a, .39)];
      bands.face(...p);
      bands.face(...p.reverse());
    }
  }
  bands.finish(g, 'Royal armillary spheres', TRIM);
  wall.profile(TRIM, 0, 18.43, .23, [[-.70,.99], [.70,.99], [.60,.31], [0,0], [-.60,.31]], .28);
}

function loggia(g, detail) {
  const wall = facade(g, towerCentre[0], -6.94);
  const bays = 7, step = 1.67;
  wall.box(STONE, 0, 11.83, -.39, 12.30, .54, 2.50);
  wall.box(SHADE, 0, 13.31, -.36, 11.88, 2.45, .12);
  wall.box(SHADE, 0, 11.50, -.34, 12.02, .34, .18);
  wall.box(TRIM, 0, 12.37, .82, 12.18, .16, .40);
  wall.box(TRIM, 0, 13.21, .82, 12.18, .15, .35);
  for (let i = 0; i <= bays; i++) {
    const x = (i - bays / 2) * step;
    wall.box(TRIM, x, 12.52, .82, .16, .70, .29);
    wall.box(STONE, x, 13.24, .24, .39, 1.82, .59);
    if (i === bays) continue;
    if (!detail) for (const offset of [.38, .68, 1.0, 1.3]) {
      wall.box(TRIM, x + offset, 12.53, .82, .09, .66, .22);
    }
    openArch(wall, STONE, { x: x + step / 2, y: 15.02, depth: .22, width: 1.35,
      rise: .67, bay: step + .006, top: 1.16, thickness: .56, segments: detail ? 4 : 10 });
  }
  wall.box(TRIM, 0, 16.17, .05, 12.26, .23, 1.40);
  if (detail === 0) armillarySpheres(g, facade(g, towerCentre[0], -7.30));
}

export function belem(g, detail = 0) {
  volume(g, 'Tidal masonry plinth', STONE, belemPlan.lower, -.85, 1.58);
  volume(g, 'Bastion', STONE, belemPlan.bastion, 1.58, 7.72);
  volume(g, 'Bastion promenade', TRIM, belemPlan.bastion, 7.72, 7.95);
  volume(g, 'Open casemate lightwell', STONE, belemPlan.lightwell, 7.32, 8.88);
  volume(g, 'East gatehouse', STONE, belemPlan.gate, 1.58, 7.95);

  const x = towerCentre[0], z = towerCentre[1];
  g.box(STONE, x, 1.58, z - .22, 14.10, 21.93, 13.51);
  volume(g, 'Upper keep gallery', TRIM, belemPlan.gallery, 23.5, 24.44);
  volume(g, 'Keep and roof terrace', STONE, [belemPlan.keep[0]], 24.44, 27.1);
  for (const wall of outerWalls(g, belemPlan.keep[0])) {
    wall.box(SHADE, 0, 24.44, 0, wall.width, .38, .16);
    merlons(wall, 27.10, detail);
    rope(wall, 26.78, detail);
  }
  const parapet = [...yardCorners, [6.68, -10.55], [6.68, -7.1], [-7.36, -7.0], [-7.37, -10.37]];
  for (const [i, a] of parapet.entries()) {
    const wall = along(g, a, parapet[(i + 1) % parapet.length]);
    merlons(wall, 7.95, detail);
    rope(wall, 7.51, detail);
    if (i > 5) continue;
    // The promenade overhang and its rebate follow the six exposed faces.
    wall.box(SHADE, 0, 7.24, .20, wall.width, .31, .26);
    if (detail === 2) continue;
    const count = [3, 3, 2, 2, 3, 3][i];
    for (let j = 0; j < count; j++) {
      const at = (j + .5) * wall.width / count - wall.width / 2;
      wall.box(TRIM, at, 3.27, .24, 1.46, 1.07, .20);
      wall.box(SHADE, at, 3.41, .34, 1.16, .78, .07);
    }
  }
  turrets(g, detail);
  loggia(g, detail);
  const river = facade(g, x, -7.30);
  river.box(SHADE, 0, 23.07, 0, 13.91, .44, .20);
  river.box(TRIM, 0, 17.04, 0, 13.91, .21, .27);
  river.box(TRIM, 0, 22.83, 0, 13.91, .23, .26);
  if (detail < 2) {
    for (const u of [-4.56, 4.56]) {
      dressedArch(river, TRIM, SHADE, { x: u, y: 18.18, depth: .14,
        width: 1.19, spring: 2.07, rise: .52, trim: .16 });
      river.box(TRIM, u, 18.0, .30, 1.57, .26, .63);
    }
  }

  const virgin = -0.27;
  g.box(TRIM, virgin, 8.74, 8.45, 1.27, .33, .77);
  g.box(STONE, virgin, 9.02, 8.32, 1.18, 2.0, .66);
  g.cylinder(TRIM, virgin, 11.02, 8.38, .65, .87, 8, .13);
  if (detail < 2) figure(g, TRIM, virgin, 9.13, 8.80, 1.60, 1);

  for (const [yaw, a, b] of [[Math.PI, x, -20.87], [-Math.PI / 2, -7.43, z], [Math.PI / 2, 6.67, z]]) {
    const wall = facade(g, a, b, yaw);
    wall.box(SHADE, 0, 23.07, 0, 13.95, .44, .20);
    for (const y of [6.2, 11.53, 17.04, 22.83]) wall.box(TRIM, 0, y, 0, 13.95, .19, .30);
    if (detail === 2) continue;
    dressedArch(wall, TRIM, SHADE, { y: 13.55, width: 2.36, spring: 2.05, rise: .72, trim: .20 });
    wall.box(TRIM, 0, 13.15, .24, 3.18, .26, .96);
    wall.box(TRIM, 0, 13.42, .61, 2.65, .13, .17);
    for (const u of [-1.23, -.82, -.41, 0, .41, .82, 1.23]) {
      wall.box(TRIM, u, 13.53, .63, .112, .68, .15);
    }
    wall.box(TRIM, 0, 14.17, .63, 2.69, .14, .19);
    wall.box(SHADE, 0, 18.84, .19, .52, 1.27, .06);
  }
  if (detail === 0) {
    const north = facade(g, -6.48, -21.01, Math.PI);
    north.profile(TRIM, 0, 22.24, .45, [[-.65,.30], [-.50,.65], [.32,.58], [.70,.08],
      [.93,.63], [.97,.11], [.60,-.27], [-.35,-.24]], .40);
    north.box(SHADE, -.32, 22.69, .66, .10, .085, .042);
  }
}
