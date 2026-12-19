import { quad } from './geometry.js';
import { walls, roof } from './w342-envelopes.js';
import { doors, crest } from './w342-courts.js';
import { storey, hip } from './w342-complexes.js';
import { frontage } from './w342-parishes.js';
import { roofed, soffit } from './wave4-geometry.js';

export function prazeres(g,[chapel,gate,...lodges],h) {
  walls(g,chapel,f=>{
    if(f.i===1 || f.i===2) return;
    f.rect('lioz',0,f.w,0,.62);
    f.rect('white',0,f.w,.62,4.71);
    storey(g,f,'white',4.71,11.06,5);
  });
  frontage(g,chapel,[1,2],f=>{
    f.splitSill=f.ledge;
    f.rect('lioz',0,f.w,0,.44);
    doors(g,f,'white','lioz',1,.44,6.32,1.15);
    f.rect('lioz',0,f.w,6.32,6.92);
    doors(g,f,'white','lioz',3,6.92,10.36,.68);
    f.rect('lioz',0,f.w,10.36,11.06);
    crest(g,f,f.w-.23,11.06,15.72,'white','lioz',false);
    const [x,,z]=f.point(f.w/2,0,.43);
    g.box('lioz',x,15.66,z,.18,h-15.66,.19);
    g.box('lioz',x,16.55,z,.94,.17,.15);
  });
  roof(g,chapel,'tile',11.06);
  hip(g,-9.76,-15.52,9.73,14.91,11.06,14.86);
  const base=g.geographicElevation ? -.8 : 0;
  for(const p of lodges) {
    walls(g,p,f=>{
      const {w,i,rect}=f;
      rect('lioz',0,w,base,base+.72);
      if(i===6) doors(g,f,'white','lioz',3,base+.72,base+5.73,.92);
      else storey(g,f,'white',base+.72,base+5.73,4.1);
      rect('lioz',0,w,base+5.73,base+6.32);
    });
    roofed(g,p,'white','tile',base+6.32,.14,1.87,1);
    // Lodge chimneys rise from inside the mapped roofs.
    const ring=p.points[0];
    const cx=ring.reduce((s,[x])=>s+x,0)/ring.length, cz=ring.reduce((s,[,z])=>s+z,0)/ring.length;
    g.box('white',cx,base+6.6,cz,.9,2.5,.9);
    g.box('lioz',cx,base+9.1,cz,1.08,.24,1.08);
  }
  // Existing gate point and 13.2 m pier spacing between the two lodges.
  const [x,z]=gate.at;
  for(const s of [-1,1]) {
    const u=x+s*6.6;
    g.box('lioz',u,base,z,1.46,6.31,1.46);
    g.box('white',u,base+6.31,z,1.72,.46,1.69);
    g.cylinder('lioz',u,base+6.77,z,.48,.96,8,.27);
  }
  g.box('lioz',x,base+5.79,z,12.11,.52,1.16);
  const n=[6,14,30][g.detail];
  for(let i=0;i<=n;i++) {
    const u=i/n;
    g.box('dark',x+11.72*(u-.5),base,z,.095,3.98+1.12*Math.sin(Math.PI*u),.12);
  }
  for(const y of [.23,3.69]) g.box('dark',x,base+y,z,11.86,.18,.15);
}

export function elevador(g,[shaft,bridge,station],h) {
  const b=g.geographicElevation ? 1.6 : 0,top=b+h,deck=top-4.35;
  walls(g,shaft,f=>{
    const {w,i,rect,point}=f;
    const n=[5,9,14][g.detail],step=(top-6-b)/n;
    for(let j=0;j<n;j++) {
      const y=b+j*step,t=y+step;
      rect('iron',0,w,y,y+.23);
      rect('blueSteel',0,.12,y+.23,t);
      rect('blueSteel',w-.12,w,y+.23,t);
      f.recess('glass','iron',.12,w-.12,y+.23,t,.14);
      if(g.detail && w>1.3) {
        const [l,r]=(i+j)%2 ? [.12,w-.12] : [w-.12,.12];
        const q=[point(l,y+.23,.04),point(r,t-.25,.04),point(r,t,.04),point(l,y+.48,.04)];
        quad(g,'blueSteel',...(l<r ? q : q.reverse()));
      }
    }
    rect('iron',0,w,top-6,deck);
    f.bays('blueSteel','glass','iron',deck,top-.86,w,.76,.14);
    rect('iron',0,w,top-.86,top);
  });
  roof(g,shaft,'iron',top);
  soffit(g,station,'concrete',deck-.32);
  walls(g,station,f=>{
    f.rect('concrete',0,f.w,deck-.32,deck+.21);
    if(f.i===10) {
      // Keep the passage clear above the pedestrian deck.
      const m=(f.w-2.83)/2;
      f.rect('blueSteel',0,m,deck+.21,top-1.11);
      f.rect('blueSteel',f.w-m,f.w,deck+.21,top-1.11);
      f.rect('iron',m,f.w-m,deck+2.88,top-1.11);
    } else f.bays('blueSteel','glass','iron',deck+.21,top-1.11,1.91,.73,.11);
    f.rect('iron',0,f.w,top-1.11,top-.62);
  });
  roof(g,station,'iron',top-.62);
  // Converge on the actual bridge axis. Stop the rails at the station.
  const [[x,z],[u,v]]=bridge.points[0];
  const end=-5.87,at=t=>x+(u-x)*(t-z)/(v-z);
  const course=y=>[[x-1.42,y,z],[at(end)-1.42,y,end],[at(end)+1.42,y,end],[x+1.42,y,z]];
  const lower=course(deck-.29),upper=course(deck+.29);
  quad(g,'concrete',...upper.toReversed());
  quad(g,'concrete',...lower);
  for(let i=0;i<4;i++) quad(g,'concrete',lower[i],upper[i],upper[(i+1)%4],lower[(i+1)%4]);
  for(const side of [-1,1]) {
    const a=1.28*side;
    const n=[4,8,14][g.detail];
    for(let j=0;j<=n;j++) {
      const t=z+.1+(end-z-.2)*j/n;
      g.box('blueSteel',at(t)+a,deck+.28,t,.12,1.27,.12);
    }
    for(const y of [.61,1.49]) g.beam('iron',[x+a,deck+y,z],[at(end)+a,deck+y,end],.13);
  }
}
