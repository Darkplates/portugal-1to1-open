import { quad, triangle } from './geometry.js';
import { frontOf, planStrips } from './wave8-geometry.js';
import { edgeBetween } from './w233-geometry.js';
import { archedBay } from './w241-facades.js';

// Working roof breaks in the published OSM frame. The fronts and courts come
// from the traced shell. Interior divisions and roof heights are estimates.
const zones = [
  [-45, -19, -64, -32, 13.2, 3.8, 0], // Heraldic rooms and uphill annex
  [-43, -17, -32, -10, 8.7, 3.0, 0], // Garden and west stair ranges
  [-17, 15, -32, -10, 11.4, 3.2, 0], // North range
  [-43, -24, -10, 14, 8.3, 3.7, 0], // Western service buildings
  [-24, -11, -10, 18, 12.5, 3.6, 0], // West of the main court
  [-11, 12, -10, 16, 11.1, 3.1, 1], // Court galleries
  [12, 31, -10, 15, 13.9, 1.6, 0], // Kitchen
  [31, 51, -10, 21, 10.1, 3.2, 0], // East return
  [-37, -17.5, 18, 38, 12.25, 3.55, 1], // Swan Room west projection
  [-17.5, 14, 18, 38, 15.4, 3.05, 1], // Swan Room and central façade
  [14, 51, 15, 28, 12.5, 3.8, 1], // Manueline south range
];
const fallback = [-50, 52, -64, 40, 8.4, 2.4, 1];
const roofZone = (x, z) => zones.find(([x0, x1, z0, z1]) => x >= x0 && x < x1 && z >= z0 && z < z1) ?? fallback;
const breaks = (axis, rooms = zones) => [...new Set(rooms.flatMap(zone => {
  const lo = zone[axis * 2], hi = zone[axis * 2 + 1];
  return zone[6] === axis ? [lo, (lo + hi) / 2, hi] : [lo, hi];
}))].sort((a, b) => a - b);
const xs = breaks(0), zs = breaks(1);
zs.push((fallback[2] + fallback[3]) / 2);
zs.sort((a, b) => a - b);
const roofBoundaries = [0, 1].map(axis => [...new Set(zones.flatMap(zone => zone.slice(axis * 2, axis * 2 + 2)))]);
const rowCuts = zs.map((_, i) => {
  const mid = i ? (zs[i - 1] + zs[i]) / 2 : zs[0] - 1;
  return breaks(0, zones.filter(([, , lo, hi]) => mid > lo && mid < hi));
});
rowCuts.push([]);

function roofY([loX, hiX, loZ, hiZ, eave, rise, axis], [x, z]) {
  const [lo, hi, value] = axis ? [loZ, hiZ, z] : [loX, hiX, x];
  const t = (value - lo) / (hi - lo);
  return eave + rise * Math.max(0, Math.min(t, 1 - t) * 2);
}

const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const xyz = ([x, z], y) => [x, y, z];

function clip(points, axis, cut, sign) {
  if (!points.length) return points;
  const result = [];
  let a = points.at(-1), da = (a[axis] - cut) * sign;
  for (const b of points) {
    const db = (b[axis] - cut) * sign;
    if ((da < 0) !== (db < 0)) result.push(mix(a, b, da / (da - db)));
    if (db >= 0) result.push(b);
    a = b;
    da = db;
  }
  return result;
}

function splitSegment(a, b) {
  const values = [0, 1];
  for (const [axis, cuts] of [xs, zs].entries()) for (const cut of cuts) {
    const t = (cut - a[axis]) / (b[axis] - a[axis]);
    if (t > 1e-6 && t < 1 - 1e-6) values.push(t);
  }
  return values.sort((a, b) => a - b).map(t => mix(a, b, t));
}

function stepFaces(g, rings, axis, splits, along) {
  const at = (normal, long) => axis ? [long, normal] : [normal, long];
  for (const cut of splits) {
    const crossing = [];
    for (const ring of rings) for (const [i, a] of ring.entries()) {
      const b = ring.at(i - 1);
      if ((a[axis] < cut) === (b[axis] < cut)) continue;
      crossing.push(mix(a, b, (cut - a[axis]) / (b[axis] - a[axis]))[1 - axis]);
    }
    crossing.sort((a, b) => a - b);
    for (let section = 1; section < crossing.length; section += 2) {
      const lo = crossing[section - 1], hi = crossing[section];
      const ends = [lo, ...along.filter(value => value > lo && value < hi), hi];
      for (let i = 1; i < ends.length; i++) {
        const mid = (ends[i] + ends[i - 1]) / 2;
        const first = roofZone(...at(cut - 1e-5, mid)), second = roofZone(...at(cut + 1e-5, mid));
        if (first !== second) wallStep(g, at(cut, ends[i - 1]), at(cut, ends[i]), first, second, axis);
      }
    }
  }
}

function wallStep(g, a, b, first, second, axis) {
  const ya = roofY(first, a), yb = roofY(first, b);
  const za = roofY(second, a), zb = roofY(second, b);
  const gapA = ya - za, gapB = yb - zb;
  if (gapA * gapB < 0) {
    const t = gapA / (gapA - gapB);
    const mid = xyz(mix(a, b, t), ya + (yb - ya) * t);
    const start = [xyz(a, ya), mid, xyz(a, za)];
    const end = [mid, xyz(b, yb), xyz(b, zb)];
    triangle(g, 'white', ...(axis ? start.reverse() : start));
    triangle(g, 'white', ...(axis ? end.reverse() : end));
  } else {
    const corners = [xyz(a, ya), xyz(b, yb), xyz(b, zb), xyz(a, za)];
    quad(g, 'white', ...(axis ? corners.reverse() : corners));
  }
}

function palaceShell(g, part, foot) {
  const rings = part.points;
  for (const ring of rings) for (const [i, b] of ring.entries()) {
    const chain = splitSegment(ring.at(i - 1), b);
    for (let j = 1; j < chain.length; j++) {
      const a = chain[j - 1], end = chain[j];
      const [x, z] = mix(a, end, .5);
      const length = Math.hypot(end[0] - a[0], end[1] - a[1]);
      if (length < 1e-6) continue;
      const zone = roofZone(x + (end[1] - a[1]) * 1e-5 / length, z - (end[0] - a[0]) * 1e-5 / length);
      quad(g, 'white', xyz(a, foot), xyz(end, foot), xyz(end, roofY(zone, end)), xyz(a, roofY(zone, a)));
    }
  }
  for (const strip of planStrips(rings)) {
    const z0 = strip[0][1], z1 = strip[1][1];
    const rows = [z0, ...zs.filter(z => z > z0 && z < z1), z1];
    for (let j = 1; j < rows.length; j++) {
      const mid = (rows[j] + rows[j - 1]) / 2;
      let row = strip;
      if (j > 1) row = clip(row, 1, rows[j - 1], 1);
      if (j < rows.length - 1) row = clip(row, 1, rows[j], -1);
      const x0 = Math.min(...row.map(p => p[0])), x1 = Math.max(...row.map(p => p[0]));
      const next = zs.findIndex(z => z > mid);
      const cuts = next < 0 ? rowCuts.at(-1) : rowCuts[next];
      const cols = [x0, ...cuts.filter(x => x > x0 && x < x1), x1];
      for (let i = 1; i < cols.length; i++) {
        const zone = roofZone((cols[i] + cols[i - 1]) / 2, mid);
        let panel = row;
        if (i > 1) panel = clip(panel, 0, cols[i - 1], 1);
        if (i < cols.length - 1) panel = clip(panel, 0, cols[i], -1);
        const roof = panel.map(p => xyz(p, roofY(zone, p)));
        for (let k = 2; k < roof.length; k++) triangle(g, 'tile', roof[0], roof[k - 1], roof[k]);
      }
    }
  }
  stepFaces(g, rings, 0, roofBoundaries[0], zs);
  stepFaces(g, rings, 1, roofBoundaries[1], xs);
}

function chimney(g, part, floor, foot) {
  const [x, z] = part.at;
  const radius = Math.max(...part.points[0].map(([a, b]) => Math.hypot(a - x, b - z)));
  const start = 14.15, crown = 33 + floor, height = crown - start;
  // The mapped footprints are the perimeter of the flue plinths.
  g.cylinder('white', x, foot, z, radius * .993, start - foot + .04, 20);
  const profile = [
    [1, 0], [.975, .035], [.79, .29], [.56, .57], [.36, .82], [.217, .965],
    [.209, 1], [.156, 1], [.154, .935],
  ].map(([r, h]) => [r * radius, h * height]);
  g.lathe('white', x, start, z, profile, [12, 18, 28][g.detail]);
}

function squareElevation(g, palace, grades) {
  const ring = palace.points[0];
  const central = frontOf(g, palace, edgeBetween(ring[67], ring[68]));
  const manueline = frontOf(g, palace, edgeBetween(ring[77], ring[79]));
  const west = frontOf(g, palace, edgeBetween(ring[58], ring[61]));
  const [centralGround, eastGround] = g.geographicElevation ? grades : [0, 0];
  const arcadeFloor = centralGround + 3.15;
  const centralY = arcadeFloor + 8.15;
  const eastY = eastGround + 6.35;
  central.box('lioz', 0, arcadeFloor - .26, central.w + .15, .28, .64, .22);
  central.box('lioz', 0, centralY - .58, central.w, .18, .24, .12);
  for (const t of [-1.5, -.5, .5, 1.5]) {
    archedBay(g, central, t * 4.05, arcadeFloor, 3.15, 1.82, 1.70,
      { shape: 'pointed', surround: .23 });
  }
  for (const t of [-2, -1, 0, 1, 2]) {
    archedBay(g, central, t * 3.82, centralY, 1.63, 1.54, .38, { mullion: Boolean(g.detail) });
  }
  for (const t of [-2, -1, 0, 1, 2]) {
    archedBay(g, manueline, t * 4.26, eastY, 1.74, 1.75, .91, { shape: 'ogee', mullion: true });
    if (g.detail) archedBay(g, manueline, t * 4.26, eastY + 4.1, 1.38, 1.45, .79,
      { shape: 'ogee', mullion: g.detail === 2 });
  }
  for (const t of [-1, 1]) {
    west.box('lioz', t * west.w * .41, 1, .40, 10.6, .22, .10);
    archedBay(g, west, t * west.w * .21, 5.2, 1.49, 1.63, .49, { mullion: Boolean(g.detail) });
  }
  if (g.detail < 2) return;
  for (const t of [-1, 1]) {
    manueline.box('lioz', t * manueline.w * .47, eastGround, .46, 14.10, .26, .12);
    central.box('lioz', t * central.w * .49, arcadeFloor - .30, .30, 11.9, .23, .11);
  }
  // Broad steps and a raised landing face the mapped Terreiro.
  for (let i = 0; i < 10; i++) {
    central.box('lioz', 0, arcadeFloor - (i + 1) * .267, 9.6, .28, .41, .47 + i * .38);
  }
  central.box('lioz', 0, arcadeFloor - .22, 10, .23, 1.05, .32);
  for (const index of [9, 25, 32, 46, 54, 80]) {
    const edge = frontOf(g, palace, edgeBetween(ring[index], ring[index + 1]));
    archedBay(g, edge, 0, 5.5, 1.08, 1.32, .35);
  }
}

export function sintra(g, [palace, ...chimneys], plan) {
  const foot = g.geographicElevation ? plan.foot : -1;
  if (g.commonEnvelopes !== false) palaceShell(g.commonEnvelopes ?? g, palace, foot);
  const kitchenFloor = g.geographicElevation ? plan.grades[2] + .35 : 0;
  for (const part of chimneys) chimney(g, part, kitchenFloor, foot);
  if (g.detail) squareElevation(g, palace, plan.grades);
}
