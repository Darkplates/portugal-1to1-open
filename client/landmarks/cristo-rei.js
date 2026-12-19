import { facade } from './icon-geometry.js';
import { surfaceBatch, surfaceMesh } from './landmark-surfaces.js';
import { cristoReiEntranceGround, cristoReiFooting } from './w215-plans.js';

const CONCRETE = 'concrete', SCULPTURE = 'white';
const TAU = Math.PI * 2;
const DECK = 82;
const NAME = 'deck parapet';

function loft(g, name, material, rings) {
  const size = rings[0].length;
  const positions = rings.flat(2), indices = [];
  for (let k = 1; k < rings.length; k++) {
    for (let i = 0; i < size; i++) {
      const j = (i + 1) % size;
      const a = (k - 1) * size + i, b = (k - 1) * size + j;
      indices.push(a, a + size, b + size, a, b + size, b);
    }
  }
  const end = positions.length / 3 - size;
  for (let i = 1; i < size - 1; i++) indices.push(0, i, i + 1, end, end + i + 1, end + i);
  return surfaceMesh(g, name, material, positions, indices);
}

function base(g, detail) {
  const foundation = surfaceBatch();
  for (const [i, [x, z, grade]] of cristoReiFooting.entries()) {
    const [u, v, nextGrade] = cristoReiFooting[(i + 1) % cristoReiFooting.length];
    foundation.face([x, Math.min(-.54, grade - .30), z], [x, -.50, z],
      [u, -.50, v], [u, Math.min(-.54, nextGrade - .30), v]);
  }
  foundation.finish(g, 'plinth foundation', CONCRETE);
  g.box(CONCRETE, 0, -.54, 0, 24.8, 1.15, 24.8);
  g.box(CONCRETE, 0, .61, 0, 24.5, 2.67, 24.5);
  g.box(CONCRETE, 0, 3.28, 0, 24.8, .70, 24.8);
  if (detail === 2) return;
  for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const side = facade(g, 0, 0, yaw);
    side.box(SCULPTURE, 0, .46, 12.28, 6.05, 2.84, .25);
    side.box('dark', 0, .55, 12.42, 4.65, 2.26, .12);
    side.box(CONCRETE, 0, .67, 12.52, .12, 2.03, .14);
    if (!detail) {
      for (const x of [-2.82, 2.82]) side.box(CONCRETE, x, .65, 12.46, .74, 2.01, .16);
    }
  }
  const bottom = cristoReiEntranceGround - .40;
  const rise = .61 - cristoReiEntranceGround;
  const steps = Math.ceil(rise / .18);
  const tread = (15 - 12.4) / steps;
  for (let i = 0; i < steps; i++) {
    const height = cristoReiEntranceGround + rise * (steps - i) / steps;
    g.box(SCULPTURE, 0, bottom, 12.4 + (i + .5) * tread, 5.85, height - bottom, tread + .02);
  }
}

function pedestal(g, detail) {
  // The slot narrows along most of its height. An elliptical shoulder turns
  // its nearly vertical jamb into the common head of the four porticoes.
  const survey = [[3.97, 12.05, 7.65], [12, 11.63, 7.12], [57, 9.49, 4.57],
    [61, 9.30, 4.30], [65.3, 9.10, 4.02], [68.8, 8.93, 3.12],
    [71.05, 8.83, 1.94], [72.1, 8.77, 0]];
  const sections = detail === 2 ? survey.filter((_, i) => [0, 2, 5, 7].includes(i)) : survey;
  for (let corner = 0; corner < 4; corner++) {
    const angle = corner * Math.PI / 2, c = Math.cos(angle), s = Math.sin(angle);
    const rings = sections.map(([y, out, gap]) => [[gap, gap], [out, gap],
      [out, out], [gap, out]].map(([x, z]) => [c * x + s * z, y, -s * x + c * z]));
    loft(g, 'pedestal arch', CONCRETE, rings);
  }
  g.box(CONCRETE, 0, 72.1, 0, 17.54, 7.69, 17.54);
  g.box(SCULPTURE, 0, 79.79, 0, 19.1, .77, 19.1);
  g.box(CONCRETE, 0, 80.56, 0, 18.52, .29, 18.52);
  g.box(CONCRETE, 0, 80.85, .35, 7.6, 1.15, 7.15);
  for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const x = Math.sin(yaw) * 9.16, z = Math.cos(yaw) * 9.16;
    const wall = facade(g, x, z, yaw);
    const sillTop = detail === 2 ? DECK : 81.20;
    const mesh = g.profile(SCULPTURE, [[-9.25, 80.85], [9.25, 80.85], [9.25, sillTop], [-9.25, sillTop]],
      z, .30, yaw, x);
    mesh.name = NAME;
    if (detail === 2) continue;
    const handrail = g.profile(CONCRETE, [[-9.25, 81.84], [9.25, 81.84], [9.25, DECK], [-9.25, DECK]],
      z, .16, yaw, x);
    handrail.name = NAME;
    const count = detail ? 8 : 24;
    for (let i = 0; i <= count; i++) {
      wall.box(CONCRETE, -9.16 + 18.32 * i / count, 81.20, 0, .118, .64, .13);
    }
  }
}

function verticalRings(sections, segments, shape) {
  return sections.map((section, row) => Array.from({ length: segments }, (_, i) =>
    shape(section, TAU * i / segments, row)));
}

function body(g, detail) {
  const profile = [
    [82, 3.43, 2.28, .10, .12], [82.42, 3.62, 2.40, .15, .16], [85.6, 3.45, 2.34, .18, .24],
    [91.0, 3.00, 2.26, .24, .45], [96.4, 2.97, 2.06, .12, .48], [99.2, 3.34, 2.23, .10, .31],
    [101.85, 3.52, 2.02, .07, .19], [103.26, 3.23, 1.74, .11, .13], [104.22, 1.62, 1.29, .23, .06],
    [105.97, 1.19, 1.04, .31, .04],
  ];
  // Keep the hem, waist and shoulder breaks even at long range. The
  // mantle winds diagonally from the right shoulder towards the left hip.
  const sections = detail === 2 ? profile.filter((_, i) => [0,1,3,4,5,6,7,8,9].includes(i)) :
    detail ? profile : profile.flatMap((row,i)=>i===profile.length-1 ? [row] :
      [row,row.map((v,k)=>(v+profile[i+1][k])/2)]);
  const rings = verticalRings(sections, [64, 24, 12][detail], ([y, rx, rz, z, fold], a) => {
    const front=Math.max(0,Math.sin(a));
    const crease= y-98.8-3.85*Math.cos(a);
    const mantle=front*(.36*Math.exp(-crease*crease/.61)+.21*Math.exp(-((crease+1.23)**2)/.42));
    const drape = mantle + (detail===2 ? 0 : fold * (Math.cos(a * 9 + (y - 82) * .096) *
      (.65 + .35 * Math.sin(a)) + .33 * Math.cos(a * 15 - y * .21)));
    return [(rx + drape) * Math.cos(a), y, z + (rz + drape) * Math.sin(a)];
  });
  loft(g, 'folded robe', SCULPTURE, rings);
  if (!detail) {
    // The heart is shallow sculpture on the river-facing breast.
    g.ball(SCULPTURE, -.44, 99.22, 2.47, .55, .50, .24);
    g.ball(SCULPTURE, .17, 99.22, 2.47, .55, .50, .24);
    g.cylinder(SCULPTURE, -.13, 98.35, 2.42, .61, .94, 8, .12, Math.PI / 4);
    g.beam(SCULPTURE, [-.13, 99.49, 2.55], [-.13, 100.15, 2.56], .21);
  }
}

function arms(g, detail) {
  const outline = [
    [2.30, 102.02, -.06, 2.05, 2.72, 1.87], [4.1, 101.95, -.13, 2.43, 2.46, 1.80],
    [6.6, 101.75, -.30, 1.81, 2.43, 1.58], [9.1, 101.60, -.20, 1.40, 2.08, 1.36],
    [11.77, 101.48, .09, 1.16, 1.85, 1.20], [12.13, 101.40, .12, .93, 1.27, .94],
  ];
  const sections = detail === 2 ? outline.filter((_, i) => [0, 2, 4, 5].includes(i)) : outline;
  for (const side of [-1, 1]) {
    // +Z is the face of the statue. The two open palms face the Tagus.
    const horizontal = (profile, segments, sleeve=false) => verticalRings(profile, segments,
      ([x, y, z, up, down, depth], a) => {
        const sin = Math.sin(a) * side;
        const fold = detail || !sleeve ? 0 : .14 * Math.cos(6 * a + x * .26);
        return [side * x, y + sin * ((sin > 0 ? up : down) + fold), z + Math.cos(a) * (depth + fold)];
      });
    loft(g, 'draped sleeve', SCULPTURE, horizontal(sections, [28, 12, 6][detail],true));
    const palm = [[11.90, 101.45, .15, .55, .55, .51], [12.54, 101.37, .33, .65, .56, .43],
      [13.20, 101.28, .51, .53, .47, .32]];
    const tip = [14, 101.16, .60, .23, .25, .16];
    if (detail) palm.push(tip);
    loft(g, 'open palm', SCULPTURE, horizontal(palm, [12, 8, 6][detail]));
    if (detail) continue;
    for (const [dy, t] of [[-.31, 13.72], [-.14, 13.96], [.05, 14], [.24, 13.89]]) {
      loft(g, 'finger', SCULPTURE, horizontal([
        [13.0, 101.28 + dy, .57, .133, .133, .14],
        [t - .16, 101.16 + dy, .70, .092, .092, .096],
        [t, 101.16 + dy, .72, .040, .040, .045],
      ], 6));
    }
    g.beam(SCULPTURE, [side * 12.45, 101.69, .50], [side * 13.32, 102.15, .69], .24, .25, true);
  }
}

function head(g, detail) {
  const sections = [
    [105.95, .62, .68, .75], [106.36, .86, 1.03, .51], [107.0, 1.05, 1.30, .30],
    [107.70, 1.19, 1.23, .35], [108.35, 1.27, 1.11, .33], [109.16, 1.22, 1.09, .29],
    [109.73, .86, .77, .23], [110, .13, .12, .14],
  ];
  const profile = detail === 2 ? sections.filter((_, i) => [0, 2, 4, 6, 7].includes(i)) : sections;
  const ellipsoid = (rows, segments) => verticalRings(rows, segments,
    ([y, rx, rz, z], a) => [rx * Math.cos(a), y, z + rz * Math.sin(a)]);
  loft(g, 'head', SCULPTURE, ellipsoid(profile, [32, 16, 8][detail]));
  const hair = [[105.46, 1.23, .76, -.58], [106.46, 1.42, .93, -.51], [107.87, 1.43, 1.02, -.39],
    [109.0, 1.34, 1.24, -.09], [109.72, .90, .85, .12], [109.97, .16, .26, .08]];
  loft(g, 'swept hair', SCULPTURE, verticalRings(hair, [28,12,8][detail],
    ([y, rx, rz, z], a) => [Math.cos(a) * (rx + .042 * Math.cos(12 * a - y)),
      y, z + (rz + .060 * Math.cos(12 * a - y)) * Math.sin(a)]));
  if (detail===2) return;
  const beard=[[105.72,.24,.25,1.12],[106.08,.54,.42,1.17],[106.51,.77,.39,1.32],
    [106.94,.76,.26,1.29],[107.21,.69,.19,1.18]];
  loft(g,'Carved beard',SCULPTURE,verticalRings(beard,detail?8:28,
    ([y,rx,rz,z],a)=>[rx*Math.cos(a),y,z+(rz+.05*Math.sin(10*a+y))*Math.sin(a)]));
  loft(g, 'nose', SCULPTURE, ellipsoid([
    [107.17, .24, .19, 1.60], [107.30, .27, .30, 1.59],
    [107.48, .19, .27, 1.57], [108.03, .15, .11, 1.44],
  ], detail?6:10));
  if(detail)return;
  for (const side of [-1, 1]) {
    g.ball(SCULPTURE, side * 1.20, 107.19, .28, .22, .39, .25);
    g.beam(SCULPTURE, [side * .25, 107.94, 1.46], [side * .80, 107.97, 1.24], .11, .11, true);
    g.ball(SCULPTURE, side * .43, 107.79, 1.40, .23, .073, .065);
    g.beam(SCULPTURE, [0, 106.79, 1.70], [side * .34, 106.75, 1.56], .082, .07, true);
    // Brow, cheekbone and a shallow crease below the lower lip.
    g.ball(SCULPTURE,side*.54,107.32,1.29,.37,.31,.22);
    g.beam(SCULPTURE,[side*.22,108.02,1.46],[side*.79,108.09,1.18],.16,.19);
    g.beam(SCULPTURE,[0,106.64,1.67],[side*.31,106.66,1.6],.085);
    for(let i=0;i<4;i++){
      const x=side*(.78+i*.14);
      g.chain(SCULPTURE,[[x*.79,109.48,.67],[x,108.81,.94-i*.14],
        [x*1.12,107.41,.63-i*.21],[x,105.72,.09-i*.19]],.14,.16);
    }
  }
}

export function cristoRei(g, detail = 0) {
  g.weathering={ concrete:.21, white:.12 };
  base(g, detail);
  pedestal(g, detail);
  body(g, detail);
  arms(g, detail);
  head(g, detail);
}
