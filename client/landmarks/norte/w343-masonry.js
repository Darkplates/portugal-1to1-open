import { foundedPrism, cross, dimensions, pitched, prism, triangle } from './geometry.js';
import { archedBay, bays, block, light, storey } from './w343-recesses.js';

export function domus(g, { parts: [part] }, { heightM }, tier = 0) {
  const fine = !tier && g.detail > 0;
  storey(g, part, 'granite', -.4, 5.3, wall => {
    const { width, edge, panel } = wall;
    const count = Math.max(1, Math.round(width / 1.7));
    bays(width, count, (u, pitch, i) => {
      const span = Math.min(1.13, pitch * .66);
      archedBay(g, wall, 'granite', 'dark', u, 3.09, span, 1.16, .37, fine ? 9 : tier ? 4 : 6, .13);
      if (tier === 2) return;
      panel('granite', u, 2.92, span + .32, .16, .24);
      // Ember r11: hood lintel over each upper arch, pilaster strips
      // on the bay divisions and a dentil block at each division
      // under the top band (near tier).
      if (!tier) panel('granite', u, 4.68, span + .5, .18, .24);
      if (!tier && i > 0) panel('granite', u - pitch / 2 + .18, 2.71, .36, 2.28, .22);
      if (fine && i > 0) panel('granite', u - pitch / 2 + .18, 4.68, .42, .24, .25);
      if (fine) {
        for (const sign of [-1, 1]) {
          panel('granite', u + sign * (span + .13) / 2, 4.12, .23, .14, .23);
          panel('granite', u + sign * pitch / 4, 4.85, .19, .23, .25);
        }
        panel('granite', u, 4.56, .19, .21, .22);
      }
    });
    if (edge.w > 12) {
      for (const sign of [-1, 1]) {
        const u = sign * 2.63;
        archedBay(g, wall, 'granite', 'dark', u, .06, 1.42, 1.82, .64, fine ? 10 : 5, .2);
        if (fine) {
          panel('granite', u, .07, .065, 2.31, .12);
          for (const y of [.5, 1.59]) panel('granite', u, y, 1.38, .075, .14);
        }
        // Ember r11: granite threshold step under each ground arch.
        if (tier < 2) panel('granite', u, -.18, 2.1, .24, .26);
      }
    }
    if (tier < 2) {
      panel('granite', 0, 4.99, width, .13, .27);
      panel('granite', 0, 2.71, width, .16, .18);
    }
    // Ember r11: granite plinth course below every opening at the
    // nearer tiers, with stacked corner quoins on the wall ends
    // at the near tier.
    if (tier < 2) panel('granite', 0, -.32, width, .34, .24);
    if (!tier) for (const s of [-1, 1]) for (let j = 0; j < 2; j++)
      panel('granite', s * (width / 2 - .28), .25 + j * 1.55, j % 2 ? .34 : .5, .72, .23);
    return true;
  }, null);
  const { x, z } = dimensions(part.bounds);
  const ring = part.rings[0];
  for (const [i, [a, b]] of ring.entries()) {
    const [c, d] = ring[(i + 1) % ring.length];
    triangle(g, 'tile', [a, 5.3, b], [c, 5.3, d], [x, heightM, z]);
  }
  // Ember r11: granite chimney stack with cap on the pyramid roof,
  // offset from the apex and below the 9 m registered top.
  g.box('granite', x + 1.6, 6.7, z + 1.1, .85, 1.55, .85);
  g.box('granite', x + 1.6, 8.25, z + 1.1, 1.08, .22, 1.08);
}

export function penha(g, { parts: [part] }, { heightM: h }, tier = 0) {
  const fine = !tier && g.detail > 0;
  const { x, z, w, d } = dimensions(part.bounds);
  const roof = h * .48;
  storey(g, part, 'granite', -.3, roof, ({ edge, width, panel }) => {
    const portal = edge.dx > .98 && Math.abs(edge.x) < 1;
    if (portal) {
      // Ember r8: granite threshold step at the west portal.
      if (tier < 2) panel('granite', 0, -.18, 3.9, .3, .26);
      panel('dark', 0, .13, 3.52, 3.42, .05);
      light(panel, 'lioz', 0, 4.25, 3.49, 6.9, tier === 2 ? 0 : 3, 0);
      // Ember s0 r70: lioz capital blocks on the portal pilasters and
      // a centre post joining the door leaves.
      panel('lioz', 0, .13, .12, 3.42, .17);
      for (const side of [-1, 1])
        panel('lioz', side * 1.98, 11.24, .59, .3, .23);
      if (tier < 2) {
        panel('lioz', 0, 3.55, 4.68, .47, .24);
        panel('granite', 0, .13, .14, 3.42, .17);
        for (const side of [-1, 1]) {
          panel('lioz', side * 1.98, .13, .31, 11.42, .19);
          panel('granite', side * 2.4, .13, .32, 11.9, .26);
          if (fine) for (const y of [.47, 1.47, 2.47]) panel('granite', side * .88, y, 1.31, .085, .13);
        }
        if (fine) for (let i = 1; i < 7; i++) panel('lioz', 0, 4.25 + i, 3.48, .06, .13);
      }
    } else if (width > 4) {
      const side = width > 20;
      bays(width, side ? 5 : 1, (u, pitch) => {
        light(panel, 'lioz', u, side ? 4.1 : 2.3, pitch * .57, side ? 5.24 : 7.9, tier === 2 ? 0 : 3, 0);
        if (tier < 2) {
          panel('granite', u - pitch / 2 + .24, .24, .47, roof - .85, .26);
          panel('lioz', u, side ? 9.34 : 10.2, pitch * .73, .26, .21);
          // Ember r8: granite sills under the side lights and
          // granite lintels over their lioz heads.
          panel('granite', u, side ? 3.86 : 2.06, pitch * .73, .26, .25);
          panel('granite', u, side ? 9.62 : 10.44, pitch * .73, .24, .24);
        }
        // Ember s0 r70: lioz capital blocks on the granite pilaster
        // strips (nearer walls and the long side fronts at the far tier).
        if (tier < 2 || side) panel('lioz', u - pitch / 2 + .24, roof - 1.12, .62, .3, .24);
      });
      // Ember r8: granite plinth course on the side fronts and a
      // dentil course under the eaves at the near tier.
      if (tier < 2) panel('granite', 0, .08, width, .45, .24);
      if (!tier) bays(width, Math.max(3, Math.floor(width / 3.4)),
        u => panel('granite', u, roof - .95, .3, .3, .23));
    } else return false;
    if (fine) panel('lioz', 0, roof - .57, width, .21, .23);
    return true;
  });
  // A higher longitudinal volume rises between the lower granite shoulders.
  storey(g,block(-.44,1.31,6.4,24.82),'granite',roof,15.72,({edge,width,panel})=>{
    if (edge.dx>.9) {
      panel('lioz',0,12.76,.36,2.64,.23);
      panel('lioz',0,14.14,1.93,.35,.23);
    } else if (width>10) {
      bays(width,5,(u,pitch)=>{
        light(panel,'lioz',u,13.04,pitch*.68,1.56,tier===2?0:3,0);
        if (fine) panel('granite',u,12.85,pitch*.74,.19,.25);
        // Ember r8: granite lintels over the upper side lights
        // at the nearer tiers.
        if (tier<2) panel('granite',u,14.66,pitch*.74,.22,.24);
      });
      // Ember r8: granite plinth course on the upper volume.
      if (tier<2) panel('granite',0,roof+.12,width,.42,.22);
      // Ember s0 r70: upper corbel blocks at the near tier and a
      // lioz string band on the long sides at middle and far distance.
      if (!tier) for (const u of [-width * .25, width * .25])
        panel('granite', u, 14.88, .34, .26, .22);
      if (tier > 0) panel('lioz', 0, 14.95, width * .68, .25, .22);
    }
    panel('lioz',0,15.15,width,.28,.25);
    return true;
  });
  for (const sx of [-6.67,6.25]) {
    g.box('granite',sx,roof,14.21,5.72,1.44,4.22);
    g.box('lioz',sx,roof+1.44,14.21,5.41,.32,3.98);
  }
  const tx = x + w * .29, tz = z - d * .24;
  storey(g, block(tx, tz, w * .28, w * .28), 'granite', roof, h * .96, ({ panel, width }) => {
    bays(3.12, 3, u => {
      panel('dark', u, 19.49, .78, 4.07, .03);
      if (fine) for (let i = 1; i < 8; i++) panel('granite', u, 19.49 + i * .5, .81, .1, .17);
    });
    panel('lioz', 0, 23.61, width, .23, .24);
    // Ember r8: lioz sill course under the belfry openings.
    panel('lioz', 0, 19.22, width, .26, .24);
    if (tier < 2) {
      for (const y of [19.08, 24.44]) panel('lioz', 0, y, width, .23, .24);
      for (const side of [-1, 1]) panel('granite', side * 1.78, roof + .24, .37, 10.64, .22);
      panel('glass', 0, 14.22, .53, 3.64, .04);
    }
    return true;
  });
  cross(g, 'granite', tx, h, tz, 1.08);
}

export function market(g, { parts: [part] }, { heightM: h }, tier = 0) {
  const fine = !tier && g.detail > 0;
  foundedPrism(g, 'granite', part.rings, -.4, 1.75);
  // Longitudinal ridges run along local X. The southern gables face
  // the garden across the short edge. Keep the red ironwork on each nave.
  for (const i of [-1, 0, 1]) {
    const z = i * 12.1, eaves = h * (i ? .53 : .73), rise = h * (i ? .16 : .27);
    const nave = block(0, z, 51.1, 12.1);
    storey(g, nave, 'red', 1.75, eaves, wall => {
      const { edge, width, panel } = wall;
      const end = Math.abs(edge.dz) > .9;
      if (!end && !i) {
        // The tall nave gets light above the lower pair of pitched roofs.
        // Keep the entire clerestory above the side eaves.
        const sill = h * .53 + .46;
        panel('iron', 0, sill - .56, width, .22, .28);
        light(panel, 'red', 0, sill, width - .42, eaves - sill - .68,
          tier === 2 ? 0 : fine ? 24 : 12, 0);
        if (fine) panel('red', 0, eaves - .54, width, .22, .21);
        return true;
      }
      if (!end && edge.dx * i < 0) return false;
      const count = end ? 3 : 12;
      bays(width, count, (u, pitch, bay) => {
        const door = end && bay === 1 && !i;
        const y = door ? 1.96 : 2.56;
        const span = pitch * .81;
        const jamb = eaves - y - 1.46;
        archedBay(g, wall, 'red', 'glass', u, y, span, jamb, .76, fine ? 10 : 4, .16);
        if (tier === 2) return;
        panel('red', u, y, .12, jamb + .66, .16);
        panel('red', u, y + jamb, span, .13, .17);
        if (fine) {
          const rows = door ? 3 : 6;
          for (let row = 1; row < rows; row++) panel('iron', u, y + jamb * row / rows, span, .06, .12);
          for (const sign of [-1, 1]) {
            panel('red', u + sign * span / 4, y, .075, jamb, .14);
            panel('red', u + sign * (span / 2 + .08), y + jamb - .22, .43, .2, .24);
          }
        }
      });
      if (tier < 2) panel('red', 0, eaves - .52, width, .29, .26);
      return true;
    }, null);
    pitched(g, 'iron', 'red', 0, eaves, z, 51.1, 12.1, rise, true);
    if (tier === 2) continue;
    for (const side of [-1, 1]) {
      const x = side * 25.55;
      const peak = [x, eaves + rise - .19, z];
      for (const sign of [-1, 1]) {
        g.beam('red', peak, [x, eaves + .05, z + sign * 5.87], .19);
        if (fine) g.beam('iron', [x, eaves + .06, z], [x, eaves + rise * .49, z + sign * 2.96], .13);
      }
      g.box('iron', x, eaves, z, .16, rise - .18, .16);
      g.box('red', x, eaves, z, .25, .16, 11.91);
    }
  }
}
