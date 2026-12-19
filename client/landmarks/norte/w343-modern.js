import { prism } from './geometry.js';
import { frontOf } from './wave4-architecture.js';
import { bays, block, light, storey } from './w343-recesses.js';

export function museum(g, { parts: [main, wing, walk] }, { heightM }, tier = 0) {
  const fine = !tier && g.detail > 0;
  const gallery = (part, base, top, annex) => {
    storey(g, part, 'white', base, top, ({ edge, panel, width }) => {
      if (width < 5 || (width < 12 && edge.dx < .7)) return false;
      const front = edge.dx > .95 && width > 40;
      const count = front ? 3 : Math.ceil(width / 22);
      bays(width, count, (u, pitch, i) => {
        const lobby = front && i === 0;
        const w = pitch * (lobby ? .78 : .62);
        const sill = base + (lobby ? .84 : annex ? 2.8 : 1.64);
        const height = lobby ? 5.2 : annex ? 2.75 : 3.64;
        light(panel, 'concrete', u, sill, w, height, tier === 2 ? 0 : fine ? Math.ceil(w / 2.8) : 2, lobby ? .65 : 0);
        // Ember s1 r74: dressed concrete sills under the gallery lights and
        // a deep concrete canopy over the entrance lobby.
        if (tier < 2) panel('concrete', u, sill - .42, w + .62, .16, .24);
        if (tier < 2 && lobby) panel('concrete', u, sill + height + .66, w + 1.05, .22, .24);
        if (tier === 2) return;
        panel('white', u, sill - .22, w + .42, .22, .26);
        panel('white', u, sill + height, w + .42, lobby ? .62 : .28, .27);
        if (lobby) for (const sign of [-1, 1]) {
          panel('concrete', u + sign * 2.28, sill, .32, height, .23);
          if (fine) panel('concrete', u + sign * .18, sill + 1, .055, .85, .21);
        }
      });
      if (!annex && width > 18) {
        panel('glass', 0, top - 2.6, width * .74, .83, .06);
        // Ember s1 r74: concrete head and sill bands framing the clerestory strip.
        if (tier < 2) {
          panel('concrete', 0, top - 1.69, width * .78, .14, .23);
          panel('concrete', 0, top - 2.68, width * .78, .12, .23);
        }
      }
      // Ember s1 r74: white plinth string and concrete roof coping on the
      // long gallery walls, with concrete fins between their bays.
      if (tier < 2 && width >= 12) {
        panel('white', 0, base + .74, width, .16, .23);
        panel('concrete', 0, top - .18, width, .18, .24);
      }
      if (!tier && width >= 16) bays(width, count, (u, pitch, i) => {
        if (i > 0) panel('concrete', u - pitch / 2, base + .92, .3, top - base - 1.85, .23);
      });
      if (tier === 2 && width >= 25) {
        panel('white', 0, top - .62, width, .39, .24);
        panel('concrete', 0, top - .18, width, .18, .24);
      }
      if (fine) {
        panel('concrete', 0, base + .23, width, .48, .13);
        panel('white', 0, top - .62, width, .39, .24);
      }
      return true;
    });
  };
  // Raised daylight monitors sit on the gallery roof. The top of the
  // white curb, not the lower service deck, is the registered skyline.
  const deck = heightM - 1.31;
  gallery(main, -.55, deck, false);
  for (const [x,z,w,d] of [[-49,0,10,26],[-16,-3,11,30],[3,-3,12,31],
    [18,-4,9,29],[37,14,17,8],[55,12,11,7]]) {
    g.box('concrete',x,deck,z,w,.54,d);
    g.box('glass',x,deck+.54,z,w-.55,.56,d-.55);
    for (const sign of [-1,1]) {
      g.box('white',x+sign*(w/2-.18),deck+.54,z,.36,.77,d);
      g.box('white',x,deck+.54,z+sign*(d/2-.18),w-.72,.77,.36);
    }
    if (tier<2) bays(d-.8,fine?Math.ceil(d/3):2,u=>{
      g.box('white',x,deck+1.1,z+u,w-.72,.16,.17);
    });
    // Ember s1 r74: white mullions dividing the roof-monitor glazing band.
    if (!tier && d > 10) {
      const count=Math.max(1,Math.round(d/10));
      for (let i=1;i<=count;i++) for (const sign of [-1,1])
        g.box('white',x+sign*(w/2-.32),deck+.54,z+(i/(count+1)-.5)*(d-.8),.12,.56,.28);
    }
  }
  const y = wing.at[1];
  gallery(wing, y - .3, y + 8.9, true);
  prism(g, 'turf', wing.rings, y + 8.9, y + 9.1);
  const floor = walk.at[1], f = frontOf(walk);
  prism(g, 'white', walk.rings, floor + 4.2, floor + 4.62);
  bays(f.w - 1, 12, (u, pitch, i) => {
    f.box(g, 'concrete', u, floor - .15, -.68, .39, 4.38, .44);
    if (fine) f.box(g, 'white', u, floor + 3.95, -.98, .46, .28, 1.63);
    // Ember s1 r74: white parapet panels between alternate covered-walk
    // columns with a continuous concrete coping rail.
    if (tier < 2 && i % 2 === 0)
      f.box(g, 'white', u, floor - .15, -.52, pitch - .54, .84, .16);
  });
  if (tier < 2) {
    f.box(g, 'concrete', 0, floor + .68, -.52, f.w - 1, .14, .24);
    f.box(g, 'concrete', 0, floor + 4.0, -.62, f.w - 1, .2, .34);
  }
}

export function villa(g, { parts: [house] }, { heightM }, tier = 0) {
  const fine = !tier && g.detail > 0;
  const floor = (part, base, top, storeyIndex) => {
    storey(g, part, 'penaRed', base, top, ({ edge, panel, width }) => {
      if (width < 1.36) return false;
      const garden = edge.dx > .8;
      const doors = garden && !storeyIndex && edge.z > 8;
      const sill = doors ? .24 : base + (storeyIndex === 2 ? .72 : 1.14);
      const h = top - sill - (doors ? 1.04 : .85);
      const count = Math.max(1, Math.round(width / (garden ? 3.25 : 4.55)));
      bays(width, count, (u, pitch, i) => {
        const w = pitch * (doors ? .86 : .64);
        light(panel, 'white', u, sill, w, h, tier === 2 ? 0 : fine ? 3 : 1);
        if (fine && doors) {
          panel('white', u, sill, .08, h, .2);
          panel('granite', u, sill + .99, .27, .065, .24);
        }
        // Ember r7: granite sills under the lights, white lintels
        // over them on the garden fronts and granite pilasters on
        // alternate bay divisions.
        if (tier < 2 || garden) panel('granite', u, sill - .24, w + .34, .18, .26);
        if (!tier && garden) {
          panel('white', u, sill + h + .05, w + .3, .18, .25);
          if (!storeyIndex) panel('granite', u - pitch / 2 + .62, sill, .3, h, .2);
        }
        // Ember s0-r72: dressed granite door jambs and white apron
        // panels under the upper garden sashes (near tier, aprons on
        // the three bays out of four that carry the upper windows).
        if (!tier && garden) {
          if (doors) for (const sign of [-1, 1])
            panel('granite', u + sign * (w / 2 + .17), sill, .26, h, .26);
          if (storeyIndex && i > 0 && i % 4 !== 3) panel('white', u, sill - .58, w + .16, .26, .27);
        }
      });
      // Ember r7: dentils under the eave band and a granite string
      // course above the ground-floor plinth.
      if (!tier && garden) bays(width, Math.max(2, Math.round(width / 8)), u => panel('white', u, top - .92, .32, .3, .24));
      if (tier < 2 && !storeyIndex) panel('granite', 0, base + .55, width, .2, .23);
      panel('white', 0, top - .57, width, .29, .26);
      panel(storeyIndex ? 'white' : 'granite', 0, base + .19, width, .32, .21);
      if (fine) panel('white', 0, top - .78, width, .075, .19);
      return true;
    });
  };
  floor(house, -.45, 6.25, 0);
  // Stepped returns follow the garden projection and avoid the eastern recess.
  const upper = { rings: [[[-15, -7], [-15, 4.4], [-5.26, 4.4], [-5.26, 11],
    [1.22, 11], [1.22, 9.45], [12, 9.45], [12, -7]]] };
  floor(upper, 6.25, 10.9, 1);
  floor(block(-1.8, -.65, 13.8, 9.9), 10.9, heightM, 2);
}

export function transparente(g, { parts: [part] }, { heightM }, tier = 0) {
  const fine = !tier && g.detail > 0;
  const levels = [1.5, 5.65, 9.8, 13.95, heightM-.44];
  prism(g, 'concrete', part.rings, -.22, 1.5);
  // The glass envelope sits back from the edges of the concrete plates.
  // Continuous open galleries keep the vertical supports legible at range.
  for (const y of levels) prism(g,'concrete',part.rings,y,y+.44);
  for (const z of [-7.08,7.08]) {
    bays(102,12,(x,pitch,i)=>{
      g.box('concrete',x,1.5,z,.56,heightM-1.94,.67);
      for (const y of levels.slice(0,-1)) {
        g.box('iron',x,y+1.52,z,pitch,.13,.14);
        if (fine) g.box('iron',x+pitch/2,y+.44,z,.08,1.08,.08);
        if (tier<2 && i%4===1) g.box('concrete',x,y+.44,z,pitch-.62,1.05,.31);
        // Ember s0-r51: iron corbel brackets under each plate on
        // the sea-side pillar row (near tier).
        if (fine && z>0) g.box('iron',x,y+.44,z,.84,.3,.92);
        // Ember s0-r58: matching iron corbel brackets under the
        // plates on the landward pillar row (near tier every
        // fourth bay, middle tier every third bay).
        if (fine && z<0 && i%4===0) g.box('iron',x,y+.44,z,.84,.3,.92);
        if (tier===1 && z<0 && i%3===1) g.box('iron',x,y+.44,z,.84,.3,.92);
      }
    });
  }
  storey(g, block(0,0,104,11.38), 'glass', 1.5, heightM-.44, ({ edge, width, panel }) => {
    if (width < 2) return false;
    const sea = edge.dx > .9;
    const count = Math.max(1, Math.round(width / 3.2));
    for (let i = 0; i < 4; i++) {
      const y = levels[i], h = levels[i + 1] - y;
      panel('concrete', 0, y + .18, width, .34, .27);
      // Ember s0-r51: iron shadow strip under each upper plate
      // (the ground plate sits at the recess sill).
      if (i) panel('iron', 0, y + .02, width, .14, .2);
      panel('iron', 0, y + .55, width, .12, .19);
      if (tier === 2) continue;
      if (sea) panel('iron', 0, y + 1.61, width, .11, .26);
      if (fine) panel('iron', 0, y + h - .72, width, .105, .13);
    }
    if (tier < 2) bays(width, count, (u, pitch, i) => {
      panel('iron', u, 1.74, .12, heightM - 2.4, .17);
      // Ember s0-r51: concrete fins on the bay divisions of the
      // sea front and entrance piers at its ends.
      if (sea && edge.z > 0 && i > 0) panel('concrete', u - pitch / 2, 1.74, .2, heightM - 2.4, .24);
      if (tier < 2 && sea && edge.z > 0 && (i === 0 || i === count - 1))
        panel('concrete', (i ? 1 : -1) * (width / 2 - 1.1), 1.74, .4, 4.15, .25);
      if (fine && sea) {
        panel('iron', u + pitch * .32, 1.74, .063, 1.38, .23);
        if (i % 3 === 1) panel('concrete', u, 4.86, pitch * .94, .25, .26);
      }
    });
    // Ember s0-r58: sparse concrete fins on the landward long
    // front at the far tier, keeping its bay rhythm at distance.
    if (tier === 2 && Math.abs(edge.dx) > .9 && edge.z < 0) bays(width, count,
      (u, pitch, i) => { if (i % 2 === 0) panel('concrete', u - pitch / 2, 1.74, .2, heightM - 2.4, .24); });
    if (fine && width > 12) {
      for (const side of [-1, 1]) panel('concrete', side * (width / 2 - .23), 1.74, .43, heightM - 2.4, .25);
    }
    return true;
  }, 'concrete');
}
