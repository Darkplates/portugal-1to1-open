import { quad, triangle } from './geometry.js';
import { frustum, ringAt, roofed } from './wave4-geometry.js';
import { walls, roof } from './w342-envelopes.js';
import { crest, doors, sash } from './w342-courts.js';

export function bell(g,x,z,width,base,top,trim) {
  const part={points:[ringAt(x,z,width,width)]};
  walls(g,part,face=>{
    const {w,rect}=face;
    rect('white',0,w,base,top-8.1);
    rect(trim,0,w,top-8.1,top-7.65);
    doors(g,face,'white',trim,1,top-7.65,top-3.67);
    rect(trim,0,w,top-3.67,top-3.19);
  });
  frustum(g,'tile',x,z,top-3.19,width,width,2.4,.21);
  g.cylinder(trim,x,top-.79,z,.34,.34,8,.95);
  g.cylinder(trim,x,top-.45,z,.31,.45,8,.09);
}

function lodge(g,p,y,h,wall,trim,door,deep=.48,recessDepth=.2) {
  walls(g,p,face=>{
    const {w,i,rect,bays}=face;
    rect(trim,0,w,y,y+.26);
    if (i===door) doors(g,face,wall,trim,1,y+.26,y+h-.46,deep);
    else {
      rect(wall,0,w,y+.26,y+1.35);
      bays(wall,'dark',trim,y+1.35,y+h-.87,3.8,.39,recessDepth,1);
      rect(wall,0,w,y+h-.87,y+h-.46);
    }
    rect(trim,0,w,y+h-.46,y+h);
  });
  roofed(g,p,wall,'tile',y+h,.05,h>4 ? 1.85 : 1.15);
}

export function espichel(g,[church,west,east,house,ruin,chapel],h) {
  walls(g,church,face=>{
    const {i,w,rect,bays}=face;
    rect('lioz',0,w,0,.32);
    if (i===7) {
      doors(g,face,'white','lioz',3,.32,5.92);
      rect('lioz',0,w,5.92,6.42);
      rect('white',0,w,6.42,7.15);
      for (let j=0;j<3;j++) sash(g,face,'white','lioz',j*w/3,(j+1)*w/3,7.15,11.86);
      rect('white',0,w,11.86,13.43);
      crest(g,face,9,14.3,20.07,'white','lioz',true);
    } else {
      rect('white',0,w,.32,7.4);
      bays('white','dark','lioz',7.4,11.79,4.42,.41,.25,1);
      rect('white',0,w,11.79,13.43);
    }
    rect('lioz',0,w,13.43,14.3);
  });
  roofed(g,church,'white','tile',14.3,.07,4.73,0);
  for (const x of [-7.04,5.99]) bell(g,x,15.34,4.46,14.3,h,'lioz');
  // Only the three long edges facing the terreiro have the pilgrims'
  // arcade. Keep one room above each arch despite the split east wing.
  for (const p of [west,east]) {
    walls(g,p,face=>{
      const {i,w,rect,bays}=face;
      const inner=p===west ? i===11 : i===22 || i===23;
      const count=Math.max(1,Math.round(w/4.83));
      rect('lioz',0,w,0,.14);
      if (inner) doors(g,face,'white','lioz',count,.14,3.65,1.34);
      else {
        rect('white',0,w,.14,1.13);
        bays('white','dark','lioz',1.13,3.02,4.7,.32,.23,1);
        rect('white',0,w,3.02,3.65);
      }
      rect('lioz',0,w,3.65,3.92);
      rect('white',0,w,3.92,4.44);
      if (inner) for (let j=0;j<count;j++) sash(g,face,'white','lioz',j*w/count,(j+1)*w/count,4.44,6.53);
      else bays('white','dark','lioz',4.44,6.53,4.7,.35,.23,1);
      rect('white',0,w,6.53,6.89);
      rect('lioz',0,w,6.89,7.1);
    });
    roofed(g,p,'white','tile',7.1,.05,2.05,0);
  }
  lodge(g,house,0,6,'white','lioz',1);
  lodge(g,chapel,0,3.3,'white','lioz',5);
  walls(g,ruin,({w,rect,point})=>{
    const d=Math.min(w*.09,.5);
    rect('lioz',0,w,0,4.1);
    quad(g,'lioz',point(0,4.1),point(w,4.1),point(w-2*d,4.1,d),point(2*d,4.1,d));
    quad(g,'lioz',point(w-2*d,0,d),point(2*d,0,d),point(2*d,4.1,d),point(w-2*d,4.1,d));
  });
}

export function peninha(g,[,chapel,lodgeA,lodgeB,palace,hermitage],h) {
  const y=g.geographicElevation ? 3.5 : 0;
  lodge(g,chapel,y,6.1,'white','granite',3,.85,.38);
  for (const p of [lodgeA,lodgeB]) lodge(g,p,g.geographicElevation ? -2.2 : 0,4.3,'white','granite',0,.85,.38);
  lodge(g,hermitage,g.geographicElevation ? -16.03 : 0,4.6,'granite','white',1,.85,.38);
  walls(g,palace,face=>{
    const {w,i,rect,bays,point}=face;
    rect('granite',0,w,0,.29);
    if (i===4) doors(g,face,'granite','white',2,.29,4.6,.85);
    else bays('granite','dark','white',.29,4.6,3,.44,.42,1);
    rect('granite',0,w,4.6,5.36);
    rect('white',0,w,5.36,5.55);
    rect('granite',0,w,5.55,6.24);
    bays('granite','dark','white',6.24,9.42,2.45,.46,.32,2);
    rect('granite',0,w,9.42,10.36);
    rect('white',0,w,10.36,10.7);
    if (w<1.6) return;
    const count=Math.ceil(w/2.2);
    for (let j=0;j<count;j++) {
      const a=w*(j+.26)/count,b=w*(j+.74)/count;
      const layer=v=>[point(a,v),point(b,v),point(b,v,.23),point(a,v,.23)];
      const low=layer(10.7),high=layer(11.42);
      quad(g,'granite',...high);
      for (let k=0;k<4;k++) quad(g,'granite',low[k],low[(k+1)%4],high[(k+1)%4],high[k]);
    }
  });
  roof(g,palace,'granite',10.7);
  const corners=[[-1.64,-1.69],[4.32,6.47],[6.79,4.68],[1.14,-2.36]];
  corners.forEach(([x,z],i)=>{
    const [u,v]=corners[(i+1)%4];
    triangle(g,'tile',[x,10.7,z],[u,10.7,v],[2.5,h,1.86]);
  });
  // Two granite chimneys break the steep pyramid slopes. Built from
  // wall quads so the existing material batches keep their draw count.
  for (const [x,z] of [[.64,.26],[4.43,3.13]]) {
    const a=.425,b=.51,y0=11.8,y1=14.6,y2=14.84;
    quad(g,'granite',[x+a,y0,z-a],[x-a,y0,z-a],[x-a,y1,z-a],[x+a,y1,z-a]);
    quad(g,'granite',[x-a,y0,z+a],[x+a,y0,z+a],[x+a,y1,z+a],[x-a,y1,z+a]);
    quad(g,'granite',[x+a,y0,z+a],[x+a,y0,z-a],[x+a,y1,z-a],[x+a,y1,z+a]);
    quad(g,'granite',[x-a,y0,z-a],[x-a,y0,z+a],[x-a,y1,z+a],[x-a,y1,z-a]);
    quad(g,'white',[x+a,y1,z-a],[x-a,y1,z-a],[x-b,y2,z-b],[x+b,y2,z-b]);
    quad(g,'white',[x-a,y1,z+a],[x+a,y1,z+a],[x+b,y2,z+b],[x-b,y2,z+b]);
    quad(g,'white',[x+a,y1,z+a],[x+a,y1,z-a],[x+b,y2,z-b],[x+b,y2,z+b]);
    quad(g,'white',[x-a,y1,z-a],[x-a,y1,z+a],[x-b,y2,z+b],[x-b,y2,z-b]);
    quad(g,'white',[x-b,y2,z-b],[x-b,y2,z+b],[x+b,y2,z+b],[x+b,y2,z-b]);
  }
}
