import { figure, hipRoof } from './geometry.js';
import { cross, dressedArch, facade, openArch, outerWalls } from './icon-geometry.js';
import { basilicaPlans as plan } from './national-plans.js';
import { BASILICA_FRONT_Z as FRONT, BASILICA_THRESHOLD as BASE, BASILICA_TOWERS as TOWERS,
  BASILICA_STAIR_CONNECTOR as CONNECTION } from './national-layout.js';
import { balustrade, volume } from './gothic.js';
import { sculpture } from './monument-carving.js';

const GRANITE = 'granite';
const PLASTER = 'white';
const CAP = [[2.74, 0], [2.78, .35], [2.37, .82], [2.01, 1.37], [1.71, 2.19],
  [1.33, 2.76], [.80, 3.26], [.51, 3.81], [.38, 4.08], [.25, 4.22], [0, 4.29]];

function framed(wall, x, y, w, h, detail, depth = .06) {
  // Four separate dressed returns leave the glazing behind the jambs.
  wall.box('dark', x, y, depth + .05, w, h, .12);
  for(const s of [-1,1]) {
    wall.box(GRANITE,x+s*(w/2+.11),y,depth+.12,.23,h,.44);
    wall.box(GRANITE,x,s>0?y+h:y-.21,depth+.12,w+.54,.21,.51);
  }
  if (!detail) {
    wall.box(GRANITE, x, y + h - .18, depth + .24, w + .56, .26, .33);
    wall.box(GRANITE, x, y - .22, depth + .24, w + .63, .22, .39);
  }
}

function bellTower(g, x, detail) {
  const z = FRONT - 3.23;
  const f = facade(g, x, FRONT);
  g.box(PLASTER, x, BASE, z, 6.36, 22.30, 6.25);
  framed(f, 0, BASE + 5.6, 1.52, 4.65, detail);
  f.box(GRANITE, 0, BASE + 12.3, .11, 2.88, 1.04, .26);
  for (const dx of [-2.84, 2.84]) {
    f.box(GRANITE, dx, BASE + .42, .02, .72, 21.3, .82);
    f.box(GRANITE, dx, BASE + .21, .08, .96, .64, .89);
  }
  for (const h of [BASE + 14.3, 17.30, 26.75, 28.18, 30.15]) {
    g.box(GRANITE, x, h, z, h > 26 ? 5.94 : 6.68, .68, h > 26 ? 5.94 : 6.63);
  }
  if (detail === 2) {
    g.box(GRANITE,x,18,z,5.7,2.38,5.7);
    for (const dx of [-2.17,2.17])for(const dz of [-2.17,2.17])
      g.box(GRANITE,x+dx,20.38,z+dz,1.42,4,1.42);
    g.box(GRANITE,x,24.38,z,5.7,2.45,5.7);
    g.box('dark',x,22.1,z,1.86,2.29,1.86);
  } else {
    for (const dx of [-2.17, 2.17]) for (const dz of [-2.17, 2.17]) {
      g.box(GRANITE, x + dx, 17.92, z + dz, 1.42, 9.08, 1.42);
      if (!detail) g.box(PLASTER, x + dx, 19.1, z + dz, .16, 5.5, 1.46);
    }
    for (const [yaw, ex, ez] of [[0, 0, 2.48], [Math.PI / 2, 2.48, 0],
      [Math.PI, 0, -2.48], [-Math.PI / 2, -2.48, 0]]) {
      const face = facade(g, x + ex, z + ez, yaw);
      openArch(face, GRANITE, { y: 23, width: 2.89, rise: 1.46, bay: 5.65, top: 3.83,
        thickness: .56, segments: detail ? 5 : 10 });
      face.box(GRANITE, 0, 18.0, 0, 5.54, 2.39, .58);
    }
    g.cylinder('dark', x, 22.31, z, .94, 1.44, detail ? 8 : 12, .62);
    g.cylinder('dark', x, 22.15, z, 1.16, .26, detail ? 8 : 12, .85);
  }
  g.box(GRANITE, x, 27.01, z, 4.88, 3.72, 4.88);
  // The sanctuary's description identifies bulbous stone coruchéus. The
  // shoulder and narrow neck of each cap are kept even in the far silhouette.
  g.lathe(GRANITE, x, 30.48, z, detail === 2 ? CAP.filter((_, i) => i % 2 === 0) : CAP,
    detail === 0 ? 20 : detail === 1 ? 12 : 8);
  if(detail<2)for(let i=0;i<8;i+=detail?2:1){
    const a=i*Math.PI/4;
    g.chain(GRANITE,CAP.slice(0,-1).filter((_,j)=>!detail || j%2===0)
      .map(([r,h])=>[x+r*Math.sin(a),30.48+h,z+r*Math.cos(a)]),.18);
  }
  if(!detail)for(const yaw of [0,Math.PI/2,Math.PI,-Math.PI/2]){
    const wall=facade(g,x,z,yaw);
    for(const s of [-1,1]){
      wall.box(PLASTER,s*1.95,20.45,2.87,.39,5.78,.2);
      wall.box(GRANITE,s*1.95,22.73,2.91,.73,.32,.45);
    }
    for(let i=0;i<9;i++){
      const a=(i+.5)*Math.PI/9;
      wall.beam(PLASTER,[1.45*Math.cos(a),23+1.46*Math.sin(a),2.76],
        [1.71*Math.cos(a),23+1.72*Math.sin(a),2.76],.2,.26);
    }
  }
  cross(g, GRANITE, x, 34.62, z, 2.43, .14);
  if (!detail) for (const dx of [-2.23, 2.23]) for (const dz of [-2.23, 2.23]) {
    g.cylinder(GRANITE, x + dx, 30.58, z + dz, .25, 1.16, 6, .08);
  }
}

function centralFacade(g, detail) {
  const f = facade(g, 0, FRONT);
  f.box(PLASTER, 0, BASE, -.29, 11.6, 20.8, .91);
  for (const x of [-5.20, 5.20]) f.box(GRANITE, x, 9.27, .16, .79, 7.2, .60);
  f.box(GRANITE, 0, 8.44, 1.13, 12.79, 1.13, 2.72);
  f.box(GRANITE, 0, BASE - .03, 1.24, 12.8, .67, 2.87);
  for (const x of [-4.78, -2.65, 2.65, 4.78]) {
    const [ex, , ez] = f.point(x, 0, 1.87);
    g.cylinder(GRANITE, ex, BASE + .59, ez, .50, 12.38, detail ? 8 : 14, .87);
    f.box(GRANITE, x, BASE + .35, 1.87, 1.21, .68, 1.12);
    f.box(GRANITE, x, 7.73, 1.87, 1.05, .72, 1.09);
    if(detail<2) {
      for(const h of [BASE+1.08,7.44])g.cylinder(GRANITE,ex,h,ez,.61,.23,12);
      if(!detail)for(let j=-4;j<=4;j++){
        const a=j*.34;
        const at=(y,r)=>[x+r*Math.sin(a),y,1.87+r*Math.cos(a)];
        f.beam(PLASTER,at(BASE+1.25,.49),at(7.43,.44),.063);
        f.beam(GRANITE,at(7.59,.48),at(8.06,.7),.12);
      }
    }
  }
  dressedArch(f, GRANITE, 'dark', { y: BASE + .65, width: 3.14, spring: 4.8, rise: 1.08,
    depth: .52, trim: .35, segments: detail ? 5 : 12 });
  framed(f, 0, 10.37, 2.76, 4.15, detail, .29);
  f.box(GRANITE, 0, 16.03, .37, 13.11, .65, 1.00);
  f.profile(GRANITE, 0, 16.57, .41, [[-6.73,0], [0,4.27], [6.73,0]], .91);
  f.profile(PLASTER, 0, 17.03, .90, [[-5.01,0], [0,3.10], [5.01,0]], .16);
  for (const s of [-1,1]) {
    f.beam(GRANITE,[s*6.53,16.63,.45],[0,20.78,.45],.43,.77);
    f.box(GRANITE,s*1.82,BASE+.65,.53,.44,5.03,.82);
    if(detail<2) {
      f.box(GRANITE,s*1.82,BASE+5.33,.68,.77,.32,.93);
      f.box('dark',s*.69,BASE+.68,.61,1.31,4.52,.14);
      for (const h of [BASE+1.11,BASE+3.26])
        f.box(GRANITE,s*.69,h,.69,.89,1.35,.07);
    }
  }
  if(!detail){
    for(let i=-9;i<=9;i++)f.box(GRANITE,i*.635,15.72,.49,.28,.31,.57);
    for(let i=-8;i<=8;i++)f.box(PLASTER,i*.72,8.71,2.51,.34,.47,.21);
    for(let j=0;j<20;j++){
      const a=j*Math.PI/10;
      f.beam(GRANITE,[.46*Math.cos(a),18.09+.46*Math.sin(a),.89],
        [1.35*Math.cos(a),18.09+.94*Math.sin(a),.9],.085);
    }
    f.profile(GRANITE,0,17.74,.99,[[-.58,0],[.58,0],[0,.91]],.19);
  }
  cross(g, GRANITE, ...f.point(0, 20.85, .56), 2.1, .14);
  if (detail !== 2) {
    balustrade(facade(g, 0, FRONT + 2.32), 9.56, detail, 11.07, GRANITE, GRANITE);
    // The four Evangelists stand above their corresponding portico
    // columns. The outer pair of windows returns onto the tower fronts.
    const evangelists=sculpture(g,GRANITE,detail);
    for (const [i,x] of [-4.78,-2.65,2.65,4.78].entries()) {
      f.box(GRANITE,x,9.54,2.05,.94,1.39,.94);
      evangelists.person(x,10.93,FRONT+2.05,2.34,-Math.sign(x)*.21,i);
    }
    evangelists.finish();
    for(const s of [-1,1]){
      framed(f,s*3.59,10.64,1.29,3.54,detail,.27);
      framed(f,s*8.64,10.64,1.42,3.54,detail);
    }
    for (const x of [-4.72, 4.72]) {
      f.box(GRANITE, x, 16.97, .55, 1.29, .45, 1.07);
      if (detail === 0) figure(g, GRANITE, ...f.point(x, 17.42, .71), 2.13);
    }
  }
}

function churchBody(g, detail) {
  volume(g, 'basilica footprint', PLASTER, plan.outline, BASE - .75, 14.1);
  g.box(PLASTER, 0, 14.06, 7.7, 17.3, 2.2, 33.65);
  g.box(PLASTER, 0, 14.06, -5.14, 33.65, 1.8, 8.15);
  hipRoof(g, 'tile', 0, 16.16, 7.06, 17.8, 35.1, 5.4, .94);
  hipRoof(g, 'tile', 0, 15.8, -5.06, 34.05, 8.61, 4.35, .97);
  hipRoof(g, 'tile', .2, 14.15, -20.15, 14.35, 20.2, 3.37, .70);
  if (detail !== 2) for (const wall of outerWalls(g, plan.outline[0])) {
    if (wall.width < 5) continue;
    wall.box(GRANITE, 0, 12.95, .04, wall.width, .38, .52);
    for (const x of [-wall.width / 2 + .49, wall.width / 2 - .49]) {
      wall.box(GRANITE, x, BASE, .07, .68, 17.68, .47);
    }
    for (let x = -wall.width / 2 + 3; x < wall.width / 2 - 2; x += 4.65) {
      framed(wall, x, 6.47, 1.31, 4.36, detail);
    }
  }
}

function adro(g, detail) {
  const { x, z, y } = CONNECTION;
  const halfWidth = 6.8;
  const retainingFootprint = [[x - halfWidth, FRONT], [x + halfWidth, FRONT],
    [x + halfWidth, z], [x - halfWidth, z]];
  volume(g, 'basilica adro', GRANITE, [retainingFootprint], y - 3.2, y);
  for (const side of [-1, 1]) {
    const edge = facade(g, x + (halfWidth - .23) * side, (FRONT + z) / 2, Math.PI / 2);
    balustrade(edge, y, detail, z - FRONT - .19, GRANITE, GRANITE);
  }
}

export function basilicaBomJesus(g, detail = 0) {
  g.weathering={granite:.29, white:.095};
  churchBody(g, detail);
  for (const x of TOWERS) bellTower(g, x, detail);
  centralFacade(g, detail);
  adro(g, detail);
}
