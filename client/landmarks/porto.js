import { archedBay } from './tower-bays.js';
import { surfaceBatch } from './landmark-surfaces.js';
import { clock, dressedArch, facade } from './icon-geometry.js';
import { battlements, finial, hipRoof, portal, rose, series, spandrel } from './geometry.js';
import { archivolt, sideBay, belfry, tracery, roofCourses } from './cathedral-bays.js';

export function clerigos(g, detail=0) {
  g.weathering={granite:.31,marble:.16};
  const masonry=surfaceBatch(), backs=surfaceBatch();
  const stages=[
    [0,14.2,10.1],[14.2,13.85,9.7],[28.05,12.35,9.03],
    [40.4,10.37,8.44],[50.77,12.1,7.72],[62.87,6.2,6.62],
  ];
  for(const [j,[y,h,width]] of stages.entries()){
    const top=y+h, d=width/2, open=j>=4;
    g.box('marble',0,top-.56,0,width+.83,.56,width+.83);
    g.box('granite',0,top-.98,0,width+.52,.42,width+.52);
    if(j===0)g.box('granite',0,0,0,width,.75,width);
    if(j===3)g.box('granite',0,y,0,width,h-.98,width);
    for(const s of [-1,1]) for(const t of [-1,1]){
      g.box('granite',s*(d-.45),y,t*(d-.45),.97,h-.9,.97);
      if(!detail) {
        g.box('marble',s*(d-.45),top-1.6,t*(d-.45),1.27,.41,1.27);
        g.box('marble',s*(d-.45),y,t*(d-.45),1.15,.42,1.15);
      }
    }
    for(let i=0;i<4;i++){
      const angle=Math.PI*i/2;
      const wall=facade(g,d*Math.sin(angle),d*Math.cos(angle),angle);
      if(j===3){
        // Four dials below the open belfry, backed by an octagonal boss.
        clock(wall,'granite','marble','dark',{y:45.18,radius:2.04,depth:.11,detail});
        for(const s of [-1,1]) {
          wall.beam('marble',[s*2.52,47.23,.12],[0,48.87,.12],.29,.43);
          wall.box('granite',s*2.33,42.57,.1,.54,4.76,.49);
        }
        wall.box('marble',0,42.22,.08,5.63,.37,.56);
        continue;
      }
      const sill=open ? y+.59 : y+.26*h;
      const span=open ? (j===4?3.42:2.35) : width*.25;
      const spring=open ? (j===4?57.57:65.75) : sill+h*.31;
      const rise=span*.5, n=[10,6,4][detail];
      archedBay(wall,masonry,open?null:backs,width,y,top-.96,sill,span,spring,rise,open ? .89 : .62,n);
      if(open || !detail){
        dressedArch(wall,'marble',null,{y:sill,depth:.09,width:span,spring:spring-sill,
          rise,trim:.22,segments:n});
      }
      wall.box('marble',0,sill-.23,.07,span+.89,.24,.58);
      if(open){
        // Project the stepped pilasters and imposts beyond the jambs.
        for(const s of [-1,1]) {
          const u=s*(span/2+.63);
          wall.box('granite',u,y,.11,.5,h-1.11,.48);
          wall.box('marble',u,spring-.35,.15,.81,.31,.52);
          if(!detail) {
            wall.box('marble',u,y+.26,.14,.8,.41,.53);
            wall.box('granite',u,top-1.57,.14,.73,.47,.53);
          }
        }
        // The narrow gallery and the bell yoke bear on the arch piers.
        wall.box('iron',0,spring-.13,-.45,span+.32,.19,.28);
        wall.box('iron',0,sill+.98,.18,span+.32,.11,.14);
        if(detail!==2) for(const x of series(9,-span/2,span/8)){
          wall.box('iron',x,sill-.02,.18,.073,1.06,.08);
        }
        if(j===4){
          const [x,,z]=wall.point(0,0,-.87);
          g.cylinder('iron',x,54.44,z,1.04,1.75,detail?8:16,.42);
          g.cylinder('iron',x,54.33,z,1.14,.28,detail?8:16);
          wall.box('iron',0,56.12,-.67,.31,1.48,.63);
          if(!detail)wall.box('iron',0,53.87,-.87,.23,.7,.23);
        }
      }
    }
  }
  masonry.finish(g,'Clerigos returned arches','granite');
  backs.finish(g,'Clerigos deep windows','dark');
  for(const x of [-3.6,3.6])for(const z of [-3.6,3.6])finial(g,'marble',x,62.87,z,4,.71);
  g.lathe('granite',0,69.05,0,[[3.52,0],[3.36,.55],[2.77,1.22],[2.23,2.38],
    [1.32,3.09],[.67,3.6]],detail?12:24);
  if(!detail) for(const a of series(8,0,Math.PI/4)){
    const rib=facade(g,0,0,a);
    rib.beam('marble',[0,69.08,3.47],[0,70.28,2.8],.15);
    rib.beam('marble',[0,70.28,2.8],[0,71.45,2.26],.15);
    rib.beam('marble',[0,71.45,2.26],[0,72.58,.73],.15);
  }
  finial(g,'marble',0,72.65,0,2.95,.62);
}

export function portoCathedral(g, detail = 0) {
  g.weathering = { granite:.32, marble:.18 };
  g.box('granite', 0, 0, -6.5, 23, 22.5, 62.5);
  hipRoof(g, 'tile', 0, 22.5, -6.5, 24.7, 63.5, 7.1, 0.86);
  roofCourses(g,detail,true);
  g.box('granite', 0, 0, 24.3, 17.4, 24, 10.5);
  g.profile('granite', [[-8.7, 24], [0, 30], [8.7, 24]], 25, 4.5);
  for (const x of [-12.7, 12.7]) {
    belfry(g,detail,x,true);
    battlements(g, 'granite', x, 31.4, 25.25, 10.25, 12.2, 2.0, 0.86);
    g.lathe('granite', x, 31.4, 25.25, [[4.7, 0], [4.5, 1.05], [3.7, 2.45], [2.65, 3.55], [1, 4.5]], 10);
    finial(g, 'marble', x, 35.9, 25.25, 3.1, 0.69);
  }
  rose(g, 'marble', 'dark', 0, 18.5, 29.63, 3.29);
  tracery(g,detail,true);
  portal(g, 'marble', 'dark', 0, 0.55, 29.6, 5.55, 4.35, 2.75, false, 0.27);
  for (const x of [-10.2, 10.2]) for (const z of series(7, -30, 7.95)) {
    g.box('granite', x * 1.2, 0, z, 1.68, 16, 1.1);
  }
  // Four walkways and courtyard, kept below the cathedral eaves.
  for (const x of [14.1, 38.8]) {
    g.box('granite', x, 0, -12, 4.0, 8.2, 27);
    hipRoof(g, 'tile', x, 8.2, -12, 4.45, 28, 1.95);
  }
  for (const z of [-25.5, 1.5]) {
    g.box('granite', 26.45, 0, z, 26.5, 2.0, 4.0);
    for (const x of series(6, 16.4, 4.0)) {
      g.box('granite', x - 2, 2, z, 0.9, 4.45, 4.0);
      spandrel(g, 'granite', x, 6.45, z, 3.1, 1.25, 4, 8.2, 4, true);
    }
    hipRoof(g, 'tile', 26.45, 8.2, z, 26.5, 4.55, 1.9);
  }
  if (detail === 2) return;
  for (const s of [-1,1]) {
    for (const z of series(6,-26.025,7.95)) sideBay(g,'granite',s*11.5,15.2,z,1.67,4.62,detail);
    for (const z of [23.6,26.9]) sideBay(g,'granite',s*17.95,24.4,z,1.75,3.15,detail);
    for (const y of [10.1,22.94,30.73]) g.box('granite',s*12.7,y,25.25,10.96,.43,13.07);
    for (const y of [5,15.5]) g.box('dark',s*12.7,y,31.59,.48,2.7,.16);
    g.box('granite',s*4.25,.25,29.96,1.02,8.52,.98);
    g.box('marble',s*4.25,8.77,29.96,1.44,.55,1.26);
    g.beam('granite',[s*7.26,24,29.61],[0,29.32,29.61],.54);
    if (!detail) for (const z of series(5,-22,5)) sideBay(g,'granite',40.8,3,z,2.1,2.76,detail);
  }
  // Bring the recessed pediment out to meet the west wall.
  g.profile('granite',[[-7.45,24],[0,29.47],[7.45,24]],28.34,2.41);
  g.box('granite',0,9.3,29.96,10.8,.58,1.57);
  archivolt(g,'granite',6.5,4.9,3.2,29.88,.38);
  if (!detail) {
    g.box('granite',0,10,29.93,6.45,.31,1.39);
    for (const x of series(13,-3,.5)) g.box('marble',x,10.31,30.46,.16,1.13,.21);
    g.box('granite',0,11.44,30.46,6.5,.23,.36);
    g.box('marble',0,29.4,29.27,.25,2.2,.27);
    g.box('marble',0,30.65,29.27,1.48,.24,.28);
    for (const x of series(9,-6.4,1.6)) g.box('granite',x,23.91,29.31,.84,.83,.57);
  }
}

export function casaDaMusica(g, detail = 0) {
  g.weathering = { concrete:.14 };
  g.facets([
    [-24, 0, -17], [17, 0, -17], [21, 0, 13], [-13, 0, 16],
    [-30, 13, -9], [18, 12, -23], [32, 14, 8], [-15, 12, 24],
    [-23, 28, -11], [10, 37, -10], [21, 32, 9], [-9, 31, 16],
  ], [
    ['concrete', 0, 3, 2, 1], ['concrete', 0, 1, 5, 4], ['concrete', 1, 2, 6, 5],
    ['concrete', 2, 3, 7, 6], ['concrete', 3, 0, 4, 7],
    ['concrete', 4, 9, 8], ['concrete', 5, 6, 10, 9], ['concrete', 7, 4, 8, 11],
    ['concrete', 8, 9, 10, 11],
  ]);
  // The main auditorium spans both front facets. Its opposite end
  // is the triangular plane 4/5/9. Retain the perimeter of each face.
  const mix = (a,b,t) => a.map((v,i) => v + (b[i]-v)*t);
  function curtain(a,b,c,sign,low,high,d=c) {
    const at = (u,v,offset) => {
      const p = mix(mix(a,b,u),mix(c,d,u),v);
      p[2] += sign*offset;
      return p;
    };
    // Rebuild the triangular wall around a void. Each corrugation returns
    // to the concrete at its ends, so even oblique views see a deep reveal.
    const recess = -.94;
    const face = (m,...p) => g.facets([...p,[0,16,0]],[[m,...p.map((_,i)=>i)]]);
    const left = sign>0 ? .14 : .055, right = 1-left;
    const corner = (u,v) => at(u,v,0);
    face('concrete',a,b,corner(1,low),corner(0,low));
    if (c===d) face('concrete',corner(0,high),corner(1,high),c);
    else face('concrete',corner(0,high),corner(1,high),d,c);
    for (const [u,v] of [[0,left],[right,1]]) {
      face('concrete',corner(u,low),corner(v,low),corner(v,high),corner(u,high));
    }
    for (const u of [left,right]) {
      const jamb=[corner(u,low),corner(u,high),at(u,high,recess),at(u,low,recess)];
      g.facets([...jamb,at(.5,.4,-.4)],[['concrete',0,1,2,3]]);
      g.beam('dark',at(u,low,-.45),at(u,high,-.45),.23,.27);
    }
    const folds = [48,24,8][detail];
    let previous;
    for (let i=0;i<=folds;i++) {
      const u = left + (right-left)*i/folds;
      const depth = i%2 ? -.52 : recess;
      const edge = [at(u,low,depth),at(u,high,depth)];
      if (previous) {
        // Each fold has its own interior reference for outward normals.
        const inside = [...edge[0]];
        inside[2] -= 2*sign;
        g.facets([...previous,...edge,inside],[['glass',0,2,3,1]]);
        for (const [k,v] of [low,high].entries()) {
          const lip = [previous[k],edge[k],corner(u,v),corner(u-(right-left)/folds,v)];
          g.facets([...lip,at(u,v===low?-.2:1,0)],[['concrete',0,1,2,3]]);
        }
      }
      previous = edge;
      if (detail < 2 && i%4 === 0) g.beam('dark',...edge,.14);
    }
    for (const v of [low,high]) g.beam('concrete',at(left,v,-.13),at(right,v,-.13),.54);
    if (!detail) for (const v of [.31,.49]) g.beam('dark',at(left,v,-.52),at(right,v,-.52),.12);
  }
  curtain([-30,13,-9],[18,12,-23],[10,37,-10],-1,.09,.65);
  curtain([-15,12,24],[32,14,8],[-9,31,16],1,.15,.86,[21,32,9]);
  // Parallel rooflights on the pitched west roof triangle (8,10,11).
  const roof = (u,v) => [-23+44*u+14*v,28+4*u+3*v,-11+20*u+27*v];
  for (let i=0;i<5;i++) {
    const v=.12+.103*i;
    const corners=[roof(.09,v),roof(.37,v),roof(.37,v+.069),roof(.09,v+.069)];
    const top=corners.map(([x,y,z])=>[x,y+.32,z]);
    g.facets([...corners,...top],[['glass',4,5,6,7],['dark',0,1,5,4],['dark',2,3,7,6],
      ['concrete',0,3,7,4],['concrete',1,2,6,5]]);
    if (!detail) for (let j=1;j<6;j++) {
      const u=.09+.28*j/6;
      g.beam('concrete',...[v,v+.069].map(t=>{const p=roof(u,t);p[1]+=.32;return p}),.12);
    }
  }
  for (let row = 0; row < 7; row++) g.box('concrete', -6, row * 0.25, 15 + row * 0.9, 24 - row, 0.25, 5);
  g.box('dark', -6, 1.12, 16, 10.5, 2.9, 0.44);
  if (detail === 2) return;
  // Sloping entrance wall projects well beyond the stair centreline.
  g.box('dark',-6,1.75,18.64,11.2,3.7,.65);
  for (const x of series(6,-10.5,1.8)) g.box('glass',x,1.8,19.01,1.66,3.42,.13);
  for (const x of series(7,-11.4,1.8)) g.box('concrete',x,1.75,19.09,.12,3.7,.44);
  for (const x of [-11.6,-.4]) g.box('dark',x,1.75,19.31,.26,3.7,1.59);
  g.box('dark',-6,5.29,19.92,12,.16,.34);
  g.box('concrete',-6,5.45,18.52,12.2,.38,3.45);
  if (!detail) for (const x of [-14,2]) {
    for (let i=0;i<=6;i+=2) g.box('dark',x,.25*(i+1),15+i*.9,.066,1,.066);
    g.beam('dark',[x,1.25,15],[x,2.75,20.4],.092);
  }
}
