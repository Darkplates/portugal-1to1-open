import { quad, triangle } from './geometry.js';
import { archedBay, bays, block, foundedStorey, storey } from './w343-recesses.js';
import { balcony, crown, finial, hip, sash, turned } from './w343-orders.js';

export function mateus(g, { parts: [house] }, { heightM }, tier = 0) {
  const fine = !tier && g.detail > 0;
  storey(g, house, 'white', -.7, 10.7, wall => {
    const { edge, width, panel } = wall;
    const central = edge.dx > .98 && Math.abs(edge.x) < 1;
    const garden = edge.z > 30;
    const count = central ? 3 : garden ? 2 : Math.max(1, Math.round(width / 4.65));
    bays(width, count, (u, pitch, i) => {
      const centre = central && i === 1;
      const span = Math.min(1.59, pitch * .48);
      if (central) {
        archedBay(g, wall, 'granite', 'dark', u, .15, pitch * .73, 2.92, 1.24, fine ? 10 : 5, .24);
      } else sash(wall, u, 1.25, span, 2.2, tier, fine);
      sash(wall, u, 5.37, centre ? 2 : span, 3.08, tier, fine);
      // Ember r10: granite sill ledges under the ground sashes,
      // hood lintels over them, a threshold at the central arch
      // and pilaster strips on the bay divisions.
      if (!tier && !central) {
        panel('granite', u, .82, span + .8, .2, .26);
        panel('granite', u, 3.52, span + .6, .2, .24);
      }
      if (!tier && centre) panel('granite', u, -.5, pitch * .85, .24, .26);
      if (!tier && i > 0) panel('granite', u - pitch / 2 + .16, .3, .36, 10.0, .2);
      // Ember s0-r72: dressed granite portal surround at the central
      // arch, with capital and base blocks on the bay pilasters.
      if (!tier && centre) {
        for (const sign of [-1, 1]) {
          const pu = u + sign * (pitch * .365 + .42);
          panel('granite', pu, .15, .4, 3.95, .24);
          panel('granite', pu, .02, .58, .3, .26);
          panel('granite', pu, 3.86, .56, .3, .25);
        }
        panel('granite', u, 4.28, .56, .46, .26);
      }
      if (!tier && i > 0) {
        panel('granite', u - pitch / 2 + .16, 9.72, .52, .3, .24);
        if (i % 3 === 0) panel('granite', u - pitch / 2 + .16, .32, .5, .28, .24);
      }
      // Ember s0-r72: middle tier keeps the ground sash sills on every
      // wall, the upper sash hoods on the garden fronts and alternate
      // bays, and spaced garden pilasters.
      if (tier === 1) {
        if (!central && (garden || i % 2 === 0)) {
          panel('granite', u, .82, span + .8, .2, .26);
          panel('granite', u, 8.48, span + .7, .18, .25);
        } else if (central && centre) panel('granite', u, -.5, pitch * .85, .24, .26);
        if (garden && i > 0)
          panel('granite', u - pitch / 2 + .16, .3, .36, 10.0, .2);
      }
      // Ember s0-r72: far tier carries spaced granite sills under the
      // upper sashes on every third bay.
      if (tier === 2 && !central && i % 3 === 0)
        panel('granite', u, 5.05, span + .52, .18, .25);
      if (tier < 2 && (garden || central || fine)) {
        crown(g, wall, u, 8.67, span + .94, centre ? 1.15 : .62, fine);
        if (garden || central) balcony(wall, u, 5.37, span + .69, fine);
      }
    });
    if (tier < 2) {
      for (const sign of [-1, 1]) panel('granite', sign * (width / 2 - .18), .05, .36, 10.27, .23);
      for (const y of [.04, 4.61, 10.11]) panel('granite', 0, y, width, .29, .21);
      // Ember r10: dentil row under the first-floor string band.
      bays(width, tier ? Math.max(3, Math.floor(width / 2.2)) : Math.max(3, Math.floor(width / 1.35)),
        v => panel('granite', v, 4.22, .24, .3, .23));
    }
    // Ember r10: granite plinth course at the foot of every wall.
    panel('granite', 0, -.55, width, .42, .24);
    return true;
  }, 'tile');
  // Ranges stop short of the back court and the open forecourt.
  for (const sign of [-1, 1]) {
    const x = sign * 11.18;
    hip(g, x, 3.2, 9.54, 58.2, 10.7, 4.55, .82);
    for (const dx of [-4.25, 4.25]) {
      finial(g, x + dx, 10.7, 32.07, 3.78, fine);
      if (tier < 2) finial(g, x + dx, 10.7, -25.47, 3.36, fine);
    }
  }
  hip(g, 0, -21.1, 12.8, 9.9, 10.7, 4.2);
  hip(g, 0, 2.63, 12.8, 10.57, 10.7, 4.04);
  // Ember r10: granite chimney stacks with caps on the long wing
  // roof slopes, below the wing ridge heights.
  for (const [x, z] of [[-8.98, -16], [8.98, -16], [-8.98, 18], [8.98, 18]]) {
    g.box('granite', x, 12.4, z, .92, 1.7, .92);
    g.box('granite', x, 14.1, z, 1.18, .22, 1.18);
  }
  // A double-sided stepped pediment stands on the recessed entrance range.
  const profile = [[-5.3,10.7],[-4.3,11.38],[-3.4,11.68],[-2.8,13.8],
    [-1.6,14.2],[0,16.6],[1.6,14.2],[2.8,13.8],[3.4,11.68],[4.3,11.38],[5.3,10.7]];
  for (let i = 1; i < profile.length; i++) {
    const [x,y] = profile[i-1], [u,v] = profile[i];
    const a = [x,y,7.86], b = [u,v,7.86], c = [u,v,6.88], d = [x,y,6.88];
    quad(g, 'granite', a,b,c,d);
    for (const z of [7.86,6.88]) {
      const p = [x,10.7,z], q = [u,10.7,z], l = [x,y,z], r = [u,v,z];
      if (y > 10.7) triangle(g, 'white', p, z > 7 ? r : l, z > 7 ? l : r);
      if (v > 10.7) triangle(g, 'white', p, z > 7 ? q : r, z > 7 ? r : q);
    }
  }
  finial(g, 0, 16.23, 7.34, heightM - 16.23, fine);
  for (const x of [-4.73,-2.62,2.62,4.73]) finial(g, x, 10.7, 7.39, Math.abs(x) > 4 ? 3.95 : 5.08, fine);
}

export function duques(g, { parts: [palace] }, { heightM }, tier = 0) {
  const fine = !tier && g.detail > 0;
  foundedStorey(g, palace, 'granite', -.45, 13.5, wall => {
    const { edge, width, panel } = wall;
    const front = edge.z > 30;
    const court = Math.abs(edge.x) < 13 && Math.abs(edge.z) < 14;
    const count = front ? 11 : Math.max(1, Math.round(width / (court ? 4.2 : 5.38)));
    bays(width, count, (u, pitch, i) => {
      const portal = front && i === 5;
      if (portal || court) {
        const w = portal ? 4 : pitch * .68;
        archedBay(g, wall, 'granite', 'dark', u, .09, w, 3.36, portal ? 2.55 : 1.51, fine ? 10 : 6, .23, portal);
        if (portal && tier < 2) for (const y of [.83,2.03,3.23]) panel('granite', u, y, 3.93, .12, .14);
      } else panel('dark', u, 2.45, .43, 1.81, .06);
      sash(wall, u, 7.22, Math.min(1.97, pitch * .51), 2.83, tier, fine);
      if (tier < 2 && (front || court)) {
        panel('granite', u, 7.22, .17, 2.83, .21);
        if (i % 3 === 1 || portal) {
          panel('granite', u, 7.01, 2.69, .56, .27);
          for (const sign of [-1,1]) panel('granite', u + sign * .9, 6.46, .28, .56, .22);
        }
      }
    });
    if (tier < 2) panel('granite', 0, 12.78, width, .46, .24);
    return true;
  }, 'tile');
  hip(g, -18.2, 0, 12.88, 60.8, 13.5, 6.1);
  hip(g, 14.75, 0, 13.94, 60.8, 13.5, 6.1);
  for (const sign of [-1,1]) {
    hip(g, -2, sign * 21.64, 19.48, 17.35, 13.5, 5);
    for (const x of [-24,24.5]) {
      const z = sign * 24.7;
      storey(g, block(x, z, 10.5, 10.9), 'granite', 13.5, 17.8, ({panel}) => {
        if (tier === 2) return false;
        for (const u of [-2,2]) panel('dark', u, 14.48, .72, 1.82, .05);
        return true;
      });
      hip(g, x, z, 10.5, 10.9, 17.8, 7.2, .08);
    }
  }
  // All 39 stacks penetrate the ridge or a corner pavilion down to its deck.
  for (let i = 0; i < 39; i++) {
    const j = i % 20, x = (i < 20 ? -18.2 : 14.75) + (j % 2 ? 1.22 : -1.22);
    const z = -26.1 + j * 52.2 / (i < 20 ? 19 : 18);
    const h = heightM - ((i * 13) % 17) / 12 - 13.5;
    const profile = fine ? [[0,.56],[h-1.1,.51],[h-.98,.64],[h-.82,.64],[h-.75,.51],
      [h-.42,.51],[h-.35,.69],[h,.69],[h,.37]] : [[0,.56],[h-.45,.51],[h,.69],[h,.37]];
    turned(g, 'red', x, 13.5, z, profile, [12,8,6][tier]);
    turned(g, 'dark', x, 13.5, z, [[h,.37],[h-.5,.37],[h-.5,0]], [12,8,6][tier]);
  }
}
