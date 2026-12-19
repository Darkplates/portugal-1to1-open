import { quad, SIDES } from './geometry.js';
import { soffit } from './wave4-geometry.js';
import { walls, roof } from './w342-envelopes.js';

function terminal(g,p,x,z) {
  soffit(g,p,'iron',1.8);
  walls(g,p,({rect,bays,w})=>{
    rect('white',0,w,1.8,2.46);
    bays('blueSteel','slateBlue','white',2.46,7.36,3.3,.81,.22,1);
    rect('iron',0,w,7.36,7.63);
    rect('white',0,w,7.63,8.5);
  });
  roof(g,p,'white',8.5);
  for(const s of SIDES) for(const t of SIDES)
    g.box('iron',x+s*7.6,0,z+t*3,.5,1.8,.5);
  g.box('blueSteel',x,8.5,z,16,.47,4.7);
  g.box('white',x,8.97,z,14,.32,4);
}

function cabin(g,x,y,z) {
  // The grip and hanger share the exact suspension vertex on the catenary.
  g.beam('iron',[x,y,z],[x-.33,y-1.23,z],.13);
  if(!g.detail) return g.box('slateBlue',x,y-3.39,z,2.31,2.23,1.35);
  g.box('blueSteel',x,y-3.39,z,2.17,.48,1.26);
  g.box('slateBlue',x,y-2.91,z,2.31,1.46,1.35);
  g.box('white',x,y-1.45,z,2.36,.29,1.39);
  if(g.detail===2) for(const s of SIDES) for(const u of SIDES)
    g.box('blueSteel',x+u,y-2.94,z+s*.673,.1,1.51,.075);
}

export function telecabine(g,[route,north,south,...pylons],h) {
  terminal(g,north,613,2.9);
  terminal(g,south,-613,-1.89);
  const levels=[6.3,10.5,17.5,28.1,29,29.4,h-.55,29.1,17.5,11,6.3];
  // Opposite sides of the mapped loop diverge over the river. Keep both
  // alignments and size each support to the actual wheel positions.
  const tracks=[[5,6,7,8,9,10,11,12,13,14,16],[0,31,30,29,28,27,26,25,24,23,22]]
    .map(row=>row.map((index,i)=>{
      const [x,z]=route.points[0][index];
      return [x+(i===10 ? 1.3 : i===0 ? -.7 : 0),levels[i]+.5,z];
    }));
  const poles=pylons.map(p=>p.at).sort(([a],[b])=>a-b);
  for(const [j,[x,z]] of poles.entries()) {
    const y=levels[j+1],n=[5,8,12][g.detail];
    g.cylinder('white',x,0,z,1.05,2.65,n);
    g.cylinder('blueSteel',x,2.65,z,.7,y-2.65,n,.71);
    const a=tracks[0][j+1][2],b=tracks[1][j+1][2];
    g.box('iron',x,y-.35,(a+b)/2,1.1,.4,b-a+.34);
    for(const path of tracks) {
      const [u,,v]=path[j+1];
      g.box('blueSteel',u,y,v,2.67,.55,.31);
      if(g.detail) g.beam('iron',[x,y-3.27,z],[u,y-.18,v],.19);
    }
  }
  for(const [side,path] of tracks.entries()) for(let i=1;i<path.length;i++) {
    const [x,y,z]=path[i-1],[u,v,w]=path[i],length=u-x;
    const sag=Math.min(4.4,length*.029);
    const at=t=>[x+t*length,y+t*(v-y)-4*sag*t*(1-t),z+t*(w-z)];
    const count=Math.floor(length/71),cuts=new Set([1]);
    for(let k=0;k<count;k++) {
      const t=(k+(side ? .69 : .31))/count;
      cuts.add(t);
      cabin(g,...at(t));
    }
    const n=Math.ceil(length/[80,37,16][g.detail]);
    for(let k=1;k<n;k++) cuts.add(k/n);
    let a=at(0);
    for(const t of [...cuts].sort((a,b)=>a-b)) {
      const b=at(t);
      const offset=([x,y,z],s)=>[x,y-.078,z+s*.044];
      for(const s of SIDES) quad(g,'iron',a,b,offset(b,s),offset(a,s));
      a=b;
    }
  }
}
