import { archCurve, battlements, hipRoof, portal, series } from '../geometry.js';
import { at, footprint } from './geometry.js';
import { edgeFrame, pitched, shortTrees } from './w237-geometry.js';

function archBay(f, x, span, tier) {
  const spring = 2.45, rise = .95;
  const curve = archCurve(span, rise, true, 8);
  if (tier === undefined) {
    // The open intrados is common to all tiers. Only carving changes with distance.
    f.profile('trim', [...curve.map(([u, v]) => [u, spring + v]),
      [span / 2, 4.10], [-span / 2, 4.10]], .03, .32, 0, x);
    return;
  }
  if (tier === 0) {
    const rim = curve.map(([u, v]) => [x + u * 1.02, spring + v - .11, .26]);
    f.chain('stone', rim, .12, .13);
    f.chain('trim', [[x - span * .31, 2.54, .23], [x, 3.15, .29], [x + span * .31, 2.54, .23]], .10);
    f.box('trim', x, 3.48, .24, .20, .43, .22);
  }
}

function gallery(g, part, entry, tier) {
  const ring = part.rings[0];
  const east = Math.max(...ring.map(p => p[0])), north = Math.min(...ring.map(p => p[1]));
  for (const [i, a] of ring.entries()) {
    const b = ring[(i + 1) % ring.length], length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 2.8) continue;
    const litFace = Math.min(a[0], b[0]) > east - .15 || Math.max(a[1], b[1]) < north + .15;
    const f = edgeFrame(g, a, b, entry);
    if (!litFace) continue;
    if (tier === undefined) {
      f.box('trim', 0, -.26, -.12, length, .30, .65);
      f.box('trim', 0, 4.04, .01, length, .36, .56);
      f.box('trim', 0, 4.40, .15, length, .39, .23);
    }
    if (tier === 2) continue;
    const bays = Math.max(1, Math.round(length / 3.65)), step = length / bays;
    for (let bay = 0; bay <= bays; bay++) {
      const x = step * bay - length / 2;
      if (tier === undefined) f.cylinder('trim', x, 0, 0, .235, 2.64, 8);
      if (tier === 0) {
        f.box('trim', x, 0, 0, .59, .25, .56);
        f.box('trim', x, 2.28, 0, .54, .25, .45);
        // Ember R8: corbel brackets carry the gallery entablature
        // between pier capitals at close range.
        f.box('trim', x, 3.68, .12, .32, .4, .34);
      }
      if (tier !== undefined) {
        f.cylinder('trim', x, 4.39, .14, .20, .53, 6, 0);
      }
      if (bay === bays) continue;
      const mid = x + step / 2;
      archBay(f, mid, step, tier);
      // Short panel backs are visible through the arcade. Keep gaps at every pier.
      if (tier === undefined) {
        f.box('trim', mid, .18, -1.72, step * .78, 1.92, .21);
        f.box('panel', mid, .41, -1.59, step * .64, 1.43, .055);
      }
    }
  }
}

function palaceFaces(g, part, entry, tier) {
  if (tier === 1 || tier === 2) return;
  const ring = part.rings[0];
  for (const [i, a] of ring.entries()) {
    const b = ring[(i + 1) % ring.length];
    const width = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (width < 4) continue;
    const f = edgeFrame(g, a, b, entry);
    const bays = Math.max(1, Math.round(width / 4.15)), step = width / bays;
    if (tier === undefined) {
      f.box('trim', 0, 7.72, .038, width, .32, .19);
      f.box('trim', 0, 11.77, .05, width, .32, .25);
    }
    for (let j = 0; j < bays; j++) {
      const x = (j + .5) * step - width / 2;
      // Ember R8: granite pier strips divide the palace bays on every
      // face in the common shell.
      if (tier === undefined && j < bays)
        f.box('trim', x - step / 2 + .18, 6.65, .06, .36, 6.1, .17);
      for (const level of [4.85, 8.31]) {
        if (tier === undefined) {
          f.box('trim', x, level, .09, 1.46, 2.36, .24);
          f.box('detail', x, level + .17, .228, 1.0, 1.83, .052);
          f.box('trim', x, level - .13, .20, 1.68, .14, .46);
        } else {
          f.box('trim', x, level + .14, .28, .10, 1.88, .068);
          f.chain('trim', [[x - .56, level + 1.94, .30], [x, level + 2.51, .3],
            [x + .56, level + 1.94, .30]], .115);
          // Ember R8: deeper dressed sills under both window rows at
          // close range.
          if (tier === 0) f.box('trim', x, level - .38, .32, 1.9, .18, .38);
        }
      }
      if (tier === 0) {
        f.cylinder('trim', x, 12.22, .02, .21, .74, 6, 0);
        // Ember R8: corbels carry the upper palace band near the
        // cornice at close range.
        f.box('trim', x, 11.35, .22, .34, .42, .3);
      }
    }
  }
}

function armillary(f, x, y, z, tier) {
  const count = [22, 14, 8][tier], bands = tier === 2 ? 2 : 3;
  for (let band = 0; band < bands; band++) {
    const points = series(count + 1, 0, 2 * Math.PI / count).map(a => {
      const u = Math.cos(a) * 1.16, v = Math.sin(a) * 1.16;
      if (band === 0) return [x + u, y + v, z];
      if (band === 1) return [x, y + v, z + u];
      return [x + v * .72, y + v * .69, z + u];
    });
    f.chain('detail', points, .095, .095);
  }
  f.beam('detail', [x - .77, y - 1.34, z], [x + .77, y + 1.30, z], .106);
}

function tower(g, part, entry, tier) {
  const [x, z] = part.at;
  const f = at(g, { x, z, y: entry, yaw: 0 });
  const width = 8.50, depth = 8.05, turretX = -2.57, turretZ = -2.45;
  if (tier === undefined) {
    f.box('stone', 0, 8.0, 0, width, 16.7, depth);
    f.box('trim', 0, 23.8, 0, width + .5, .76, depth + .50);
    f.box('stone', 0, 24.5, 0, width - .9, 10.77, depth - .9);
    f.box('trim', 0, 34.93, 0, width + .35, 1.04, depth + .35);
    battlements(f, 'trim', 0, 35.95, 0, width, depth, 1.52, .70);
    f.cylinder('trim', turretX, 33.65, turretZ, 1.75, 4.15, 8, .91);
    f.cylinder('stone', turretX, 37.72, turretZ, 1.52, 7.32, 8, .815);
    f.cylinder('trim', turretX, 44.80, turretZ, 1.31, .49, 8, 1.16);
    f.cylinder('trim', turretX, 45.29, turretZ, 1.42, 2.23, 8, .16);
    return;
  }
  armillary(f, turretX, 48.87, turretZ, tier);
  for (let side = 0; side < 4; side++) {
    const a = side * Math.PI / 2, distance = side % 2 ? width / 2 : depth / 2;
    const face = at(g, { x: x + Math.sin(a) * distance, z: z + Math.cos(a) * distance, y: entry, yaw: -side * 90 });
    face.box('detail', 0, 16.2, .035, 2.06, 5.18, .10);
    face.box('detail', 0, 28.19, -.422, 1.25, 4.28, .095);
    // Ember R8: dressed sills under the great tower windows and a
    // threshold step at the tower portal.
    if (tier !== 2) face.box('trim', 0, 13.42, .18, 2.4, .2, .3);
    if (tier === 0) face.box('trim', 0, 20.42, .3, 2.7, .18, .42);
    if (tier === 2) continue;
    for (const offset of [-1, 0, 1]) {
      face.box('trim', offset * 1.08, 16.04, .16, .15, 5.63, .28);
      if (tier === 0) face.box('trim', offset * .65, 27.97, -.35, .13, 4.72, .20);
    }
    portal(face, 'trim', 'detail', 0, 20.48, .14, 2.22, .02, 1.61, true, .19);
    for (const offset of [-1, 1]) {
      face.box('trim', offset * (side % 2 ? depth : width) * .40, 10.8, .14, .42, 12.9, .42);
      face.cylinder('trim', offset * (side % 2 ? depth : width) * .38, 35.92, .035, .42, 1.62, 8, .07);
    }
  }
}

export function bucaco(g, site, tier) {
  const [main, arcade, south, towerFoot] = site.parts;
  const y = site.entry;
  if (tier === undefined) {
    pitched(g, main, 'stone', 'roof', main.foot, y + 12.2, 3.65, 0);
    footprint(g, { rings: arcade.rings, y: y + 4.12 }, 'trim', .25);
    pitched(g, south, 'stone', 'roof', south.foot, y + 8.3, 2.25, Math.PI / 2);
    footprint(g, { rings: towerFoot.rings, y: towerFoot.foot }, 'stone', y + 8.28 - towerFoot.foot, 'trim');
    const [x, z] = main.at;
    for (const v of [-10.3, 7]) for (const u of [-12.2, 12.2]) {
      g.cylinder('trim', x + u, y + 10.2, z + v, .53, 2.8, 8, .95);
      g.cylinder('trim', x + u, y + 12.98, z + v, .71, 1.65, 8, .06);
    }
    hipRoof(g, 'roof', x + 3.65, y + 15.18, z + 4.85, 4.8, 5.3, 1.62, .46);
  } else shortTrees(g, site.trees, tier, true);
  palaceFaces(g, main, y, tier);
  palaceFaces(g, south, y - 2.05, tier);
  gallery(g, arcade, y, tier);
  tower(g, towerFoot, y, tier);
}
