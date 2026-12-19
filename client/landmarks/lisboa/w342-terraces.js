import { cap, quad, solid, triangle } from './geometry.js';
import { railing } from './wave4-geometry.js';

// Split the original garden at the terrace wall. Both grade levels
// share the two interpolated intersections with the outer boundary.
function terrace(garden,side) {
  const ring=garden.points[0],out=[];
  for(const [i,[x,z]] of ring.entries()) {
    const [u,v]=ring[(i+1)%ring.length];
    if(side*(z-4)>0) out.push([x,z]);
    if((z>4)!==(v>4)) out.push([x+(u-x)*(4-z)/(v-z),4]);
  }
  return {points:[out]};
}

// Blade posts end on the stair treads. The horizontal bars follow
// the slope without needing hundreds of separate box instances.
function fence(g,x,z,u,v,base,end=base) {
  const count=Math.ceil(Math.hypot(u-x,v-z)/[3.88,1.96,.74][g.detail]);
  const at=(t,h)=>[x+t*(u-x),base+t*(end-base)+h,z+t*(v-z)];
  for(const y of [.26,.98]) g.beam('iron',at(0,y),at(1,y),.094);
  for(let i=0;i<=count;i++) {
    const t=i/count;
    if(!i || i===count) {
      const [a,b,c]=at(t,0);
      g.box('iron',a,b,c,.13,1.12,.13);
    } else {
      const d=.057/Math.hypot(u-x,v-z);
      quad(g,'iron',at(t-d,0),at(t+d,0),at(t+d,1),at(t-d,1));
    }
  }
}

export function alcantara(g,[garden,rim,fountain,view,...busts],h) {
  const high=g.geographicElevation ? 2.5 : 0,low=g.geographicElevation ? -9.7 : -5.5;
  const top=high+h-5.5;
  solid(g,terrace(garden,-1),'lioz',low,high-low);
  solid(g,terrace(garden,1),'lioz',low,.21);
  const stepCount=g.detail ? 20 : 10;
  for(const x of [-31,46]) {
    for(let i=0;i<stepCount;i++) {
      const t=(i+1)/stepCount;
      g.box('lioz',x,low+.21,4+(stepCount-i-.5)*16/stepCount,4.76,(high-low-.21)*t,16/stepCount);
    }
    for(const s of [-1,1]) {
      fence(g,x+s*2.22,4,x+s*2.22,20,high,low+.21);
    }
  }
  for(const [a,b] of [[-43,-33.5],[-28.5,43.5],[48.5,61]])
    fence(g,a,3.8,b,3.8,high);
  fence(g,-36,28.41,55,28.41,low+.21);
  // Fountain island inside the mapped basin. Keep the water surface
  // separate from the coping and the tapered stem.
  solid(g,rim,'lioz',high,.43,'azulejo');
  solid(g,fountain,'lioz',high,.51);
  const [x,z]=fountain.at;
  const n=[10,16,24][g.detail];
  g.lathe('lioz',x,high+.51,z,[[.68,0],[.51,.35],[.38,.67],[1.68,.96],[1.72,1.14],
    [.42,1.26],[.22,1.99],[.92,2.13],[.93,2.3],[.17,2.35],[.07,2.61]],n);
  g.cylinder('bronze',x,high+3.12,z,.13,top-high-3.12,8,.35);
  // Surveyed grades on the lower garden vary by more than five metres.
  // Extend each foot down to the shared foundation below the slope.
  const grades=[-7.46,-2.87,-2.15,-3.15,-6.81,-4.77];
  for(const [i,p] of busts.entries()) {
    const [a,c]=p.at,b=g.geographicElevation ? grades[i] : low+.21;
    g.box('lioz',a,low+.21,c,.88,b-low+.04,.88);
    g.box('lioz',a,b+.25,c,.56,1.07,.56);
    g.box('lioz',a,b+1.32,c,.79,.14,.77);
    g.cylinder('bronze',a,b+1.46,c,.31,.36,8,.73);
    g.ball('bronze',a,b+1.98,c,.21,.27,.22);
  }
  const [u,v]=view.at;
  const plinth=g.geographicElevation ? -8.73 : low+.21;
  g.box('lioz',u,low+.21,v,3.25,plinth-low+.63,.59);
  g.box('azulejo',u,plinth+.84,v,3.2,.11,.58);
}

// Vertical slices through the actual arch polygon. Each contour vertex
// is a breakpoint, including the two re-entrant lips above the channel.
function arch(g,ring,h) {
  const n=[6,12,24][g.detail];
  const xs=[...new Set([...ring.map(([x])=>x),...Array.from({length:n+1},(_,i)=>-7.5+13*i/n)])].sort((a,b)=>a-b);
  const section=x=>{
    const ends=[];
    for(const [i,[a,b]] of ring.entries()) {
      const [c,d]=ring[(i+1)%ring.length];
      if(x>=Math.min(a,c) && x<=Math.max(a,c)) ends.push(b+(x-a)*(d-b)/(c-a));
    }
    const r=(x+1)/6.5;
    const floor=Math.sqrt(Math.max(0,1-r*r))*(9.68+.46*Math.cos(x*1.63));
    const top=h-1.11*(1-Math.cos((x+1)*.52));
    const l=Math.min(...ends),u=Math.max(...ends);
    return [[x,floor,l],[x,floor,u],[x,top,u],[x,top,l]];
  };
  for(let i=1;i<xs.length;i++) {
    const a=section(xs[i-1]),b=section(xs[i]);
    for(let j=0;j<4;j++) {
      const k=(j+1)%4;
      quad(g,j===0 ? 'granite' : 'sandstone',a[j],b[j],b[k],a[k]);
    }
  }
}

function cliff(g,p,t) {
  const ring=p.points[0];
  const height=(x,z)=>t+.79*Math.sin(x*.45-z*.33)+.45*Math.sin(x*.15+z*.68);
  cap(g,'sandstone',p.points,height);
  for(const [i,[x,z]] of ring.entries()) {
    const [a,b]=ring[(i+1)%ring.length];
    const layers=g.detail===2 ? [0,.28,.36,.63,.74,1] : g.detail ? [0,.36,.73,1] : [0,.38,1];
    const at=(u,f)=>[u ? a : x,f*height(u ? a : x,u ? b : z),u ? b : z];
    for(let j=1;j<layers.length;j++) {
      const l=layers[j-1],r=layers[j];
      const key=j===1 || j===4 && i%3===0 ? 'granite' : 'sandstone';
      triangle(g,key,at(0,l),at(1,l),at(1,r));
      triangle(g,i%4===0 ? 'granite' : key,at(0,l),at(1,r),at(0,r));
    }
  }
}

export function inferno(g,[bridge,inlet,lip,ledge,lookout],h) {
  cliff(g,ledge,13.43);
  cliff(g,lip,11.8);
  arch(g,bridge.points[0],h);
  const path=lookout.points[0],deck=g.geographicElevation ? 12.77 : 4.5;
  for(let i=1;i<path.length;i++) {
    const [x,z]=path[i-1],[u,v]=path[i];
    quad(g,'granite',[x,0,z],[u,0,v],[u,deck,v],[x,deck,z]);
  }
  railing(g,'iron',path,deck,1.05);
}
