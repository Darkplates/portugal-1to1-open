import { quad, series, triangle } from './geometry.js';
import { roofed } from './wave4-geometry.js';
import { walls } from './w342-envelopes.js';
import { recessedCourse } from './w342-relief.js';

// One continuous cut. The fanlight and door share a back plane. The outer
// moulding, intrados and spandrel follow the same sampled curve.
export function arch(g,face,wall,trim,pane,x,r,sill,spring,rise,head,rim,depth,ogee=false) {
  const {point,rect}=face;
  const d=g.detail ? depth : 0;
  const n=ogee ? (g.detail ? 16 : 6) : [4,6,12,16][g.detail];
  const outline=(j,t,offset=0)=>{
    const a=Math.PI*j/n, u=-Math.cos(a);
    const y=ogee ? .55*Math.sin(a)+.45*(1-Math.abs(u))**4 : Math.sin(a);
    return point(x+u*(r+t),spring+y*(rise+t),offset);
  };
  const corners=(j,t,y,offset=0)=>point(x-Math.cos(Math.PI*j/n)*(r+t),y,offset);
  for (let j=0;j<n;j++) {
    const a=outline(j,0), b=outline(j+1,0), c=outline(j+1,rim), e=outline(j,rim);
    quad(g,trim,a,b,c,e);
    quad(g,wall,e,c,corners(j+1,rim,head),corners(j,rim,head));
    const l=outline(j,0,d), h=outline(j+1,0,d);
    if (d) quad(g,trim,a,l,h,b);
    const start=corners(j,0,spring,d), end=corners(j+1,0,spring,d);
    if (!j) triangle(g,pane,start,end,h);
    else if (j===n-1) triangle(g,pane,start,end,l);
    else quad(g,pane,start,end,h,l);
  }
  rect(trim,x-r-rim,x-r,sill,spring);
  rect(trim,x+r,x+r+rim,sill,spring);
  if (d) {
    for (const sign of [-1,1]) {
      const u=x+sign*r;
      const jamb=[point(u,sill),point(u,sill,d),point(u,spring,d),point(u,spring)];
      quad(g,trim,...(sign<0 ? jamb : jamb.reverse()));
    }
    if(face.splitSill) face.splitSill(trim,x-r,x+r,sill,d);
    else quad(g,trim,point(x-r,sill),point(x+r,sill),point(x+r,sill,d),point(x-r,sill,d));
  }
  const count=g.detail>=2 ? 4 : g.detail ? 2 : 1;
  for (let i=0;i<count;i++) {
    const a=x-r+2*r*i/count, b=a+2*r/count;
    rect(pane,a,b-(i===count-1 ? 0 : .09),sill,spring-.14,d);
    if (i<count-1) rect(trim,b-.09,b,sill,spring-.14,d);
  }
  rect(trim,x-r,x+r,spring-.14,spring,d);
}

function workshops(g,face,wall,trim,y,head,count,depth=.47,stone=false) {
  const {rect,w}=face, step=w/count;
  for (let i=0;i<count;i++) {
    const x=(i+.5)*step, r=step*.31;
    if (stone && g.detail===2) {
      const base=Math.min(head,y+.92);
      rect('lioz',i*step,x-r-.29,y,base);
      rect(wall,i*step,x-r-.29,base,head);
      rect('lioz',x+r+.29,(i+1)*step,y,base);
      rect(wall,x+r+.29,(i+1)*step,base,head);
      // Lioz keystone wedged into the crown of each vehicle arch.
      const spring=head-1.42, kw=.24, ky0=spring+.72, ky1=spring+.98, d0=.04, d1=.38;
      const p=face.point;
      rect(trim,x-kw,x+kw,ky0,ky1,d0);
      quad(g,trim,p(x-kw,ky0,d0),p(x-kw,ky0,d1),p(x+kw,ky0,d1),p(x+kw,ky0,d0));
      quad(g,trim,p(x-kw,ky1,d0),p(x+kw,ky1,d0),p(x+kw,ky1,d1),p(x-kw,ky1,d1));
      quad(g,trim,p(x-kw,ky0,d0),p(x-kw,ky1,d0),p(x-kw,ky1,d1),p(x-kw,ky0,d1));
      quad(g,trim,p(x+kw,ky0,d0),p(x+kw,ky0,d1),p(x+kw,ky1,d1),p(x+kw,ky1,d0));
    } else {
      rect(wall,i*step,x-r-.29,y,head);
      rect(wall,x+r+.29,(i+1)*step,y,head);
    }
    arch(g,face,wall,trim,'dark',x,r,y,head-1.42,1,head,.29,depth);
  }
}

export function carris(g,[shed],h) {
  const foot=g.geographicElevation ? Math.min(...shed.vertexGround)-.3 : 0;
  walls(g,shed,face=>{
    const {w,i,rect,bays}=face;
    if (i===14 || i===15) {
      rect('lioz',0,w,foot,.35);
      workshops(g,face,'brick','lioz',.35,6.52,i===14 ? 3 : 1,1.08,true);
    } else if (g.detail && w>=4) {
      rect('lioz',0,w,foot,.35);
      recessedCourse(g,face,{wall:'lioz',lining:'lioz',sill:.35,head:.64,margin:.28,depth:.22});
      rect('brick',0,w,.64,3.8);
      bays('brick','dark','lioz',3.8,6.52,5.2,.61,.95,3);
    } else {
      rect('lioz',0,w,foot,.64);
      rect('brick',0,w,.64,3.8);
      bays('brick','dark','lioz',3.8,6.52,5.2,.61,.95,3);
    }
    if (g.detail) recessedCourse(g,face,{wall:'lioz',lining:'lioz',sill:6.52,head:6.78,margin:.35,depth:.45});
    else rect('lioz',0,w,6.52,6.78);
    bays('brick','dark','brick',6.78,7.53,5.2,.61,.5,1);
    rect('brick',0,w,7.53,7.74);
    rect('lioz',0,w,7.74,7.9);
  });
  roofed(g,shed,'brick','tile',7.9,.05,h-7.95,0);
  if (g.detail) {
    // Brick chimneys with lioz caps behind the workshop front (edge 14).
    const ring=shed.points[0], [x,z]=ring[14], [u,v]=ring[15];
    const len=Math.hypot(u-x,v-z), c=(u-x)/len, s=(v-z)/len;
    for (const t of [.15,.38,.62,.85]) {
      const mx=x+c*len*t+s*2.5, mz=z+s*len*t-c*2.5, a=.5, b=.62, y0=8.5, y1=10.7, y2=10.95;
      quad(g,'brick',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
      quad(g,'brick',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'brick',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
      quad(g,'brick',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz-a]);
      quad(g,'lioz',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      quad(g,'lioz',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
      quad(g,'lioz',[mx-a,y1,mz-a],[mx-a,y1,mz+a],[mx-b,y2,mz+b],[mx+b,y2,mz-b]);
      quad(g,'lioz',[mx-b,y2,mz-b],[mx+b,y2,mz-b],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
    }
  }
}

export function lx(g,parts,h) {
  for (const [i,p] of parts.filter(p=>p.type==='b').entries()) {
    const mill=p.role==='mill';
    const eave=mill ? 10.5+i%2*1.2 : Math.max(2.4,(p.h??5.7)-.7);
    const masonry=mill ? 'brick' : 'white';
    walls(g,p,face=>{
      const {rect,w,bays}=face;
      rect('brick',0,w,0,.39);
      if (mill) {
        if (w>9) workshops(g,face,'brick','white',.39,3.95,Math.floor(w/6));
        else rect('brick',0,w,.39,3.95);
        for (const y of [3.95,6.95]) {
          rect('white',0,w,y,y+.16);
          bays('brick','dark','white',y+.16,y+2.42,3.96,.6,.22,2);
          rect('brick',0,w,y+2.42,y+3);
        }
        rect('brick',0,w,9.95,eave-.32);
      } else {
        bays('white','dark','brick',.39,eave-.61,4.6,.64,.21,2);
        rect('white',0,w,eave-.61,eave-.32);
      }
      rect(mill ? 'white' : 'brick',0,w,eave-.32,eave);
    });
    roofed(g,p,masonry,'tile',eave,.06,mill ? 2.84 : 1.34);
  }
  // Existing stack position within the eastern shed, with bonded collars.
  const [a,b]=parts.find(p=>p.role==='library').at, x=a-5, z=b-8;
  const sides=g.detail ? 24 : 12;
  g.cylinder('brick',x,0,z,2,h-1,sides,.61);
  if (g.detail) for (const y of series(6,7,3.8)) {
    g.cylinder('dark',x,y,z,2.06-.78*y/(h-1),.115,sides);
  }
  g.cylinder('brick',x,h-1,z,1.42,.28,sides);
  g.cylinder('brick',x,h-.72,z,1.32,.53,sides);
  g.cylinder('dark',x,h-.19,z,1.44,.19,sides);
}

export function cordoaria(g,[factory,block],h) {
  walls(g,factory,({w,i,outer,rect,bays})=>{
    // The central block shares the two short end elevations.
    if (outer && [2,3,4,5,14,15,16,17].includes(i)) return;
    rect('lioz',0,w,0,1.21);
    for (const y of [1.21,5.49]) {
      rect('white',0,w,y,y+.6);
      rect('lioz',0,w,y+.6,y+.87);
      bays('white','dark','lioz',y+.87,y+3.16,4.67,.43,.32,1);
      rect('lioz',0,w,y+3.16,y+3.38);
      rect('white',0,w,y+3.38,y+4.28);
    }
    rect('lioz',0,w,9.77,10.4);
  });
  // Stop the roof at the inner line of both projecting portals so that
  // the two gables never compete with the factory spandrels.
  const [outline,...courts]=factory.points;
  const cut=outline.filter((_,i)=>![3,4,5,15,16,17].includes(i));
  roofed(g,{points:[cut,...courts]},'white','tile',10.4,.05,4.35,1);
  walls(g,block,face=>{
    const {w,i,rect,bays}=face;
    if ([2,3,7,8].includes(i)) {
      const x=i===2 || i===7 ? w-2.95 : 2.95;
      rect('lioz',0,w,0,.16);
      rect('white',0,x-2.42,.16,5.73);
      arch(g,face,'white','lioz','dark',x,2,.16,3.65,1.3,5.73,.42,.71);
      rect('white',x+2.42,w,.16,5.73);
    } else rect('white',0,w,0,5.73);
    rect('lioz',0,w,5.73,6.14);
    bays('white','dark','lioz',6.14,9.66,4.4,.46,.3,2);
    rect('white',0,w,9.66,11.02);
    rect('lioz',0,w,11.02,11.7);
  });
  roofed(g,block,'white','tile',11.7,.05,h-11.75,0);
}
