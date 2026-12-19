import { quad } from './geometry.js';
import { walls, roof } from './w342-envelopes.js';
import { box, hip, storey } from './w342-complexes.js';
import { doors, crest } from './w342-courts.js';
import { recessedCourse } from './w342-relief.js';

export function condes(g,[p],h) {
  walls(g,p,f=>{
    const {w,i,rect,outer}=f;
    rect('sandstone',0,w,0,.68);
    if(outer && [9,11,25].includes(i)) doors(g,f,'lioz','sandstone',i===9 ? 3 : 1,.68,4.91,1.05);
    else storey(g,f,'lioz',.68,4.91,5.6,'sandstone',.5);
    rect('sandstone',0,w,4.91,5.27);
    storey(g,f,'lioz',5.27,9.98,5.5,'sandstone',.5);
    if (g.detail===2 && outer) recessedCourse(g,f,{wall:'sandstone',lining:'lioz',sill:9.98,head:10.43,margin:.35,depth:.24});
    else rect('sandstone',0,w,9.98,10.43);
  });
  roof(g,p,'tile',10.43);
  // Separate roofs leave the small cloister open on all four sides.
  for(const [x,z,u,v,t] of [[-20.07,-6.27,-14.63,6.52,13.4],[-20.67,-24.39,-14.65,-7.21,14.3],
    [-14.45,-2.36,-8.32,6.75,13.33],[-7.88,-2.29,1,11.86,14.46],
    [1.46,-10.33,8.35,6.36,14],[1.26,6.51,7.19,11.92,13.22],
    [8.52,-10.16,19.92,-6.02,13.18],[16.65,-5.75,20.72,5.91,13.14],
    [8.57,1.93,16.3,7.39,13.2]]) hip(g,x,z,u,v,10.43,t);
  const tower=box(7.56,7.81,16.11,17.92);
  walls(g,tower,f=>{
    f.rect('lioz',0,f.w,10.43,12.35);
    storey(g,f,'lioz',12.35,16.57,5.6,'sandstone',.5);
    doors(g,f,'lioz','sandstone',2,16.57,21.88,1.0);
    f.rect('sandstone',0,f.w,21.88,22.64);
    f.rect('lioz',0,f.w,22.64,23.31);
  });
  roof(g,tower,'sandstone',23.31);
  for(const x of [8.22,15.46]) for(const z of [8.53,17.21]) {
    g.cylinder('lioz',x,23.31,z,.62,1.73,10);
    g.cylinder('sandstone',x,25.04,z,.62,h-25.04,10,.12);
  }
  for(const s of [-1,1]) {
    for(let i=-2;i<=2;i++) {
      g.box('lioz',11.84+i*1.29,23.31,12.87+s*4.68,.74,.98,.46);
      g.box('lioz',11.84+s*3.94,23.31,12.87+i*1.59,.46,.98,.83);
    }
  }
  for(const [x,z,r] of [[12.63,-10.76,1.9],[18.39,6.25,1.74]]) {
    g.cylinder('lioz',x,10.43,z,r,3.49,14);
    g.cylinder('tile',x,13.92,z,r,3.6,14,.06);
  }
  if (g.detail===2) {
    // Sandstone chimneys with lioz caps behind the principal front (edge 9).
    const ring=p.points[0], [x,z]=ring[9], [u,v]=ring[10];
    const len=Math.hypot(u-x,v-z), c=(u-x)/len, s=(v-z)/len;
    for (const t of [.35,.65]) {
      const mx=x+c*len*t+s*2.5, mz=z+s*len*t-c*2.5, a=.45, b=.56, y0=11.0, y1=12.9, y2=13.18;
      quad(g,'sandstone',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
      quad(g,'sandstone',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'sandstone',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
      quad(g,'sandstone',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'lioz',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      quad(g,'lioz',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx-a,y1,mz-a],[mx-b,y2,mz+b],[mx+b,y2,mz+b]);
      quad(g,'lioz',[mx-b,y2,mz-b],[mx-b,y2,mz+b],[mx+b,y2,mz+b],[mx+b,y2,mz-b]);
    }
  }
}

// The canopy is its own OSM part. Its four slopes terminate exactly at
// the inner walls of the convent, below the surrounding tiled galleries.
export function beato(g,[p,canopy],h) {
  const b=g.geographicElevation ? p.y : 0;
  walls(g,p,f=>{
    const {w,i,rect,bays,outer}=f;
    if (outer && g.detail===2) recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:b,head:b+.68,margin:.35,depth:.26});
    else rect('lioz',0,w,b,b+.68);
    for(let j=0;j<3;j++) {
      const y=b+.68+j*5.68;
      if(j===0 && (outer ? i===5 : g.detail===2)) {
        doors(g,f,'white','lioz',outer ? 3 : 5,y,y+5.23,1.3);
      } else if(!g.detail) rect('white',0,w,y,y+5.23);
      else {
        rect('white',0,w,y,y+1.23);
        bays('white','dark','lioz',y+1.23,y+4.16,8,.42,g.detail===2 ? .82 : 0);
        rect('white',0,w,y+4.16,y+5.23);
      }
      if (outer && g.detail===2 && (i===5 || j===2)) recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:y+5.23,head:y+5.68,margin:.35,depth:i===5 ? .38 : .3});
      else rect('lioz',0,w,y+5.23,y+5.68);
    }
    if(outer && i===5) crest(g,f,16,b+17.72,b+h,'white','lioz',false);
  });
  roof(g,p,'tile',b+17.72);
  for(const a of [[-44.36,-11.89,-17.61,33.78],[-39.7,-27.58,-25.65,-12.06],
    [-25,-18.41,-10.04,-12.03],[-17.01,-2.59,12.9,2.52],[-16.82,30.37,10,33.91],
    [10.26,7.06,38.16,34.03],[13.88,-19.49,25.55,6.95],[-3.63,34.42,41.28,41.46]])
    hip(g,...a,b+17.72,b+21.53);
  if (g.detail===2) {
    // White chimneys with lioz caps behind the principal front (edge 5).
    const [x,z]=p.points[0][5], [u,v]=p.points[0][6];
    const len=Math.hypot(u-x,v-z), c=(u-x)/len, s=(v-z)/len;
    for (const t of [.28,.5,.74]) {
      const mx=x+c*len*t+s*2.5, mz=z+s*len*t-c*2.5, a=.45, bb=.56, y0=b+19.55, y1=b+21.1, y2=b+21.4;
      quad(g,'white',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
      quad(g,'white',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'white',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
      quad(g,'white',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz-a]);
      quad(g,'lioz',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-bb,y2,mz-bb],[mx+bb,y2,mz-bb]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+bb,y2,mz+bb],[mx-bb,y2,mz+bb]);
      quad(g,'lioz',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+bb,y2,mz-bb],[mx+bb,y2,mz+bb]);
      quad(g,'lioz',[mx-a,y1,mz-a],[mx-a,y1,mz+a],[mx-bb,y2,mz+bb],[mx-bb,y2,mz-bb]);
      quad(g,'lioz',[mx-bb,y2,mz-bb],[mx+bb,y2,mz-bb],[mx+bb,y2,mz+bb],[mx-bb,y2,mz+bb]);
    }
  }
  const ring=canopy.points[0];
  const frame=(i,s)=>[ring[i][0]*(1-s)-3.64*s,b+11.1+3.46*s,ring[i][1]*(1-s)+16.46*s];
  for(let i=0;i<4;i++) {
    const j=(i+1)%4;
    let start=0;
    for(const t of g.detail===2 ? [.19,.4,.61,.79] : g.detail ? [.4] : []) {
      quad(g,'dark',frame(i,start),frame(j,start),frame(j,t),frame(i,t));
      quad(g,'lioz',frame(i,t),frame(j,t),frame(j,t+.019),frame(i,t+.019));
      start=t+.019;
    }
    quad(g,'dark',frame(i,start),frame(j,start),frame(j,.82),frame(i,.82));
  }
  quad(g,'dark',...ring.map((_,i)=>frame(i,.82)));
}

export function aljube(g,[p],h) {
  const base=g.geographicElevation ? Math.min(...p.vertexGround)-.3 : 0;
  walls(g,p,f=>{
    const {w,i,rect,bays}=f;
    rect('lioz',0,w,base,.31);
    if(i===0) {
      const stop=8.12;
      rect('lioz',0,5.04,.31,3.26);
      rect('lioz',7.29,stop,.31,3.26);
      f.recess('dark','lioz',5.04,7.29,.31,2.97,1.05,1);
      rect('lioz',5.04,7.29,2.97,3.26);
      rect('lioz',stop,w,.31,1.42);
      for(let j=0;j<5;j++) {
        const a=stop+1.24+j*4.5;
        rect('lioz',j ? a-3.1 : stop,a,1.42,2.66);
        f.recess('dark','lioz',a,a+1.4,1.42,2.66,.78,3);
      }
      rect('lioz',stop+20.64,w,1.42,2.66);
      rect('lioz',stop,w,2.66,3.26);
    } else rect('lioz',0,w,.31,3.26);
    for(let j=0;j<4;j++) {
      const y=3.26+j*2.88;
      if(i===0 || g.detail) {
        rect('white',0,w,y,y+.55);
        bays('white','dark','lioz',y+.55,y+2.42,i===0 ? w/7 : 5.2,.46,.55,3);
        rect('white',0,w,y+2.42,y+2.69);
      } else rect('white',0,w,y,y+2.69);
      if(i===0 && j===3 && g.detail===2) recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:y+2.69,head:y+2.88,margin:.3,depth:.2});
      else rect('lioz',0,w,y+2.69,y+2.88);
    }
  });
  roof(g,p,'tile',14.78);
  hip(g,-6.48,-4.84,10.7,5.21,14.78,h);
  hip(g,10.89,-4.21,14.94,5.22,14.78,16.59);
  hip(g,-13.21,1.01,-6.7,5.14,14.78,16.46);
}
