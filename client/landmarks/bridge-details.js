import { APRIL25_TOWER_STATION, VASCO_PYLON_STATION } from './bridges.js';
import { BRIDGE_PLACEMENTS } from './bridge-decks.js';
import { series } from './geometry.js';

// Keep the driving surface, traffic envelopes and bridge-night fallback
// independent of the close structural steelwork.
const sides = [-1, 1];

export function suspensionDetails(g, detail) {
  for (const sign of sides) {
    const tower = sign * APRIL25_TOWER_STATION;
    for (const side of sides) {
      const z = side * 14.6;
      // Stiffeners on the broad tower webs and bands under the saddles.
      for (const dx of [-4.56, 4.56]) {
        g.box('red', tower + dx, 8, side * 17.84, .62, 178.8, .51);
      }
      for (const y of [26, 62, 105, 147, 176, 185]) {
        g.box('red', tower, y, z, 10.74, 1.15, 7.16);
      }
      if (!detail) for (const y of series(23, 10, 7.65)) {
        g.box('red', tower, y, side * 17.85, 9.16, .21, .29);
      }
    }
    g.box('red', 0, 71.48, sign * 4.84, 2276, .22, .89);
    if (!detail) for (const z of [1.71, 3.14]) {
      g.box('iron', 0, 72.97, sign*z, 2276, .19, .14);
    }
  }
  // Cross girders coincide with the vertical joints in the side truss.
  for (const x of series(143, -1138.5 + 2277/144, 2277/144)) {
    g.box('red', x, 71.51, 0, .45, .87, 29.36);
    if (!detail) for (const s of sides) {
      g.beam('red', [x,72.19,s*5.1], [x,81.64,s*14.45], .29);
    }
  }
}

export function cableStayDetails(g, detail) {
  const length = BRIDGE_PLACEMENTS['ponte-vasco-da-gama'][3];
  for (const side of sides) {
    g.box('concrete', 0, 47.15, side*14.87, length, .81, 1.37);
    for (const sign of sides) {
      const x = sign * VASCO_PYLON_STATION;
      // Stay shoes at the deck edge, and collars on each tower shaft.
      for (const direction of sides) for (let i=1; i<=13; i++) {
        const u = x + direction*i*14.75;
        g.box('concrete', u, 49.83, side*15, 1.85, .92, 1.22);
        if (!detail) g.box('cable', u, 50.62, side*15, .81, .25, .89);
      }
      g.box('concrete', x, 6.35, side*16.5, 9, 2.2, 7.26);
      g.box('concrete', x, 55, side*16.9, 7.9, 1.42, 6.45);
      g.box('concrete', x, 133.6, side*12.2, 7.51, 1.12, 6.1);
      if (!detail) {
        for (const dx of [-2.7, 2.7]) {
          g.beam('concrete', [x+dx,56,side*19.52], [x+dx,134,side*14.96], .45);
        }
        for (const y of series(4, 136, 3.6)) g.box('cable', x, y, side*14.9, 2.46, 1.42, .16);
      }
    }
  }
  if (!detail) for (const x of series(55, -398.25, 14.75)) {
    g.box('concrete', x, 48.21, 0, .56, 1.24, 29.5);
  }
}

export function doubleDeckDetails(g, detail) {
  // The parabolic iron ribs use the same 52 joints as the main arch.
  const joints = series(53, -86, 172/52).map(u => [30.5+u, 5+45.7*(1-(u/86)**2)]);
  for (let i=2; i<=50; i+=2) {
    const [x,y] = joints[i];
    g.box('iron', x, y-.21, 0, .42, .42, 8.86);
    if (!detail && i<50) {
      const [next,h] = joints[i+2];
      for (const sign of sides) g.beam('iron', [x,y,sign*4.4], [next,h,-sign*4.4], .17);
    }
  }
  for (const side of sides) {
    for (const x of [-171,-96.5,-68.5,129.5,157.5,171]) {
      const z = side*4.4;
      // Granite impost and iron bearing carry the upper deck to each pier.
      g.box('granite', x, 58.79, z, 3.76, 1.28, 4.18);
      g.box('iron', x, 59.94, side*4.07, 3.35, 1.55, 1.93);
      if (!detail) for (const dx of [-1.44,1.44]) {
        g.box('granite', x+dx, 45, side*6.28, .51, 14, .43);
      }
    }
    if (!detail) for (const [span,deck,centre,width] of [[411.4,62.5,1.8,10.3],[178.8,10.5,30.5,8.8]]) {
      const n = Math.ceil(span/2.4), edge = side*(width/2-.1);
      for (let i=0; i<n; i++) {
        const x = centre-span/2+i*span/n;
        g.beam('iron', [x,deck+.11,edge], [x+span/n,deck+1.19,edge], .055);
      }
    }
  }
}

export function arrabidaDetails(g, detail) {
  const length = BRIDGE_PLACEMENTS['ponte-da-arrabida'][3];
  for (const side of sides) {
    // Lift shafts on the four end pylons. Narrow recessed-looking panels
    // behind full-height projecting concrete jambs and stepped crowns.
    for (const x of [-143,143]) {
      const z = side * 10.75;
      g.box('iron', x, 14, z, 2.14, 46, .16);
      for (const dx of [-1.35,1.35]) g.box('concrete', x+dx, 11, z, .65, 53.8, .85);
      g.box('concrete', x, 63.53, side*8, 6.2, 1.33, 6.64);
      g.box('concrete', x, 66.3, side*8, 7.32, 1.84, 7.32);
      if (!detail) {
        for (const y of series(14, 14, 3.5)) g.box('concrete', x, y, z, 2.28, .22, .45);
        for (const dx of [-.61,0,.61]) g.box('iron', x+dx, 60.76, z, .34, 2.43-Math.abs(dx), .34);
      }
    }
    g.box('iron', 0, 70.86, side*12.85, length, .12, .12);
    if (!detail) for (const x of series(125, -length/2+length/250, length/125)) {
      g.box('iron', x, 69.94, side*12.85, .072, 1.94, .09);
    }
  }
}
