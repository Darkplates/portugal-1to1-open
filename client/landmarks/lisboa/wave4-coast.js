import { sesimbra } from './w342-hilltowns.js';
import { SIDES, bands, one, quad, solid } from './geometry.js';
import { boxPlan, front, ringAt } from './wave4-geometry.js';
import { walls, roof } from './w342-envelopes.js';
import { groundedBase } from './wall-terrain.js';

export { telecabine } from './w342-cableway.js';

export { inferno } from './w342-terraces.js';

export { guia } from './w342-beacons.js';

export { condes } from './w342-courtyard-roofs.js';

function orientedQuad(g,key,a,b,c,d,out) {
  const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2];
  const vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
  const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
  if(nx*out[0]+ny*out[1]+nz*out[2]>=0) quad(g,key,a,b,c,d);
  else quad(g,key,d,c,b,a);
}

export function paula(g, parts, h) {
  const museum = one(parts, 'museum'), f = front(museum), b = boxPlan(museum);
  walls(g,museum,face=>{
    const {w,point,rect,i,recess}=face,[x,,z]=point(w/2,0);
    if(Math.hypot(x-f.x,z-f.z)>.03) {
      if (g.detail===2 && [4,8,11,17,21].includes(i)) {
        // Tall cast recesses with pigmented concrete reveals punctuate the
        // long blank elevations of the museum wing.
        const sw=Math.min(1.45,w*.16), c=w/2, a=c-sw/2, b=c+sw/2, y0=1.35, y1=4.85;
        if (g.geographicElevation) {
          if (a>0) groundedBase(g,face,'oxidized',museum,0,6.05,0,a);
          if (b<w) groundedBase(g,face,'oxidized',museum,0,6.05,b,w);
          groundedBase(g,face,'oxidized',museum,0,y0,a,b);
        } else {
          rect('oxidized',0,a,0,6.05);
          rect('oxidized',b,w,0,6.05);
          rect('oxidized',a,b,0,y0);
        }
        rect('oxidized',a,b,y1,6.05);
        recess('dark','oxidized',a,b,y0,y1,.42);
      } else if(g.geographicElevation) groundedBase(g,face,'oxidized',museum,0,6.05);
      else rect('oxidized',0,w,0,6.05);
      return;
    }
    // The entrance is the shadowed cut between the two red concrete
    // pyramids. Its returns are integral to the cast wall.
    const a=w/2-3.18,c=w/2+3.18,d=1.15,top=4.32;
    for (const [left,right] of [[0,a],[c,w]]) {
      if(g.geographicElevation) groundedBase(g,face,'oxidized',museum,0,top,left,right);
      else rect('oxidized',left,right,0,top);
    }
    rect('oxidized',0,w,top,6.05);
    rect('oxidized',a,c,0,.5,d);
    quad(g,'oxidized',point(c,top),point(a,top),point(a,top,d),point(c,top,d));
    for(const u of [a,c]) {
      const q=[point(u,0),point(u,0,d),point(u,top,d),point(u,top)];
      quad(g,'oxidized',...(u===a ? q : q.reverse()));
    }
  });
  roof(g,museum,'oxidized',6.05);
  g.box('oxidized', b.x - 4.6, 6.05, b.z - 1.5, 19.7, 2.81, 19.1);
  const z = f.z - 4.45;
  for (const side of SIDES) {
    const x = f.x + side * 5.75;
    // Hollow light wells with a recessed sky pane and a cast concrete lip.
    const corners = (w,d,y) => ringAt(x,z,w,d).map(([u,v]) => [u,y,v]);
    const base = corners(10.2,9.9,6.04), lip = corners(2.244,2.178,h);
    const inner = corners(1.6,1.55,h), pane = corners(1.6,1.55,h-.95);
    for (let i=0; i<4; i++) {
      const j = (i+1)%4;
      quad(g,'oxidized',base[i],base[j],lip[j],lip[i]);
      quad(g,'oxidized',lip[i],lip[j],inner[j],inner[i]);
      quad(g,'dark',inner[i],inner[j],pane[j],pane[i]);
    }
    quad(g,'slateBlue',...pane);
    if (g.detail) {
      for (const dx of SIDES) g.box('oxidized', x+dx*1.86, .18, z+4.98, .32, 3.77, .63);
      g.box('oxidized', x, 3.62, z+4.98, 4.04, .33, .64);
      g.box('oxidized', x, .08, z+5.02, 3.5, .16, .34);
      g.box('slateBlue', x, .36, z+5.03, 3.08, 3.12, .09);
    }
    g.box('dark', x, 0.24, z + 4.9, 3.42, 3.38, 0.22);
  }
  if (g.detail) {
    for (const dx of [-3,-1,1,3]) g.box('dark', f.x+dx, .5, f.z-.85, .1, 3.8, .18);
    g.box('dark', f.x, 3.56, f.z-.85, 6, .1, .17);
    // Cast strips line the deepened entrance reveals.
    for (const dx of [-3.18,3.18]) g.box('oxidized', f.x+dx, 0, f.z-.6, .18, 4.32, 1);
    g.box('oxidized', f.x, 4.32, f.z-.55, 6.8, .18, 1.3);
    bands(g, museum, 'oxidized', [5.93], .16);
  }
  g.box('slateBlue', f.x, 0.5, f.z-1, 6.30, 3.82, 0.15);
  g.box('oxidized', f.x, .04, f.z-.32, 6.34, .46, .64);
  // Projecting pigmented-concrete portal piers and a canopy lintel frame
  // the recessed glazed screen; dark bronze mullions divide the entrance.
  {
    const c=Math.cos(f.yaw), s=Math.sin(f.yaw);
    const P=(u,y,v)=>[f.x+c*u+s*v,y,f.z-s*u+c*v];
    const out=[s,0,c], tan=[c,0,-s], up=[0,1,0];
    for(const side of SIDES) {
      const u0=side*3.19,u1=side*3.61,uM=(u0+u1)/2;
      const outward=[tan[0]*side,0,tan[2]*side];
      orientedQuad(g,'oxidized',P(u0,0,.38),P(u1,0,.38),P(u1,4.62,.38),P(u0,4.62,.38),out);
      orientedQuad(g,'oxidized',P(u0,0,0),P(u0,0,.38),P(u0,4.62,.38),P(u0,4.62,0),[-tan[0]*side,0,-tan[2]*side]);
      orientedQuad(g,'oxidized',P(u1,0,.38),P(u1,0,0),P(u1,4.62,0),P(u1,4.62,.38),outward);
      orientedQuad(g,'oxidized',P(u0,4.62,0),P(u0,4.62,.38),P(u1,4.62,.38),P(u1,4.62,0),up);
    }
    const l0=-3.80,l1=3.80,y0=4.60,y1=4.98,v1=.52;
    orientedQuad(g,'oxidized',P(l0,y0,v1),P(l1,y0,v1),P(l1,y1,v1),P(l0,y1,v1),out);
    orientedQuad(g,'oxidized',P(l0,y0,0),P(l1,y0,0),P(l1,y0,v1),P(l0,y0,v1),[0,-1,0]);
    orientedQuad(g,'oxidized',P(l0,y0,0),P(l0,y0,v1),P(l0,y1,v1),P(l0,y1,0),[-c,0,s]);
    orientedQuad(g,'oxidized',P(l1,y0,v1),P(l1,y0,0),P(l1,y1,0),P(l1,y1,v1),[c,0,-s]);
    orientedQuad(g,'oxidized',P(l0,y1,0),P(l0,y1,v1),P(l1,y1,v1),P(l1,y1,0),up);
    for(const u of [-1.05,1.05])
      orientedQuad(g,'dark',P(u-.055,.55,.16),P(u+.055,.55,.16),P(u+.055,4.26,.16),P(u-.055,4.26,.16),out);
  }
}

export { ericeira } from './w342-belvederes.js';

export { santiago } from './w342-shore.js';

export { elevador } from './w342-entrances.js';

export { bruno } from './w342-forts.js';

export { sesimbra as castelo };

export { peninha } from './w342-sanctuaries.js';
