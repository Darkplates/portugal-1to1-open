import { quad, triangle } from './geometry.js';
import { walls, roof } from './w342-envelopes.js';
import { box, hip, storey } from './w342-complexes.js';
import { doors, sash } from './w342-courts.js';
import { recessedCourse } from './w342-relief.js';

// Recesses span the wall thickness. Posts and rails stand on the lower
// return of the opening, always inside the original building line.
function balcony(g,f,wall,trim,b,t,count) {
  const pitch=f.w/count;
  for(let j=0;j<count;j++) {
    const l=j*pitch,r=l+pitch,a=l+.34,c=r-.34;
    f.rect(trim,l,a,b,t);
    f.rect(trim,c,r,b,t);
    f.rect(trim,a,c,b,b+.26);
    f.rect(trim,a,c,t-.26,t);
    f.recess('dark',trim,a,c,b+.26,t-.26,1.35,2);
    if(!g.detail) continue;
    f.rect(wall,a,c,b+1.12,b+1.28,.14);
    for(let k=1;k<7;k++) {
      const u=a+(c-a)*k/7;
      f.rect(trim,u-.06,u+.06,b+.26,b+1.12,.14);
    }
  }
}

export function chalet(g,[p],h) {
  const base=g.geographicElevation ? Math.min(...p.vertexGround)-.4 : 0;
  walls(g,p,f=>{
    const {w,i,rect}=f;
    rect('wood',0,w,base,.43);
    if(i===7 || i===8) {
      doors(g,f,'yellow','wood',2,.43,3.54,.95);
      balcony(g,f,'wood','wood',3.54,7.14,2);
    } else {
      storey(g,f,'yellow',.43,3.54,4.4,'wood',.5);
      storey(g,f,'yellow',3.54,7.14,4.4,'wood',.5);
    }
    if(g.detail===2 && (i===7 || i===8)) recessedCourse(g,f,{wall:'wood',lining:'wood',sill:7.14,head:7.48,margin:.35,depth:.22});
    else rect('wood',0,w,7.14,7.48);
  });
  roof(g,p,'wood',7.48);
  // Timber bargeboards follow the full depth of both gable ends.
  for(const z of [-10.03,10.03]) {
    const mid=[0,h,z];
    for(const s of [-1,1]) {
      const a=[7.51*s,7.48,z],b=[6.65*s,7.48,z],c=[0,h-.43,z];
      const face=[a,mid,c,b];
      if(z*s<0) face.reverse();
      quad(g,'wood',...face);
      const at=(u,y,d=0)=>[s*u,y,z-Math.sign(z)*d];
      const panel=(key,...p)=>quad(g,key,...(z*s<0 ? p.reverse() : p));
      // Leave half of the attic light on either side of the ridge.
      const peak=h-.43-(h-.43-7.48)*.84/6.65;
      const slope=at(.84,peak);
      const edge=[b,slope,at(.84,7.48)];
      triangle(g,'yellow',...(z*s<0 ? edge.reverse() : edge));
      panel('yellow',slope,c,at(0,9.81),at(.84,9.81));
      panel('wood',at(.84,8.14),at(0,8.14),at(0,7.48),at(.84,7.48));
      const d=g.detail ? .52 : 0;
      panel('dark',at(.84,9.81,d),at(0,9.81,d),at(0,8.14,d),at(.84,8.14,d));
      if(d) {
        for(const y of [8.14,9.81]) panel('wood',at(0,y),at(.84,y),at(.84,y,d),at(0,y,d));
        panel('wood',at(.84,8.14),at(.84,9.81),at(.84,9.81,d),at(.84,8.14,d));
      }
    }
  }
  for(const s of [-1,1]) {
    const a=7.51*s;
    const q=[[a,7.48,10.03],[a,7.48,-10.03],[0,h,-10.03],[0,h,10.03]];
    quad(g,'tile',...(s<0 ? q.reverse() : q));
  }
  hip(g,-3.45,-12.05,3.12,-10.04,7.48,8.65);
  g.box('wood',3.56,7.48,-4.56,1.08,3.09,1.03);
  g.box('tile',3.56,10.57,-4.56,1.31,.28,1.25);
  if(g.detail===2) {
    g.box('wood',3.56,7.48,4.2,1.08,3.09,1.03);
    g.box('tile',3.56,10.57,4.2,1.31,.28,1.25);
  }
}

export function santaMaria(g,[p],h) {
  const base=g.geographicElevation ? Math.min(...p.vertexGround)-.36 : 0;
  walls(g,p,f=>{
    const {i,w,rect}=f;
    if(g.detail===2 && w>2.5) recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:base,head:.58,margin:.3,depth:.16});
    else if(g.detail && w>7) recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:base,head:.58,margin:.3,depth:.1});
    else rect('lioz',0,w,base,.58);
    if([5,7,9,10].includes(i)) {
      doors(g,f,'white','lioz',Math.round(w/4.8),.58,4.14,1.18);
      if(i===7) balcony(g,f,'white','lioz',4.14,7.81,2);
      else storey(g,f,'white',4.14,7.81,5,'lioz',.5);
    } else {
      storey(g,f,'white',.58,4.14,5.2,'lioz',.5);
      storey(g,f,'white',4.14,7.81,5.2,'lioz',.5);
    }
    if(g.detail===2) recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:7.81,head:8.12,margin:.3,depth:.2});
    else if(g.detail && w>11) recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:7.81,head:8.12,margin:.3,depth:.14});
    else rect('lioz',0,w,7.81,8.12);
    if(w>5) {
      // Low lioz eave parapet with stone posts over the hipped roofs.
      if(g.detail===2) {
        rect('lioz',0,w,8.12,8.30);
        const n=Math.max(1,Math.round(w/4.2));
        for(let j=0;j<n;j++) {
          const u=w*(j+.5)/n;
          rect('lioz',u-.22,u+.22,8.30,8.55);
        }
      } else if(!g.detail) rect('lioz',0,w,8.12,8.26);
    }
  });
  roof(g,p,'tile',8.12);
  for(const [x,u,z,v,t] of [[-19.37,-7,-2.74,5.51,10.85],[.88,10.16,-2.68,4.54,10.38],
    [10.47,15.46,-3.56,3.08,10.5],[15.63,21.98,-4.98,1.13,10.67]]) hip(g,x,z,u,v,8.12,t);
  const lookout=box(-6.19,-2.74,.44,8.46);
  walls(g,lookout,f=>doors(g,f,'white','lioz',Math.round(f.w/4.3),8.12,10.83,.85));
  roof(g,lookout,'tile',10.83);
  hip(g,-6.19,-2.74,.44,8.46,10.83,h);
  for(const x of [-15.6,-4.8,6.1]) {
    g.box('white',x,8.12,1.1,1.09,3.44,.95);
    g.box('tile',x,11.56,1.1,1.36,.3,1.17);
  }
}

export function capuchos(g,[friary,barn],h) {
  for(const part of [friary,barn]) {
    const main=part===friary,top=main ? 4.12 : 3.26;
    walls(g,part,f=>{
      const {w,i,rect}=f;
      rect('granite',0,w,0,.35);
      if(main ? [16,23,36].includes(i) : i===0) doors(g,f,'granite','white',main ? 1 : 2,.35,top-.24,.4);
      else if(w>2.42 && g.detail) {
        const c=w/2;
        rect('granite',0,w,.35,1.45);
        rect('granite',0,c-.94,1.45,2.52);
        rect('granite',c+.94,w,1.45,2.52);
        sash(g,f,'granite','white',c-.94,c+.94,1.45,2.52,.31);
        rect('white',0,w,2.52,top-.24);
      } else rect(main ? 'granite' : 'white',0,w,.35,top-.24);
      rect('white',0,w,top-.24,top);
    });
    roof(g,part,'tile',top);
  }
  hip(g,6.42,-31.54,12.4,-24.19,3.26,4.92);
  for(const [x,z,u,v,t] of [[-14.34,-5.62,-9.41,-.49,5.52],[-9.32,-4.9,-6.58,1.67,5.18],
    [-6.43,-4.21,.97,1.77,6.15],[-10.54,1.74,-6.12,4.9,5.07],
    [-1.6,1.93,.89,5.52,5.03],[-3.14,5.84,2.41,8.27,5.47],
    [1.32,-1.09,6.35,3.32,5.86],[4.12,3.35,6.09,6.41,5.17],
    [6.52,-6.49,12.68,3.05,5.92],[12.72,.56,14.61,3.36,5.16]]) hip(g,x,z,u,v,4.12,t);
  g.box('white',-.32,4.12,7.92,.21,h-4.12,.19);
  g.box('white',-.32,6.36,7.92,1.11,.16,.17);
}
