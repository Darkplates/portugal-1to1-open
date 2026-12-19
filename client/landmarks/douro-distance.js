import { BRIDGES } from './norte/bridges.js';
import { flushSurfaces, quad } from './norte/geometry.js';
import { BRIDGE_PLACEMENTS } from './bridge-decks.js';
import { douroFoundations } from './douro-foundations.js';

// Same stationing, axes, deck heights, haunches, railing and web nodes as
// the mounted Norte models. Only the section of thin members changes.
// A triangular tube without buried end caps takes six triangles per rod.
// All the narrow members of these three builders lie in vertical XY planes.
function rod(g, paint, a, b, width, depth) {
  const x=b[0]-a[0], y=b[1]-a[1], k=width/(2*Math.hypot(x,y));
  const section=([u,v,w])=>[
    [u-y*k,v+x*k,w-depth/2],
    [u+y*k,v-x*k,w],
    [u-y*k,v+x*k,w+depth/2],
  ];
  const p=section(a), q=section(b);
  for (let i=0;i<3;i++) {
    const j=(i+1)%3;
    quad(g,paint,p[i],q[i],q[j],p[j]);
  }
}

export function douroSpan(id,width,height) {
  const half=BRIDGE_PLACEMENTS[id][3]/2;
  const placement={bounds:[-half,-width/2,half,width/2]};
  return (g,_,ctx)=>{
    const profile=Object.create(g);
    profile.surfaces=new Map();
    profile.detail=({low:0,medium:1,high:2,ultra:3})[ctx.settings?.quality]??2;
    profile.box=(m,x,y,z,w,h,d,yaw)=>{
      if (!yaw && d<.3 && Math.min(w,h)<.3) {
        if(w<h) rod(profile,m,[x,y,z],[x,y+h,z],w,d);
        else rod(profile,m,[x-w/2,y+h/2,z],[x+w/2,y+h/2,z],h,d);
      } else g.box(m,x,y,z,w,h,d,yaw);
    };
    profile.beam=(m,a,b,w,d=w)=>{
      if (w<.75 && d<.75 && a[2]===b[2]) rod(profile,m,a,b,w,d);
      else g.beam(m,a,b,w,d);
    };
    BRIDGES[id](profile,placement,{id,heightM:height});
    flushSurfaces(profile);
    douroFoundations(g,id,true);
  };
}
