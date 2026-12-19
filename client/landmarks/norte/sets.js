import { cellars } from './w343-gates.js';
import { project } from '../../../shared/geo.js';
import { figure } from '../geometry.js';
import { dimensions, finial, prism, quad, series, triangle } from './geometry.js';
import { PLACEMENTS } from './placements.js';

export function aliados(g, { parts }) {
  const [plaza, statue, pool] = parts;
  const [px, py, pz] = statue.at;
  const poolBounds = dimensions(pool.bounds);
  prism(g, 'glass', pool.rings, pool.at[1] + .02, pool.at[1] + .06);
  const outline = pool.rings[0].map(([x, z]) => [x, pool.at[1] + .15, z]);
  g.chain('granite', [...outline, outline[0]], .26);
  youthFountain(g, px, py, pz);
  const b = dimensions(plaza.bounds);
  const count = g.detail >= 2 ? 11 : 6;
  for (const z of series(count, b.front + 11, (Math.abs(b.front) + 99) / (count - 1))) {
    const t = (z - b.front) / (122 - b.front);
    const grade = pool.at[1] + (py - pool.at[1]) * t;
    for (const side of [-1, 1]) {
      const x = poolBounds.x + side * (9.5 - t * 1.02);
      g.cylinder('iron', x, grade - .4, z, .075, 4.12, 8);
      g.box('iron', x - side * .42, grade + 3.57, z, 1.1, .14, .21);
    }
  }
}

function youthFountain(g, x, y, z) {
  g.cylinder('granite', x, y - .20, z, 3.05, .38, 18);
  for (let i = 0; i < 18; i++) {
    const point = (j, r, h) => [x + r * Math.cos(j * Math.PI / 9), y + h, z + r * Math.sin(j * Math.PI / 9)];
    quad(g, 'granite', point(i, 2.99, .17), point(i, 2.70, .29),
      point(i + 1, 2.70, .29), point(i + 1, 2.99, .17));
    triangle(g, 'glass', [x, y + .181, z], point(i + 1, 2.83, .181), point(i, 2.83, .181));
  }
  g.box('granite', x, y + .14, z, 1.72, .87, 1.72);
  g.box('granite', x, y + 1.01, z, 1.90, .23, 1.90);
  for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
    const rim = [[-.17, .08], [-.10, .22], [.10, .22], [.17, .08], [.11, -.13], [0, -.19], [-.11, -.13]];
    const point = ([u,v]) => [x + dx * .852 + dz * u, y + .72 + v, z + dz * .852 - dx * u];
    const nose = [x + dx * .98, y + .76, z + dz * .98];
    for (let j = 0; j < rim.length; j++) {
      triangle(g, 'bronze', point(rim[j]), nose, point(rim[(j + 1) % rim.length]));
    }
  }
  // The limestone figure sits on the square plinth. Shape its pose as
  // connected rings with shoulders and forearms resting on the coping.
  function carving(sections) {
    const rings = sections.map(([cx, cy, cz, rx, rz]) => Array.from({ length: 8 }, (_, j) => {
      const a = j * Math.PI / 4;
      return [x + cx + rx * Math.cos(a), y + cy, z + cz + rz * Math.sin(a)];
    }));
    for (let i = 1; i < rings.length; i++) for (let j = 0; j < 8; j++) {
      const k = (j + 1) % 8;
      if (sections[i][3]) quad(g, 'lioz', rings[i - 1][j], rings[i][j], rings[i][k], rings[i - 1][k]);
      else triangle(g, 'lioz', rings[i - 1][j], rings[i][j], rings[i - 1][k]);
    }
  }
  carving([[0, 1.22, .08, .38, .44], [0, 1.47, -.05, .33, .28],
    [0, 1.76, -.13, .20, .17], [0, 2.15, -.17, .32, .22], [0, 2.38, -.10, .10, .10],
    [0, 2.45, -.04, .16, .15], [0, 2.64, .02, .15, .16], [0, 2.77, .00, 0, 0]]);
  for (const side of [-1, 1]) {
    carving([[side * .66, 1.21, .22, .10, .13], [side * .53, 1.57, .03, .11, .13],
      [side * .28, 2.12, -.16, .13, .14]]);
    carving([[side * .16, .60, .92, .08, .12], [side * .20, .83, 1.02, .091, .105],
      [side * .23, 1.24, .69, .125, .27], [side * .16, 1.45, .29, .17, .37]]);
  }
}

function rabelo(g, x, y0, z, length, heading) {
  const width = length * .204, half = length / 2;
  const c = Math.cos(heading), s = Math.sin(heading);
  const point = (u, y, v) => [x + u * c + v * s, y + y0, z + v * c - u * s];
  const sections = [[-half, .1, .36, 1.22], [-half * .66, width * .41, .05, .93],
    [0, width * .54, -.28, .81], [half * .71, width * .40, .1, .98], [half, .08, .55, 1.42]];
  for (let i = 0; i < sections.length - 1; i++) {
    const [xa, wa, ya, ha] = sections[i], [xb, wb, yb, hb] = sections[i + 1];
    for (const side of [-1, 1]) {
      const face = [point(xa, ya, wa * .48 * side), point(xb, yb, wb * .48 * side),
        point(xb, hb, wb * side), point(xa, ha, wa * side)];
      const oriented = side > 0 ? face : face.reverse();
      quad(g, 'dark', ...oriented);
      g.beam('tile', point(xa, ha, wa * side), point(xb, hb, wb * side), .13);
    }
    quad(g, 'tile', point(xa, .72, wa), point(xb, .72, wb), point(xb, .72, -wb), point(xa, .72, -wa));
  }
  g.beam('dark', point(-length * .17, .7, 0), point(-length * .17, length * .32, 0), .13);
  g.beam('dark', point(-length * .38, length * .31, 0), point(length * .05, length * .31, 0), .085);
  g.beam('dark', point(half * .74, 1.05, 0), point(half * 1.35, .29, 0), .14, .21);
  for (const u of [0, length * .13, length * .26]) {
    for (const v of [-width * .22, width * .22]) {
      const [bx, by, bz] = point(u, .71, v);
      g.cylinder('tile', bx, by, bz, .31, .75, 12, .87);
    }
  }
}

export function gaia(g, { parts, groundM }, record, tier=0) {
  cellars(g,parts.filter(part=>part.type==='b'),tier);
  const mooring = parts.find(part => part.type === 'p');
  // The mapped Rabelo POI lies by the quay. Beside it are three representative boats.
  const [x, , z] = mooring.at;
  const waterline = -groundM + .3;
  for (let i = 0; i < 3; i++) rabelo(g, x + i * 18.5, waterline, z + 4.5 + i * .8, 14.5 - i * .6, -.19);
}

export { granaries } from './w343-terraces.js';

export const REMEDIOS_ID = 'escadario-dos-remedios';
const remedios = PLACEMENTS[REMEDIOS_ID];
const [remediosE, remediosN] = project(0, remedios.lon, remedios.lat);
const remediosYaw = -remedios.rotationDeg * Math.PI / 180;
const remediosCos = Math.cos(remediosYaw), remediosSin = Math.sin(remediosYaw);

// Survey controls in the landmark frame. Heights are metres ASL on the
// published v10 terrain facets, rounded to centimetres. The additional
// grade points follow changes in slope between the mapped terrace edges.
// Rows are [z, terrain height, half-width, landing depth, ornament].
const remediosProfile = [
  [267.30, 497.96, 2.4, 0], [243.81, 502.32, 7.8, 3.2],
  [219.80, 509.94, 8.7, 3, 'gate'], [198, 515.21, 2.2, 0],
  [176, 517.53, 2.5, 0], [164, 519.92, 7.3, 0],
  [150.29, 523.36, 8.6, 3, 'panel'], [126, 528.37, 8.7, 0],
  [111, 531.89, 2.6, 0], [95, 537.13, 2.6, 0],
  [77.27, 543.06, 7.8, 2.8, 'panel'], [57, 548.69, 2.6, 0],
  [37.77, 554.43, 7.8, 2.8, 'panel'], [19, 558.81, 2.6, 0],
  [-1.24, 564.69, 7.8, 2.8, 'panel'], [-12, 568.51, 2.6, 0],
  [-26, 571.05, 2.6, 0], [-40.24, 572.72, 7.8, 2.8, 'panel'],
  [-62, 576.84, 2.3, 0], [-79.25, 580.58, 7.8, 2.8, 'panel'],
  [-100, 586.56, 2.6, 0], [-118.25, 593.16, 7.8, 2.8, 'panel'],
  [-135, 597.26, 2.6, 0], [-157.26, 599.49, 7.8, 2.8, 'panel'],
  [-173, 601.04, 8.9, 0], [-186.25, 602.64, 10.1, 13, 'kings'],
  [-201, 604.17, 8.5, 0], [-215.77, 606.87, 8.1, 3.2, 'gate'],
  [-231.35, 610.48, 5, 0],
];

export const remediosAxis = z => -2.265 - .00387 * z;
export const remediosStations = remediosProfile.map(([z, ground, half, depth, ornament]) =>
  ({ z, ground, half, depth, ornament, x: remediosAxis(z), h: ground + .14 }));

export function remediosLocal(e, n) {
  const x = e - remediosE, y = n - remediosN;
  return [x * remediosCos + y * remediosSin, x * remediosSin - y * remediosCos];
}

export function remediosWorld(x, z) {
  return [remediosE + x * remediosCos + z * remediosSin, remediosN + x * remediosSin - z * remediosCos];
}

// Each pair of controls yields one flight and, where specified, a level
// terrace. Interpolating on the flight edges keeps the geometry and cut aligned.
export const remediosSections = remediosStations.flatMap((station, i) => {
  const { z, h, half, depth } = station, next = remediosStations[i + 1];
  const sections = depth ? [{ from: z + depth / 2, to: z - depth / 2, low: h, high: h, halfA: half, halfB: half }] : [];
  if (next) sections.push({ from: z - depth / 2, to: next.z + next.depth / 2,
    low: h, high: next.h, halfA: half, halfB: next.half });
  return sections;
});

function remediosGradeAt(z) {
  return remediosSections.find(section => z <= section.from && z >= section.to);
}

// Choose detail by distance to the ascent. A player on the lower or
// upper flights is more than 200 m away from the landmark's anchor.
export function remediosViewDistance(groundZ) {
  const first = remediosStations[0].z, last = remediosStations.at(-1).z;
  return (dx, dy, dz) => {
    const x = dx * remediosCos - dz * remediosSin;
    const z = dx * remediosSin + dz * remediosCos;
    const station = Math.max(last, Math.min(first, z));
    const { from, to, low, high } = remediosGradeAt(station);
    const floor = low + (high - low) * (from - station) / (from - to);
    return Math.hypot(x - remediosAxis(station), dy + groundZ - floor, z - station);
  };
}

export function remediosClearsTree(zone, e, n, crownRadius = 0) {
  if (zone !== 0 || Math.abs(e - remediosE) > 250 || Math.abs(n - remediosN) > 195) return false;
  const [x, z] = remediosLocal(e, n);
  const margin = 1.2 + crownRadius;
  return remediosSections.some(({ from, to, halfA, halfB }) => {
    if (z > from + margin || z < to - margin) return false;
    const t = Math.max(0, Math.min(1, (from - z) / (from - to)));
    return Math.abs(x - remediosAxis(z)) <= halfA + (halfB - halfA) * t + margin;
  });
}

const [footE, footN] = remediosWorld(0, remediosStations[0].z);
const [summitE, summitN] = remediosWorld(0, remediosStations.at(-1).z);
export function remediosIntersectsTile({ zone, originX, originY, size }) {
  return zone === 0 && originX <= footE + 26 && originX + size >= summitE - 26 &&
    originY <= footN + 26 && originY + size >= summitN - 26;
}

export function remediosTerrainHeight(e, n, height) {
  const [x, z] = remediosLocal(e, n);
  if (Math.abs(x + 2.3) > 20) return height;
  const section = remediosGradeAt(z);
  if (!section) return height;
  const { from, to, low, high, halfA, halfB } = section;
  const t = (from - z) / (from - to);
  const distance = Math.abs(x - remediosAxis(z)) - (halfA + (halfB - halfA) * t);
  // Keep the 4 m terrain facets under the tread, including at the edges.
  // Blend the shoulders and the joins with unmodified street and church ground.
  const shoulder = Math.max(0, Math.min(1, (8 - distance) / 4));
  const end = Math.max(0, Math.min(1, (267.3 - z) / 6, (z + 231.35) / 6));
  const floor = low + (high - low) * t;
  return height - Math.max(0, height - floor + .34) * shoulder * end;
}

export function remediosStepCounts(detail, tier = 0) {
  const total = Math.min([171, 343, 686, 686][detail], [686, 343, 171][tier]);
  const rise = remediosStations.at(-1).h - remediosStations[0].h;
  const base = remediosStations[0].h;
  return remediosSections.map(({ low, high }) =>
    Math.round(total * (high - base) / rise) - Math.round(total * (low - base) / rise));
}

function stairCourse(g, section, count, datum) {
  const { from, to, low, high, halfA, halfB } = section;
  const edge = (t, y, side) => {
    const z = from + (to - from) * t;
    return [remediosAxis(z) + side * (halfA + (halfB - halfA) * t), y - datum, z];
  };
  const granite = (...corners) => quad(g, 'granite', ...corners);
  const pieces = Math.max(1, count);
  for (let i = 0; i < pieces; i++) {
    const a = i / pieces, b = (i + 1) / pieces;
    const previous = low + (high - low) * a, y = low + (high - low) * b;
    const floor = previous - 3.2;
    const left = edge(a, count ? y : previous, -1), right = edge(a, count ? y : previous, 1);
    const endLeft = edge(b, y, -1), endRight = edge(b, y, 1);
    granite(left, right, endRight, endLeft);
    if (count) granite(edge(a, previous, -1), edge(a, previous, 1), right, left);
    granite(edge(a, floor, -1), left, endLeft, edge(b, y - 3.2, -1));
    granite(right, edge(a, floor, 1), edge(b, y - 3.2, 1), endRight);
  }
  for (const side of [-1, 1]) {
    g.beam('granite', edge(0, low + .14, side), edge(1, high + .14, side), .34, .18);
    g.beam('granite', edge(0, low + .91, side), edge(1, high + .91, side), .29, .20);
    const posts = Math.ceil((from - to) / [2.72, 1.7, 1.16, 1.06][g.detail]);
    for (let i = 0; i < posts; i++) {
      const t = (i + .5) / posts;
      const [x, y, z] = edge(t, low + (high - low) * t, side);
      const width = i % 3 === 0 ? .19 : .15;
      g.box('granite', x, y + .14, z, width, .74, width);
    }
  }
}

function remediosLanding(g, { x, z, h, half, ornament }, datum, tier) {
  const y = h - datum;
  const detailed = tier === 0 && g.detail >= 2;
  if (ornament === 'kings') {
    const poolX = -2, poolZ = -186.25;
    g.cylinder('granite', poolX, y, poolZ, 2.9, .68, 12);
    g.cylinder('azulejo', poolX, y + .68, poolZ, 2.52, .03, 12);
    g.box('granite', poolX, y + .71, poolZ, 1.8, 1.15, 1.8);
    g.box('granite', poolX, y + 1.72, poolZ, 2.11, .30, 2.11);
    // The lower shaft rests on four atlantes above the fountain basin.
    for (const [dx,dz] of [[.65,0], [0,.65], [-.65,0], [0,-.65]]) {
      g.box('granite', poolX + dx * 1.44, y + .72, poolZ + dz * 1.44, .54, .23, .54);
      g.beam('granite', [poolX + dx * 1.55, y + .91, poolZ + dz * 1.55],
        [poolX + dx * 1.30, y + 1.81, poolZ + dz * 1.30], .33, .35);
      g.box('granite', poolX + dx * 1.26, y + 1.51, poolZ + dz * 1.26, .28, .29, .28);
    }
    g.cylinder('granite', poolX, y + 1.86, poolZ, .76, 19.34, 4, .26, Math.PI / 4);
    g.cylinder('granite', poolX, y + 21.20, poolZ, .22, .80, 4, 0, Math.PI / 4);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 9; i++) {
        const px = x + side * (half - 1.0), pz = z + (i - 4) * 1.37;
        g.box('granite', px, y, pz, .64, .83, .64);
        if (detailed) figure(g, 'white', px, y + .83, pz, 1.52, side);
        else g.cylinder('white', px, y + .83, pz, .23, 1.52, 4, .54);
      }
    }
    return;
  }
  for (const side of [-1, 1]) {
    const px = x + side * (half - .30);
    g.box('granite', px, y, z, .64, .97, .68);
    const pinnacle = ornament === 'gate' ? 3.3 : 1.85;
    g.cylinder('granite', px, y + .97, z, .23, pinnacle - .97, 4, .10, Math.PI / 4);
  }
  if (ornament === 'panel') {
    // The central panel faces downhill. Landings open either side of it,
    // giving the converging and diverging flights their visible outline.
    const width = 4.65;
    g.box('white', x, y, z, width, 2.25, .48);
    g.box('granite', x, y + 2.15, z, width + .25, .22, .63);
    const face = z + .244;
    quad(g, 'azulejo', [x - 1.91, y + .28, face], [x + 1.91, y + .28, face],
      [x + 1.91, y + 1.96, face], [x - 1.91, y + 1.96, face], [[0, 0], [1, 0], [1, 1], [0, 1]]);
  }
}

export function remediosStairs(g, { groundM }, record, tier = 0) {
  const steps = remediosStepCounts(g.detail, tier);
  remediosSections.forEach((section, i) => stairCourse(g, section, steps[i], groundM));
  for (const station of remediosStations) {
    if (station.ornament) remediosLanding(g, station, groundM, tier);
  }
}
