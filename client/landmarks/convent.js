import { hipRoof } from './geometry.js';
import { along, cross, facade, outerWalls, ring } from './icon-geometry.js';
import { conventPlans as plan } from './national-plans.js';
import { FOUR_COURT, MANUELINE_JOIN } from './national-layout.js';
import { arcade, balustrade, buttress, lancetFace, pinnacle, STONE, terrace, volume,
  WEATHERED } from './gothic.js';

const FOUNDATION = -7.7;
const ROOF = 10.1;
const WING_RIDGES = [
  // [easting, south, width, length, roof rise] fitted inside the OSM wings.
  [-66, -42.1, 84, 7.2, 1.7], [-67, 42.6, 81, 7.8, 2.45],
  [-99.8, -.2, 18.4, 90.5, 3.2], [-55.7, -1.6, 12.2, 90, 2.35],
  [-123, -17.5, 27, 8, 2.3], [26.9, -38.5, 71, 13.2, 2.3],
  [-4.7, -29, 13.7, 32, 2.2], [-77.1, -2.0, 21.1, 16.8, 2.25],
];

function mouldedCross(g, wall, h) {
  const [x, y, z] = wall.point(0, h, 1.02);
  cross(g, STONE, x, y, z, 2.1, .25, -Math.PI / 2);
  wall.box(STONE, 0, h + 1.04, 1.05, 2.18, .24, .33);
  wall.box(STONE, 0, h + .42, 1.04, .63, .22, .30);
  wall.box(STONE, 0, h + 1.84, 1.04, .63, .22, .30);
}

function chapterWindow(g, west, detail) {
  // Carved retable bonded to the choir wall. The opening runs back
  // through the retable to the glass, a full metre behind the rope lip.
  west.box('dark',0,7.2,.015,1.66,3.15,.42);
  west.box(WEATHERED,0,5.75,.24,4.1,1.47,.97);
  west.box(WEATHERED,0,10.35,.24,4.1,1.72,.97);
  for(const s of [-1,1]) {
    west.box(WEATHERED,s*1.52,7.2,.24,1.45,3.15,.97);
    west.box(STONE,s*.95,7.2,.93,.32,3.18,.54);
    west.box(STONE,s*1.28,7.2,.74,.24,3.18,.41);
    if(detail===2) continue;
    // Open meridians, inclined ecliptic and equator over each carved boss.
    const u=s*1.65;
    for(const slope of (detail ? [0] : [0,.48,-.48])) {
      const n=detail?8:16;
      const path=Array.from({length:n+1},(_,i)=>{
        const a=i*Math.PI*2/n;
        return west.point(u+.64*Math.cos(a),12.65+.65*Math.sin(a)*(slope? .34:1)+slope*Math.cos(a),
          1.06+(slope?.51*Math.sin(a):0));
      });
      g.chain(STONE,path,.108,.12);
    }
    west.box(STONE,u,11.86,.52,.33,1.59,1.49);
    if(!detail) {
      // Interwoven strands loop beneath the sill and knot at the centre.
      for(const turn of [-1,1]) {
        const path=Array.from({length:27},(_,i)=>{
          const a=Math.PI*i/26;
          return west.point(s*(1.07+1.02*Math.cos(a)+turn*.11*Math.sin(10*a)),
            7.24-1.42*Math.sin(a)+turn*.11*Math.cos(10*a),.84+turn*.12*Math.sin(10*a));
        });
        g.chain(STONE,path,.17,.17,true);
      }
      for(let j=0;j<12;j++) {
        const y=7.39+j*.24;
        west.beam(WEATHERED,[s*.77,y,1.21],[s*1.12,y+.17,1.21],.078,.12);
      }
    }
  }
  west.box(STONE,0,7.21,.46,.13,3.14,.6);
  west.box(STONE,0,9.34,.46,1.65,.14,.6);
  west.box(STONE,0,10.64,.53,1.04,.52,1.09);

  west.box(STONE, 0, 6.90, .64, 2.80, .38, .68);
  west.box(STONE, 0, 10.35, .63, 2.68, .30, .65);
  for (const side of [-1, 1]) {
    west.box(STONE, side * .99, 7.22, .61, .41, 3.31, .44);
    west.box(WEATHERED, side * 2.44, 5.68, .40, .82, 6.36, .44);
    if (detail === 2) continue;
    const rope = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const x = side * (1.35 + t * .72 + .26 * Math.sin(t * Math.PI * 3.1));
      rope.push(west.point(x, 6 + 5.85 * t, .78));
    }
    g.chain(STONE, rope, .22, .24, !detail);
    if (!detail) for (const [k, point] of rope.entries()) {
      const [x, y, z] = point;
      g.cylinder(WEATHERED, x - .05, y - .12, z, .15, .22, 6, .75);
      if (k % 3 === 0) west.beam(STONE, [side * (1.33 + k * .044), y, .77],
        [side * (2.50 + Math.sin(k) * .14), y + .72, .68], .18, .20, true);
    }
    const sphere = west.point(side * 1.65, 12.65, .82);
    g.ball(STONE, ...sphere, .39, .45, .45);
    west.box(WEATHERED, side * 1.65, 12.61, 1.20, .95, .15, .24);
  }
  mouldedCross(g, west, 11.12);
  const oculus = ring(0, 0, 1.48, detail ? 12 : 24);
  west.profile(STONE, 0, 16.55, .42, oculus, .52);
  west.profile('dark', 0, 16.55, .70, oculus.map(([u, v]) => [u * .74, v * .74]), .06);
  if (!detail) for (const [x, y] of ring(0, 0, .98, 8)) {
    west.beam(STONE, [0, 16.55, .76], [x, 16.55 + y, .76], .105);
  }
}

function manuelineChurch(g, detail) {
  const [choir] = plan.choir;
  const body = [[-19.65,-8.28], [-19.95,4.07], [MANUELINE_JOIN.south[0],4.18],
    [MANUELINE_JOIN.south[0], MANUELINE_JOIN.south[1]], MANUELINE_JOIN.north, [-9.29,-7.99]];
  terrace(g, 'manueline nave', body, FOUNDATION, 20.25, detail);
  terrace(g, 'choir', choir, FOUNDATION, 20.25, detail);
  const west = facade(g, -29.79, -2.34, -Math.PI / 2 + .024);
  chapterWindow(g, west, detail);
  for (const side of [-1, 1]) {
    const u = side * 5.42;
    const [x, , z] = west.point(u, 0, .43);
    buttress(g, x, z, FOUNDATION, 20.45, -Math.PI / 2);
    pinnacle(g, x, 20.45, z, 3.2, detail, .68);
    if (!detail) {
      west.box(WEATHERED, u, 6.4, 1.29, .45, 10.5, .61);
      for (let i = 0; i < 10; i++) {
        west.beam(STONE, [u - .38, 7.15 + i, 1.6], [u + .38, 7.65 + i, 1.6], .19);
      }
    }
  }
  for (const [z, yaw] of [[4.13, 0], [-8.39, Math.PI]]) {
    const side = facade(g, -21.2, z, yaw);
    if (detail !== 2) {
      for (const u of [-5.2, 1.65, 7.25]) {
        const [x, , zz] = side.point(u, 0, .16);
        buttress(g, x, zz, FOUNDATION, 19.65, yaw);
        pinnacle(g, x, 19.65, zz, 2.35, detail, .48);
      }
      lancetFace(g, side, { y: 10.9, width: 3.0, spring: 4.7, rise: 1.7, detail });
    }
  }
}

function greatCloister(g, detail) {
  const bounds = [[-48.4, 11.6], [-21.2, 11.6], [-21.2, 39.9], [-48.4, 39.9]];
  volume(g, 'great cloister roof', WEATHERED, [bounds, FOUR_COURT], 12.1, 12.63);
  volume(g, 'great cloister upper walk', STONE, [bounds, FOUR_COURT], 5.18, 5.60);
  volume(g, 'great cloister lower walk', STONE, [bounds, FOUR_COURT], -.86, -.46);
  for (const [i, a] of FOUR_COURT.entries()) {
    const b = FOUR_COURT[(i + 1) % FOUR_COURT.length];
    if (detail !== 2) {
      arcade(g, a, b, { base: -.47, height: 5.9, bays: 5, detail, pointed: false });
      arcade(g, a, b, { base: 5.59, height: 6.59, bays: 5, detail, pointed: false });
    }
    balustrade(along(g, a, b), 12.62, detail);
    g.cylinder(STONE, a[0], -.6, a[1], 1.02, 12.9, 8);
    g.cylinder(WEATHERED, a[0], 12.3, a[1], 1.28, 1.12, 8, .15);
  }
  if (detail !== 2) {
    const [x, z] = [-34.65, 25.75];
    g.cylinder(WEATHERED, x, -.7, z, 1.55, .46, 12);
    g.cylinder(STONE, x, -.25, z, .45, .95, 10, .7);
    g.cylinder(STONE, x, .67, z, .74, .44, 12, 1.16);
  }
}

function rangeEnvelope() {
  const [outer] = plan.outline;
  const limit = outer.findIndex(([x]) => x === -11.33);
  const east = outer.findIndex(([x]) => x === 14.8);
  // The mapped relation crosses the rotunda. Follow the verified junction
  // and a semicircle inside its west and north faces to trim that overlap.
  const neck = [
    [-11.6, 7.94], [-11.65, 2.2], [-11.64, -2.25], [-9.82, -6.73], [-6.57,-9.6],
    [-2.26,-11.27], [2.26,-11.27], [6.57,-9.6], [9.82,-6.73], [11.58,-2.25], [11.90, 1.16],
  ];
  return [...outer.slice(east, limit), ...neck];
}

function conventualRanges(g, detail) {
  const [, ...courts] = plan.outline;
  const envelope = rangeEnvelope();
  const cloisterOpening = [[-48.2, 11.8], [-21.4, 11.8], [-21.4, 39.7], [-48.2, 39.7]];
  const rings = [envelope, ...courts, cloisterOpening];
  volume(g, 'convent ranges', STONE, rings, FOUNDATION, ROOF);
  volume(g, 'convent eaves', 'tile', rings, ROOF, ROOF + .15);
  for (const [x, z, w, d, h] of WING_RIDGES) {
    const first = g.group.children.length;
    hipRoof(g, 'tile', x, ROOF + .12, z, w, d, h, .88);
    for (const mesh of g.group.children.slice(first)) mesh.name = 'convent hipped roof';
  }
  if (detail !== 2) for (const wall of outerWalls(g, envelope)) {
    if (wall.width < 5) continue;
    wall.box(WEATHERED, 0, ROOF - .20, .05, wall.width, .38, .51);
    for (const x of rangeBays(wall.width)) {
      for (const y of (detail ? [5.8] : [1.75, 5.8])) {
        wall.box('dark', x, y, .075, .88, 1.68, .15);
        wall.box(WEATHERED, x, y - .16, .11, 1.16, .18, .21);
      }
    }
  }
}

function* rangeBays(width) {
  for (let x = -width/2 + 2.1; x < width/2 - 1.55; x += 3.9) yield x;
}

// Keep the surrounds inside the existing projecting tile eaves. Long
// dormitory ranges share the same bay stations as the recessed openings.
export function rangeDetails(g, detail) {
  for (const wall of outerWalls(g, rangeEnvelope())) {
    if (wall.width < 12) continue;
    wall.box(WEATHERED, 0, 4.65, .07, wall.width-.22, .23, .36);
    for (const x of rangeBays(wall.width)) {
      wall.box(STONE, x, 7.47, .09, 1.34, .24, .38);
      if (detail) continue;
      for (const y of [1.75, 5.8]) {
        for (const dx of [-.49,.49]) wall.box(WEATHERED, x+dx, y, .09, .16, 1.69, .31);
        wall.box(STONE, x, y+1.23, .15, .89, .085, .12);
        wall.box(STONE, x, y, .15, .065, 1.68, .11);
        if (y < 2) wall.box(WEATHERED, x, y+1.68, .075, 1.18, .19, .32);
      }
      for (const dx of [-.43,.43]) wall.box(STONE, x+dx, 9.41, .105, .22, .51, .37);
    }
  }
}

export function convent(g, detail = 0) {
  g.weathering={limestone:.23,weatheredLimestone:.29,tile:.18};
  conventualRanges(g, detail);
  greatCloister(g, detail);
  manuelineChurch(g, detail);
  volume(g, 'uncompleted chapter house', WEATHERED, plan.ruin, -11.6, 2.6);
  if (detail === 0) {
    for (const wall of outerWalls(g, plan.ruin[1])) wall.box(STONE, 0, 1.4, .10, wall.width, 1.3, .30);
  }
}
