import { recessedBays } from './recessed-bays.js';
import { archCurve, figure } from './geometry.js';
import { along, clock, cross, dressedArch, facade, openArch, outerWalls } from './icon-geometry.js';
import { volume } from './gothic.js';
import { surfaceBatch } from './landmark-surfaces.js';
import { fatimaPlan as plan } from './w231-plans.js';

const STONE = 'marble', GLAZING = 'glass', TILES = 'tile', BRONZE = 'gold';
export const ROSARY_THRESHOLD = -1.6;
const DEFAULT_GROUND = 356.64;
const TRINITY_EAVES = 368.75;
const TOWER = [-.30, 29.8];

export function rosaryDetails(g, detail) {
  const [x,z] = TOWER;
  // Seat the bell yoke in the four existing belfry corner piers.
  for (const dx of [-3.43,3.43]) g.box(BRONZE,x+dx,39.52,z,.35,.42,8.48);
  g.box(BRONZE,x,39.52,z,7.14,.42,.49);
  g.box(BRONZE,x,38.94,z,.49,.69,.36);
  g.box(BRONZE,x,36.41,z,.19,.52,.19);
  for (const h of [13.67, 22.55, 33.65]) {
    g.box(STONE,x,h,z,8.94,.37,8.97);
    if (!detail) g.box(STONE,x,h+.38,z,9.12,.15,9.06);
  }
  // Portico across the top stair. Stack a projecting cornice, fascia
  // and dentils on the existing entablature, clear of the stair noses.
  g.box(STONE,-.05,8.12,33.82,30.41,.48,1.41);
  g.box(STONE,-.05,8.57,33.94,30.56,.28,1.62);
  // The tower face backs the small classical pediment over the central
  // portal. The twelve points of the open crown read as gilded bosses.
  for (const sign of [-1,1]) {
    g.beam(STONE,[x+sign*4.63,8.74,34.34],[x,12.58,34.34],.38,.54);
    if (!detail) g.beam(STONE,[x+sign*3.94,8.76,34.2],[x,12.04,34.2],.14,.28);
  }
  g.box(STONE,x,9.34,34.16,1.91,.73,.28);
  if (!detail) for (let i=0; i<12; i++) {
    const a = (i-5.5)*Math.PI/8;
    g.box(BRONZE,x+1.32*Math.sin(a),9.78+1.13*Math.cos(a),34.18,.16,.17,.18);
  }
  for (const u of [-13.48,-9.16,-4.78,4.78,9.16,13.48]) {
    for (const h of [-1.23,6.53]) g.box(STONE,u,h,33.65,1.07,.23,1.07);
    if (!detail) for (const dx of [-.23,0,.23]) {
      g.box(STONE,u+dx,-1.03,34.03,.095,7.59,.18);
    }
  }
  if (detail) return;
  for (let i=-29;i<=29;i++) g.box(STONE,i*.51-.05,7.89,34.47,.26,.31,.34);
  for (const u of [-11.4,-7,0,7,11.4]) {
    const cx = u-.05, spring = ROSARY_THRESHOLD+(u ? 3.15 : 4.12);
    const width = u ? 2.07 : 3.02;
    g.box(STONE,cx,ROSARY_THRESHOLD,34.2,.11,spring-ROSARY_THRESHOLD,.14);
    g.box(STONE,cx,spring-.08,34.2,width,.14,.15);
    for (const dx of [-.21,.21]) g.box(BRONZE,cx+dx,.06,34.21,.065,.51,.14);
  }
}

// The long outside face of each chapel range is exposed. Its opposite
// backs onto the nave. The original surveyed polygon closes both caps.
function piercedRange(g,outline,name,high,detail,glass,roofs) {
  const stone=surfaceBatch(), bottom=ROSARY_THRESHOLD-.8;
  const nave=name==='nave';
  const centre=nave ? 0 : name==='chapelNorth' ? -12 : 12;
  for (const wall of outerWalls(g,outline)) {
    const p=wall.point, half=wall.width/2;
    stone.face([centre,high,0],p(-half,high),p(half,high));
    stone.face([centre,bottom,0],p(half,bottom),p(-half,bottom));
    const bays=[];
    if(nave && wall.width>25) {
      // The nave clerestory repeats the centre lines of the chapel bays.
      wall.box(STONE,0,25.39,.12,wall.width,.48,.42);
      for(let j=0;j<6;j++) {
        const x=(j-2.5)*4.65;
        bays.push([x,21.09,1.52,2.88]);
        if(detail===2) continue;
        wall.box(STONE,x,20.84,.12,2.06,.25,.46);
        wall.box(STONE,x,23.97,.09,2.06,.25,.46);
        if(!detail) {
          wall.box(STONE,x,21.09,-.26,.105,2.88,.18);
          wall.box(STONE,x,22.94,-.26,1.52,.11,.18);
          for(const s of [-1,1]) wall.box(STONE,x+s*.84,21.09,.04,.16,2.88,.29);
        }
      }
    } else if(Math.abs(p(0,0)[0])>15 && wall.width>20) {
      // Six chapel bays sit below a shallow lean-to against the nave.
      const a=p(-half,high), b=p(half,high);
      roofs.face(a,b,[Math.sign(centre)*8.71,high+1.9,b[2]],[Math.sign(centre)*8.71,high+1.9,a[2]]);
      for(const [v,sign] of [[a,1],[b,-1]]) {
        const inner=[Math.sign(centre)*8.71,high,v[2]];
        const end=[v,inner,[inner[0],high+1.9,v[2]]];
        stone.face(...(sign<0 ? end : end.reverse()));
      }
      wall.box(STONE,0,high-.48,.08,wall.width,.46,.38);
      for(let i=0;i<6;i++) {
        const x=(i-2.5)*4.65;
        bays.push([x,7.86,1.78,4.28]);
        if(detail===2) continue;
        wall.box(STONE,x,7.53,.1,2.38,.33,.52);
        wall.box(STONE,x+2.25,ROSARY_THRESHOLD,.09,.55,19.2,.56);
        wall.box(STONE,x,7.86,-.24,.12,4.28,.25);
        if(!detail) {
          wall.box(STONE,x,10.96,-.24,1.78,.13,.25);
          for(const s of [-1,1]) {
            wall.box(STONE,x+s*.99,7.86,.08,.2,4.28,.48);
            wall.beam(STONE,[x+s*1.25,12.25,.13],[x,13.01,.13],.24,.42);
          }
          wall.box(STONE,x,12.14,.11,2.58,.26,.54);
          wall.box(STONE,x+2.25,16.9,.13,.92,.35,.68);
        }
      }
    }
    recessedBays(wall,stone,glass,bottom,high,bays,.42);
  }
  stone.finish(g,name,STONE);
}

function bodyAndRoofs(g, detail) {
  const glass=surfaceBatch();
  const sections = [
    ['nave', 26, 3], ['choir', 23, 2.2], ['apse', 19, 3.8],
    ['rearNorth', 10, 2], ['rearSouth', 10, 2],
    ['chapelNorth', 18, 0], ['chapelSouth', 18, 0],
    ['frontNorth', 13, 0], ['frontSouth', 13, 0], ['leftPier', 11, 0],
  ];
  const roofs = surfaceBatch();
  for (const [part, eaves, rise] of sections) {
    const [outline] = plan[part];
    if(part.startsWith('chapel') || part==='nave') {
      piercedRange(g,outline,part,eaves,detail,glass,roofs);
    } else {
      volume(g, part, STONE, plan[part], part.startsWith('front') ? -4.65 : ROSARY_THRESHOLD - .8, eaves);
    }
    if (rise) {
      const xs = outline.map(([x]) => x), zs = outline.map(([, z]) => z);
      const x = (Math.min(...xs) + Math.max(...xs)) / 2;
      const z0 = Math.min(...zs), z1 = Math.max(...zs), z = (z0 + z1) / 2;
      // The nave's outer profile includes the lower chapel junctions. Keep
      // the roof ridge over the middle of the long axis.
      const reach = (z1 - z0) * (part === 'nave' ? .40 : .25);
      const walls = outerWalls(g, outline);
      for (const wall of walls) {
        const [ax, , az] = wall.point(-wall.width / 2, 0);
        const [bx, , bz] = wall.point(wall.width / 2, 0);
        const from = Math.max(z - reach, Math.min(z + reach, az));
        const to = Math.max(z - reach, Math.min(z + reach, bz));
        const a = [ax, eaves - .03, az], b = [bx, eaves - .03, bz];
        const c = [x, eaves + rise, to], d = [x, eaves + rise, from];
        roofs.face(...(Math.abs(from - to) < .001 ? [a, b, d] : [a, b, c, d]));
      }
    }
  }
  glass.finish(g,'Chapel stained glass',GLAZING);
  roofs.finish(g, 'Pitched nave and choir roofs', TILES);
}

function towerAndFaçade(g, detail) {
  const [x, z] = TOWER, bottom = ROSARY_THRESHOLD;
  volume(g, 'Rosary bell tower footprint', STONE, plan.tower, -5.25, 34.8);
  const towerFaces = [[0, x, 34.16], [Math.PI / 2, 3.91, z], [Math.PI, x, 25.71],
    [-Math.PI / 2, -4.53, z]];
  g.box(STONE, x, 34.8, z, 8.39, 1.25, 8.39);
  g.box(STONE, x, 43.0, z, 9.20, .84, 9.20);
  g.box(STONE, x, 43.82, z, 8.25, 7.12, 8.25);
  g.box(STONE, x, 50.88, z, 9.19, .81, 9.19);
  for (const [yaw, fx, fz] of towerFaces) {
    const f = facade(g, fx, fz, yaw);
    if (detail < 2) {
      for (const u of [-3.61, 3.61]) f.box(STONE, u, 13.95, .09, .49, 20.60, .46);
      if (yaw === 0) {
        dressedArch(f, STONE, GLAZING, { y: 16.20, depth: .28, width: 2.3, spring: 3.2, rise: .96 });
        if (detail === 0) figure(g, STONE, x, 16.40, fz + .54, 2.8);
      }
      clock(f, STONE, GLAZING, STONE, { y: 46.93, radius: 1.12, depth: .12, detail });
    }
    f.box(STONE, -3.43, 35.92, -.20, 1.64, 5.0, .94);
    f.box(STONE, 3.43, 35.92, -.20, 1.64, 5.0, .94);
    openArch(f, STONE, { y: 40.37, depth: -.20, width: 5.22, rise: 1.97,
      bay: 8.40, top: 2.64, thickness: .94, segments: detail ? 4 : 12 });
    if (!detail) dressedArch(f, STONE, null, { y: 35.91, depth: .27, width: 5.22,
      spring: 4.46, rise: 1.97, trim: .18 });
  }
  if (detail < 2) g.cylinder(BRONZE, x, 36.82, z, 1.23, 2.21, 8, .65);
  for (const dx of [-3.58, 3.58]) for (const dz of [-3.59, 3.59]) {
    g.box(STONE, x + dx, 51.60, z + dz, 1.47, 2.6, 1.49);
    g.cylinder(STONE, x + dx, 54.20, z + dz, .63, 1.80, 8, .075);
  }
  g.lathe(STONE, x, 51.69, z, [[3.52,0], [3.52,.62], [3.18,1.58], [2.67,2.77], [1.73,3.98], [1.39,5.08]],
    detail ? 12 : 20);
  g.cylinder(BRONZE, x, 56.75, z, 1.42, .55, detail ? 8 : 16, 1.105);
  const rim = [[1.6, 0], [1.72, .46], [1.52, .68], [1.46, .74]];
  g.lathe(BRONZE, x, 57.30, z, rim, detail ? 8 : 16);
  const ribs = [8, 6, 4][detail];
  for (let i = 0; i < ribs; i++) {
    const a = i * Math.PI * 2 / ribs;
    const at = (r, h) => [x + r * Math.cos(a), h, z + r * Math.sin(a)];
    g.chain(BRONZE, [at(1.46, 57.97), at(1.69, 58.55), at(1.24, 59.72), at(.42, 60.5)], .14);
  }
  g.cylinder(BRONZE, x, 60.45, z, .36, .55, 8, .65);
  const crossHeight = bottom + 65 - 60.98;
  cross(g, STONE, x, 60.98, z, crossHeight, .21);
  if (detail < 2) {
    g.box(GLAZING, x, 61.11, z + .108, .10, crossHeight - .23, .017);
    g.box(GLAZING, x, 60.98 + crossHeight * .61 + .057, z + .108, crossHeight * .46, .10, .017);
  }

  const front = facade(g, -.05, 33.25);
  for (const u of [-11.4, -7, 0, 7, 11.4]) {
    const main = u === 0;
    dressedArch(front, STONE, GLAZING, { x: u, y: bottom, width: main ? 3.02 : 2.07,
      spring: main ? 4.12 : 3.15, rise: main ? 1.36 : .85, depth: 1.0, trim: .25, segments: detail ? 4 : 10 });
  }
  for (const u of [-13.48, -9.16, -4.78, 4.78, 9.16, 13.48]) {
    g.cylinder(STONE, u, bottom + .28, 33.65, .44, 8.37, detail ? 6 : 12);
    front.box(STONE, u, bottom, .41, 1.03, .37, .98);
    front.box(STONE, u, bottom + 8.50, .41, .98, .67, .94);
  }
  front.box(STONE, 0, bottom + 9.11, .53, 30.62, .68, 1.36);
  const treads = [26, 13, 6][detail];
  for (let i = 0; i < treads; i++) {
    const height = 5.15 * i / treads;
    const length = 15.08 / treads;
    g.box(STONE, 0, bottom - 5.85, 34.14 + (i + .5) * length, 30.9, 5.85 - height, length + .018);
  }
}

function stations(path) {
  const lengthAt = [0];
  for (let i = 1; i < path.length; i++) {
    lengthAt.push(lengthAt[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  }
  const length = lengthAt.at(-1);
  return t => {
    const at = Math.max(0, Math.min(1, t)) * length;
    let i = 1;
    while (at > lengthAt[i] && i + 1 < lengthAt.length) i++;
    const f = (at - lengthAt[i - 1]) / (lengthAt[i] - lengthAt[i - 1]);
    return path[i - 1].map((x, axis) => x + (path[i][axis] - x) * f);
  };
}

function colonnade(g, detail, name, gallery, stairs, link, front, wing, grade, statues) {
  const top = grade + 7.46;
  const round = detail ? 6 : 10;
  volume(g, name + ' curved entablature', STONE, gallery, top - .75, top);
  volume(g, name + ' stair terrace', STONE, stairs, grade - 5.25, grade + .04);
  volume(g, name + ' return entablature', STONE, link, grade + 2.95, grade + 3.59);
  const column = (f, u, y, d, h) => {
    const p = f.point(u, y + .24, d);
    g.cylinder(STONE, ...p, .31, h - .47, round);
    f.box(STONE, u, y, d, .72, .27, .73);
    f.box(STONE, u, y + h - .25, d, .68, .25, .71);
  };
  const face = stations(front);
  const arch = 'fatima colonnade arch';
  if (!g.primitives.has(arch)) {
    const opening = archCurve(.74, .56, false, detail ? 4 : 8);
    g.primitives.set(arch, g.extrude([[-.5, 0], ...opening, [.5, 0], [.5, 1], [-.5, 1]], 1));
  }
  const [connectorA, connectorB] = name.startsWith('North') ? front.slice(-2) : front.slice(0, 2);
  const connector = along(g, connectorA, connectorB);
  connector.box(STONE, 0, top - .75, -2.30, connector.width + .02, .75, 4.55);
  const count = [20, 16, 11][detail];
  for (let i = 0; i < count; i++) {
    const a = face(i / count), b = face((i + 1) / count);
    const f = along(g, a, b), w = f.width;
    if (i === 0) column(f, -w / 2, grade, -.10, 5.03);
    column(f, w / 2, grade, -.10, 5.03);
    if (detail < 2) column(f, w / 2, grade, -3.68, 5.03);
    const yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]);
    g.instance(STONE, arch, f.point(0, grade + 4.92, -.445), [w + .006, 1.81, .61], yaw);
    // The thin cornice is continuous across the chord joints.
    f.box(STONE, 0, top - .32, .04, w + .066, .20, .32);
    if (detail < 2 && i % Math.floor(count / 7) === 0 && i < Math.floor(count / 7) * 7) {
      f.box(STONE, 0, grade + .45, -3.52, 1.10, .89, .64);
      f.box(GLAZING, 0, grade + 1.46, -3.22, .58, .92, .08);
    }
  }
  const run = stations(wing), posts = [30, 15, 8][detail];
  for (let i = 0; i < posts; i++) {
    const a = run(i / posts), b = run((i + 1) / posts);
    const f = along(g, a, b);
    column(f, -f.width / 2, grade - 3.71, -.61, 6.72);
    if (detail < 2) column(f, -f.width / 2, grade - 3.71, -5.38, 6.72);
  }
  if (detail < 2) for (let i = 0; i < statues; i++) {
    const [x, z] = face((i + .5) / statues);
    g.box(STONE, x, top - .03, z - .36, .91, .45, .90);
    figure(g, STONE, x, top + .40, z - .36, 1.8 + (i % 3) * .14, i % 2);
  }
}

export function fatima(g, detail = 0, ctx = {}) {
  g.weathering={marble:.12,tile:.21};
  bodyAndRoofs(g, detail);
  towerAndFaçade(g, detail);
  const [left] = plan.leftGallery, [right] = plan.rightGallery;
  const [leftReturn] = plan.leftLink, [rightReturn] = plan.rightLink;
  colonnade(g, detail, 'North colonnade', plan.leftGallery, plan.leftSteps, plan.leftLink,
    left.slice(9).concat([[-15.30, 32.12]]), leftReturn.slice(14), -3.38, 8);
  colonnade(g, detail, 'South colonnade', plan.rightGallery, plan.rightSteps, plan.rightLink,
    [[15.39, 31.10], ...right.slice(9)], rightReturn.slice(0, 12), -4.45, 9);
  // The regional model owns the round drum and projecting entrance. Its
  // open perimeter receives the planar roof at the surveyed v10 datum.
  const roof = TRINITY_EAVES - (ctx.groundZ ?? DEFAULT_GROUND);
  volume(g, 'Trinity circular roof', STONE, plan.trinity, roof - .24, roof + .04);
}
