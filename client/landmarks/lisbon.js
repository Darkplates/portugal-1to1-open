import { archCurve, battlements, finial, hipRoof, portal, rose, series, spandrel } from './geometry.js';
import { archivolt, sideBay, belfry, tracery, roofCourses } from './cathedral-bays.js';
import { sculpture, attic, procession } from './monument-carving.js';

export { belem } from './belem-tower.js';

export { jeronimos } from './jeronimos.js';

export function descobrimentos(g, detail = 0) {
  g.weathering={ lioz:.26, marble:.17 };
  g.box('marble', 0, 0, 0, 20, 1.4, 46);
  g.profile('lioz', [[-19.6, 1.4], [23, 1.4], [23, 9.2], [13, 12], [4, 28],
    [-2, 49], [-10, 55], [-14, 53], [-14, 10], [-19.6, 8.4]], 0, 11, -Math.PI / 2);
  for(const s of [-1,1])g.box('lioz',s*3.47,1.4,-20.3,4.06,5.63,1.4);
  g.profile('lioz',[[-21,7.03],[-19.6,7.03],[-19.6,8.4],[-21,8]],0,11,-Math.PI/2);
  g.box('dark',0,1.4,-19.62,2.88,5.63,.13);
  if(detail<2){
    for (const x of [-1.34,0,1.34])g.box('marble',x,1.4,-19.78,.11,5.63,.28);
    g.box('marble',0,5.49,-19.78,2.88,.16,.28);
    for(const s of [-1,1])g.box('marble',s*1.61,1.4,-21.04,.34,5.81,.38);
    g.box('marble',0,7.21,-21.04,3.56,.31,.38);
  }
  g.profile('marble', [[-14, 12], [-14, 52], [-8, 56], [0, 47], [5, 35],
    [1, 36], [-3, 47]], 0, 3.5, -Math.PI / 2);
  for (const side of [-1, 1]) {
    g.profile('lioz', [[-16, 1.4], [22, 1.4], [22, 8], [12, 9], [-3, 21], [-16, 26]],
      0, 3.8, -Math.PI / 2, side * 6.3);
  }
  procession(g,detail);
  g.box('marble', 0, 13, -14.05, 0.96, 17.8, 0.65);
  g.box('marble', 0, 24.7, -14.06, 6.35, 0.79, 0.66);
}

export { cristoRei } from './cristo-rei.js';

export function santaJusta(g,detail=0) {
  g.weathering={iron:.16,granite:.22};
  const x0 = -3.1, x1 = 3.1, z0 = -2.65, z1 = 2.65;
  g.box('granite', 0, 0, 0, 7.7, 1.1, 6.9);
  for (const x of [x0, x1]) for (const z of [z0, z1]) {
    g.box('iron', x, 0.85, z, 0.42, 37.6, 0.42);
    finial(g, 'iron', x, 37.5, z, 3.3, 0.52);
  }
  for (let y = 1.1; y < 36; y += 4.05) {
    for (const z of [z0, z1]) {
      g.beam('iron', [x0, y, z], [x1, y + 3.95, z], 0.14);
      g.beam('iron', [x1, y, z], [x0, y + 3.95, z], 0.14);
      g.beam('iron', [x0, y, z], [x1, y, z], 0.24);
    }
    for (const x of [x0, x1]) {
      g.beam('iron', [x, y, z0], [x, y + 3.95, z1], 0.12);
      g.beam('iron', [x, y, z1], [x, y + 3.95, z0], 0.12);
      g.beam('iron', [x, y, z0], [x, y, z1], 0.2);
    }
  }
  for (const s of [-1,1]) {
    const z=1.6*s;
    // Open side lights on both cars. Vertical guides link the cabins to
    // the headframe instead of leaving them suspended inside the lattice.
    g.box('iron',0,18.5,z-s*.18,3.2,3.5,2.19);
    g.box('iron',0,18.5,z+s*1.09,3.2,.8,.37);
    g.box('iron',0,21.13,z+s*1.09,3.2,.87,.37);
    for(const t of [-1,1]) {
      g.box('iron',t*1.4,19.3,z+s*1.09,.4,1.83,.37);
      g.box('iron',t*1.65,1.1,z,.16,30,.19);
      if(detail!==2) g.box('iron',t*.41,19.3,z+s*1.14,.072,1.83,.14);
    }
    g.box('glass',0,19.3,z+s*.95,2.4,1.83,.09);
  }
  g.box('iron', 0, 31, 0, 8.2, 0.75, 7.2);
  g.box('iron', -15, 31, 0, 22, 0.62, 3.5);
  for (const z of [-1.72, 1.72]) {
    for (const x of series(13, -26, 22 / 12)) g.box('iron', x, 31.52, z, 0.075, 1.4, 0.075);
    g.box('iron', -15, 32.8, z, 22, 0.15, 0.08);
  }
  // Cut a stair well through the viewing deck. Split the two landings
  // around the central newel so the flight actually reaches the roof.
  const cx=1.53, radius=1.31, left=cx-radius, right=cx+radius;
  g.box('iron',(left-4.75)/2,37.4,0,left+4.75,.8,8.2);
  g.box('iron',(4.75+right)/2,37.4,0,4.75-right,.8,8.2);
  for(const s of [-1,1]) {
    g.box('iron',cx,37.4,s*(4.1+radius)/2,2*radius,.8,4.1-radius);
    g.box('iron',0,39.55,s*3.8,9.1,.17,.3);
    g.box('iron',s*4.25,39.55,0,.3,.17,7.9);
    g.box('iron',0,37.18,s*3.99,9.32,.26,.21);
    g.box('iron',s*4.63,37.18,0,.21,.26,8.1);
    // Cantilevered gallery brackets spring from the corner posts.
    for(const t of [-1,1]) {
      g.beam('iron',[s*3.1,35.63,t*2.65],[s*4.58,37.47,t*3.98],.22);
      if(!detail) g.beam('iron',[s*3.1,36.03,t*2.65],[s*3.1,37.47,t*3.89],.14);
    }
  }
  g.box('iron',cx,31.72,0,.28,7.48,.28);
  const steps=[34,24,16][detail];
  const rail=[];
  for(let j=0;j<=steps;j++) {
    const a=4*Math.PI*j/steps, y=31.75+6.45*j/steps;
    const point=r=>[cx+Math.sin(a)*r,y,Math.cos(a)*r];
    const end=point(j===steps ? 1.42 : 1.19);
    const reach=j===steps ? 1.42 : 1.19;
    const [x,,z]=point(reach/2);
    g.box('iron',x,y-.15,z,detail===2?.41:.27,.15,reach,a);
    rail.push([end[0],y+1,end[2]]);
    if(!detail || j%2===0) g.box('iron',end[0],y-.14,end[2],.085,1.14,.085);
  }
  g.chain('iron',rail,.085);

  for (const x of series(9, -4.25, 1.0625)) for (const z of [-3.8, 3.8]) g.box('iron', x, 38.1, z, 0.11, 1.55, 0.11);
  for (const z of series(7, -3.8, 7.6 / 6)) for (const x of [-4.25, 4.25]) g.box('iron', x, 38.1, z, 0.11, 1.55, 0.11);
  // The lookout is open to the sky above the pierced balustrade.
  g.box('iron', -1.85, 38.2, 0, 2.8, 3.45, 3.15);
  hipRoof(g, 'iron', -1.85, 41.65, 0, 3.1, 3.6, 2.45);
  finial(g, 'iron', -1.85, 44.1, 0, 0.9, 0.19);
}

export function liftDetails(g, detail) {
  // The pierced iron arch heads spring from paired uprights and meet
  // the existing horizontal landing beams at their apex.
  for (const sign of [-1,1]) {
    const z = sign*2.71;
    for (const top of series(8,5.27,4.05)) {
      for (const centre of [-1.55,1.55]) {
        const head = archCurve(3.1,1.92,true,detail ? 6 : 12)
          .map(([dx,y]) => [centre+dx,top-1.92+y,z]);
        g.chain('iron',head,.118);
        if (!detail) for (const side of [-1,1]) {
          const x = centre+side*.78;
          // Trefoil spandrel ring hung directly below the crossbar.
          g.chain('iron',series(11,0,Math.PI/5).map(a =>
            [x+.32*Math.sin(a),top-.38+.32*Math.cos(a),z]),.075);
        }
      }
      g.box('iron',0,top-4.05,z,.18,4.06,.22);
      for (const x of [-3.1,0,3.1]) g.box('iron',x,top-2.03,z,.41,.19,.36);
    }
    for (const x of [-3.1,3.1]) for (const y of series(9,1.02,4.05)) {
      g.box('iron',x,y,sign*2.65,.66,.29,.66);
    }
    if (detail) continue;
    for (const x of series(12,-26,22/12)) {
      const end = x+22/12;
      g.chain('iron',[[x,31.62,sign*1.72],[(x+end)/2,32.87,sign*1.72],
        [end,31.62,sign*1.72]],.07);
    }
    for (const x of series(8,-4.25,1.0625)) {
      const points = archCurve(1.0625,.81,true,8).map(([dx,y]) =>
        [x+.53125+dx,38.79+y,sign*3.8]);
      g.chain('iron',points,.091);
    }
  }
}

export function ruaAugusta(g, detail = 0) {
  g.weathering={lioz:.26,marble:.21};
  const z = 0;
  spandrel(g, 'lioz', 0, 10.25, z, 8.8, 4.4, 24, 21.3, 9.5);
  for (const x of [-8.2, 8.2]) g.box('lioz', x, 0, z, 7.6, 10.27, 9.5);
  for (const x of [-10, -6.45, 6.45, 10]) {
    g.box('marble', x, 0, 5.02, 2.15, 3.3, 2.0);
    g.cylinder('marble', x, 3.3, 5.02, 0.74, 14.37, 14, 0.79);
    g.box('marble', x, 17.6, 5.02, 1.65, 0.83, 1.66);
    g.box('lioz',x,18.42,5.01,1.86,2.46,1.73);
  }
  for (const y of [18.4, 19.6, 21.4]) g.box('marble', 0, y, 0, 25, 0.5, 10.15);
  g.box('lioz', 0, 21.85, 0, 13.8, 3.15, 7.3);
  g.box('marble', 0, 24.75, 0, 14.65, 0.48, 7.85);
  rose(g, 'marble', 'dark', 0, 17.35, 4.83, 1.14);
  attic(g,detail);
  g.chain('marble', archCurve(8.8, 4.4).map(([x, y]) => [x, 10.25 + y, 4.86]), 0.27, 0.27, true);
  if (detail === 2) return;
  // Street clock on the north elevation, framed attic on the square.
  const dial = series(32, 0, Math.PI / 16).map(a => [1.32 * Math.sin(a), 17 + 1.32 * Math.cos(a)]);
  g.profile('marble', dial, -4.87, .3);
  for (const [dx,dy] of [[-.64,.42],[.46,.92]]) g.beam('dark', [0,17,-5.06], [dx,17+dy,-5.06], .09);
  for (const x of [-10,-6.45,6.45,10]) {
    for (const y of [3.3,17.1]) g.cylinder('marble', x,y,5.02,.92,.35,14);
  }
  for (const y of [22.12,24.34]) g.box('marble',0,y,3.7,12.7,.19,.25);
  if (detail) return;
  for (const a of series(12,0,Math.PI/6)) {
    const tick = r => [r*Math.sin(a),17+r*Math.cos(a),-5.04];
    g.beam('dark',tick(1),tick(1.22),.08);
  }
  for (const a of series(19,.09,(Math.PI-.18)/18)) {
    const joint = r => [r*Math.cos(a),10.25+r*Math.sin(a),4.87];
    g.beam('marble',joint(4.55),joint(5.14),.12);
  }
  // Paired laurel branches around the central shield.
  g.profile('marble',[[-.83,24.12],[.83,24.12],[.76,23],[0,22.53],[-.76,23]],3.82,.42);
  for (const sign of [-1,1]) for (let i=0;i<7;i++) {
    const x = sign*(1.12+i*.48), y = 22.65+i*.15;
    g.beam('marble',[x,y,3.8],[x+sign*.61,y+.37,3.81],.21);
  }
}

export function lisbonCathedral(g, detail = 0) {
  g.weathering = { lioz:.27, marble:.19 };
  g.box('lioz', 0, 0, -6.5, 20, 20, 55);
  hipRoof(g, 'tile', 0, 20, -6.5, 20.8, 55.8, 7, 0.89);
  roofCourses(g,detail,false);
  g.box('lioz', 0, 0, -14, 37, 11, 35);
  hipRoof(g, 'tile', 0, 11, -14, 37.7, 36, 4);
  g.cylinder('lioz', 0, 0, -33, 11.6, 16, 8, 1, Math.PI / 8);
  g.cylinder('tile', 0, 16, -33, 12.15, 5.6, 8, 0.08, Math.PI / 8);
  g.box('lioz', 0, 0, 17.2, 17.2, 24.3, 9.7);
  for (const x of [-11.4, 11.4]) {
    belfry(g,detail,x,false);
    battlements(g, 'marble', x, 34.15, 16.7, 9.4, 10.5, 1.9, 1.35);
    g.box('marble', x, 23.55, 16.7, 10, 0.53, 11.1);
  }
  portal(g, 'marble', 'dark', 0, 0.45, 22.14, 5.6, 3.8, 2.8, false, 0.29);
  portal(g, 'lioz', 'dark', 0, 0.45, 22.05, 7.3, 4.02, 3.35, false, 0.29);
  rose(g, 'marble', 'dark', 0, 17.6, 22.19, 3.65);
  tracery(g,detail,false);
  for (const x of [-18.65, 18.65]) for (const z of series(7, -28, 4.4)) {
    g.box('lioz', x, 0, z, 1.8, 12.25, 1.25);
  }
  if (detail === 2) return;
  for (const s of [-1,1]) {
    for (const z of series(8,-27,5.2)) sideBay(g,'lioz',s*10,14.25,z,1.32,3.55,detail);
    for (const z of series(6,-25.8,4.4)) sideBay(g,'lioz',s*18.5,4.5,z,1.14,4.3,detail);
    const x = s*11.4;
    sideBay(g,'marble',s*16.2,25.7,16.7,2.64,4.4,detail);
    g.box('lioz',x,33.38,16.7,10.05,.48,11.1);
    for (const y of [6,15]) g.box('dark',x,y,22.09,.36,2.6,.15);
    if (!detail) for (const dx of [-3.74,3.74]) {
      g.box('lioz',x+dx,.1,22.14,.86,23.45,.54);
      g.box('marble',x+dx,22.92,22.19,1.14,.45,.6);
    }
  }
  g.box('marble',0,10.6,22.14,13.3,.52,.65);
  archivolt(g,'lioz',8.24,4.48,3.87,22.35,.42);
  if (!detail) {
    archivolt(g,'marble',6.43,4.36,3.06,22.48,.29);
    g.chain('lioz',series(33,0,Math.PI/16).map(a => [4.1*Math.sin(a),17.6+4.1*Math.cos(a),22.32]),.34);
    for (const x of series(13,-6,.99)) g.box('lioz',x,10,22.2,.37,.6,.51);
  }
}

export function vascoTower(g, detail = 0) {
  g.weathering = { white:.08 };
  g.cylinder('white', 0, 0, 0, 4.6, 118, 20, 0.87);
  g.lathe('white', 0, 0, 0, [[4.1, 112], [10.6, 115], [13.9, 119], [13.9, 120.3],
    [13.8, 127.6], [14.3, 129], [12.4, 131], [6.8, 132], [0, 132]], 28);
  g.cylinder('glass', 0, 120.3, 0, 14.0, 7.3, 28, 1.015);
  g.cylinder('white', 0, 131, 0, 0.77, 14, 12, 0.15);
  g.box('white', -9.5, 0, -10.6, 29, 5.4, 36);
  g.box('glass', -10, 5.4, -10.6, 25, 63.6, 20.8);
  // The hotel roof steps back from the mast. Recess the service floor
  // between the extended horizontal fins and cap it with a pitched screen.
  g.box('white',-10,68.87,-10.6,25.69,.56,21.14);
  g.box('glass',-10,69.43,-11.2,22.4,2.95,16.9);
  g.box('white',-10,72.38,-11.2,23.1,.38,17.6);
  g.facets([[-21.45,72.76,-19.9],[1.45,72.76,-19.9],[1.45,72.76,-2.5],[-21.45,72.76,-2.5],
    [-19,76.8,-18],[-1,75.2,-18]],[
    ['glass',0,1,5,4],['white',1,2,5],['white',2,3,4,5],['white',3,0,4]]);
  // Glazed lift track follows the taper on the river side of the mast.
  for(const s of [-1,1]) {
    g.beam('white',[s*1.38,5.4,4.32],[s*1.38,114,3.8],.44);
    g.beam('glass',[s*.64,5.4,4.73],[s*.64,114,4.13],1.22,.72);
    if(detail<2) for(const y of series(23,7,4.6))
      g.box('white',s*.69,y,4.91-y*.0055,1.44,.17,.46);
  }
  // Radiating outriggers beneath the observation deck and a deep eave
  // over the glass. Use the same polygon stations as the lathed shell.
  for (let i=0;i<28;i++) {
    const a=i*Math.PI/14, b=(i+1)*Math.PI/14;
    const at=(t,r,y)=>[Math.sin(t)*r,y,Math.cos(t)*r];
    g.beam('white',at(a,14.04,127.6),at(b,14.04,127.6),.39);
    if(detail===2)continue;
    g.beam('glass',at(a,13.89,119.78),at(b,13.89,119.78),.41);
    g.beam('white',at(a,5.1,112.52),at(b,12.42,118.19),.41);
    if(!detail) {
      g.beam('white',at(a,13.05,130.3),at(a,7.2,132),.26);
      g.beam('white',at(a,13.95,122.04),at(b,13.95,122.04),.2);
    }
  }
  for (const y of series(16, 6.4, 4)) g.box('white', -10, y, -10.6, 25.7, 0.38, 21.2);
  for (const x of series(9, -22.4, 3.1)) g.box('white', x, 5.4, -0.05, 0.42, 63.6, 0.47);
  for (const z of [-4.0, 4.0]) {
    const bow = [[5, 0, z], [15, 17, z], [20.2, 41, z], [22.8, 64, z], [23, 86, z],
      [19.9, 105, z], [14.2, 117, z], [6.6, 126, z]];
    g.chain('white', bow, 1.26, 1.22);
    for (const [x, y] of bow.slice(1, -1)) g.beam('cable', [x, y, z], [1, 127, z * 0.3], 0.16, 0.16, true);
    if (detail < 2) for (const [x,y] of bow.slice(1,-1)) {
      if (z > 0) g.beam('white',[x,y,-4],[x,y,4],.42);
      if (!detail && y > 40) g.beam('white',[4,y,z*.45],[x,y,z],.33);
    }
  }
  if (detail === 2) return;
  // Carry the hotel grid round the exposed end and rear face.
  for (const x of series(9,-22.4,3.1)) g.box('white',x,5.4,-21.04,.28,63.6,.38);
  for (const z of series(7,-20.6,3.32)) g.box('white',-22.55,5.4,z,.39,63.6,.29);
  for (const a of series(28,0,Math.PI/14)) {
    const point = (r,y) => [r*Math.sin(a),y,r*Math.cos(a)];
    g.beam('white',point(14.03,120.3),point(14.32,127.6),.21);
    if (!detail) g.beam('white',point(4.3,112.3),point(13.9,119),.26);
  }
  if (!detail) {
    for (const y of [120.3,127.6,129]) {
      g.chain('white',series(29,0,Math.PI/14).map(a => [14.32*Math.sin(a),y,14.32*Math.cos(a)]),.23);
    }
    for (const x of [-19,-12,-5]) g.box('glass',x,.4,7.44,6.4,4.45,.18);
  }
}

export function camoes(g, detail = 0) {
  g.weathering={granite:.32,lioz:.22};
  const writers=sculpture(g,'lioz',detail), poet=sculpture(g,'bronze',detail);
  const yaw = Math.PI / 8;
  g.cylinder('granite', 0, 0, 0, 4.8, 0.33, 8, 1, yaw);
  g.cylinder('granite', 0, 0.33, 0, 4.47, 0.34, 8, 1, yaw);
  g.cylinder('granite', 0, 0.67, 0, 4.16, 0.38, 8, 1, yaw);
  g.cylinder('lioz', 0, 1.05, 0, 3.43, 1.12, 8, 0.94, yaw);
  g.cylinder('lioz', 0, 2.17, 0, 2, 4.4, 8, 0.65, yaw);
  g.cylinder('lioz', 0, 6.57, 0, 1.73, 0.53, 8, 0.94, yaw);
  for (const [i, angle] of series(8, yaw, Math.PI / 4).entries()) {
    const x = 2.68 * Math.sin(angle), z = 2.68 * Math.cos(angle);
    g.cylinder('granite', x, 2.09, z, 0.56, 0.25, 8);
    writers.person(x,2.34,z,1.77+(i%3)*.08,angle+(i%2 ? .13 : -.13),i,i%3===0);
    if(detail<2)g.cylinder('lioz',x,2.19,z,.57,.15,8,1.08);
  }
  writers.finish();
  poet.person(0,7.1,0,3.9,0,0);
  poet.finish();
  // Mantle, bound pages, and the laurel wreath above the brow.
  g.profile('bronze',[[-.64,9.96],[.58,9.96],[.83,7.86],[-.92,7.26]],-.36,.33);
  g.box('bronze',.38,9.49,.66,.68,.88,.18,-.21);
  if(detail<2) {
    g.box('bronze',.38,9.53,.71,.74,.12,.19,-.21);
    for(const s of [-1,1]) for(let i=0;i<7;i++){
      const a=s*(i+.1)*.32;
      const p=(r,y)=>[r*Math.sin(a),y,r*Math.cos(a)];
      g.beam('bronze',p(.25,10.68),p(.43,10.82),.11);
    }
    for(const y of [2.26,6.43,6.92])g.cylinder('granite',0,y,0,y<3?2.06:1.75,.12,8,1,yaw);
  }
}
