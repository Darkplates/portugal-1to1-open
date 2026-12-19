import { walls, roof } from './w342-envelopes.js';
import { groundedBase, groundedCoping } from './wall-terrain.js';
import { roofed } from './wave4-geometry.js';
import { sculpture } from './w342-monuments.js';
import { SIDES, solid, circle, quad, series, triangle } from './geometry.js';

export { jorge, palmela } from './w342-hilltowns.js';

function horse(g, key, x, y, z, height) {
  const s = height / 3.75;
  g.ball(key, x, y + 1.88 * s, z, 0.56 * s, 0.69 * s, 1.49 * s);
  g.ball(key, x, y + 1.79 * s, z - 1.15 * s, 0.5 * s, 0.62 * s, 0.61 * s);
  g.beam(key, [x, y + 1.9 * s, z + 0.83 * s], [x, y + 3.04 * s, z + 1.23 * s], 0.53 * s, 0.49 * s, true);
  g.ball(key, x, y + 3.04 * s, z + 1.54 * s, 0.30 * s, 0.35 * s, 0.56 * s);
  g.ball(key, x, y + 2.88 * s, z + 1.92 * s, 0.24 * s, 0.21 * s, 0.24 * s);
  for (const t of SIDES) {
    g.beam(key, [x + t * 0.19 * s, y + 3.18 * s, z + 1.48 * s],
      [x + t * 0.15 * s, y + 3.58 * s, z + 1.3 * s], 0.11 * s, 0.1 * s);
    for (const d of SIDES) {
      const raised = t === 1 && d === 1;
      g.chain(key, [[x + t * 0.36 * s, y + 1.75 * s, z + d * 0.99 * s],
        [x + t * 0.39 * s, y + 0.79 * s, z + (d * 0.81 + 0.18) * s],
        [x + t * 0.43 * s, y + (raised ? 0.5 : -0.02) * s, z + (d + (raised ? 0.48 : 0.07)) * s]],
      0.158 * s, 0.16 * s, true);
    }
  }
  g.chain(key, [[x, y + 1.77 * s, z - 1.31 * s], [x + 0.14 * s, y + 1.29 * s, z - 1.82 * s],
    [x + 0.28 * s, y + 0.55 * s, z - 1.84 * s]], 0.13 * s, 0.19 * s, true);
}


export function jose(g,[p],h) {
  // Retain all four projections of the surveyed pavement.
  solid(g,p,'lioz',0,.32,'marble');
  const n=[8,14,24][g.detail];
  g.lathe('lioz',0,.32,0,[[4.52,0],[4.52,.29],[4.27,.29],[4.27,.57],[4,.57],
    [4,.85],[3.57,1.08],[3.57,1.48],[3.01,1.84],[2.28,5.86],[2.76,6.21],
    [2.76,6.53],[2.5,6.53],[2.5,6.79],[0,6.79]],n);
  for(const s of SIDES) {
    g.box('lioz',s*3.59,.32,0,2.1,1.37,3.55);
    sculpture(g,'marble',s*3.69,1.69,.67,3.18,s);
    g.ball('marble',s*3.95,2.31,-.67,.76,.76,1.33);
    if(g.detail) {
      g.ball('marble',s*4.29,3.18,-1.23,.54,.67,.67);
      g.chain('marble',[[s*4.41,3,-1.47],[s*4.6,2.54,-1.93],[s*4.48,1.96,-1.67]],.25);
      g.ball('bronze',0,4.36,s*2.56,.86,1.05,.24);
      g.ball('lioz',0,4.36,s*2.74,.61,.8,.16);
    }
  }
  g.box('bronze',0,7.11,0,2.6,.29,4.2);
  horse(g,'bronze',0,7.4,0,4.6);
  sculpture(g,'bronze',0,9.82,-.25,h-9.82,1);
  if(g.detail) for(const s of SIDES) {
    g.chain('bronze',[[s*.34,10.97,.1],[s*.76,10.36,.26],[s*.77,9.42,.82]],.29,.31,true);
    g.chain('bronze',[[s*.39,11.91,.37],[s*.49,11.28,1.37],[s*.24,11,2.37]],.067);
  }
  g.beam('bronze',[1.36,12.16,.33],[1.24,12.49,1.97],.11);
}

function fountain(g,p) {
  const [x,z]=p.at,n=[8,12,22][g.detail];
  solid(g,p,'lioz',0,.51,'marble');
  g.cylinder('glass',x,.51,z,6.83,.08,n);
  g.lathe('lioz',x,.51,z,[[7.11,0],[7.11,.26],[6.79,.26],[6.79,0]],n);
  g.lathe('bronze',x,.59,z,[[2.71,0],[2.35,.35],[1.44,.51],[.82,1.66],
    [2.72,2.31],[2.72,2.53],[.64,2.53],[.42,3.47],[1.51,3.89],[1.51,4.12],
    [.34,4.12],[.19,4.89],[0,5.11]],n);
  if(!g.detail) return;
  for(const a of circle(g.detail===2 ? 8 : 4,a=>a)) {
    const pos=(r,y,w=0)=>[x+r*Math.cos(a)-w*Math.sin(a),y,z+r*Math.sin(a)+w*Math.cos(a)];
    g.beam('bronze',pos(2.13,.79),pos(1.37,2.59),.49,.54,true);
    // Thin sheet from the lower lip into the pool.
    const jet=(t,s)=>pos(2.58+3.12*t,3.07+1.67*t-4.16*t*t,s*.059);
    const cuts=g.detail===2 ? 6 : 3;
    for(let i=0;i<cuts;i++) {
      const t=i/cuts,u=(i+1)/cuts;
      quad(g,'glass',jet(t,-1),jet(t,1),jet(u,1),jet(u,-1));
    }
  }
}

export function rossioSquare(g,[p,...basins],h) {
  const n=[8,12,20][g.detail];
  solid(g,p,'lioz',0,.46,'marble');
  g.box('lioz',0,.46,0,6.59,.46,6.59);
  g.box('marble',0,.92,0,6.14,.42,6.14);
  g.box('lioz',0,1.34,0,5.7,.54,5.7);
  g.box('marble',0,1.88,0,4.02,2.51,4.02);
  g.box('lioz',0,4.39,0,4.57,.37,4.57);
  for(const s of SIDES) {
    if(g.detail) g.box('bronze',0,2.26,s*2.01,1.63,1.76,.11);
    for(const t of SIDES) {
      const x=s*2.38,z=t*2.38;
      if(g.detail===2) sculpture(g,'marble',x,1.88,z,2.45,0);
      else g.cylinder('marble',x,1.88,z,.43,2.39,6,.47);
    }
  }
  g.lathe('lioz',0,4.76,0,[[2,0],[2,.4],[1.45,.68],[1.45,.98],[0,.98]],n);
  g.cylinder('marble',0,5.74,0,1.17,16.02,n,.78);
  g.lathe('lioz',0,21.76,0,[[1.31,0],[1.31,.27],[1.74,.79],[0,.79]],n);
  g.box('marble',0,22.55,0,3.22,.39,3.22);
  sculpture(g,'bronze',0,22.94,0,h-22.94,1);
  for(const item of basins) fountain(g,item);
}

export { pombal, obelisk } from './w342-monuments.js';


function lantern(g, white, glass, red, x, y, z, radius, height, square) {
  g.cylinder(white, x, y, z, radius * 1.55, height * 0.16, square ? 4 : 12, 1, square ? Math.PI / 4 : 0);
  g.cylinder(glass, x, y + height * 0.16, z, radius, height * 0.60, 12);
  for (const a of circle(12, a => a)) {
    g.box(white, x + Math.sin(a) * radius, y + height * 0.15, z + Math.cos(a) * radius, 0.065, height * 0.66, 0.066);
  }
  g.cylinder(red, x, y + height * 0.73, z, radius * 1.26, height * 0.16, 16, 0.67);
  g.cylinder(red, x, y + height * 0.88, z, radius * 0.85, height * 0.12, 16, 0);
}

export { marta } from './w342-shore.js';

export { bugio } from './w342-beacons.js';

export { cidadela } from './w342-cidadela.js';

export function juliao(g, parts, h) {
  for (const part of parts) {
    if (part.role==='barrack') {
      roofed(g,part,'sandstone','tile',6.8,.12,1.53);
      walls(g,part,({w,rect,bays})=>{
        rect('granite',0,w,0,.68);
        rect('sandstone',0,w,.68,1.3);
        bays('sandstone','glass','granite',1.3,3.55,4.2,.39,g.detail ? .38 : .29,1);
        if (g.detail) {
          // Upper storey gets a granite string course and a second row of
          // sashes framed in granite above the arcaded ground gallery.
          rect('granite',0,w,3.55,3.84);
          rect('sandstone',0,w,3.84,4.08);
          if (w>=10) bays('sandstone','glass','granite',4.08,5.82,w>=22 ? 7.2 : 9.2,.42,.34,1);
          else rect('sandstone',0,w,4.08,5.82);
          rect('sandstone',0,w,5.82,6.14);
          rect('granite',0,w,6.14,6.32);
        } else rect('sandstone',0,w,3.55,6.32);
        rect('granite',0,w,6.32,6.8);
      });
    } else if (part.role==='lighthouse') {
      const top=h-4.15;
      roof(g,part,'granite',top);
      walls(g,part,({w,rect,bays})=>{
        const q=Math.min(.55,w*.06);
        for (const y of [0,5,10,15]) {
          rect('granite',0,w,y,y+.44);
          // Dressed corner quoins flank the ashlar bands of the tower.
          rect('granite',0,q,y+.44,y+.86);
          rect('sandstone',q,w-q,y+.44,y+.86);
          rect('granite',w-q,w,y+.44,y+.86);
          rect('granite',0,w,y+.86,y+1.1);
          bays('sandstone','glass','granite',y+1.1,y+3.4,6,.21,.34,1);
          const upper=Math.min(top,y+5);
          rect('granite',0,q,y+3.4,upper);
          rect('sandstone',q,w-q,y+3.4,upper);
          rect('granite',w-q,w,y+3.4,upper);
        }
      });
      const [x,z]=part.at;
      lantern(g,'sandstone','glass','tile',x,top,z,1.61,4.15,true);
      // Four granite finials crown the corners of the lantern gallery.
      for (const [sx,sz] of [[-1,-1],[1,-1],[1,1],[-1,1]]) {
        const px=x+sx*2.55, pz=z+sz*2.55, lo=top+.12, hi=top+.86;
        quad(g,'granite',[px+.19,lo,pz-.19],[px-.19,lo,pz-.19],[px-.19,hi,pz-.19],[px+.19,hi,pz-.19]);
        quad(g,'granite',[px-.19,lo,pz+.19],[px+.19,lo,pz+.19],[px+.19,hi,pz+.19],[px-.19,hi,pz+.19]);
        quad(g,'granite',[px+.19,lo,pz+.19],[px+.19,lo,pz-.19],[px+.19,hi,pz-.19],[px+.19,hi,pz+.19]);
        quad(g,'granite',[px-.19,lo,pz-.19],[px-.19,lo,pz+.19],[px-.19,hi,pz+.19],[px-.19,hi,pz-.19]);
        triangle(g,'granite',[px+.19,hi,pz-.19],[px-.19,hi,pz-.19],[px,hi+.24,pz]);
        triangle(g,'granite',[px-.19,hi,pz+.19],[px+.19,hi,pz+.19],[px,hi+.24,pz]);
        triangle(g,'granite',[px+.19,hi,pz+.19],[px+.19,hi,pz-.19],[px,hi+.24,pz]);
        triangle(g,'granite',[px-.19,hi,pz-.19],[px-.19,hi,pz+.19],[px,hi+.24,pz]);
      }
      if (g.detail) {
        const rail=part.points[0].map(([u,v])=>[x+.88*(u-x),top+.94,z+.88*(v-z)]);
        g.chain('granite',[...rail,rail[0]],.12);
        rail.forEach(([u,,v],i)=>{
          const [a,,b]=rail[(i+1)%rail.length];
          for (const t of series(12,0,1/12)) {
            g.box('granite',u+(a-u)*t,top,v+(b-v)*t,.09,.94,.09);
          }
        });
      }
    } else {
      const top=part.role==='site' ? 7.2 : 3.75;
      walls(g,part,face=>{
        const {w,bays,rect}=face;
        groundedBase(g,face,'sandstone',part,0,top-.58);
        if (g.geographicElevation && part.role==='outwork') rect('granite',0,w,top-.58,top);
        else bays('granite','sandstone','granite',top-.58,top,4,.34,.23);
        // Keep the walk inside the curtain, tapering at acute bastion tips.
        const d=Math.min(w*.2,part.role==='site' ? 2.4 : 1.15);
        groundedCoping(g,face,part,'sandstone','granite',0,top,d,d*2);
      });
    }
  }
}

export { filipe } from './w342-forts.js';
