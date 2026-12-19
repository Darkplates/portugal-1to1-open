import { quad, series, triangle } from './geometry.js';
import { walls, roof } from './w342-envelopes.js';
import { groundedBase } from './wall-terrain.js';
import { arch } from './w342-industrial.js';
import { crest, doors } from './w342-courts.js';
import { roofed } from './wave4-geometry.js';
import { recessedCourse } from './w342-relief.js';

// Open a bay in the surveyed face. All dimensions in the callback are
// relative to the back wall. Close the soffit, jambs and pavement here.
function loggia(g,face,trim,a,b,y,h,d,draw) {
  const {point}=face;
  const front=[[a,y],[b,y],[b,h],[a,h]];
  front.forEach(([u,v],i)=>{
    const [x,z]=front[(i+1)%4];
    quad(g,trim,point(u,v),point(x,z),point(x,z,d),point(u,v,d));
  });
  const back=(u,v,t=0)=>point(a+u,v,d+t);
  const rect=(key,l,r,low,top,t=0)=>quad(g,key,back(l,low,t),back(r,low,t),back(r,top,t),back(l,top,t));
  draw({w:b-a,point:back,rect});
}

function flight(g,point,trim,a,b,depth,rise,n) {
  const at=(u,j,k)=>point(u,j*rise/n,k*depth/n);
  for (let j=0;j<n;j++) {
    quad(g,trim,at(a,j,j),at(b,j,j),at(b,j+1,j),at(a,j+1,j));
    quad(g,trim,at(a,j+1,j),at(b,j+1,j),at(b,j+1,j+1),at(a,j+1,j+1));
  }
}

function portico(g,face,h) {
  const {w,point,rect}=face;
  const left=.95,right=w-left,depth=4.66;
  rect('marble',0,left,0,23.5);
  rect('marble',right,w,0,23.5);
  loggia(g,face,'lioz',left,right,0,10.43,depth,back=>{
    back.rect('lioz',0,back.w,0,3.3);
    doors(g,back,'lioz','marble',5,3.3,10.43,1.05);
  });
  flight(g,point,'marble',left,right,depth,3.3,g.detail ? 18 : 8);
  // The lion plinths rise through the lower treads.
  for (const sign of [-1,1]) {
    const u=sign<0 ? left+1.04 : right-1.04;
    const [x,,z]=point(u,0,1.21);
    g.box('lioz',x,0,z,1.66,1.98,2.13,-.15);
    g.ball('marble',x,2.6,z,.6,.81,.8);
    const [mx,,mz]=point(u,0,.83);
    g.ball('marble',mx,3.43,mz,.62,.7,.58);
    if (g.detail) {
      const [fx,,fz]=point(u,0,.47);
      g.ball('marble',fx,3.42,fz,.41,.42,.33);
      for (const dx of [-.32,.32]) {
        const [px,,pz]=point(u+dx,0,.51);
        g.ball('marble',px,2.37,pz,.21,.56,.25);
      }
    }
  }
  rect('marble',left,right,10.43,11.06);
  loggia(g,face,'marble',left,right,11.06,23.5,3.81,back=>{
    back.rect('lioz',0,back.w,11.06,12.14);
    doors(g,back,'lioz','marble',5,12.14,21.82,.82);
    back.rect('lioz',0,back.w,21.82,23.5);
  });
  // Thirteen shafts share the balcony slab. Paired end columns turn
  // into the returns. The wider intervals align with the arches.
  const sides=g.detail ? 12 : 8;
  const pitch=(right-left-1.6)/5;
  const line=series(6,left+.8,pitch);
  const columns=line.map(u=>[u,.83]);
  for (const x of [line[0],line.at(-1)]) columns.push([x,2.52]);
  for (let j=0;j<5;j++) columns.push([line[j]+pitch*.5,2.52]);
  for (const [u,d] of columns) {
    const [x,,z]=point(u,0,d);
    g.cylinder('marble',x,11.06,z,.74,.58,sides,.92);
    g.cylinder('marble',x,11.64,z,.54,10.62,sides,.83);
    g.cylinder('marble',x,22.26,z,.47,.86,sides,1.58);
    g.cylinder('marble',x,23.12,z,.77,.38,sides);
  }
  // Marble balustrade between the six upper portico columns.
  {
    const q=(u,y,d)=>point(u,y,d);
    const slab=(a,b,y0,y1,d0,d1)=>{
      quad(g,'marble',q(a,y0,d0),q(b,y0,d0),q(b,y1,d0),q(a,y1,d0));
      quad(g,'marble',q(a,y1,d0),q(b,y1,d0),q(b,y1,d1),q(a,y1,d1));
      if (g.detail) {
        quad(g,'marble',q(b,y0,d1),q(a,y0,d1),q(a,y1,d1),q(b,y1,d1));
        quad(g,'marble',q(a,y0,d0),q(a,y1,d0),q(a,y1,d1),q(a,y0,d1));
        quad(g,'marble',q(b,y0,d0),q(b,y0,d1),q(b,y1,d1),q(b,y1,d0));
      }
    };
    for (let j=0;j<5;j++) {
      const a=line[j]+.66, b=line[j+1]-.66;
      slab(a,b,11.06,11.34,.75,.91);
      slab(a,b,11.86,12.06,.75,.91);
      if (g.detail) {
        const n=4, span=b-a-.36;
        for (let k=0;k<n;k++) {
          const c=a+.18+span*(k+.5)/n, hw=.075;
          quad(g,'marble',q(c-hw,11.34,.75),q(c+hw,11.34,.75),q(c+hw,11.86,.75),q(c-hw,11.86,.75));
          quad(g,'marble',q(c+hw,11.34,.91),q(c-hw,11.34,.91),q(c-hw,11.86,.91),q(c+hw,11.86,.91));
          quad(g,'marble',q(c-hw,11.34,.75),q(c-hw,11.86,.75),q(c-hw,11.86,.91),q(c-hw,11.34,.91));
          quad(g,'marble',q(c+hw,11.34,.75),q(c+hw,11.34,.91),q(c+hw,11.86,.91),q(c+hw,11.86,.75));
        }
      } else {
        for (let k=0;k<3;k++) {
          const c=a+.16+(b-a-.32)*(k+.5)/3, hw=.11;
          quad(g,'marble',q(c-hw,11.34,.75),q(c+hw,11.34,.75),q(c+hw,11.86,.75),q(c-hw,11.86,.75));
        }
      }
    }
  }
  // Stone escutcheon with five quinas on the pediment front.
  {
    const cx=w/2, cy=27.55, dOut=.075, dField=.055;
    const span=[["0",0,-1.15],["1",.85,-.10],["2",.85,.95],["3",-.85,.95],["4",-.85,-.10]];
    const shield=(scale,d,key)=>{
      const p=[0,1,2,3,4].map((i)=>point(cx+span[i][1]*scale,cy+span[i][2]*scale,d));
      triangle(g,key,p[0],p[1],p[2]);
      triangle(g,key,p[0],p[2],p[3]);
      triangle(g,key,p[0],p[3],p[4]);
    };
    shield(1.16,dOut,'marble');
    shield(1,dField,'lioz');
    if (g.detail) for (const [u,v] of [[0,.55],[-.42,.15],[.42,.15],[-.23,-.35],[.23,-.35]]) {
      const [x,,z]=point(cx+u-.11,cy+v-.11,dField-.012);
      const [x2,,z2]=point(cx+u+.11,cy+v-.11,dField-.012);
      const [x3,,z3]=point(cx+u+.11,cy+v+.11,dField-.012);
      const [x4,,z4]=point(cx+u-.11,cy+v+.11,dField-.012);
      quad(g,'dark',[x,cy+v-.11,z],[x2,cy+v-.11,z2],[x3,cy+v+.11,z3],[x4,cy+v+.11,z4]);
    }
  }
  rect('marble',0,w,23.5,23.96);
  rect('lioz',0,w,23.96,24.53);
  rect('marble',0,w,24.53,25);
  crest(g,face,w-.55,25,h,'lioz','marble',false);
}

function parliamentaryBay(g,face) {
  const {w,rect,bays,i,outer,point}=face;
  rect('marble',0,w,0,.68);
  if (g.detail) recessedCourse(g,face,{wall:'lioz',lining:'lioz',sill:.68,head:1.73,margin:.35,depth:.28});
  else rect('lioz',0,w,.68,1.73);
  bays('lioz','dark','marble',1.73,3.06,5.85,.62,.95,1);
  rect('lioz',0,w,3.06,4.31);
  if (g.detail) recessedCourse(g,face,{wall:'marble',lining:'marble',sill:4.31,head:4.72,margin:.35,depth:.3});
  else rect('marble',0,w,4.31,4.72);
  for (const [base,size] of [[4.72,4.09],[10.78,5.25],[19.1,2.53]]) {
    rect('lioz',0,w,base,base+.74);
    rect('marble',0,w,base+.74,base+1.03);
    bays('lioz','dark','marble',base+1.03,base+size+1.03,5.85,.46,.58,1);
  }
  if (g.detail) recessedCourse(g,face,{wall:'lioz',lining:'lioz',sill:9.84,head:10.78,margin:.35,depth:.4});
  else { rect('lioz',0,w,9.84,10.42); rect('marble',0,w,10.42,10.78); }
  const count=Math.floor(w/5.85);
  if (outer && (i===0 || i===7) && g.detail) {
    for (let j=0;j<count;j++) {
      const l=w*j/count,r=w*(j+1)/count,x=(l+r)/2;
      const n=j%2 ? 10 : 2;
      const at=k=>point(x+1.54*(2*k/n-1),17.28+.97*Math.sin(Math.PI*k/n));
      rect('lioz',l,x-1.54,17.06,19.1);
      rect('lioz',x+1.54,r,17.06,19.1);
      for (let k=0;k<n;k++) {
        const a=x+1.54*(2*k/n-1),b=a+3.08/n;
        quad(g,'marble',point(a,17.06),point(b,17.06),at(k+1),at(k));
        quad(g,'lioz',at(k),at(k+1),point(b,19.1),point(a,19.1));
      }
    }
  } else rect('lioz',0,w,17.06,19.1);
  rect('lioz',0,w,22.66,23.84);
  rect('marble',0,w,23.84,24.28);
  rect('lioz',0,w,24.28,24.71);
  rect('marble',0,w,24.71,25);
}

export function saobento(g,[p],h) {
  walls(g,p,face=>{
    if (face.outer && (face.i===3 || face.i===4)) return;
    parliamentaryBay(g,face);
  });
  // The actual front has a vertex at its centre. Join the ends just
  // behind that vertex, leaving the two side returns on the survey.
  const ring=p.points[0];
  const [x,z]=ring[3],[u,v]=ring[5],w=Math.hypot(u-x,v-z);
  const point=(a,y,d=0)=>[x+((u-x)*a+(v-z)*(d+.01))/w,y,z+((v-z)*a-(u-x)*(d+.01))/w];
  const rect=(key,l,r,b,t)=>quad(g,key,point(l,b),point(r,b),point(r,t),point(l,t));
  portico(g,{w,point,rect},h);
  for (const end of [0,w]) {
    const edge=[point(end,0,-.01),point(end,0),point(end,25),point(end,25,-.01)];
    quad(g,'marble',...(end ? edge.reverse() : edge));
  }
  roofed(g,p,'lioz','tile',25,.06,2.66,1);
  if (g.detail) {
    // Lioz chimneys with marble caps on the roof behind the portico.
    for (const t of [.24,.5,.76]) {
      const [mx,,mz]=point(w*t,0,4.5), a=.48, b=.6, y0=25.75, y1=27.8, y2=28.1;
      quad(g,'lioz',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
      quad(g,'lioz',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'lioz',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
      quad(g,'lioz',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz-a]);
      quad(g,'marble',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
      quad(g,'marble',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      quad(g,'marble',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
      quad(g,'marble',[mx-a,y1,mz-a],[mx-a,y1,mz+a],[mx-b,y2,mz+b],[mx-b,y2,mz-b]);
      quad(g,'marble',[mx-b,y2,mz-b],[mx+b,y2,mz-b],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
    }
  }
  // Lioz chimneys with marble caps along the wing ridges.
  for (const [cx,cz] of [[-55,-14],[-25,-15],[-10,-14],[22,-15],[35,-16],[48,-16]]) {
    const a=.5, b=.62, y0=27.0, y1=29.2, y2=29.45;
    quad(g,'lioz',[cx+a,y0,cz-a],[cx-a,y0,cz-a],[cx-a,y1,cz-a],[cx+a,y1,cz-a]);
    quad(g,'lioz',[cx-a,y0,cz+a],[cx+a,y0,cz+a],[cx+a,y1,cz+a],[cx-a,y1,cz+a]);
    quad(g,'lioz',[cx+a,y0,cz+a],[cx+a,y0,cz-a],[cx+a,y1,cz-a],[cx+a,y1,cz+a]);
    quad(g,'lioz',[cx-a,y0,cz-a],[cx-a,y0,cz+a],[cx-a,y1,cz+a],[cx-a,y1,cz-a]);
    quad(g,'marble',[cx+a,y1,cz-a],[cx-a,y1,cz-a],[cx-b,y2,cz-b],[cx+b,y2,cz-b]);
    quad(g,'marble',[cx-a,y1,cz+a],[cx+a,y1,cz+a],[cx+b,y2,cz+b],[cx-b,y2,cz+b]);
    quad(g,'marble',[cx+a,y1,cz+a],[cx+a,y1,cz-a],[cx+b,y2,cz-b],[cx+b,y2,cz+b]);
    quad(g,'marble',[cx-a,y1,cz-a],[cx-a,y1,cz+a],[cx-b,y2,cz+b],[cx+b,y2,cz-b]);
    quad(g,'marble',[cx-b,y2,cz-b],[cx+b,y2,cz-b],[cx+b,y2,cz+b],[cx-b,y2,cz+b]);
  }
}

export function agua(g,[p],h) {
  walls(g,p,face=>{
    const {w,i,point,rect,bays}=face;
    if (i===10) {
      const x=w/2,a=x-9.55,b=x+9.55;
      groundedBase(g,face,'sandstone',p,0,12.3,0,a);
      groundedBase(g,face,'sandstone',p,0,12.3,b,w);
      loggia(g,face,'lioz',a,b,0,12.3,3.5,back=>{
        const mid=back.w/2;
        back.rect('sandstone',0,back.w,0,2.6);
        for(const [left,right] of [[0,mid-2.57],[mid+2.57,back.w]]) {
          back.rect('sandstone',left,right,2.6,7.64);
          back.rect('lioz',left,right,7.64,8.05);
          back.rect('sandstone',left,right,8.05,12.3);
        }
        arch(g,back,'sandstone','lioz','dark',mid,2.12,2.6,9.13,2.04,12.3,.45,.52);
      });
      // Two flights rising parallel to the façade towards one landing.
      for (const sign of [-1,1]) {
        const n=g.detail ? 14 : 7;
        for (let j=0;j<n;j++) {
          const u=x+sign*(9.55-6.55*j/n),v=u-sign*6.55/n;
          const y=2.6*(j+1)/n;
          rect('lioz',Math.min(u,v),Math.max(u,v),0,y);
          const tread=[point(u,y),point(v,y),point(v,y,3.5),point(u,y,3.5)];
          quad(g,'lioz',...(sign<0 ? tread : tread.reverse()));
          const step=[point(u,y-2.6/n),point(u,y-2.6/n,3.5),point(u,y,3.5),point(u,y)];
          quad(g,'lioz',...(sign<0 ? step.reverse() : step));
        }
      }
      rect('sandstone',x-3,x+3,0,2.6);
      quad(g,'lioz',point(x-3,2.6),point(x+3,2.6),point(x+3,2.6,3.5),point(x-3,2.6,3.5));
      for (const a of [x-3,x+3]) {
        const side=[point(a,0),point(a,0,3.5),point(a,2.6,3.5),point(a,2.6)];
        quad(g,'lioz',...(a<x ? side.reverse() : side));
      }
    } else {
      if(g.geographicElevation) groundedBase(g,face,'sandstone',p,0,2.7);
      else {
        rect('sandstone',0,w,0,2.36);
        rect('lioz',0,w,2.36,2.7);
      }
      rect('sandstone',0,w,2.7,5.32);
      bays('sandstone','dark','lioz',5.32,10.7,6.32,.34,.51,2);
      rect('sandstone',0,w,10.7,12.3);
    }
    rect('lioz',0,w,12.3,12.85);
    if(i===10) recessedCourse(g,face,{wall:'sandstone',lining:'lioz',sill:12.85,
      head:13.43,margin:.82,depth:.25});
    else rect('sandstone',0,w,12.85,13.43);
    rect('lioz',0,w,13.43,13.78);
    rect('sandstone',0,w,13.78,h-.24);
    rect('lioz',0,w,h-.24,h);
    const d=Math.min(.57,w*.12);
    const l=point(2*d,h,d),r=point(w-2*d,h,d);
    quad(g,'lioz',point(0,h),point(w,h),r,l);
    quad(g,'sandstone',point(w-2*d,13.78,d),point(2*d,13.78,d),l,r);
  });
  roof(g,p,'lioz',13.78);
}
