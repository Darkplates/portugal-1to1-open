import { bounds, quad } from './geometry.js';
import { roofed } from './wave4-geometry.js';
import { building } from './w342-public.js';
import { plazaHeight } from '../centro/wave4-geometry.js';

// Intersect the inside intervals at both frame edges and at every contour
// event between them. Between events the boundary is piecewise linear.
// This keeps the full width of a frame clear of the quarry's reentrant bays.
function spans(ring, left, right) {
  const events = [left, right, ...ring.map(p=>p[0]).filter(x=>x>left && x<right)];
  let ranges = [[-Infinity,Infinity]];
  for (const x of events) {
    const cuts = [];
    ring.forEach(([a,b],i)=>{
      const [c,d] = ring[(i+1)%ring.length];
      if ((a>x)!==(c>x)) cuts.push(b+(d-b)*(x-a)/(c-a));
    });
    cuts.sort((a,b)=>a-b);
    const next = [];
    for (const [a,b] of ranges) for (let j=1;j<cuts.length;j+=2) {
      const lo=Math.max(a,cuts[j-1]), hi=Math.min(b,cuts[j]);
      if (hi-lo>1) next.push([lo,hi]);
    }
    ranges=next;
  }
  return ranges;
}

export function lathHouse(g,[p,hall,entrance],h) {
  const ring=p.points[0], box=bounds(ring);
  const ground=(x,z)=>g.geographicElevation ? plazaHeight(p.surface,x,z) : 0;
  const count=[24,30,36,39][g.detail], pitch=box.w/count;
  const slats=[3,4,6,7][g.detail];
  for (let i=0;i<count;i++) {
    const left=box.x0+i*pitch+.025, right=left+pitch-.05;
    const x=(left+right)/2;
    for (const [a,b] of spans(ring,left,right)) {
      const steps=Math.ceil((b-a)/12);
      const stations=[];
      for (let j=0;j<=steps;j++) {
        const z=a+.16+(b-a-.32)*j/steps;
        const y=ground(x,z)+Math.min(h,h-1.45-1.6*(z-box.z)/box.d+.9*Math.cos(x*.056));
        stations.push([z,y]);
        g.box('iron',x,y-.31,z,right-left,.24,.21);
        const base=g.geographicElevation ? ground(x,z)-.2 : 0;
        g.box('iron',x,base,z,.15,y-.25-base,.15);
        if (g.detail && j%2===0) for (const sign of [-1,1]) {
          g.beam('iron',[x,y-1.5,z],[x+sign*pitch*.36,y-.25,z],.085,.085);
        }
      }
      const spacing=(right-left)/slats;
      for (let j=1;j<stations.length;j++) {
        const [z0,y0]=stations[j-1], [z1,y1]=stations[j];
        for (let k=0;k<slats;k++) {
          const u=left+spacing*(k+.12), v=left+spacing*(k+.88);
          const top=[[u,y0,z0],[u,y1,z1],[v,y1,z1],[v,y0,z0]];
          const bottom=top.map(([x,y,z])=>[x,y-.11,z]);
          quad(g,'wood',...top);
          quad(g,'wood',...bottom.slice().reverse());
          for (const side of [0,2]) {
            quad(g,'wood',bottom[side],bottom[side+1],top[side+1],top[side]);
          }
        }
      }
    }
  }
  // The mapped hall and ticket room have separate levels on the slope.
  for (const part of [hall,entrance]) {
    const height=part===hall ? 4 : 3.7;
    const base=g.geographicElevation ? part.y : 0;
    building(g,part,height,'concrete',({w,rect,bays},y)=>{
      rect('concrete',0,w,y,y+.46);
      bays('concrete','dark','iron',y+.46,y+height-.39,3.8,.74,.24,2);
      rect('wood',0,w,y+height-.39,y+height);
    });
    if (part===hall) roofed(g,hall,'concrete','wood',base+height,.08,1.17);
  }
}
