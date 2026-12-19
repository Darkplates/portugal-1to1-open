import { quad, series, TAU } from './geometry.js';
import { walls, roof } from './w342-envelopes.js';
import { arch } from './w342-industrial.js';
import { roofed } from './wave4-geometry.js';
import { groundedBase } from './wall-terrain.js';

// The outer skin stays on the surveyed line. Taper each return inward
// to leave the adjacent wall and the courtyard clear.
function coping(face,g,key,y,h,depth) {
  const {w,point}=face;
  const d=Math.min(w*.11,depth), l=d*2.7, r=w-l;
  const a=point(l,h,d), b=point(r,h,d);
  quad(g,key,point(0,h),point(w,h),b,a);
  quad(g,key,point(r,y,d),point(l,y,d),a,b);
  quad(g,key,point(l,y,d),point(0,y),point(0,h),a);
  quad(g,key,point(w,y),point(r,y,d),b,point(w,h));
}

export function marta(g,[tower,site,...houses],h) {
  walls(g,site,face=>{
    groundedBase(g,face,'white',site,0,2.63);
    face.rect('navy',0,face.w,2.63,2.9);
    coping(face,g,'white',0,2.9,.59);
  });
  for (const p of houses) {
    walls(g,p,({w,rect,bays})=>{
      rect('white',0,w,0,.62);
      bays('white','navy','white',.62,2.93,3.8,.46,.24,1);
      rect('white',0,w,2.93,3.43);
      rect('tile',0,w,3.43,3.6);
    });
    roofed(g,p,'white','tile',3.6,.05,1.24);
  }
  walls(g,tower,({i,w,rect,recess})=>{
    let last=0;
    for (const [j,y] of [2.2,5.4,8.63,11.86,15.1].entries()) {
      if (i===j%4 && w>3) {
        const a=w/2-(j ? .34 : .64);
        rect('white',0,a,last,y);
        rect('white',w-a,w,last,y);
        rect('white',a,w-a,last,last+(j ? .43 : .09));
        recess('navy','white',a,w-a,last+(j ? .43 : .09),y-.13,.25,1);
        rect('white',a,w-a,y-.13,y);
      } else rect('white',0,w,last,y);
      rect('navy',0,w,y,y+.76);
      last=y+.76;
    }
    rect('white',0,w,last,16.1);
  });
  roof(g,tower,'white',16.1);
  const sides=g.detail ? 20 : 10;
  g.cylinder('red',0,16.1,0,1.37,.64,sides);
  g.cylinder('navy',0,16.74,0,1.17,1.82,sides);
  if (g.detail) for (const a of series(10,0,TAU/10)) {
    g.cylinder('red',1.14*Math.sin(a),16.7,1.14*Math.cos(a),.067,1.91,6);
  }
  g.cylinder('red',0,18.56,0,1.39,.22,sides);
  g.cylinder('red',0,18.78,0,1.28,.91,sides,.2);
  g.cylinder('red',0,19.69,0,.23,h-19.69,8,.35);
  const rail=[[-2,2],[2,2],[2,-2],[-2,-2]];
  rail.forEach(([x,z],i)=>{
    const [u,v]=rail[(i+1)%4];
    const n=g.detail ? 6 : 2;
    for (let k=0;k<n;k++) g.box('navy',x+(u-x)*k/n,16.1,z+(v-z)*k/n,.07,.96,.07);
    for (const y of g.detail ? [16.54,17.04] : [17.04]) g.beam('navy',[x,y,z],[u,y,v],.075,.075);
  });
}

function turret(g,ring,x,z,r,id) {
  const p={id,points:[ring]};
  walls(g,p,face=>{
    const {rect,w}=face;
    groundedBase(g,face,'white',p,0,6.9);
    rect('lioz',0,w,6.9,7.6);
  });
  roof(g,p,'lioz',7.6);
  const n=g.detail ? 16 : 8;
  g.cylinder('white',x,7.6,z,r*.84,1.99,n);
  g.cylinder('lioz',x,9.59,z,r,.19,n);
  g.cylinder('white',x,9.78,z,r*.95,.86,n,.32);
  g.cylinder('lioz',x,10.64,z,r*.3,.29,n,.25);
}

export function santiago(g,[fort,bastion,court],h) {
  walls(g,court,({w,rect})=>rect('lioz',0,w,0,.45));
  roof(g,court,'lioz',.45);
  const ring=fort.points[0];
  // The turret footprints are the two arcs digitised in the sea wall.
  turret(g,ring.slice(1,33),51.54,21.81,.73,fort.id);
  turret(g,ring.slice(52,80),-48.75,22.98,1.04,fort.id);
  walls(g,fort,face=>{
    const {w,i,rect,bays}=face;
    if ((i>=1 && i<32) || (i>=38 && i<50) || (i>=52 && i<79)) return;
    groundedBase(g,face,'white',fort,0,4.75);
    rect('lioz',0,w,4.75,5.03);
    bays('white','lioz','white',5.03,6.64,4.8,.33,.15);
    rect('white',0,w,6.64,6.9);
    rect('lioz',0,w,6.9,7.6);
    coping(face,g,'white',0,7.6,1.52);
  });
  walls(g,bastion,face=>{
    const {w,i,rect,bays}=face;
    groundedBase(g,face,'lioz',bastion,0,.43);
    if (i===0) {
      const centre=w*.58;
      arch(g,face,'white','lioz','dark',centre,1.77,.43,3.47,1.25,5.46,.44,.7);
      rect('white',0,centre-2.21,.43,5.46);
      rect('white',centre+2.21,w,.43,5.46);
    } else {
      rect('white',0,w,.43,1.2);
      bays('white','dark','lioz',1.2,4.67,4.85,.49,.25,1);
      rect('white',0,w,4.67,5.46);
    }
    rect('lioz',0,w,5.46,5.81);
    bays('white','dark','lioz',5.81,8.12,4.85,.38,.26,1);
    rect('white',0,w,8.12,8.58);
    rect('lioz',0,w,8.58,8.85);
  });
  roofed(g,bastion,'white','tile',8.85,.05,h-8.9,1);
}
