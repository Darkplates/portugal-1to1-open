import { quad, triangle, TAU } from './geometry.js';
import { arch } from './w342-industrial.js';
import { walls, roof } from './w342-envelopes.js';
import { roofed } from './wave4-geometry.js';
import { recessedCourse } from './w342-relief.js';

// The arched lights run from the sill to the spring line, with a second
// tier of steel transoms inside the deep reveals on the larger bays.
function lights(g,face,wall,trim,y,h,count,industrial,depth=1.02,keystone=false,key='white') {
  const {w,rect}=face,step=w/count;
  for (let j=0;j<count;j++) {
    const x=(j+.5)*step,r=step*.34,rim=step*.056;
    const rise=Math.min(r*.74,(h-y)*.26);
    const spring=h-rise-rim-.35;
    rect(wall,j*step,x-r-rim,y,h);
    rect(wall,x+r+rim,(j+1)*step,y,h);
    arch(g,face,wall,trim,'dark',x,r,y,spring,rise,h,rim,depth);
    if (keystone && g.detail===2) {
      const crown=spring+rise, top=crown-.12, bottom=spring+rise*.72;
      quad(g,key,face.point(x-.22,top,.06),face.point(x+.22,top,.06),
        face.point(x+.12,bottom,.06),face.point(x-.12,bottom,.06));
    }
    if (industrial && g.detail) {
      for (let k=1;k<4;k++) {
        const v=y+(spring-y)*k/4;
        rect('silver',x-r,x+r,v,v+.19,.82);
      }
    }
  }
}

export function tejo(g,[,boilers,...halls],h) {
  // Coincident edges between adjoining halls. Only the higher wall
  // continues above the neighbouring eaves, without hidden glazing.
  const neighbours=[{1:1},{3:2,5:0},{1:1,3:3},{1:2,5:4},{9:3}];
  const heights=[21.14,15.28,12.41,16.75,13.43];
  for (const [j,p] of [boilers,...halls].entries()) {
    const eave=heights[j];
    walls(g,p,face=>{
      const {w,rect,bays}=face;
      const adjacent=neighbours[j][face.i];
      if (adjacent!==undefined) {
        rect('brick',0,w,heights[adjacent],eave);
        return;
      }
      rect('lioz',0,w,0,.81);
      rect('brick',0,w,.81,1.61);
      bays('brick','dark','lioz',1.61,4.35,6.7,.62,.92,2);
      rect('brick',0,w,4.35,5.18);
      if (g.detail) recessedCourse(g,face,{wall:'lioz',lining:'lioz',sill:5.18,head:5.57,margin:.35,depth:.34});
      else rect('lioz',0,w,5.18,5.57);
      if (w>4.6) {
        const count=Math.max(1,Math.round(w/(j ? 6.8 : 9.4)));
        lights(g,face,'brick','silver',5.57,eave-1.42,count,true,1.25,true,'lioz');
      } else rect('brick',0,w,5.57,eave-1.42);
      rect('brick',0,w,eave-1.42,eave-.64);
      if (g.detail) recessedCourse(g,face,{wall:'lioz',lining:'lioz',sill:eave-.64,head:eave-.36,margin:.35,depth:.3});
      else rect('lioz',0,w,eave-.64,eave-.36);
      rect('brick',0,w,eave-.36,eave);
    });
    roofed(g,p,'brick','silver',eave,.06,j ? 3.48 : 4.74,j ? 0 : 1);
  }
  // Start below the lowest pitch. The dark mouth sits inside the collar.
  const n=g.detail ? 24 : 10;
  for (const x of [-60,-48.5,-37,-25.5]) {
    const z=-17.1;
    g.cylinder('brick',x,20.9,z,2.38,4.72,n,.87);
    g.cylinder('lioz',x,25.62,z,2.42,.63,n);
    g.cylinder('brick',x,26.25,z,1.93,h-27.61,n,.76);
    g.cylinder('lioz',x,h-1.36,z,1.85,.43,n);
    g.cylinder('brick',x,h-.93,z,1.64,.89,n,1.12);
    g.cylinder('dark',x,h-.06,z,1.43,.06,n);
  }
  if (g.detail===2) {
    // Brick roof vents with lioz louvre bands and silver caps on the
    // low eastern hall ridge.
    const vent=(mx,mz)=>{
      const a=.55, b=.5, y0=16.0, y1=17.7, y2=18.4;
      const q=(key,lo,hi)=>{
        quad(g,key,[mx+a,lo,mz-b],[mx-a,lo,mz-b],[mx-a,hi,mz-b],[mx+a,hi,mz-b]);
        quad(g,key,[mx-a,lo,mz+b],[mx+a,lo,mz+b],[mx+a,hi,mz+b],[mx-a,hi,mz+b]);
        quad(g,key,[mx+a,lo,mz+b],[mx+a,lo,mz-b],[mx+a,hi,mz-b],[mx+a,hi,mz+b]);
        quad(g,key,[mx-a,lo,mz-b],[mx-a,lo,mz+b],[mx-a,hi,mz+b],[mx-a,hi,mz-b]);
      };
      q('brick',y0,16.65); q('lioz',16.65,17.15); q('brick',17.15,y1);
      const ca=.64, cb=.59, t=.13;
      quad(g,'silver',[mx+ca,y1,mz-cb],[mx-ca,y1,mz-cb],[mx-t,y2,mz-t],[mx+t,y2,mz-t]);
      quad(g,'silver',[mx-ca,y1,mz+cb],[mx+ca,y1,mz+cb],[mx+t,y2,mz+t],[mx-t,y2,mz+t]);
      quad(g,'silver',[mx+ca,y1,mz+cb],[mx+ca,y1,mz-cb],[mx+t,y2,mz-t],[mx+t,y2,mz+t]);
      quad(g,'silver',[mx-ca,y1,mz-cb],[mx-ca,y1,mz+cb],[mx-t,y2,mz+t],[mx-t,y2,mz-t]);
      quad(g,'silver',[mx-t,y2,mz-t],[mx+t,y2,mz-t],[mx+t,y2,mz+t],[mx-t,y2,mz+t]);
    };
    for (const mz of [2,13]) vent(45.6,mz);
    // Lioz corbel brackets under the crown band of each brick stack.
    for (const cx of [-60,-48.5,-37,-25.5]) for (const [nx,nz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const tx=-nz, tz=nx, mx=cx+nx*1.5, mz=-17.1+nz*1.5;
      const P=(u,y,d)=>[mx+tx*u+nx*d,y,mz+tz*u+nz*d];
      quad(g,'lioz',P(-.22,35.05,.35),P(.22,35.05,.35),P(.22,35.64,.35),P(-.22,35.64,.35));
      quad(g,'lioz',P(-.22,35.05,0),P(.22,35.05,0),P(.22,35.05,.35),P(-.22,35.05,.35));
    }
  }
}

function dome(g,drum,tip,h) {
  walls(g,drum,({w,rect})=>{
    rect('lioz',0,w,13.26,13.84);
    rect('white',0,w,13.84,14.67);
    rect('silver',0,w,14.67,15.04);
  });
  const [x,z]=tip.at, n=g.detail ? 9 : 4;
  const ring=drum.points[0];
  const at=(i,k)=>{
    const a=1.43*k/n, [u,v]=ring[i%ring.length];
    return [x+(u-x)*Math.cos(a),15.04+4.94*Math.sin(a),z+(v-z)*Math.cos(a)];
  };
  for (let i=0;i<ring.length;i++) for (let k=0;k<n;k++) {
    quad(g,'white',at(i,k),at(i+1,k),at(i+1,k+1),at(i,k+1));
  }
  const sides=g.detail ? 16 : 8;
  g.cylinder('silver',x,19.84,z,1.12,.34,sides);
  g.cylinder('dark',x,20.18,z,.82,.96,sides);
  g.cylinder('silver',x,21.14,z,1.09,h-21.14,sides,.13);
}

function entrance(g,face) {
  const {w,rect,recess,point}=face,x=w/2;
  rect('lioz',0,w,0,.39);
  rect('lioz',0,x-5.67,.39,8.48);
  rect('lioz',x+5.67,w,.39,8.48);
  arch(g,face,'lioz','white','dark',x,5.04,.39,4.42,3.22,8.48,.63,1.6);
  rect('lioz',0,x-2.04,8.48,12.56);
  rect('lioz',x+2.04,w,8.48,12.56);
  rect('white',0,w,12.56,13.26);
  if (g.detail) recess('lioz','white',x-2.04,x+2.04,8.48,12.56,.8);
  else {
    const corners=[[x-2.04,8.48],[x+2.04,8.48],[x+2.04,12.56],[x-2.04,12.56]];
    corners.forEach(([a,b],i)=>{
      const [u,v]=corners[(i+1)%4];
      quad(g,'white',point(a,b),point(u,v),point(u,v,.8),point(a,b,.8));
    });
    rect('lioz',x-2.04,x+2.04,8.48,12.56,.8);
  }
  const at=(a,r,d)=>point(x+r*Math.cos(a),10.52+r*Math.sin(a),d);
  const n=g.detail ? 32 : 12;
  for (let i=0;i<n;i++) {
    const a=TAU*i/n,b=TAU*(i+1)/n;
    const depth=.8;
    quad(g,'dark',at(a,1.44,.15),at(a,1.84,depth),at(b,1.84,depth),at(b,1.44,.15));
    triangle(g,'white',at(0,0,.15),at(a,1.44,.15),at(b,1.44,.15));
  }
  if (g.detail) for (const [a,r] of [[.52,1.23],[2.62,.84]]) {
    g.beam('dark',at(0,0,.11),at(a,r,.11),.14,.14);
  }
}

export function ribeira(g,[hall,east,west,left,right,porch,drum,tip],h) {
  walls(g,hall,face=>{
    const {w,rect,i,bays}=face;
    if (i===6 || i===7) return;
    rect('lioz',0,w,0,.72);
    if (w>4.7) lights(g,face,'white','lioz',.72,7.63,Math.max(1,Math.round(w/6.16)),false,1.2,true);
    else rect('white',0,w,.72,7.63);
    if (g.detail && w>4.7) recessedCourse(g,face,{wall:'lioz',lining:'lioz',sill:7.63,head:8.07,margin:.34,depth:.42});
    else rect('lioz',0,w,7.63,8.07);
    bays('white','dark','lioz',8.07,8.79,5.6,.62,.62,2);
    rect('lioz',0,w,8.79,9.21);
  });
  roof(g,hall,'silver',9.21);
  for (const aisle of [east,west]) {
    walls(g,aisle,face=>{
      const {w,rect,bays}=face;
      if (g.detail) recessedCourse(g,face,{wall:'silver',lining:'silver',sill:9.21,head:9.74,margin:.34,depth:.3});
      else rect('silver',0,w,9.21,9.74);
      bays('silver','dark','silver',9.74,11.86,4.9,.82,.66,2);
      rect('silver',0,w,11.86,12.31);
    });
    roofed(g,aisle,'silver','silver',12.31,.06,2.4,0);
  }
  for (const monitor of [left,right]) {
    walls(g,monitor,({w,bays})=>bays('silver','dark','silver',13.49,15.76,4.5,.8,.6,1));
    roofed(g,monitor,'silver','silver',15.76,.06,.91,0);
  }
  // Replace both short front edges with a single recess. The sides meet
  // the existing jambs and the upper walls return to the deck.
  const ring=porch.points[0].slice(1);
  ring[0]=[9.48,42.87];
  ring[7]=[-6.02,42.87];
  const inset={points:[ring]};
  walls(g,inset,face=>{
    if (face.i===7) entrance(g,face);
    else {
      face.rect('lioz',0,face.w,9.21,12.56);
      face.rect('white',0,face.w,12.56,13.26);
    }
  });
  for (const i of [0,7]) {
    const [x,z]=porch.points[0][i+1],[u,v]=ring[i];
    const edge=[[x,0,z],[u,0,v],[u,9.21,v],[x,9.21,z]];
    quad(g,'lioz',...(i ? edge : edge.reverse()));
  }
  roof(g,inset,'lioz',13.26);
  dome(g,drum,tip,h);
  if (g.detail===2) {
    // Lioz roof vents with dark louvre bands and silver caps along both
    // long monitor ridges.
    const vent=(mx,mz)=>{
      const a=.55, b=.5, y0=16.2, y1=17.6, y2=18.25;
      // Four body faces with a recessed dark louvre band.
      const q=(key,lo,hi)=>{
        quad(g,key,[mx+a,lo,mz-b],[mx-a,lo,mz-b],[mx-a,hi,mz-b],[mx+a,hi,mz-b]);
        quad(g,key,[mx-a,lo,mz+b],[mx+a,lo,mz+b],[mx+a,hi,mz+b],[mx-a,hi,mz+b]);
        quad(g,key,[mx+a,lo,mz+b],[mx+a,lo,mz-b],[mx+a,hi,mz-b],[mx+a,hi,mz+b]);
        quad(g,key,[mx-a,lo,mz-b],[mx-a,lo,mz+b],[mx-a,hi,mz+b],[mx-a,hi,mz-b]);
      };
      q('lioz',y0,16.65); q('dark',16.65,17.15); q('lioz',17.15,y1);
      const ca=.64, cb=.59, t=.13;
      quad(g,'silver',[mx+ca,y1,mz-cb],[mx-ca,y1,mz-cb],[mx-t,y2,mz-t],[mx+t,y2,mz-t]);
      quad(g,'silver',[mx-ca,y1,mz+cb],[mx+ca,y1,mz+cb],[mx+t,y2,mz+t],[mx-t,y2,mz+t]);
      quad(g,'silver',[mx+ca,y1,mz+cb],[mx+ca,y1,mz-cb],[mx+t,y2,mz-t],[mx+t,y2,mz+t]);
      quad(g,'silver',[mx-ca,y1,mz-cb],[mx-ca,y1,mz+cb],[mx-t,y2,mz+t],[mx-t,y2,mz-t]);
      quad(g,'silver',[mx-t,y2,mz-t],[mx+t,y2,mz-t],[mx+t,y2,mz+t],[mx-t,y2,mz+t]);
    };
    for (const mx of [-16.6,20.15]) for (const mz of [-18,8]) vent(mx,mz);
  }
}
