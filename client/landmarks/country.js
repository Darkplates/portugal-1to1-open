import { surfaceBatch } from './landmark-surfaces.js';
import { battlements, figure, hipRoof, portal, series, spandrel } from './geometry.js';
export { pena } from './pena.js';
export { charola, coimbraTower, lighthouse } from './country-icons.js';

function wallLine(g, points, material, wallHeight, depth, spacing = 2.5) {
  for (let i = 1; i < points.length; i++) {
    const [x0, y0, z0] = points[i - 1], [x1, y1, z1] = points[i];
    const distance = Math.hypot(x1 - x0, z1 - z0);
    const yaw = -Math.atan2(z1 - z0, x1 - x0);
    const count = Math.ceil(distance / spacing);
    for (let j = 0; j < count; j++) {
      const t = (j + 0.5) / count;
      const x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, z = z0 + (z1 - z0) * t;
      const skew = Math.abs(y1 - y0) / count;
      g.box(material, x, y - skew / 2, z, distance / count + 0.09, wallHeight + skew / 2, depth, yaw);
      // Separate the coping from the walk. Recess the open walk behind
      // the merlons rather than covering the whole wall with each stone.
      g.box(material, x, y + wallHeight, z, distance / count + .02, .32, depth * .95, yaw);
      g.box(material, x, y + wallHeight + .32, z, distance / count * .52, .94, depth * .64, yaw);
      g.box('sandstone', x, y + wallHeight + 1.26, z, distance / count * .59, .17, depth * .73, yaw);
    }
  }
}

export { mouros } from './mouros.js';

export { batalha } from './batalha.js';
export { convent } from './convent.js';
export { basilicaBomJesus } from './basilica-bom-jesus.js';

export function evoraTemple(g,detail=0) {
  g.weathering={granite:.32,marble:.16};
  // Stagger the joints of the granite podium, keeping its original bounds.
  const courses=detail===2 ? 1 : detail ? 2 : 5;
  for(let j=0;j<courses;j++){
    const y=j*2.8/courses, h=2.8/courses;
    const count=detail===2 ? 1 : detail ? 4 : 9+j%2;
    const depth=25.1/count;
    for(let i=0;i<count;i++) {
      g.box('granite',0,y,-12.55+(i+.5)*depth,15.2,h,depth);
    }
  }
  g.box('granite',0,2.8,0,14.9,.52,24.8);
  const xPositions=series(6,-6.1,12.2/5);
  const zPositions=series(5,-10.8,3.45);
  const columns=[...xPositions.map(x=>[x,zPositions[0]]),
    ...zPositions.slice(1).flatMap(z=>[[-6.1,z],[6.1,z]])];
  const shafts=surfaceBatch(), capitals=surfaceBatch();
  for(const [x,z] of columns) {
    g.box('marble',x,3.32,z,1.54,.36,1.54);
    const at=(a,y,r)=>[x+r*Math.sin(a),y,z+r*Math.cos(a)];
    // Facets alternate crest and channel. Use the same tapered envelope
    // for the plain remote drum, with marble tori at the feet.
    const n=[40,20,10][detail];
    const rows=detail===2 ? [[3.65,.58],[4.05,.48],[9.49,.4]] :
      [[3.65,.59],[3.88,.59],[4.04,.49],[9.32,.39],[9.49,.47]];
    for(let i=0;i<n;i++) {
      const vertex=(k,j)=>{
        const [y,r]=rows[j];
        const channel=!detail && (j===2||j===3) && k%2 ? .049 : 0;
        return at(2*Math.PI*k/n,y,r-channel);
      };
      for(let j=1;j<rows.length;j++) {
        const batch=j<2 ? capitals : shafts;
        batch.face(vertex(i,j-1),vertex(i+1,j-1),vertex(i+1,j),vertex(i,j));
      }
    }
    g.cylinder('marble',x,9.47,z,.5,.81,detail===2?8:12,1.44);
    // Folded acanthus leaves over two staggered whorls. The raised
    // central vein runs from the bell to the curled lip of each leaf.
    for(let row=0;row<2-detail;row++)for(let i=0;i<8;i++){
      const a=(i+row*.5)*Math.PI/4,y=9.49+row*.24;
      const base=at(a,y,.48+row*.075),mid=at(a,y+.36,.71+row*.09);
      const left=at(a-.29,y+.39,.61+row*.095),right=at(a+.29,y+.39,.61+row*.095);
      const tip=at(a,y+.51,.79+row*.065);
      capitals.face(base,mid,left);
      capitals.face(base,right,mid);
      capitals.face(left,mid,tip);
      capitals.face(mid,right,tip);
      capitals.face(left,tip,right);
    }
    g.box('marble',x,10.25,z,1.49,.28,1.49);
  }
  shafts.finish(g,'Tapered granite shafts','granite');
  capitals.finish(g,'Marble bases and acanthus','marble');
  g.box('granite', 0, 10.53, -10.8, 13.66, 0.97, 1.68);
  for (const x of [-6.1, 6.1]) g.box('granite', x, 10.53, -7.35, 1.65, 0.82, 7.3);
}

// Landing levels above the landmark's sampled datum, fitted to the v10 ground
// through the ascent. The final level meets the basilica adro across its sill.
const BOM_JESUS_SECTIONS = [
  { steps: 28, tread: .46, spread: 0, width: 4.7, landing: 4.1,
    levels: [-58.08, -48.08, -40.08, -33.88, -28.48, -21.88, -14.68,
      -9.38, -4.68, -.88, 3.62, 6.92, 10.32] },
  { steps: 24, tread: .42, spread: 7.9, width: 3.7, landing: 4.7,
    levels: [13.92, 20.42, 26.32, 31.42, 35.32, 38.47, 42.02] },
  { steps: 41, tread: .48, spread: 4.85, width: 4.1, landing: 5.6, levels: [52.014] },
];

export function* bomJesusFlights() {
  const length = BOM_JESUS_SECTIONS.reduce((sum, { levels, steps, tread, landing }) =>
    sum + levels.length * (steps * tread + landing), 0);
  let z = -length / 2;
  let y = -65;
  for (const section of BOM_JESUS_SECTIONS) {
    const { steps, tread, spread, width, landing, levels } = section;
    for (const [i, top] of levels.entries()) {
      const last = section === BOM_JESUS_SECTIONS.at(-1);
      const run = steps * tread;
      const centers = spread ? [-spread, spread] : [Math.sin(i * 1.3) * 1.2];
      const rise = (top - y) / steps;
      const paths = centers.map(center => Array.from({ length: steps }, (_, step) => {
        const t = (step + .5) / steps;
        return [center + Math.sign(center) * (spread ? 2.6 : 0) * Math.sin(Math.PI * t),
          y + (step + 1) * rise, z + t * run];
      }));
      yield { z, y, tread, width, paths, top, landing, end: z + run,
        landingWidth: Math.max(9, spread * 2 + width + 2.3), withFountain: spread > 0 && !last, last, i };
      z += run + landing;
      y = top;
    }
  }
}

export function bomJesus(g, detail=0) {
  g.weathering={white:.11,granite:.33};
  // Two opposed flights share each landing in the Baroque stretch. A single
  // route still climbs 573 steps between the portico and the upper adro.
  const flights = [...bomJesusFlights()];
  const { y, z } = flights[0];
  g.box('granite', 0, y - 0.55, z - 1, 8, 0.55, 4.5);
  for (const x of [-3.24, 3.24]) g.box('white', x, y, z - 1, 1.23, 3.02, 1.15);
  spandrel(g, 'white', 0, y + 3.0, z - 1, 5.25, 1.35, 7.7, y + 5.1, 1.15);
  for (const { tread, width, paths, top, landing, end, landingWidth, withFountain, last, i } of flights) {
    for (const path of paths) {
      for (const [x, sy, sz] of path) g.box('granite', x, sy - 4, sz, width, 4, tread);
      for (const side of [-1, 1]) {
        const rail = path.map(([x, py, pz]) => [x + side * width / 2, py + .83, pz]);
        const samples = rail.filter((_, i) => i % 4 === 0 || i === rail.length - 1);
        g.chain('white', samples, .27, .26);
        // Keep the walking surface intact. Omit alternate balusters at
        // range and retain the white string course below the granite cap.
        const lower=samples.map(([x,y,z])=>[x,y-.68,z]);
        g.chain('white',lower,.255,.26);
        const stride=[2,4,8][detail];
        for(const [j,[x,py,pz]] of rail.entries()) {
          if(j%stride && j!==rail.length-1) continue;
          const terminal=!j || j===rail.length-1;
          g.box('granite',x,py-.83,pz,terminal?.34:.2,.79,terminal?.32:.2);
          if(!detail && !last && (terminal || (withFountain && j%4===0))) {
            g.box('granite',x,py-.28,pz,.25,.16,.29);
            if(terminal) g.box('granite',x,py+.09,pz,.44,.17,.41);
          }
        }
      }
    }
    // Treads and landings are solid masonry to below the foot of the wall.
    // A landing starts at the end of its flights without projecting over them.
    const landingZ = end + landing / 2;
    if (last) {
      const key = 'bom-jesus-upper-landing';
      const block = new g.THREE.BoxGeometry(1, 1, 1);
      block.name = key;
      g.primitives.set(key, block);
      g.instance('granite', key, [0, top - 2, landingZ], [landingWidth, 4, landing]);
    } else {
      g.box('granite', 0, top - 4, landingZ, landingWidth, 4, landing);
    }
    if (withFountain) {
      const fountainZ = end + landing * .79;
      // Scrolled stone shoulders and a projecting scalloped basin on
      // the downhill face. Keep the route between flights clear.
      const centre=fountainZ-1.13;
      if(detail!==2) {
        const rim=Array.from({length:detail?7:15},(_,j)=>{
          const a=Math.PI*j/(detail?6:14);
          return [1.71*Math.cos(a),top+.66,centre-.66*Math.sin(a)];
        });
        g.chain('granite',rim,.17,.19);
        for(const s of [-1,1]) {
          g.box('granite',s*2.7,top+3.01,fountainZ,.81,.21,.87);
          g.box('granite',s*2.7,top+3.22,fountainZ,.41,.42,.41);
          if(!detail) {
            const scroll=Array.from({length:18},(_,j)=>{
              const a=j*.34,r=.56-j*.023;
              return [s*(1.77+r*Math.cos(a)),top+1.85+r*Math.sin(a),fountainZ-.68];
            });
            g.chain('granite',scroll,.14,.21);
            g.box('granite',s*2.7,top+3.64,fountainZ,.57,.13,.57);
          }
        }
      }
      g.box('white', 0, top, fountainZ, 6.5, 2.8, 1.3);
      portal(g, 'granite', 'dark', 0, top + .15, fountainZ + .74, 2.6, 1.55, .65);
      const statueX=(i%3-1)*1.15;
      if(!detail) figure(g, 'granite', statueX, top + .2, fountainZ + .96, 1.14);
      else {
        g.box('granite',statueX,top+.2,fountainZ+.84,.42,.88,.44);
        g.box('granite',statueX,top+1.08,fountainZ+.84,.24,.26,.23);
      }
      g.box('white', 0, top + 2.8, fountainZ, 6.8, .24, 1.53);
    }
  }
}

export { fatima } from './fatima-sanctuary.js';

export function guimaraes(g, detail = 0) {
  g.weathering = { granite:.38, sandstone:.29 };
  // Way 346365692, simplified along the curtain behind the mapped interval towers.
  const court = [[15.46, 27.62], [7.76, 26.36], [4.36, 24.87], [-0.70, 21.75],
    [-8.04, 14.23], [-16.25, 2.84], [-18.66, -0.89], [-19.80, -2.75],
    [-22.94, -7.64], [-24.87, -10.24], [-20.72, -12.57], [-14.58, -16.36],
    [-0.13, -24.71], [5.90, -28.50], [9.50, -22.79], [7.82, -21.74],
    [13.22, -11.52], [15.96, -5.94], [17.72, -2.84], [19.03, 6.70],
    [19.24, 11.17], [18.56, 17.20], [19.09, 24.48], [18.63, 28.02], [15.46, 27.62]];
  wallLine(g, court.map(([x, z]) => [x, 0, z]), 'granite', 9.3, 2.0, 2.75);
  const towers = [[15.9, -7.5, 6.6], [4.7, -23.8, 6.6], [-19.5, -17.5, 6.6],
    [-23.3, -4.4, 5.7], [-19.5, 2.1, 4.9], [-8.2, 17.8, 5.4], [16.4, 24.2, 6.6]];
  for (const [x, z, width] of towers) {
    g.box('granite', x, 0, z, width, 8, width);
    g.box('granite', x, 9.87, z, width, 2.33, width);
    g.box('dark', x, 8, z, width-1.1, 1.87, width-1.1);
    for (const sign of [-1,1]) for(const side of [-1,1]) {
      const span=(width-.35)/2;
      g.box('granite',x+side*(span+.35)/2,8,z+sign*(width/2-.28),span,1.87,.56);
      g.box('granite',x+sign*(width/2-.28),8,z+side*(span-.21)/2,.56,1.87,span-.56);
    }
    g.box('sandstone',x,11.91,z,width+.13,.29,width+.13);
    battlements(g, 'granite', x, 12.2, z, width - .3, width - .3, 1.9);
    if (detail === 2) continue;
    for (const s of [-1,1]) {
      const face = s*(width/2+.025);
      for (const y of [7.73,9.87]) {
        g.box('sandstone',x,y,z+face,1.02,.27,.12);
        g.box('sandstone',x+face,y,z,.12,.27,1.02);
      }
      if (!detail) for (const u of [-1,1]) {
        g.box('granite',x+u,11.44,z+face,.44,.74,.36);
        g.box('granite',x+face,11.44,z+u,.36,.74,.44);
      }
    }
  }
  g.box('granite', -2.2, 0, -2.0, 11.15, 7.8, 11.15, .615);
  g.box('sandstone', -2.2, 25.85, -2.0, 11.5, 0.54, 11.5, .615);
  // Merlons and elevated entrance share the surveyed keep's rotated frame.
  const yaw = .615, c = Math.cos(yaw), s = Math.sin(yaw);
  const keep = {
    box(m,x,y,z,w,h,d) {
      g.box(m,-2.2+x*c+z*s,y,-2-x*s+z*c,w,h,d,yaw);
    },
  };
  // Four independent masonry skins leave a metre-deep reveal at the
  // raised doorway and a continuous splay behind each narrow loop.
  keep.box('dark',0,7.8,0,9.21,18.05,9.21);
  for (let side=0;side<4;side++) {
    const turn=side*Math.PI/2, a=Math.cos(turn), b=Math.sin(turn);
    const stone=(m,u,y,v,w,h,d)=>keep.box(m,u*a+v*b,y,v*a-u*b,side%2?d:w,h,side%2?w:d);
    for (const [low,high,opening] of [[7.8,11,side===0?1.87:0],[11,14.7,0],
      [14.7,16.63,.58],[16.63,21.3,0],[21.3,23.23,.58],[23.23,25.85,0]]) {
      const span=side%2?9.19:11.15;
      if (!opening) stone('granite',0,low,5.085,span,high-low,.98);
      else for(const sign of [-1,1]) {
        stone('granite',sign*(span+opening)/4,low,5.085,(span-opening)/2,high-low,.98);
        if (detail<2) stone('sandstone',sign*(opening/2+.115),low,5.44,.23,high-low,.44);
      }
    }
    stone('sandstone',0,24.8,5.57,10.96,.29,.26);
    if (detail<2) for(const y of [14.7,21.3]) {
      stone('sandstone',0,y-.21,5.51,1.31,.21,.42);
      stone('sandstone',0,y+1.93,5.5,1.24,.26,.38);
    }
    if (!detail) for(let j=0;j<21;j++) {
      const y=8.05+j*.78;
      for(const sign of [-1,1])
        stone(j%5===1?'sandstone':'granite',sign*(j%2?4.95:5.12),y,5.55,j%2?1.19:.81,.72,.15);
    }
  }
  battlements(keep,'granite',0,26.38,0,11.23,11.23,2.23,1.12);
  if (detail === 2) return;
  for (const sign of [-1,1]) {
    if (!detail) for (const u of series(6,-4.75,1.9)) {
      keep.box('sandstone',u,25.09,sign*5.6,.41,.76,.47);
      keep.box('sandstone',sign*5.6,25.09,u,.47,.76,.41);
    }
  }
  // Recessed planked door and iron straps.
  if (!detail) {
    for (let i=0;i<8;i++) keep.box('granite',-.805+i*.23,7.82,4.64,.21,3.15,.09);
    for (const y of [8.14,9.22,10.47]) keep.box('dark',0,y,4.71,1.84,.12,.08);
  }
  keep.box('sandstone',0,7.54,5.76,2.73,.26,.84);
  for (const sign of [-1,1]) keep.box('granite',sign*1.1,7.8,5.68,.34,3.22,.42);
  keep.box('sandstone',0,11,5.68,2.62,.39,.45);
}
