import { dimensions, mouldedArch, series } from './geometry.js';
import { facades } from './wave4-architecture.js';
import { marketEntrances } from './porto.js';

// All additions use the survey frame. Level 1 keeps the main orders and
// openings, level 2 uses the original envelope alone.
function station(g, { parts: [, , , hall, ...ends] }, fine) {
  const { x, w, front, left } = dimensions(hall.bounds);
  const step = w / 5;
  for (const y of [5.06, 10.1, 15.46]) {
    g.box('granite', x, y, front + .41, w + .45, .32, .78);
    if (fine) g.box('granite', x, y + .33, front + .5, w + .6, .11, .96);
  }
  for (const px of series(6, left, step)) {
    g.box('granite', px, .1, front + .46, .74, 15.33, .54);
    for (const y of [.12, 4.65, 14.94]) g.box('granite', px, y, front + .5, 1.14, .39, .76);
  }
  for (const px of series(5, left + step / 2, step)) {
    mouldedArch(g, { x: px, y: .08, z: front + .48, span: step - 1.28, spring: 3.42,
      rise: 1.55, infill: null, rim: .29, segments: fine ? 12 : 6 });
    g.box('iron', px, 3.47, front + .31, step - 1.2, .17, .24);
    if (fine) {
      for (let i = 1; i < 8; i++) {
        const a = i * Math.PI / 8;
        g.beam('iron', [px, 3.55, front + .31],
          [px + Math.cos(a)*(step / 2 - .65), 3.55 + 1.47 * Math.sin(a), front + .31], .077);
      }
      for (const offset of [-2.5, 0, 2.5]) {
        g.box('iron', px + offset, 12.9, front + .06, 1.37, 1.86, .16);
        g.box('granite', px + offset, 14.76, front + .15, 1.76, .18, .35);
      }
    }
  }
  for (const end of ends) {
    const {x, w, front: z} = dimensions(end.bounds);
    for (const y of [5, 10, 16.9]) g.box('granite', x, y, z + .13, w + .4, .38, .68);
    // Paired clock surrounds stand proud of the steep pavilion roofs.
    g.box('granite', x, 17.24, z - .51, 4.35, 2.1, 1.67);
    const circle = series(fine ? 25 : 13, 0, Math.PI/(fine ? 12 : 6));
    const at = (a, r, d) => [x + r * Math.sin(a), 19.25 + r * Math.cos(a), z + d];
    g.chain('granite', circle.map(a=>at(a, 1.94, .18)), .49);
    g.chain('iron', circle.map(a=>at(a, 1.56, .39)), .16);
    g.ball('granite', x, 19.25, z + .15, 1.85, 1.85, .29);
    for (const a of [-1, 1]) g.beam('iron', at(a, 0, .53), at(a, a < 0 ? .85 : 1.28, .53), .11);
    if (fine) for (const a of series(12, 0, Math.PI / 6)) g.beam('iron', at(a, 1.22, .47), at(a, 1.44, .47), .09);
  }
}

function bolhao(g, { parts:[main] }, fine) {
  const {x, w, front} = dimensions(main.bounds);
  const entries = marketEntrances(main);
  for (const edge of facades(main)) {
    if (edge.w < 3) continue;
    for (const y of [5.42, 11.98]) edge.box(g, 'granite', 0, y, .19, edge.w + .08, .39, .61);
    const count = Math.max(1, Math.round(edge.w / 4.7)), step = edge.w / count;
    for (let i = 0; i < count; i++) {
      const u = (i + .5)*step - edge.w / 2;
      const [px, pz] = edge.at(u, .09);
      const portal = Math.abs(u) < 3.2 && entries.some(entry => entry.x === edge.x && entry.z === edge.z);
      if (!portal && (pz < 68 || Math.abs(px - x)>9)) {
        edge.box(g, 'iron', u, .26, .06, step * .73, 4.35, .2);
        // Ember r6: granite sill under every ground-floor bay.
        edge.box(g, 'granite', u, .02, .18, step * .8, .22, .32);
        if (fine) {
          edge.box(g, 'granite', u, 4.6, .19, step * .84, .26, .42);
          edge.box(g, 'glass', u, 3.45, .17, step * .68, .95, .08);
          edge.box(g, 'granite', u, .21, .19, .14, 4.41, .2);
        }
      }
      if (portal) {
        // Ember r6: iron gate, granite threshold and sign fascia
        // closing each market entrance bay.
        edge.box(g, 'iron', u, .26, .1, step * .62, 4.35, .18);
        edge.box(g, 'granite', u, .02, .22, step * .72, .24, .4);
        edge.box(g, 'granite', u, 5.05, .24, step * .9, .5, .34);
        // Ember s0 r52: dressed granite jambs flanking each gate.
        for (const s of [-1, 1]) edge.box(g, 'granite', u + s * step * .36, .3, .18, .3, 4.6, .36);
      }
      edge.box(g, 'glass', u, 6.52, .07, step * .58, 3.78, .21);
      edge.box(g, 'granite', u, 6.23, .16, step * .71, .28, .46);
      // Ember s0 r52: granite lintel over the upper lights of the
      // long market fronts.
      if (edge.w > 55) edge.box(g, 'granite', u, 10.36, .16, step * .71, .24, .46);
      if (fine) {
        edge.box(g, 'iron', u, 6.5, .21, .095, 3.85, .13);
        edge.box(g, 'iron', u, 9.3, .21, step * .6, .11, .13);
        edge.box(g, 'granite', u - step / 2 + .18, .15, .13, .36, 11.8, .4);
        // Ember s0 r52: capital block on each bay pilaster.
        edge.box(g, 'granite', u - step / 2 + .18, 11.55, .15, .62, .3, .48);
      }
    }
  }
  for (const side of [-1, 1]) {
    g.beam('granite', [x + side * 9, 12.58, front + .33], [x, 17.76, front + .33], .36);
    g.box('granite', x + side * 8.9, .12, front + .22, .78, 12.36, .98);
    // Reclining figures flank the central cartouche.
    g.ball('granite', x + side * 3, 13.43, front + .56, 1.72, .51, .51);
    g.beam('granite', [x + side * 3, 13.45, front + .55], [x + side * 1.95, 14.56, front + .55], .83);
    g.ball('granite', x + side * 1.94, 15.05, front + .54, .43);
    // Ember r6: granite finial balls crowning the frontispiece piers.
    if (fine) g.ball('granite', x + side * 8.9, 12.85, front + .35, .34, .4, .34);
  }
  g.box('granite', x, 12.38, front + .29, w * .36, .36, .91);
  g.ball('granite', x, 14.68, front + .52, 1.22, 1.51, .46);
  g.chain('iron', [[x - .71, 15.27, front + .96], [x + .71, 15.27, front + .96],
    [x + .59, 14.29, front + .96], [x, 13.86, front + .96], [x - .59, 14.29, front + .96], [x - .71, 15.27, front + .96]], .1);
}

function bomSucesso(g, {parts:[part]}, fine) {
  const {x, z, w, d} = dimensions(part.bounds);
  // Transverse ribs follow the same sampled barrel as the longitudinal purlins.
  const n = g.detail >= 2 ? 24 : 12;
  const spans = fine ? 8 : 4;
  for (const t of series(spans + 1, -.34, .68 / spans)) {
    g.chain('concrete', series(n + 1, 0, Math.PI / n).map(a=>
      [x + w * .36 * Math.cos(a), 11.68 + 4.32 * Math.sin(a), z + t * d]), .21);
  }
  for (const f of facades(part)) {
    if (f.w < 3) continue;
    const bays = Math.max(1, Math.round(f.w / 4));
    f.box(g, 'white', 0, 5.08, .25, f.w + .15, .29, .88);
    f.box(g, 'white', 0, 11.28, .31, f.w + .19, .38, 1.03);
    for (let i = 0; i < bays; i++) {
      const u = (i + .5)*f.w / bays - f.w / 2;
      f.box(g, 'glass', u, .18, .08, f.w / bays - .39, 4.83, .21);
      f.box(g, 'concrete', u - f.w / bays / 2 + .18, .1, .22, .35, 11.25, .61);
      // Ember s0 r52: white capital blocks on the concrete piers
      // of the long fronts, every third bay.
      if (f.w > 18 && i % 4 === 0)
        f.box(g, 'white', u - f.w / bays / 2 + .18, 10.8, .3, .58, .4, .5);
      // Ember r6: white sill under every glazed bay on the long
      // street fronts, with a concrete lintel under the belt course.
      if (f.w > 18) f.box(g, 'white', u, .02, .26, f.w / bays + .15, .22, .34);
      if (f.w > 18 && fine) f.box(g, 'concrete', u, 4.78, .22, f.w / bays + .1, .26, .3);
      if (fine) {
        f.box(g, 'white', u, 3.71, .22, f.w / bays - .39, .12, .14);
        f.box(g, 'white', u, .15, .22, .1, 4.9, .13);
      }
    }
    // Ember s0 r52: white dentil row under the top belt of the
    // long fronts (near tier).
    if (fine && f.w > 18)
      for (let u = -f.w / 2 + 1.5; u < f.w / 2 - 1.2; u += 3.4)
        f.box(g, 'white', u, 10.82, .3, .52, .3, .34);
    if (f.w > 18) {
      // Ember r6: glazed entrance with posts, threshold and a
      // projecting concrete canopy fascia at the centre of the
      // long market fronts.
      for (const sign of [-1,1]) f.box(g, 'white', sign*1.42, .18, .24, .22, 3.4, .3);
      f.box(g, 'white', 0, .18, .28, .14, 3.4, .12);
      f.box(g, 'white', 0, -.02, .3, 3.4, .22, .42);
      f.box(g, 'concrete', 0, 3.72, .3, 4.4, .5, .4);
      // Ember s0 r52: glazed door leaves and a proud canopy lip.
      for (const sign of [-1, 1]) f.box(g, 'glass', sign * .95, .25, .3, 1.65, 3.35, .14);
      if (fine) f.box(g, 'concrete', 0, 4.05, .45, 4.4, .25, .3);
    }
  }
}

function dragao(g, placement, fine) {
  const slices = [36, 48, 64, 80][g.detail];
  const at = (i, rx, rz, y) => {
    const a = i * 2 * Math.PI / slices;
    return [rx * Math.sin(a), y, rz * Math.cos(a)];
  };
  for (let i = 0; i < slices; i++) {
    const lift = 17.5 * Math.abs(Math.sin(i * 2 * Math.PI / slices))**1.35;
    const top = at(i, 118, 119, 24.4 + lift);
    g.beam('white', top, at(i + 1, 118, 119, 24.4 + 17.5 * Math.abs(Math.sin((i + 1)*2 * Math.PI / slices))**1.35), .52);
    for (const y of [9.5, 15.5, 21.5]) {
      g.beam('concrete', at(i, 107, 111, y), at(i + 1, 107, 111, y), .76);
      if (fine) g.beam('blue', at(i, 107, 111, y + 1), at(i + 1, 107, 111, y + 1), .29);
    }
    g.beam('concrete', at(i, 107, 111, 3), at(i, 107, 111, 21.5), .82);
    if (i%2) continue;
    g.beam('white', at(i, 107, 111, 21.5), top, .62);
    const node = (j, drop) => at(i, 118 - 8 * j, 119 - 39 * j / 8, 24.4 + lift + 2.1 * j / 8 - drop);
    const depth = j => 3.8 * Math.sin(j * Math.PI / 8);
    g.chain('white', series(9, 0, 1).map(j=>node(j, depth(j))), .35);
    if (fine) for (let j = 0; j < 8; j++) {
      g.beam('white', node(j, j % 2 ? depth(j) : 0), node(j + 1, j % 2 ? 0 : depth(j + 1)), .2);
    }
  }
}

export const frontages = {
  'sao-bento': [station, 155, 460],
  'mercado-do-bolhao': [bolhao, 155, 470],
  'mercado-do-bom-sucesso': [bomSucesso, 165, 420],
  'estadio-do-dragao': [dragao, 320, 720],
};
