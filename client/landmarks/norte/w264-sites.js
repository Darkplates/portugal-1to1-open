import { battlements, figure } from '../geometry.js';
import {
  cross, foundedPrism, pitched, planStrip, prism, quad, rectangle, ringRoof, rose, surfacePart, triangle,
} from './geometry.js';
import { arcade, belfry, facade, gable, headedOpening, rail, window } from './w264-architecture.js';

const edges = ring => ring.map((point, i) => facade([point, ring[(i + 1) % ring.length]]));
const range = (ring, axis) => [Math.min(...ring.map(p => p[axis])), Math.max(...ring.map(p => p[axis]))];

export function queenSquareFountain(g, { parts: { fountain } }, { heightM }, tier) {
  const [x, z] = fountain.at, y = fountain.grade;
  const sides = [48, 28, 16][tier];
  g.lathe('granite', x, y, z, [[0, -.53], [3.05, -.53], [3.05, .13], [2.77, .14],
    [2.76, .25], [2.49, .26], [2.49, .39], [2.29, .41], [2.28, .52], [2.15, .55],
    [2.22, .79], [2.23, .89], [2, .89], [1.98, .51], [0, .51]], sides);
  g.cylinder('glass', x, y + .69, z, 2.065, .035, sides);
  g.lathe('granite', x, y, z, [[0, .49], [.65, .49], [.65, .68], [.5, .76], [.51, .92],
    [.4, .98], [.29, 1.18], [.37, 1.49], [.34, 1.84], [.25, 2.08], [.34, 2.23],
    [.19, 2.33], [.29, 2.85], [.16, 3.28], [.25, 3.4], [.15, 3.65], [.26, 4.12],
    [.31, 4.36], [.60, 4.44], [.64, 4.52], [.64, 4.61], [.53, 4.61],
    [.50, 4.49], [.16, 4.49], [.14, 5.09], [.20, 5.2], [.09, heightM - .1], [0, heightM]], sides);
  g.cylinder('glass', x, y + 4.51, z, .51, .025, sides);
  for (const [level, r] of [[2.10, 1.22], [3.33, .85]]) {
    g.lathe('granite', x, y + level, z, [[.13, -.14], [r * .35, -.15], [r * .62, -.08],
      [r * .91, .12], [r, .18], [r, .31], [r * .88, .31], [r * .86, .17], [.11, .13]], sides);
    g.cylinder('glass', x, y + level + .225, z, r * .9, .024, sides);
    const masks = tier === 0 ? 8 : tier === 1 ? 4 : 0;
    for (let i = 0; i < masks; i++) {
      const a = i * 2 * Math.PI / masks, dx = Math.cos(a), dz = Math.sin(a);
      g.ball('granite', x + dx * r, y + level + .13, z + dz * r, .16, .21, .16);
      if (tier === 0 && i % 2 === 0) {
        g.ball('granite', x + dx * (r + .105), y + level + .086, z + dz * (r + .105), .078, .058, .078);
      }
      if (tier === 0) g.beam('glass', [x + dx * (r + .1), y + level + .10, z + dz * (r + .1)],
        [x + dx * (r + .3), y + level - .53, z + dz * (r + .3)], .023, .023, true);
    }
  }
}

export function medievalTownHall(g, { parts: { hall } }, { id, heightM }, tier) {
  const viana = id === 'antigos-pacos-viana';
  const ring = hall.rings[0], front = facade(hall.front);
  const [back, face] = range(ring, 1), [left, right] = range(ring, 0);
  const y = hall.entry, arcadeTop = y + 4.45, eave = heightM - 1.60;
  const frontSpans = viana ? [4.25, 3.28, 4.25] : [3.17, 3.16, 3.16, 3.16];
  surfacePart(g, 'open municipal arcade', () => {
    const arch = { foot: hall.foot, spring: y + (viana ? 1.58 : 1.85), rise: viana ? 2.23 : 1.91,
      top: arcadeTop, depth: .87, pointed: true, tier };
    arcade(g, front, { ...arch, spans: frontSpans });
    const rear = facade(viana ? [ring[3], ring[0]] : [ring[4], ring[6]]);
    if (!viana) arcade(g, rear, { ...arch, spans: Array(4).fill(rear.width * .185) });
    for (const side of viana ? [[ring[0], ring[1]], [ring[2], ring[3]]] : [[ring[3], ring[4]], [ring[6], ring[0]]]) {
      const wall = facade(side);
      if (viana) arcade(g, wall, { ...arch, spans: [4.36] });
      else wall.box(g, 'granite', 0, hall.foot, -.34, wall.width, arcadeTop - hall.foot, .68);
    }
    if (viana) rear.box(g, 'granite', 0, hall.foot, -.38, rear.width, arcadeTop - hall.foot, .76);
    prism(g, 'granite', hall.rings, arcadeTop, eave);
  });
  const count = viana ? 3 : 5;
  for (let i = 0; i < count; i++) {
    const u = front.width * ((i + .5) / count - .5) * .94;
    window(g, front, u, arcadeTop + .62, viana ? 1.46 : 1.17, 2.4, tier, true);
    if (viana) {
      front.box(g, 'granite', u, arcadeTop + 3.17, .18, 1.92, .23, .42);
      for (const side of [-1, 1]) {
        front.box(g, 'granite', u + side * .56, arcadeTop + .14, .30, .30, .25, .48);
        front.box(g, 'granite', u + side * .56, arcadeTop - .02, .15, .24, .19, .40);
      }
      const relief = arcadeTop + 3.63;
      front.box(g, 'granite', u, relief, .07, 1.36, 1.28, .24);
      if (tier < 2) {
        // The three stones carry Viana's caravel, the royal shield and
        // the armillary sphere in that order when seen from the square.
        if (i === 0) {
          front.box(g, 'granite', u, relief + .25, .22, .82, .18, .16);
          front.box(g, 'granite', u - .06, relief + .40, .22, .11, .64, .16);
          g.beam('granite', front.at(u - .06, relief + 1.01, .22),
            front.at(u + .31, relief + .51, .22), .14, .17);
        } else if (i === 1) {
          g.chain('granite', [[-.32, .94], [-.30, .42], [0, .24], [.30, .42], [.32, .94]]
            .map(([dx, dy]) => front.at(u + dx, relief + dy, .22)), .13, .16);
        } else {
          const [sx, sy, sz] = front.at(u, relief + .64, .20);
          g.ball('granite', sx, sy, sz, .40, .41, .18);
          g.beam('granite', front.at(u - .44, relief + .46, .26),
            front.at(u + .44, relief + .82, .26), .14, .20);
        }
      }
    }
    if (!viana) {
      front.box(g, 'granite', u, arcadeTop + .39, .13, 1.68, .18, .35);
      front.box(g, 'granite', u, arcadeTop + 3.14, .10, 1.66, .18, .30);
      for (const side of [-1, 1]) {
        front.box(g, 'granite', u + side * .69, arcadeTop + .63, .075, .14, 2.45, .26);
      }
      if (tier < 2) gable(g, front, u, arcadeTop + 3.10, .28, 1.66, .55);
      // Ember s0 r57: granite corbel brackets under each window
      // balcony slab (Guimarães branch only; Viana unchanged).
      if (!tier) for (const s of [-1, 1])
        front.box(g, 'granite', u + s * .42, arcadeTop + .02, .18, .18, .3, .4);
    }
  }
  if (!viana) {
    // Ember r10: granite pilaster strips with capitals between
    // the upper windows, stacked corner quoins and pier-foot
    // plinths at the internal arcade piers. All relief stays
    // behind the balcony tips that set the front bound.
    if (tier < 2) {
      for (let i = 0; i < count - 1; i++) {
        const u = front.width * ((i + 1) / count - .5) * .94;
        front.box(g, 'granite', u, arcadeTop + .35, .06, .34, 2.95, .26);
        front.box(g, 'granite', u, arcadeTop + 3.05, .07, .5, .22, .3);
        // Ember s0 r57: granite base blocks at the pilaster feet.
        front.box(g, 'granite', u, arcadeTop + .32, .08, .52, .3, .3);
      }
      for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
        front.box(g, 'granite', s * (front.width / 2 - .45), arcadeTop + .35 + k * .95, .05, .5, .85, .28);
      }
      if (!tier) for (const s of [-1, 1])
        front.box(g, 'granite', s * (front.width / 2 - .45), arcadeTop + 3.3, .05, .5, .6, .28);
      // Ember s0 r57: granite capital blocks at the front arcade
      // pier springs.
      for (let i = 1; i < frontSpans.length; i++) {
        front.box(g, 'granite', -front.width / 2 + front.width / frontSpans.length * i,
          y + 1.57, .1, .58, .28, .42);
      }
    }
    // Ember s0 r57: granite pier-foot plinths on the rear arcade,
    // matching the front arcade plinths at every tier.
    {
      const rear = facade([ring[4], ring[6]]);
      for (let i = 1; i < 4; i++) {
        rear.box(g, 'granite', -rear.width / 2 + rear.width / 4 * i,
          hall.foot, .08, .66, hall.entry + .5 - hall.foot, .3);
      }
    }
    for (let i = 1; i < frontSpans.length; i++) {
      front.box(g, 'granite', -front.width / 2 + front.width / frontSpans.length * i,
        hall.foot, .08, .66, hall.entry + .5 - hall.foot, .3);
    }
    // Ember r10: dentil row under the eaves cornice (near tier).
    if (!tier) for (let x = -front.width / 2 + .5; x < front.width / 2 - .3; x += .62) {
      front.box(g, 'granite', x, eave - .62, .08, .22, .26, .3);
    }
    // Ember s0 r57: the same eaves dentil row at the middle
    // tier (spaced) and the far tier (sparse).
    if (tier === 1) for (let x = -front.width / 2 + .5; x < front.width / 2 - .3; x += .95) {
      front.box(g, 'granite', x, eave - .62, .08, .22, .26, .3);
    }
    if (tier === 2) for (let x = -front.width / 2 + .5; x < front.width / 2 - .3; x += 4.2) {
      front.box(g, 'granite', x, eave - .62, .08, .24, .26, .3);
    }
  }
  front.box(g, 'granite', 0, eave - .36, .12, front.width + .25, .36, .45);
  if (viana) front.box(g, 'granite', 0, eave - .53, .08, front.width + .15, .17, .34);
  else front.box(g, 'granite', 0, arcadeTop + .14, .07, front.width + .08, .20, .33);
  battlements(g, 'granite', (left + right) / 2, eave, (back + face) / 2, right - left, face - back, 1.55, 1.10);
  if (!viana && tier < 2) {
    const [x, , z] = front.at(0, 0, .25);
    figure(g, 'granite', x, eave - .86, z, 1.65);
    front.box(g, 'granite', 0, eave - 1.10, .15, .94, .24, .45);
    // Ember r10: granite corbels under the figure pedestal.
    for (const s of [-1, 1]) front.box(g, 'granite', s * .38, eave - 1.42, .08, .22, .32, .3);
  }
  if (viana) {
    // Ember s1-r70: Viana town hall. Continuous granite string course
    // between the arcade and the council chamber, pier-foot plinths and
    // spring capitals, stacked corner quoins, dressed side and rear
    // windows, and a dentil course below the cornice. The open pointed
    // arches and heraldic reliefs above them are retained.
    const sideWalls = [facade([ring[0], ring[1]]), facade([ring[2], ring[3]])];
    const rear = facade([ring[3], ring[0]]);
    const pier = front.width / 6;
    const upperWindow = (wall, u, width, height, sill, mullion) => {
      wall.box(g, 'granite', u, arcadeTop + .62, .055, width + .32, height + .32, .22);
      wall.box(g, 'dark', u, arcadeTop + .78, .168, width, height, .05);
      if (sill) wall.box(g, 'granite', u, arcadeTop + .50, .13, width + .54, .16, .30);
      if (mullion) wall.box(g, 'granite', u, arcadeTop + .78, .19, .07, height, .06);
    };
    front.box(g, 'granite', 0, arcadeTop + .15, .075, front.width + .12, .18, .33);
    if (tier < 2) {
      for (const wall of sideWalls) wall.box(g, 'granite', 0, arcadeTop + .15, .07, wall.width + .05, .18, .31);
      rear.box(g, 'granite', 0, arcadeTop + .15, .07, rear.width + .05, .18, .31);
      for (const s of [-1, 1]) {
        front.box(g, 'granite', s * pier, hall.foot, .08, .70, hall.entry + .5 - hall.foot, .32);
        front.box(g, 'granite', s * pier, hall.entry + 1.57, .10, .62, .30, .44);
      }
      const quoins = tier ? [arcadeTop + .35, arcadeTop + 3.55]
        : [arcadeTop + .35, arcadeTop + 1.30, arcadeTop + 2.25, arcadeTop + 3.20, arcadeTop + 4.15];
      for (const s of [-1, 1]) for (const [k, y] of quoins.entries()) {
        front.box(g, 'granite', s * (front.width / 2 - .48), y, .055, k % 2 ? .42 : .52, .85, .26);
      }
      for (const wall of sideWalls) upperWindow(wall, 0, 1.15, 1.85, !tier, !tier);
      if (!tier) {
        rear.box(g, 'granite', 0, arcadeTop + .62, .055, 1.52, 2.22, .22);
        rear.box(g, 'dark', 0, arcadeTop + .78, .168, 1.20, 1.90, .05);
        rear.box(g, 'granite', 0, arcadeTop + .50, .13, 1.74, .16, .30);
      }
    } else {
      rear.box(g, 'granite', 0, arcadeTop + .15, .07, rear.width + .05, .18, .31);
    }
  }
}

function herm(g, edge, u, y, tier, ionic) {
  const stone = 'granite';
  edge.box(g, stone, u, y, -.12, .48, .24, .52);
  edge.box(g, stone, u, y + .17, -.12, .30, ionic ? 2.08 : 1.26, .34);
  edge.box(g, stone, u, y + 2.35, -.12, .49, .22, .51);
  if (tier === 2) {
    edge.box(g, stone, u, y + 1.41, -.07, .39, .94, .36);
  } else if (ionic) {
    for (const side of [-1, 1]) g.ball(stone, ...edge.at(u + side * .17, y + 2.34, .12), .11, .095, .09);
  } else {
    g.ball(stone, ...edge.at(u, y + 1.65, .03), .23, .41, .18);
    g.ball(stone, ...edge.at(u, y + 2.05, .055), .15, .188, .14);
    if (tier === 0) for (const side of [-1, 1]) {
      g.beam(stone, edge.at(u + side * .12, y + 1.77, .14),
        edge.at(u + side * .21, y + 2.30, .055), .095, .1, true);
    }
  }
}

export function vianaMisericordia(g, { parts: { church, loggia, lantern } }, { heightM }, tier) {
  const front = facade(church.front);
  const ring = church.rings[0];
  surfacePart(g, 'Misericordia church', () => {
    prism(g, 'white', church.rings, church.foot, 13.45);
    ringRoof(g, ring, 0, .45, 13.45, 3.65);
  });
  for (const u of [-front.width * .44, front.width * .44]) {
    front.box(g, 'granite', u, church.foot, .05, .69, 13.45 - church.foot, .43);
  }
  headedOpening(g, front, { y: church.entry + .18, span: 2.05, spring: 2.65, rise: .98, tier });
  for (const u of [-1.46, 1.46]) {
    front.box(g, 'granite', u, church.entry + .20, .10, .39, 3.53, .39);
    front.box(g, 'granite', u, church.entry + 3.69, .11, .56, .28, .42);
  }
  front.box(g, 'granite', 0, church.entry + 4.12, .11, 3.49, .24, .48);
  window(g, front, 0, 6.1, 1.41, 2.45, tier, true);
  front.box(g, 'granite', 0, 9.94, .08, front.width + .16, .43, .47);
  gable(g, front, 0, 10.36, .25, front.width + .22, 2.63, 'granite', 'white');
  g.lathe('granite', lantern.at[0], 15.91, lantern.at[1], [[2.62, 0], [2.62, .72],
    [2.48, .75], [2.12, 1.28], [1.68, 1.68], [.66, 2.03], [.22, 2.9], [0, 3.57]], [20, 14, 8][tier]);
  cross(g, 'granite', lantern.at[0], heightM, lantern.at[1], .61);

  const gallery = facade(loggia.front), [a, b, c, d] = loggia.rings[0];
  const y = loggia.entry;
  const pitch = gallery.width / 5;
  surfacePart(g, 'Casa das Varandas open loggias', () => {
    arcade(g, gallery, { spans: Array(5).fill(pitch * .73), foot: loggia.foot,
      spring: y + 2.15, rise: .9, top: y + 3.39, depth: .49, tier });
    const rear = facade([a, b]);
    rear.box(g, 'mourosGranite', 0, loggia.foot, -.22, rear.width, y + 9.6 - loggia.foot, .44);
    for (const level of [3.39, 6.54, 9.6]) prism(g, 'granite', loggia.rings, y + level, y + level + .34);
    pitched(g, 'tile', 'granite', loggia.at[0], y + 9.94, loggia.at[1], 3.37, 10.25, 1.05);
    for (const side of [facade([b, c]), facade([d, a])]) {
      side.box(g, 'granite', 0, loggia.foot, -.22, side.width, y + 3.4 - loggia.foot, .44);
      side.box(g, 'granite', 0, y + 3.72, -.20, side.width, .69, .39);
      side.box(g, 'granite', 0, y + 6.86, -.20, side.width, .69, .39);
    }
  });
  for (const level of [3.73, 6.88]) {
    gallery.box(g, 'granite', 0, y + level, -.04, gallery.width, .42, .28);
    gallery.box(g, 'granite', 0, y + level + .33, .01, gallery.width, .13, .29);
    rail(g, gallery, 0, y + level + .42, .04, gallery.width * .96, .33, tier === 0 ? 24 : 9, 'granite');
    for (let i = 0; i <= 5; i++) {
      const u = (i - 2.5) * pitch * .96;
      herm(g, gallery, u, y + level + .13, tier, level > 5 && i % 2 === 0);
      if (tier === 0 && i < 5 || tier === 1 && (i === 1 || i === 3)) {
        const [cx, cy, cz] = gallery.at(u + pitch * .48, y + level + .23, .10);
        g.ball('granite', cx, cy, cz, .15, .14, .09);
      }
      if (tier === 0) g.ball('granite', ...gallery.at(u, y + level + .61, .095), .13, .15, .079);
    }
  }
  gable(g, gallery, 0, y + 9.94, .09, gallery.width + .17, 2.15, 'granite', 'white');
  const [x, , z] = gallery.at(0, 0, .12);
  cross(g, 'granite', x, y + 12.80, z, .76);
  // Ember s1-r70: Viana Misericordia. Dressed church side and rear lanterns,
  // granite buttress strips, portal steps and impost blocks, front
  // dentils, Casa das Varandas corner quoins, gallery dentils and a
  // dressed threshold. The open loggias and the church portal stay open.
  const churchEdge = edges(church.rings[0]);
  const windows = [
    [churchEdge[0], 0], [churchEdge[1], -3.4], [churchEdge[1], 3.4],
    [churchEdge[3], 0], [churchEdge[6], -12], [churchEdge[6], -4],
    [churchEdge[6], 5], [churchEdge[6], 13], [churchEdge[7], 0],
  ];
  const stripSites = [
    [churchEdge[1], -6.4], [churchEdge[1], 0], [churchEdge[1], 6.4],
    [churchEdge[0], -3.6], [churchEdge[0], 3.6], [churchEdge[6], -9],
    [churchEdge[6], 0], [churchEdge[6], 9],
  ];
  if (!tier) {
    front.box(g, 'granite', 0, church.entry - .34, .34, 4.2, .16, .68);
    front.box(g, 'granite', 0, church.entry - .18, .20, 3.4, .18, .55);
    for (const s of [-1, 1]) {
      front.box(g, 'granite', s * 1.12, 1.76, .12, .44, .26, .40);
      front.box(g, 'granite', s * front.width * .44, 13.02, .10, .92, .42, .45);
      front.box(g, 'granite', s * front.width * .44, church.entry + .15, .10, .95, .55, .48);
    }
    for (let i = 0; i < 6; i++) front.box(g, 'granite', -3.4 + i * 1.36, 9.62, .10, .26, .28, .30);
    for (const [edge, u] of windows) {
      edge.box(g, 'granite', u, 4.05, .055, 1.49, 3.07, .22);
      edge.box(g, 'dark', u, 4.21, .168, 1.15, 2.75, .05);
      edge.box(g, 'granite', u, 3.79, .13, 1.69, .16, .30);
      if ([1, 2, 5, 6].some(i => windows[i][0] === edge && windows[i][1] === u))
        edge.box(g, 'granite', u, 4.21, .19, .07, 2.75, .06);
    }
    for (const [edge, u] of stripSites)
      edge.box(g, 'granite', u, church.entry + .35, .05, .55, 9.94 - (church.entry + .35), .26);
    for (const s of [-1, 1]) for (const dy of [.45, 3.95, 7.10])
      gallery.box(g, 'granite', s * (gallery.width / 2 - .32), y + dy, .05, .52, .75, .26);
    for (const level of [3.73, 6.88]) for (let i = 0; i < 4; i++)
      gallery.box(g, 'granite', -3.9 + i * 2.6, y + level - .22, .03, .28, .22, .26);
    gallery.box(g, 'granite', 0, y - .14, .02, gallery.width * .78, .16, .30);
  } else if (tier === 1) {
    front.box(g, 'granite', 0, church.entry - .34, .34, 4.2, .16, .68);
    front.box(g, 'granite', 0, church.entry - .18, .20, 3.4, .18, .55);
    for (const s of [-1, 1]) {
      front.box(g, 'granite', s * 1.12, 1.76, .12, .44, .26, .40);
      front.box(g, 'granite', s * front.width * .44, 13.02, .10, .92, .42, .45);
    }
    for (let i = 0; i < 4; i++) front.box(g, 'granite', -2.7 + i * 1.8, 9.62, .10, .26, .28, .30);
    for (const index of [1, 2, 5, 6]) {
      const [edge, u] = windows[index];
      edge.box(g, 'granite', u, 4.05, .055, 1.49, 3.07, .22);
      edge.box(g, 'dark', u, 4.21, .168, 1.15, 2.75, .05);
    }
    gallery.box(g, 'granite', 0, y - .14, .02, gallery.width * .78, .16, .30);
  } else {
    for (let i = 0; i < 4; i++) front.box(g, 'granite', -2.7 + i * 1.8, 9.62, .10, .26, .28, .30);
    for (const index of [0, 1, 2, 3, 4, 6, 8]) {
      const [edge, u] = windows[index];
      edge.box(g, 'granite', u, 4.05, .055, 1.49, 3.07, .22);
      edge.box(g, 'dark', u, 4.21, .168, 1.15, 2.75, .05);
    }
    for (const [edge, u] of [stripSites[0], stripSites[2], stripSites[3], stripSites[4], stripSites[5], stripSites[7]])
      edge.box(g, 'granite', u, church.entry + .35, .05, .55, 9.94 - (church.entry + .35), .26);
    for (const s of [-1, 1])
      gallery.box(g, 'granite', s * (gallery.width / 2 - .32), y + .45, .02, .50, 9.35, .24);
    for (const level of [3.73, 6.88])
      gallery.box(g, 'granite', 0, y + level - .22, .03, .28, .22, .26);
  }
}

export function vilaRealTownHall(g, { parts: { hall } }, { heightM }, tier) {
  const front = facade(hall.front), ring = hall.rings[0], y = hall.entry;
  const floor = y + 1.32, eave = heightM - 3.12;
  surfacePart(g, 'courtyard town hall', () => prism(g, 'white', hall.rings, hall.foot, eave));
  // Two ranges have separate tiled ridges. Their eave plane preserves the
  // mapped courtyard, including the independent structure inside its hole.
  const [left, right] = range(ring, 0), [back, face] = range(ring, 1);
  for (const section of [[left + .12, right - .12, 5.30, face - .10],
    [-8.28, right - .10, back + .10, -1.2], [12.10, right - .10, -1.35, 5.36],
    [left + .12, 1.55, -1.35, 5.36]]) {
    const [a, b, c, d] = section;
    pitched(g, 'tile', 'white', (a + b) / 2, eave, (c + d) / 2, b - a, d - c,
      d - c > 8 ? 2.45 : 1.48, b - a >= d - c);
  }
  const central = 9.7;
  front.box(g, 'white', 0, hall.foot, .19, central, eave - hall.foot, .54);
  front.box(g, 'granite', 0, eave - .30, .15, front.width + .10, .36, .54);
  front.box(g, 'granite', 0, floor + 3.82, .09, front.width, .21, .29);
  for (const u of [-front.width / 2 + .3, -central / 2, central / 2, front.width / 2 - .3]) {
    front.box(g, 'granite', u, hall.foot, .18, .52, eave - hall.foot, .53);
  }
  for (const u of [-22.4, -18.5, -14.6, -10.7, -6.8, 6.8, 10.7, 14.6, 18.5, 22.4]) {
    headedOpening(g, front, { u, y: floor + .28, n: .035, span: 1.27, spring: 1.67, rise: .34, tier });
    window(g, front, u, floor + 4.63, 1.34, 2.24, tier, tier < 2);
    // Ember r7: granite sills and lintels for the wing windows and
    // thresholds at the ground-floor openings. The middle tier
    // keeps only the upper sills inside the W264 tier budget.
    front.box(g, 'granite', u, floor + 4.42, .1, 1.78, .2, .34);
    if (!tier) {
      front.box(g, 'granite', u, floor + 6.9, .08, 1.78, .2, .3);
      front.box(g, 'granite', u, floor + .04, .09, 1.85, .22, .36);
      // Ember s0 r71: granite keystones over the wing ground arches.
      front.box(g, 'granite', u, floor + 2.02, .09, .36, .5, .32);
    }
  }
  // Ember r7: pilaster strips between the wing bays, a dentil
  // course under the eaves cornice and a plinth course along the
  // front, all inside the existing frontage envelope.
  if (!tier) for (const u of [-20.45, -16.55, -12.65, -8.75, 8.75, 12.65, 16.55, 20.45])
    front.box(g, 'granite', u, floor, .1, .42, eave - floor, .34);
  // Ember s0 r71: base and capital blocks at the feet and heads of
  // the wing pilaster strips (near tier).
  if (!tier) for (const u of [-20.45, -16.55, -12.65, -8.75, 8.75, 12.65, 16.55, 20.45]) {
    front.box(g, 'granite', u, floor, .11, .62, .42, .38);
    front.box(g, 'granite', u, eave - 1.02, .11, .58, .36, .36);
  }
  if (!tier) for (let u = -front.width / 2 + 1; u < front.width / 2 - .9; u += 1.35)
    front.box(g, 'granite', u, eave - .64, .09, .4, .26, .3);
  if (!tier) front.box(g, 'granite', 0, floor - .95, .07, front.width, .5, .3);
  const centreFront = facade(hall.front.map(([x, z]) => [x, z + .44]));
  for (const u of [-2.7, 0, 2.7]) {
    headedOpening(g, front, { u, y: floor, n: .49, span: u ? 1.30 : 1.98, spring: 2.46, rise: .68, tier });
    // The projecting centre range carries its openings on a different
    // plane from the wings. Seat the frames and balcony on that plane.
    window(g, centreFront, u, floor + 4.55, 1.42, 2.36, tier, true);
    // Ember r7: granite sill under each centre window.
    if (tier < 2) front.box(g, 'granite', u, floor + 4.34, .56, 1.98, .2, .36);
    front.box(g, 'granite', u, floor + 7.07, .52, 1.94, .24, .31);
    // Ember s0 r71: granite keystones over the three centre arches.
    if (tier < 2) front.box(g, 'granite', u, floor + 2.88, .53, .4, .5, .34);
    if (tier === 2) {
      front.box(g, 'granite', u, floor + 2.88, .53, .38, .46, .32);
      front.box(g, 'granite', u, floor + 4.32, .55, 1.98, .2, .34);
    }
    for (const side of [-1, 1]) {
      front.box(g, 'granite', u + side * .53, floor + 4.03, .61, .26, .30, .48);
    }
  }
  // Ember s0 r71: a granite frieze block under the central pediment
  // (middle tier) and pilaster strips plus centre keystones keep the
  // facade rhythm in the far tier.
  if (tier <= 1) front.box(g, 'granite', 0, eave - .78, .47, central * .62, .2, .34);
  if (tier === 2) for (const u of [-20.45, -16.55, -12.65, -8.75, 8.75, 12.65, 16.55, 20.45])
    front.box(g, 'granite', u, floor, .09, .4, eave - floor - .35, .28);
  for (const u of [-4.6, -1.43, 1.43, 4.6]) {
    front.box(g, 'granite', u, floor + 3.51, .49, .43, .22, .42);
    front.box(g, 'granite', u, floor + 3.73, .49, .29, eave - floor - 4.3, .32);
    front.box(g, 'granite', u, eave - .60, .51, .53, .30, .38);
  }
  front.box(g, 'granite', 0, eave - .28, .45, central + .55, .28, .38);
  if (tier < 2) {
    for (const edge of edges(ring).filter(edge => edge.width > 12 && Math.abs(edge.at(-1, 0)[2] - edge.at(1, 0)[2]) > 1)) {
      const bays = Math.round(edge.width / 4.5);
      for (let i = 0; i < bays; i++) {
        const u = edge.width * ((i + .5) / bays - .5);
        window(g, edge, u, floor + .36, 1.24, 1.74, tier);
        window(g, edge, u, floor + 4.64, 1.30, 2.06, tier);
        // Ember r7: granite sills under the side windows, inside
        // the existing window-frame envelope.
        if (!tier) {
          edge.box(g, 'granite', u, floor + .18, .09, 1.66, .18, .32);
          edge.box(g, 'granite', u, floor + 4.46, .09, 1.72, .18, .32);
        }
      }
    }
  }
  gable(g, front, 0, eave, .47, central + 1.02, 2.24, 'granite', 'white');
  const [x, , z] = front.at(0, eave, .26);
  g.lathe('granite', x, heightM - .88, z, [[.39, 0], [.20, .15], [.33, .39], [.25, .62], [.08, .83], [0, .88]], 10);
  front.box(g, 'granite', 0, y - .42, 1.22, 7.30, floor - y + .42, 2.50);
  const steps = tier === 2 ? 3 : 8;
  for (let i = 0; i < steps; i++) {
    const tread = (i + .5) / steps, stepHeight = 1.32 * (i + 1) / steps;
    for (const side of [-1, 1]) {
      front.box(g, 'granite', side * (5.75 - 2.74 * tread), y - .40, 2.03 + .3 * tread,
        2.74 / steps + .025, stepHeight + .40, 2.12);
    }
  }
  if (tier < 2) rail(g, front, 0, floor, 2.39, 6.45, .90, tier ? 9 : 19);
}

function roofedNave(g, church, [left, right], [back, front], [aisle, eave, rise], transept) {
  const ring = church.rings[0];
  foundedPrism(g, 'granite', church.rings, church.foot, aisle);
  ringRoof(g, ring, 0, (left + right) / 2, aisle, 1.35);
  // The upper wall meets the lower roof behind its gable face.
  const upperFront = front - .06;
  const upper = rectangle((left + right) / 2, (back + upperFront) / 2, right - left, upperFront - back);
  prism(g, 'granite', [upper], aisle + .24, eave);
  ringRoof(g, upper, 0, (left + right) / 2, eave, rise);
  if (transept) {
    const { left, right, back, front, height } = transept;
    const branch = rectangle((left + right) / 2, (back + front) / 2, right - left, front - back);
    prism(g, 'granite', [branch], aisle + .18, height);
    ringRoof(g, branch, 1, (back + front) / 2, height, 2.35);
  }
}

export function vilaRealCathedral(g, { parts: { church, tower } }, { heightM }, tier) {
  const front = facade(church.front);
  const [x, , z] = front.at(1.02, 0);
  const entry = church.entry + .17;
  surfacePart(g, 'Sao Domingos nave and transept', () => roofedNave(g, church,
    [-3.82, 5.23], [-21.30, z], [8.52, 13.05, 3.35],
    { left: -12.59, right: 13.10, back: -11.73, front: -1.26, height: 11.02 }));
  headedOpening(g, front, { u: 1.02, y: entry, span: 2.62, spring: 2.67, rise: 1.52, pointed: true, tier });
  if (tier < 2) headedOpening(g, front, { u: 1.02, y: entry - .04, n: .15, span: 2.20,
    spring: 2.49, rise: 1.44, pointed: true, pane: 'red', tier });
  headedOpening(g, front, { u: 1.02, y: entry + .06, n: .031, span: 3.36, spring: 2.92,
    rise: 1.79, pointed: true, frame: 'granite', tier });
  // Keep the deeper inner doorway visible through the wider surround.
  rose(g, 'granite', 'glass', x, 8.44, z + .14, 1.05);
  front.box(g, 'granite', 1.02, 7.08, .11, 2.55, .25, .44);
  front.box(g, 'granite', 1.02, 12.81, .10, 8.91, .24, .43);
  for (const side of [-1, 1]) {
    front.box(g, 'granite', 1.02 + side * 4.55, church.foot, .32, .90, 12.1 - church.foot, 1.15);
    front.box(g, 'granite', 1.02 + side * 4.55, 11.84, .32, 1.04, .26, 1.17);
    if (tier < 2) figure(g, 'granite', x + side * 2.63, 4.36, z + .35, 1.32, side);
  }
  cross(g, 'granite', x, 17.59, z + .03, 1.36);
  surfacePart(g, '1742 bell tower', () => {
    const { edge, stage } = belfry(g, tower.rings[0], { foot: tower.foot, top: heightM, crenellated: false, tier });
    const [x, , z] = edge.at(0, 0, .065);
    // A vertical open belfry sits above the square masonry shaft.
    edge.box(g, 'dark', 0, stage - 2.82, .075, 1.06, 1.14, .12);
    edge.box(g, 'white', 0, stage - 2.75, .152, .91, .98, .045);
    if (tier < 2) {
      g.beam('iron', edge.at(0, stage - 2.24, .20), edge.at(.28, stage - 2.05, .20), .045);
      g.beam('iron', edge.at(0, stage - 2.24, .20), edge.at(-.15, stage - 2.54, .20), .035);
    }
  });
}

function saladoCanopy(g, part, tier) {
  const ring = part.rings[0], [x, z] = part.at, y = part.grade;
  surfacePart(g, 'Salado four open Gothic arches', () => {
    prism(g, 'granite', part.rings, part.foot, y + .34);
    for (const [i, edge] of edges(ring).entries()) {
      arcade(g, edge, { spans: [edge.width * .77], foot: y + .34, spring: y + 2.29,
        rise: 2.03, top: y + 4.46, depth: .55, pointed: true, tier });
      gable(g, edge, 0, y + 4.46, .06, edge.width, 1.73);
      const cap = edge.at(0, y + 6.19);
      const a = [...ring[i]], b = [...ring[(i + 1) % ring.length]];
      triangle(g, 'granite', [a[0], y + 4.46, a[1]], cap, [x, y + 6.25, z]);
      triangle(g, 'granite', cap, [b[0], y + 4.46, b[1]], [x, y + 6.25, z]);
      if (tier < 2) rail(g, edge, 0, y + .39, .03, edge.width * .85, .89, tier ? 5 : 10);
      if (tier === 0) g.beam('granite', [a[0], y + 2.29, a[1]], [x, y + 5.66, z], .19);
    }
  });
  g.cylinder('granite', x, y + .34, z, .91, .24, 8);
  g.cylinder('granite', x, y + .58, z, .51, .68, 8, .70);
  g.cylinder('granite', x, y + 1.26, z, .20, 2.39, 8, .79);
  cross(g, 'lioz', x, y + 4.72, z, 1.25);
}

export function oliveiraSquare(g, { parts: { church, salado } }, { heightM }, tier) {
  const front = facade(church.front);
  const [x, , z] = front.at(0, 0);
  surfacePart(g, 'Oliveira collegiate church', () => roofedNave(g, church,
    [-2.12, 6.06], [-23.50, z], [9.25, 14.48, 3.17],
    { left: -11.07, right: 11.39, back: -21.12, front: -8.04, height: 12.39 }));
  headedOpening(g, front, { y: church.entry, span: 2.57, spring: 2.94, rise: 1.42, pointed: true, tier });
  headedOpening(g, front, { y: 6.50, span: 3.22, spring: 3.36, rise: 1.73, pointed: true, tier, pane: 'glass' });
  for (const u of [-.57, .57]) front.box(g, 'granite', u, 6.44, .145, .12, 3.96, .12);
  front.box(g, 'granite', 0, 8.22, .14, 3.24, .13, .12);
  front.box(g, 'granite', 0, 6.26, .12, 3.85, .26, .47);
  for (const side of [-1, 1]) {
    const u = side * 1.77;
    front.box(g, 'granite', u, 6.5, .15, .23, 3.52, .31);
    front.box(g, 'granite', u, 8.02, .20, .42, .20, .37);
    front.box(g, 'granite', u, 9.91, .18, .39, .24, .38);
    g.beam('granite', front.at(side * 1.42, 9.12, .139), front.at(side * .57, 10.1, .139), .12);
    g.beam('granite', front.at(side * .57, 10.10, .139), front.at(0, 11.39, .139), .13);
  }
  cross(g, 'granite', x, 18.81, z, 1.35);
  const [, , a, b] = church.rings[0];
  const rear = Math.min(church.rings[0][1][1], church.rings[0][4][1] - 4.25);
  const tower = [[a[0], rear], a, b, [b[0], rear]];
  surfacePart(g, 'Manueline Oliveira tower', () => {
    const { edge, stage } = belfry(g, tower, { foot: church.foot, top: heightM, crenellated: true, tier });
    headedOpening(g, edge, { y: 4.1, span: 1.44, spring: 1.65, rise: .52, tier, pointed: true });
    edge.box(g, 'granite', 0, stage - 3.06, .04, edge.width, .25, .30);
    edge.box(g, 'granite', 0, stage - 2.58, .08, 1.70, 1.56, .26);
    edge.box(g, 'white', 0, stage - 2.33, .244, 1.20, 1.05, .045);
    if (tier < 2) {
      g.beam('iron', edge.at(0, stage - 1.80, .28), edge.at(.34, stage - 1.64, .28), .052);
      g.beam('iron', edge.at(0, stage - 1.80, .28), edge.at(-.25, stage - 2.1, .28), .040);
    }
  });
  saladoCanopy(g, salado, tier);
}
