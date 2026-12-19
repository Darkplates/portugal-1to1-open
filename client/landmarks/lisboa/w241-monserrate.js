import { quad } from './geometry.js';
import { frontOf } from './wave8-geometry.js';
import { edgeBetween, pitched } from './w233-geometry.js';
import { archedBay } from './w241-facades.js';

function cornice(g, part, y, depth, height) {
  const [x, z] = part.at, ring = part.points[0];
  const flare = ring.map(([a, b]) => {
    const r = Math.hypot(a - x, b - z);
    return [a + depth * (a - x) / r, b + depth * (b - z) / r];
  });
  for (const [i, a] of ring.entries()) {
    const j = (i + 1) % ring.length, b = ring[j], [r, s] = flare[i], [u, v] = flare[j];
    quad(g, 'lioz', [a[0], y, a[1]], [b[0], y, b[1]], [u, y + height * .38, v], [r, y + height * .38, s]);
    quad(g, 'lioz', [r, y + height * .38, s], [u, y + height * .38, v],
      [u, y + height, v], [r, y + height, s]);
    quad(g, 'lioz', [r, y + height, s], [u, y + height, v], [b[0], y + height, b[1]], [a[0], y + height, a[1]]);
  }
}

function crown(g, part, central, spring, peak) {
  const [x, z] = part.at;
  const rings = part.points[0];
  const profile = central
    ? [[1.025, 0], [.98, .16], [.86, .40], [.66, .64], [.40, .82], [.15, .95], [0, 1]]
    : [[1.025, 0], [.955, .22], [.80, .50], [.55, .74], [.25, .92], [0, 1]];
  for (let k = 1; k < profile.length; k++) {
    const point = ([e, n], [r, y]) => [x + (e - x) * r, spring + y * (peak - spring), z + (n - z) * r];
    for (const [i, a] of rings.entries()) {
      const b = rings[(i + 1) % rings.length];
      quad(g, 'tile', point(a, profile[k - 1]), point(b, profile[k - 1]),
        point(b, profile[k]), point(a, profile[k]));
    }
  }
}

function towerWindows(g, part, floor, eave, radialOnly = 0) {
  const ring = part.points[0], [x] = part.at;
  for (const [i, a] of ring.entries()) {
    const b = ring[(i + 1) % ring.length], edge = edgeBetween(a, b);
    if (edge.w < 1.65 || (radialOnly && (edge.x - x) * radialOnly < .25)) continue;
    const front = frontOf(g, part, edge);
    const width = Math.min(edge.w * .66, 1.52);
    archedBay(g, front, 0, eave - 2.73, width, 1.31, .75,
      { shape: 'ogee', mullion: true, detail: 1 });
    if (radialOnly) {
      archedBay(g, front, 0, floor + 1.6, width * .81, 1.36, .51, { shape: 'pointed', detail: 1 });
    }
  }
}

function galleries(g, palace, floor) {
  const ring = palace.points[0];
  for (const [a, b] of [[10, 12], [17, 18], [28, 29], [31, 32]]) {
    const edge = edgeBetween(ring[a], ring[b]), front = frontOf(g, palace, edge);
    front.box('lioz', 0, 8.44, edge.w + .09, .26, .48, .11);
    front.box('lioz', 0, floor + 4.65, edge.w, .25, .29, .10);
    const count = Math.max(3, Math.round(edge.w / 2.48)), pitch = edge.w / count;
    for (let i = 0; i < count; i++) {
      const x = (i + .5 - count / 2) * pitch;
      if (g.detail === 2) {
        archedBay(g, front, x, floor + 1.42, 1.49, 1.80, .77, { shape: 'ogee', mullion: true });
        archedBay(g, front, x, 5.19, 1.16, 1.18, .64, { shape: 'pointed', mullion: true, detail: 1 });
        front.box('sandstone', x - pitch / 2, floor + .7, .27, 4.07, .27, .12);
      } else {
        front.box('dark', x, floor + 1.42, 1.31, 2.38, .08, .08);
      }
    }
  }
}

function gardenPortico(g, part, floor) {
  const [x, z] = part.at;
  const ring = part.points[0], edge = edgeBetween(ring[2], ring[3]);
  const front = frontOf(g, part, edge);
  const spring = floor + 3.10, top = floor + 4.42;
  const count = 5, pitch = (edge.w - .56) / count;
  const common = g.commonEnvelopes === false ? null : g.commonEnvelopes ?? g;
  front.box('lioz', 0, top, edge.w, .29, .42, .04);
  front.box('sandstone', 0, floor - .25, edge.w, .30, 3.82, -1.84);
  for (let i = 0; i < count; i++) {
    const u = (i + .5 - count / 2) * pitch;
    const height = Math.min(.95, pitch * .32);
    const outline = [[u - pitch / 2, spring], [u - pitch * .33, spring + height * .55],
      [u, spring + height], [u + pitch * .33, spring + height * .55], [u + pitch / 2, spring]];
    for (let j = 1; j < outline.length; j++) {
      const p = outline[j - 1], q = outline[j];
      if (g.detail === 2) g.beam('lioz', front.point(...p, .04), front.point(...q, .04), .19, .29);
      if (common) quad(common, 'sandstone', front.point(...p, 0), front.point(...q, 0),
        front.point(q[0], top, 0), front.point(p[0], top, 0));
    }
  }
  for (let i = 0; i <= count; i++) {
    const [a, y, b] = front.point((i - count / 2) * pitch, floor, 0);
    g.cylinder('lioz', a, y, b, .16, 3.14, 8);
    if (g.detail === 2) g.box('sandstone', a, y + 2.79, b, .48, .28, .48, edge.yaw);
  }
  pitched(g, part, 'sandstone', 'tile', top + .24, top + .41, .83);
  if (g.detail === 2) g.box('lioz', x, floor - .22, z, edge.w * .94, .13, 3.96, edge.yaw);
}

export function monserrate(g, [palace], plan) {
  const [central, east, west, hall, portico] = plan.parts;
  const floor = g.geographicElevation ? plan.grades[0] + .42 : 0;
  const foot = g.geographicElevation ? plan.foot : -1;
  const common = g.commonEnvelopes === false ? null : g.commonEnvelopes ?? g;
  pitched(g, palace, 'sandstone', 'tile', foot, 8.58, 1.54);
  pitched(g, hall, 'sandstone', 'tile', 8.52, 11.63, 1.15);
  for (const [part, eave, peak, sign] of [[central, 14.19, 19.13, 0], [east, 10.74, 13.95, 1], [west, 10.88, 14.11, -1]]) {
    const main = sign === 0;
    pitched(g, part, 'sandstone', 'sandstone', main ? 11.12 : 7.68, eave, 0);
    if (common) {
      cornice(common, part, eave - .34, main ? .37 : .25, .44);
      crown(common, part, main, eave + .085, peak);
    }
    const [x, z] = part.at;
    g.cylinder('lioz', x, peak - .07, z, main ? .37 : .23, main ? .87 : .50, 8, .10);
    if (g.detail === 2) towerWindows(g, part, floor, eave, sign);
  }
  gardenPortico(g, portico, floor);
  if (g.detail) galleries(g, palace, floor);
}
