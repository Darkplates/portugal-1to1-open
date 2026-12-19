import { quad, triangle } from './geometry.js';
import { walls, roof } from './w342-envelopes.js';
import { hip, storey } from './w342-complexes.js';
import { doors, crest, flight } from './w342-courts.js';
import { arch } from './w342-industrial.js';
import { recessedCourse } from './w342-relief.js';

export function teatro(g,[p],h) {
  walls(g,p,f=>{
    const {w,i,rect,point}=f;
    if(i!==4) rect('marble',0,w,0,.76);
    if(i===4) {
      // The portico is cut into the surveyed front, including both returns.
      const plane=d=>[point(0,.76,d),point(w,.76,d),point(w,16.18,d),point(0,16.18,d)];
      const a=plane(0),b=plane(3.21);
      flight(g,f,0,w,.76,1.27,[1,2,4][g.detail]);
      quad(g,'lioz',point(0,.76,1.27),point(w,.76,1.27),b[1],b[0]);
      for(let j=1;j<4;j++) quad(g,'marble',a[j],a[(j+1)%4],b[(j+1)%4],b[j]);
      const wall={w,point:(u,y,d=0)=>point(u,y,d+3.21),
        rect:(k,l,r,y,t,d=0)=>rect(k,l,r,y,t,d+3.21)};
      doors(g,wall,'lioz','marble',3,.76,8.35,.9);
      doors(g,wall,'lioz','marble',3,8.35,16.18,.65);
      for(let j=0;j<6;j++) {
        const [x,,z]=point(.96+j*(w-1.92)/5,0,1.87);
        const n=[6,10,16][g.detail];
        g.cylinder('marble',x,.76,z,.81,.92,n);
        g.cylinder('lioz',x,1.68,z,.58,13.61,n,.84);
        g.cylinder('marble',x,15.29,z,.58,.52,n,1.37);
        g.box('marble',x,15.81,z,1.67,.37,1.57);
      }
      crest(g,f,w-.14,17.74,22.26,'lioz','marble',false);
      const [x,,z]=point(w/2,0,.48);
      g.cylinder('marble',x,22.03,z,.32,1.41,8,.68);
      g.cylinder('marble',x,23.44,z,.19,h-23.44,8,.76);
    } else {
      if(i===3 || i===5) doors(g,f,'lioz','marble',5,.76,6.35,.9);
      else storey(g,f,'lioz',.76,6.35,5.9,'marble',.5);
      storey(g,f,'lioz',6.35,12.76,5.1,'marble',.5);
      storey(g,f,'lioz',12.76,16.18,5.1,'marble',.5);
    }
    if (g.detail===2 && (i===4 || w>12)) recessedCourse(g,f,{wall:'marble',lining:'lioz',sill:16.18,head:17.74,margin:.4,depth:.26});
    else rect('marble',0,w,16.18,17.74);
  });
  roof(g,p,'tile',17.74);
  hip(g,-30.37,-14.5,30.36,13.74,17.74,21.73);
  if (g.detail===2) {
    // Marble chimneys with lioz caps behind the portico front (edge 4).
    const ring=p.points[0], [x,z]=ring[4], [u,v]=ring[5];
    const len=Math.hypot(u-x,v-z), c=(u-x)/len, s=(v-z)/len;
    for (const t of [.35,.65]) {
      const mx=x+c*len*t+s*2.5, mz=z+s*len*t-c*2.5, a=.45, b=.56, y0=18.3, y1=20.3, y2=20.58;
      quad(g,'marble',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
      quad(g,'marble',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'marble',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
      quad(g,'marble',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'lioz',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      quad(g,'lioz',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx-a,y1,mz-a],[mx-b,y2,mz+b],[mx+b,y2,mz+b]);
      quad(g,'lioz',[mx-b,y2,mz-b],[mx-b,y2,mz+b],[mx+b,y2,mz+b],[mx+b,y2,mz-b]);
    }
  }
}

// All four sides of a pyramid meet the next stone at the inset bed.
// A cut surround bridges the bed and the front at each window jamb.
function ashlar(g,f,l,r,b,t) {
  const d=[0,.18,.27][g.detail];
  if(!d) return f.rect('lioz',l,r,b,t);
  const pitch=g.detail===2 ? .59 : 1.15;
  const n=Math.max(1,Math.round((r-l)/pitch)),m=Math.max(1,Math.round((t-b)/pitch));
  const point=(i,j,z=d)=>f.point(l+(r-l)*i/n,b+(t-b)*j/m,z);
  for(let i=0;i<n;i++) for(let j=0;j<m;j++) {
    const a=point(i+.5,j+.5,0);
    const q=[point(i,j),point(i+1,j),point(i+1,j+1),point(i,j+1)];
    for(let k=0;k<4;k++) triangle(g,'lioz',q[k],q[(k+1)%4],a);
  }
  const front=[point(0,0,0),point(n,0,0),point(n,m,0),point(0,m,0)];
  const back=[point(0,0),point(n,0),point(n,m),point(0,m)];
  // Share each horizontal return with the next course.
  for(const i of b===.38 ? [0,1,2,3] : [1,2,3])
    quad(g,'marble',front[i],front[(i+1)%4],back[(i+1)%4],back[i]);
}

export function bicos(g,[p],h) {
  walls(g,p,f=>{
    const {w,i,rect}=f;
    rect('marble',0,w,0,.38);
    for(let level=0;level<4;level++) {
      const b=.38+level*3.76,t=b+3.76;
      if(i!==1) {
        storey(g,f,'lioz',b,t,4.7,'marble');
        continue;
      }
      let l=.18;
      rect('marble',0,l,b,t);
      for(const [j,u] of [.125,.36,.63,.876].entries()) {
        const c=w*u,r=j===1 && level===0 ? 1.32 : level>1 ? .99 : .78;
        const sill=b+(level===0 ? 0 : .48);
        ashlar(g,f,l,c-r-.25,b,t);
        rect('marble',c-r-.25,c+r+.25,b,sill);
        arch(g,f,'lioz','marble','dark',c,r,sill,b+2.25,1.02,t,.25,.71,level>1);
        l=c+r+.25;
      }
      ashlar(g,f,l,w-.18,b,t);
      rect('marble',w-.18,w,b,t);
    }
    rect('marble',0,w,15.42,15.88);
  });
  roof(g,p,'tile',15.88);
  hip(g,-9.12,-10.96,9.12,10.05,15.88,h);
}
