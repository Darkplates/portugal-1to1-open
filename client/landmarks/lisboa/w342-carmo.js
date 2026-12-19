import { quad, series, triangle, TAU } from './geometry.js';
import { walls, roof } from './w342-envelopes.js';
import { arch } from './w342-industrial.js';
import { recessedCourse } from './w342-relief.js';

// A pointed arch made from two circular segments. Interpolate the complete
// cross-section at each station instead of joining disconnected chords.
function rib(g,x,z,half,base,top,longitudinal=false) {
  const count=g.detail ? 16 : 8;
  const section=(i,offset)=>{
    const t=i*2/count-1;
    const rise=Math.sqrt(1-(1+Math.abs(t))**2/4)/Math.sqrt(.75);
    const y=base+(top-base)*rise;
    const at=(d,h)=>longitudinal ? [x-d,h,z+half*t] : [x+half*t,h,z+d];
    return [at(-offset,y),at(offset,y),at(offset,y-.64),at(-offset,y-.64)];
  };
  let a=section(0,.55);
  for (let i=1;i<=count;i++) {
    const b=section(i,.55);
    for (let k=0;k<4;k++) {
      const j=(k+1)%4;
      quad(g,k===2 ? 'lioz' : 'sandstone',a[k],a[j],b[j],b[k]);
    }
    a=b;
  }
}

// Both halves of the main portal use the same height function across the
// surveyed centre vertex. The mouldings are set into the massive front.
function westFront(g,face) {
  const {i,w,rect}=face;
  const left=i===49;
  const u=t=>left ? w-t : t;
  const point=(x,y,d=0)=>face.point(x===u(w) ? u(w-d*.14) : x,y,d);
  const top=(t,r)=>4.52+1.23*r*Math.sqrt(Math.max(0,1-((1+t/r)/2)**2));
  const n=g.detail ? 16 : 8;
  const d=g.detail ? 1.5 : .24;
  const rings=[[2.59,d],[2.86,d*.72],[3.07,d*.68],[3.41,d*.32],[3.71,0]];
  const strip=(key,...p)=>quad(g,key,...(left ? p.reverse() : p));
  for (let j=0;j<n;j++) {
    const a=1-Math.cos(j*Math.PI/2/n),b=1-Math.cos((j+1)*Math.PI/2/n);
    const at=(t,[r,depth])=>point(u(t*r),top(t*r,r),depth);
    strip('dark',point(u(a*2.59),.12,d),point(u(b*2.59),.12,d),at(b,rings[0]),at(a,rings[0]));
    for (let k=1;k<rings.length;k++) {
      const p=rings[k-1],q=rings[k],key=k%2 ? 'lioz' : 'sandstone';
      strip(key,at(a,p),at(b,p),at(b,q),at(a,q));
      if (!j) strip(key,point(u(p[0]),.12,p[1]),point(u(q[0]),.12,q[1]),at(1,q),at(1,p));
    }
    strip('sandstone',at(a,rings[4]),at(b,rings[4]),point(u(b*3.71),9),point(u(a*3.71),9));
  }
  rect('granite',0,w,0,.12);
  rect('sandstone',left ? 0 : 3.71,left ? w-3.71 : w,.12,9);
  rect('lioz',0,w,9,9.37);
  // A circular reveal divided at the same centre vertex as the doorway.
  const at=(t,r,depth)=>point(u(Math.cos(t)*r),12.43+Math.sin(t)*r,depth);
  for (let j=0;j<n;j++) {
    const a=Math.PI*(j/n-.5),b=Math.PI*((j+1)/n-.5);
    const edge=t=>at(t,3.06/Math.max(Math.abs(Math.cos(t)),Math.abs(Math.sin(t))),0);
    strip('sandstone',at(a,2.4,0),edge(a),edge(b),at(b,2.4,0));
    strip('lioz',at(a,1.92,.6),at(a,2.4,0),at(b,2.4,0),at(b,1.92,.6));
    const pane=[point(u(0),12.43,.6),at(a,1.92,.6),at(b,1.92,.6)];
    triangle(g,'dark',...(left ? pane.reverse() : pane));
    if (g.detail && j%2===0) g.beam('lioz',point(u(0),12.43,.58),at(a,1.94,.58),.097,.094);
  }
  if(g.detail===2) {
    // Stone tracery ring in front of the rose glazing.
    for(let j=0;j<n;j++) {
      const a=Math.PI*(j/n-.5), b=Math.PI*((j+1)/n-.5);
      const q=[at(a,1.42,.52),at(b,1.42,.52),at(b,1.22,.52),at(a,1.22,.52)];
      quad(g,'lioz',...(left ? q.reverse() : q));
    }
  }
  rect('sandstone',left ? 0 : 3.06,left ? w-3.06 : w,9.37,15.49);
  rect('lioz',0,w,15.49,15.93);
  // Raised stone gable over the west cornice, peaking at the shared centre.
  triangle(g,'sandstone',point(0,15.93),point(w,15.93),point(left ? w : 0,17.05));
  strip('sandstone',point(u(w),0),point(u(w),0,1.46),point(u(w),15.93,1.46),point(u(w),15.93));
  strip('lioz',point(u(0),15.93),point(u(w),15.93),point(u(w),15.93,1.46),point(u(0),15.93,1.46));
  strip('sandstone',point(u(w),0,1.46),point(u(0),0,1.46),point(u(0),15.93,1.46),point(u(w),15.93,1.46));
}

export function carmo(g,[church],h) {
  roof(g,church,'granite',.12);
  walls(g,church,face=>{
    const {w,i,rect,point}=face;
    if (i===49 || i===50) return westFront(g,face);
    const high=i<35 || i===71 ? 10.37 : i>=47 && i<=52 ? 12.32 : 6.67;
    const d=Math.min(.91,w*.11);
    const a=d*2.65,b=w-a;
    rect('granite',0,w,0,.84);
    if (w>5.6) {
      const x=w/2;
      rect('sandstone',0,x-1.11,.84,high-.48);
      arch(g,face,'sandstone','lioz','dark',x,.88,.84,high-2.3,1.35,high-.48,.23,d*.95,true);
      rect('sandstone',x+1.11,w,.84,high-.48);
    } else if (g.detail===2 && w>2.6) {
      // Tall stone-framed lancet light in the chapel bay between buttresses.
      const x=w/2, rw=Math.max(.34,Math.min(.55,w*.15)), fo=rw+.16;
      const sill=1.35, head=high-1.9;
      rect('sandstone',0,x-fo,.84,high-.48);
      rect('sandstone',x+fo,w,.84,high-.48);
      rect('sandstone',x-fo,x+fo,.84,sill);
      rect('sandstone',x-fo,x+fo,head,high-.48);
      rect('lioz',x-fo,x-rw,sill,head);
      rect('lioz',x+rw,x+fo,sill,head);
      rect('lioz',x-rw,x+rw,sill,sill+.14);
      rect('lioz',x-rw,x+rw,head-.14,head);
      const l=x-rw, r=x+rw, b=sill+.14, t=head-.14, dp=.28;
      rect('dark',l,r,b,t,dp);
      quad(g,'lioz',face.point(l,b),face.point(l,b,dp),face.point(l,t,dp),face.point(l,t));
      quad(g,'lioz',face.point(r,b,dp),face.point(r,b),face.point(r,t),face.point(r,t,dp));
      quad(g,'lioz',face.point(l,b),face.point(r,b),face.point(r,b,dp),face.point(l,b,dp));
      quad(g,'lioz',face.point(r,t,dp),face.point(r,t),face.point(l,t),face.point(l,t,dp));
    } else rect('sandstone',0,w,.84,high-.48);
    if (g.detail===2 && w>5.6) recessedCourse(g,face,{wall:'lioz',lining:'sandstone',sill:high-.48,head:high,margin:.35,depth:.22});
    else rect('lioz',0,w,high-.48,high);
    const l=point(a,high,d),r=point(b,high,d);
    quad(g,'lioz',point(0,high),point(w,high),r,l);
    quad(g,'sandstone',point(b,0,d),point(a,0,d),l,r);
    quad(g,'sandstone',point(a,0,d),point(0,0),point(0,high),l);
    quad(g,'sandstone',point(w,0),point(b,0,d),r,point(w,high));
  });
  // Sandstone cross on the west gable apex, below the 18 m arch crowns.
  {
    const ring=church.points[0], [cx,cz]=ring[50];
    const x=cx, z=cz-.45;
    g.box('sandstone',x,16.9,z,.22,1.05,.22);
    g.box('sandstone',x,17.45,z,.82,.2,.22);
  }
  const axis=-.63,half=6.35;
  for (const z of series(6,-6.2,8.35)) {
    for (const sign of [-1,1]) {
      const x=axis+sign*half;
      g.cylinder('granite',x,.12,z,1.13,.53,8);
      g.cylinder('lioz',x,.65,z,.98,.44,8,.83);
      g.cylinder('sandstone',x,1.09,z,.77,8.53,12);
      if (g.detail) for (const a of series(4,0,TAU/4)) {
        g.cylinder('lioz',x+.69*Math.cos(a),1.09,z+.69*Math.sin(a),.2,8.53,8);
      }
      g.cylinder('lioz',x,9.62,z,.83,.56,8,1.3);
      g.box('sandstone',x,10.18,z,2.18,.44,2.18);
      if (z>0) rib(g,x,z-4.175,4.175,10.58,15.42,true);
    }
    rib(g,axis,z,half,10.58,h);
  }
}
