import { archCurve } from './geometry.js';
import { along, facade, outerWalls, ring } from './icon-geometry.js';
import { batalhaPlans as plan } from './national-plans.js';
import { arcade, balustrade, buttress, lancetFace, pinnacle, STONE, terrace, volume,
  WEATHERED } from './gothic.js';

const BASE = -1.65;
const WEST = 35.8;
const CHURCH_AXIS_YAW = Math.atan2(1.65, 24.9);
export const WEST_FRONT = { width: 4.65, spring: 8.2, rise: 5.2, sill: 16.9 };
const NAVE = [[-7.25, 35.52], [-2.10, -45.4], [3.3, -48.9], [9.18, -44.0], [5.93, 36.40]];
const TRANSEPT = [[-17.61, -23.54], [19.9, -20.37], [20.4, -26.65], [-17.19, -29.8]];
const SOUTH_BAYS = [11, 6, 1, -4, -9, -14, -19, -32, -40];
const FLIGHT = [[0, 0], [1.24, .12], [2.4, .75], [3.62, 1.65], [5.04, 3.14],
  [6.65, 5.34], [7.6, 6.62], [7.6, 7.42], [6.36, 6.77], [4.67, 4.73],
  [3.06, 3.11], [1.49, 2.0], [0, 1.68]];

function church(g, detail) {
  terrace(g, 'church', plan.church[0], BASE, 17.4, detail);
  terrace(g, 'clerestory', NAVE, 17.4, 33.25, detail);
  terrace(g, 'transept', TRANSEPT, 17.32, 29.4, detail);
  const front = facade(g, -2.94, WEST, -CHURCH_AXIS_YAW);
  front.box(STONE, 0, -.2, .28, 12.62, 33.3, .64);
  front.box(WEATHERED, 0, 33.1, .52, 13.78, .35, .76);
  balustrade(front, 33.35, detail, 13.75);
  lancetFace(g, front, { y: WEST_FRONT.sill, width: WEST_FRONT.width, spring: WEST_FRONT.spring,
    rise: WEST_FRONT.rise, depth: .84, detail });
  portal(g, front, 3.85, 5.2, 4.5, detail, 6);
  for (const x of [-6.4, 6.4]) {
    front.box(STONE, x, BASE, .66, 1.6, 33.4 - BASE, 1.77);
    pinnacle(g, ...front.point(x, 33.4, .82), 4.5, detail, .84);
  }
  for (const wall of detail ? [] : outerWalls(g, plan.church[0]).slice(3, 17)) {
    // The short polygonal faces of the chevet carry tall chapel lights.
    if (wall.width < 2.2 || wall.width > 8) continue;
    lancetFace(g, wall, { y: 3.8, width: Math.min(wall.width * .61, 2.7), spring: 7.3, rise: 2, detail });
  }
  for (const [i, z] of SOUTH_BAYS.entries()) {
    const sideX = z < -29 ? 20 + (-z - 32) * .069 : 11.2 + (11 - z) * .068;
    const naveX = 7.3 - z * .068;
    const pierX = sideX + .95;
    const outside = z < -29 ? 21 : 18.35;
    if (detail !== 2) {
      buttress(g, pierX, z, BASE, outside, Math.PI / 2);
      const gap = pierX - naveX + .55;
      const flight = facade(g, pierX, z, Math.PI);
      for (const [height, rise] of [[outside - 1.5, 6.2], [outside + 2.1, 6.8]]) {
        const key = 'batalha-flying-buttress';
        if (!g.primitives.has(key)) {
          const arch = g.extrude(FLIGHT, 1);
          arch.name = key;
          g.primitives.set(key, arch);
        }
        g.instance(WEATHERED, key, flight.point(0, height, -.5), [gap / 7.6, rise / 7.42, 1], Math.PI);
      }
      if (!detail) lancetFace(g, facade(g, sideX, z - 2.5, Math.PI / 2 - .068), {
        y: 4.2, width: 2.2, spring: 6, rise: 2.0, detail, lights: 2,
      });
    }
    if (detail !== 2 || i % 2 === 0) {
      pinnacle(g, pierX, outside, z, 4.3 + i % 3 * .28, detail, .73);
      pinnacle(g, naveX - .18, 33.25, z, 4.4, detail, .56);
      pinnacle(g, -naveX + .10, 33.25, z, 4.1, detail, .56);
    }
    if (!detail) lancetFace(g, facade(g, naveX, z - 2.45, Math.PI / 2 - .068), {
      y: 23, width: 2.15, spring: 5.45, rise: 2.10, detail, lights: 2,
    });
  }
}

function portal(g, wall, width, spring, rise, detail, orders) {
  const key = 'batalha-archivolt-' + detail;
  const segments = detail ? 6 : 14;
  if (!g.primitives.has(key)) {
    const trim = archCurve(1.09, 1.05, true, segments);
    g.primitives.set(key, g.extrude([...trim, ...archCurve(1, 1, true, segments).reverse()], 1));
  }
  const a = wall.point(0, 0), b = wall.point(1, 0);
  const yaw = -Math.atan2(b[2] - a[2], b[0] - a[0]);
  for (let i = 0; i < (detail ? 2 : orders); i++) {
    const t = detail ? i / 2 : i / orders;
    const z = .75 + t * 1.55;
    const w = width + t * 3.0;
    const arch = archCurve(w, rise + t * 1.5, true, segments);
    const head = arch.map(([x, y]) => [x, y + spring]);
    if (!i) {
      wall.profile('dark', 0, .45, z, [[-w/2, 0], ...head, [w/2, 0]], .07);
      wall.profile(STONE, 0, .45, z + .14, [[-w/2, spring], ...head.slice(1, -1), [w/2, spring]], .22);
      if (!detail) for (const x of [-.9, 0, .9]) wall.box(WEATHERED, x, .45 + spring, z + .32, .56, 1.4, .27);
    }
    // Repeated narrow polygonal shafts and the two-centred arch follow each recession.
    for (const side of [-1, 1]) {
      wall.box(STONE, side*w/2, .45, z, .24, spring, .32);
      wall.box(WEATHERED, side*w/2, .45 + spring - .15, z, .36, .26, .44);
    }
    g.instance(i % 2 ? WEATHERED : STONE, key, wall.point(0, .45 + spring, z - .145),
      [w, rise + t * 1.5, .29], yaw);
  }
}

function founder(g, detail) {
  const [chapel] = plan.founder;
  const lantern = ring(21.1, 25.3, 8.4, 8, Math.PI / 8 - .07);
  terrace(g, 'founder', chapel, BASE, 20.25, detail);
  terrace(g, 'founder lantern', lantern, 20.16, 29.8, detail);
  for (const [i, [x, z]] of chapel.entries()) {
    pinnacle(g, x, 20.25, z, 4.8, detail, .85);
    if (detail === 0 && i !== 0) lancetFace(g, outerWalls(g, chapel)[i], {
      y: 4, width: 5.4, spring: 8.8, rise: 4.05, detail,
    });
  }
  for (const [i, wall] of outerWalls(g, lantern).entries()) {
    const [x, z] = lantern[i];
    pinnacle(g, x, 29.8, z, 3.0, detail, .55);
    if (detail === 0) lancetFace(g, wall, { y: 21.5, width: 2.55, spring: 4.35, rise: 1.45, detail, lights: 2 });
  }
}

function unfinished(g, detail) {
  const court = plan.outline[3];
  const [footprint] = plan.unfinished;
  // The mapped outer circuit includes the link to the church. The 20 m
  // inner court is left uncovered so the seven chapel roofs are legible.
  const openings = ring(3.43, -70.69, 10.77, 8, .03);
  volume(g, 'unfinished', STONE, [footprint, openings], BASE, 16.8);
  volume(g, 'unfinished court pavement', WEATHERED, [court], 2.3, 2.72);
  for (const [i, a] of openings.entries()) {
    const b = openings[(i + 1) % openings.length];
    const f = along(g, b, a);
    // The west side serves the portal. The other seven bays retain
    // individual radiating chapel heads and the inner piers between them.
    if (i !== 0) {
      f.box(STONE, 0, 16.75, -1.30, f.width * .75, 2.35, 2.20);
      if (detail === 0) {
        lancetFace(g, f, { y: 6, width: 2.9, spring: 6.4, rise: 2.55, detail, lights: 2, depth: .30 });
        f.box(WEATHERED, 0, 19.1, -1.30, f.width * .78, .24, 2.38);
      }
    }
    const [x, z] = a;
    const dx = (x - 3.43) * .118, dz = (z + 70.69) * .118;
    g.cylinder(WEATHERED, x + dx, 16.75, z + dz, 1.25, 8.45 + i % 3 * .65, 8, .68);
    if (detail === 0) for (const side of [-1, 1]) {
      g.cylinder(STONE, x + dx + side * .69, 16.75, z + dz, .36, 7.69 + (i % 3) * .65, 6, .69);
    }
  }
  if (detail === 2) return;
  const entrance = facade(g, 3.5, -57.44, -.068);
  entrance.box(STONE, 0, BASE, .11, 9.8, 21.2, .95);
  portal(g, entrance, 5.3, 8.7, 4.7, detail, 5);
  for (const x of [-5, 5]) {
    entrance.box(STONE, x, 6.4, .91, 1.6, 14.8, 1.72);
    pinnacle(g, ...entrance.point(x, 21.2, .91), 3.3, detail, .65);
  }
}

function galleries(g, detail) {
  const [royal] = plan.royal;
  const [afonso] = plan.afonso;
  const royalEnvelope = [[-72.8,-25.1],[-80.61,-28.72],[-52.91,-26.64],[-51.32,-48.21],
    [-28.8,-42.54],[-16.18,-41.69],[-11.9,-23.18],[-15.63, 35.01],[-41.43,33.31],
    [-42.21,44.93],[-85.35,42.06],[-80.9,-24.85]];
  const conventEnvelope = [[-130.27,-28.48],[-134.88,38.4],[-85.42,42.06],
    [-72.8,42.9],[-72.8,-25.1],[-80.9,-24.85],[-80.61,-28.72]];
  // The gardens are holes in both the gallery slab and its roof.
  volume(g, 'royal roof', WEATHERED, [royalEnvelope, royal], 11.35, 12.1);
  const gallery = afonso.map(([x, z]) => [-105.5 + (x + 105.5) * 1.15, 5.65 + (z - 5.65) * 1.15]);
  volume(g, 'afonso ranges', STONE, [conventEnvelope, gallery], BASE, 14.6);
  volume(g, 'afonso upper floor', STONE, [gallery, afonso], 9.5, 10.075);
  volume(g, 'afonso roof', 'tile', [conventEnvelope, afonso], 14.6, 14.82);
  for (const wall of outerWalls(g, royalEnvelope)) {
    wall.box(STONE, 0, BASE, 0, wall.width + .32, 12.98, 1.1);
  }
  for (const [i, a] of royal.entries()) {
    const b = royal[(i + 1) % royal.length];
    const wall = along(g, a, b);
    if (detail !== 2) arcade(g, a, b, {
      base: 4.9, height: 6.48, bays: Math.max(1, Math.round(wall.width / 4.95)), detail, screen: true,
    });
    else wall.box(STONE, 0, 4.9, 0, wall.width, 6.43, .46);
    balustrade(wall, 12.05, detail);
  }
  for (const [i, a] of afonso.entries()) {
    const b = afonso[(i + 1) % afonso.length];
    const wall = along(g, a, b);
    if (detail === 2) continue;
    for (const base of [6.15, 10.07]) {
      arcade(g, b, a, { base, height: 3.8, bays: 7, detail, pointed: false });
    }
  }
  const lavabo = ring(-62.25, 20.9, 4.3, 8, Math.PI / 8);
  volume(g, 'lavabo canopy', WEATHERED, [lavabo], 10.3, 11.2);
  if (detail !== 2) for (const [x, z] of lavabo) g.box(STONE, x, 4.9, z, .42, 5.4, .42);
  terrace(g, 'chapter', plan.chapter[0], BASE, 25.5, detail);
  for (const [i, wall] of outerWalls(g, plan.chapter[0]).entries()) {
    if (detail !== 2 && wall.width > 8) {
      if (!detail) lancetFace(g, wall, { y: 11.8, width: 4, spring: 7.8, rise: 3, detail });
      for (const x of [-wall.width*.45, wall.width*.45]) {
        wall.box(STONE, x, 3, .1, 1.20, 22.4, .94);
        pinnacle(g, ...wall.point(x, 25.5, .2), 3.5 + i % 2 * .2, detail, .59);
      }
    }
  }
}

export function batalha(g, detail = 0) {
  church(g, detail);
  founder(g, detail);
  unfinished(g, detail);
  galleries(g, detail);
}
