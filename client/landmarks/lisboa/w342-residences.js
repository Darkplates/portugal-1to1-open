import { quad, triangle } from './geometry.js';
import { arch } from './w342-industrial.js';
import { walls, roof } from './w342-envelopes.js';
import { crest, sash } from './w342-courts.js';
import { recessedCourse } from './w342-relief.js';

// Work in metres along a surveyed elevation. Negative u is useful on
// stepped wings behind the front line. All roof skirts start on a deck.
function hip(g,{point},a,b,d,e,y,h,breakHeight=0) {
  const ring=(inset,v)=>[[a+inset,d+inset],[b-inset,d+inset],
    [b-inset,e-inset],[a+inset,e-inset]].map(([u,t])=>point(u,v,t));
  const size=Math.min(b-a,e-d);
  let lower=ring(0,y);
  function slope(inset,v) {
    const upper=ring(inset,v);
    for (let i=0;i<4;i++) {
      const j=(i+1)%4;
      quad(g,'tile',lower[i],lower[j],upper[j],upper[i]);
    }
    lower=upper;
  }
  if (breakHeight) slope(size*.12,y+breakHeight);
  slope(size*.46,h);
  quad(g,'tile',...lower);
}

function rail(g,face,a,b,y,h,wall,depth=.91) {
  const {rect,recess}=face;
  rect('lioz',a,b,y,y+.36);
  rect(wall,a,a+.48,y+.36,h);
  rect(wall,b-.48,b,y+.36,h);
  recess('dark','lioz',a+.48,b-.48,y+.36,h-.38,depth,2);
  rect('lioz',a+.48,b-.48,h-.38,h);
  if (!g.detail) return;
  rect('dark',a+.48,b-.48,y+1.31,y+1.51,.13);
  for (let k=1;k<7;k++) {
    const u=a+.48+(b-a-.96)*k/7;
    rect('dark',u-.06,u+.06,y+.36,y+1.31,.13);
  }
}

function arcade(g,face,a,b,y,h,wall,trim='lioz',depth=1.08) {
  const {rect}=face,x=(a+b)/2,r=(b-a)*.32;
  const rise=Math.min(r,(h-y)*.34);
  rect(wall,a,x-r-.38,y,h);
  rect(wall,x+r+.38,b,y,h);
  arch(g,face,wall,trim,'dark',x,r,y,h-rise-.65,rise,h,.38,depth);
}

function ordinary(g,face,wall,y,h,pitch=4.8,trim='lioz',deep=.42,course=0) {
  const {w,rect,bays}=face;
  rect(wall,0,w,y,y+.87);
  bays(wall,'dark',trim,y+.87,h-.65,pitch,.47,deep,1);
  rect(wall,0,w,h-.65,h-.37);
  if (course && g.detail && w>10) recessedCourse(g,face,{wall:trim,lining:trim,sill:h-.37,head:h,margin:.35,depth:course});
  else rect(trim,0,w,h-.37,h);
}

export function foz(g,[p],h) {
  const wall='rosePlaster';
  walls(g,p,face=>{
    const {w,i,rect,point}=face;
    rect('lioz',0,w,0,.62);
    if (i!==10) {
      for (const [y,t,c] of [[.62,5.6,0],[5.6,11.5,.26],[11.5,16.3,.3],[16.3,18.96,.3]]) ordinary(g,face,wall,y,t,6.3,'lioz',.58,c);
      return;
    }
    const step=w/15;
    for (let j=0;j<15;j++) {
      const end=j<3 || j>=12,a=j*step,b=a+step;
      arcade(g,face,a,b,.62,5.24,'lioz','lioz',1.55);
      rect('lioz',a,b,5.24,5.69);
      for (const [l,r] of [[a,a+.47],[b-.47,b]]) {
        rect(end ? 'lioz' : wall,l,r,5.69,15.77);
      }
      rail(g,face,a+.47,b-.47,5.69,10.96,wall,1.35);
      rect(wall,a+.47,b-.47,10.96,11.81);
      sash(g,face,wall,'lioz',a+.47,b-.47,11.81,15.77,.95);
      rect('lioz',a,b,15.77,16.29);
      sash(g,face,wall,'lioz',a,b,16.29,18.28,.7);
    }
    if (g.detail) recessedCourse(g,face,{wall:'lioz',lining:'lioz',sill:18.28,head:18.96,margin:.4,depth:.4});
    else rect('lioz',0,w,18.28,18.96);
    for (const offset of [0,12*step]) {
      const end={w:3*step,point:(u,v,d)=>point(offset+u,v,d)};
      crest(g,end,3*step-.58,18.96,22.94,wall,'lioz',false);
    }
    // A broken slope behind each pediment and a lower central mansard.
    hip(g,face,.24,21,1,21.5,18.96,h,3.04);
    hip(g,face,21,56.5,.18,11.74,18.96,22.71,2.52);
    hip(g,face,56.5,76.54,1,37.71,18.96,h,3.04);
    if (g.detail === 2) crest(g,face,5.8,18.96,22.42,wall,'lioz',true);
  });
  roof(g,p,'tile',18.96);
  if (g.detail) {
    // Rose chimneys with lioz caps behind the Restauradores front (edge 10).
    const ring=p.points[0], [x,z]=ring[10], [u,v]=ring[11];
    const len=Math.hypot(u-x,v-z), c=(u-x)/len, s=(v-z)/len;
    for (const t of [.12,.28,.5,.74,.88]) {
      const mx=x+c*len*t+s*2.5, mz=z+s*len*t-c*2.5, a=.45, b=.56, y0=19.35, y1=21.05, y2=21.33;
      quad(g,'rosePlaster',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
      quad(g,'rosePlaster',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'rosePlaster',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
      quad(g,'rosePlaster',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz-a]);
      quad(g,'lioz',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      quad(g,'lioz',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
      quad(g,'lioz',[mx-a,y1,mz-a],[mx-a,y1,mz+a],[mx-b,y2,mz+b],[mx-b,y2,mz-b]);
      quad(g,'lioz',[mx-b,y2,mz-b],[mx+b,y2,mz-b],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
    }
    // Gabled lioz dormers with dark lights and tiled cheeks on the front
    // roof slopes, eight across the three roof sections in both tiers.
    const at=(u,y,d)=>[x+c*u+s*d,y,z+s*u-c*d];
    const d0=1.15, d1=2.35, half=.76, y0=19.55, sh=20.62, ap=21.22;
    for (const f of [.05,.19,.34,.42,.58,.66,.82,.95]) {
      const u=len*f;
      quad(g,'dark',at(u-.42,y0+.22,d0-.04),at(u+.42,y0+.22,d0-.04),
        at(u+.42,sh-.16,d0-.04),at(u-.42,sh-.16,d0-.04));
      quad(g,'lioz',at(u-half,y0,d0),at(u-.42,y0,d0),at(u-.42,sh,d0),at(u-half,sh,d0));
      quad(g,'lioz',at(u+.42,y0,d0),at(u+half,y0,d0),at(u+half,sh,d0),at(u+.42,sh,d0));
      quad(g,'lioz',at(u-half,y0,d0),at(u+half,y0,d0),at(u+half,y0+.22,d0),at(u-half,y0+.22,d0));
      quad(g,'lioz',at(u-half,sh-.16,d0),at(u+half,sh-.16,d0),at(u+half,sh,d0),at(u-half,sh,d0));
      triangle(g,'lioz',at(u-half,sh,d0),at(u+half,sh,d0),at(u,ap,d0));
      quad(g,'lioz',at(u-half,y0,d0),at(u-half,sh,d0),at(u-half,sh,d1),at(u-half,y0,d1));
      quad(g,'lioz',at(u+half,y0,d0),at(u+half,sh,d0),at(u+half,sh,d1),at(u+half,y0,d1));
      quad(g,'tile',at(u-half,sh,d0),at(u,ap,d0),at(u,ap,d1),at(u-half,sh,d1));
      quad(g,'tile',at(u+half,sh,d0),at(u,ap,d0),at(u,ap,d1),at(u+half,sh,d1));
    }
  }
}

export function cerca(g,[p],h) {
  walls(g,p,face=>{
    const {w,i,rect}=face;
    rect('lioz',0,w,0,.49);
    if (i!==9) {
      ordinary(g,face,'white',.49,5.12,5.8,'lioz',.6);
      ordinary(g,face,'white',5.12,9.78,5.8,'lioz',.6,.26);
      return;
    }
    const step=w/7;
    for (let j=0;j<7;j++) {
      const a=j*step,b=a+step;
      if (j===3) {
        arcade(g,face,a,b,.49,4.91,'white','lioz',1.55);
        rail(g,face,a,b,5.26,9.32,'white',1.3);
      } else {
        rect('white',a,b,.49,1.37);
        sash(g,face,'white','lioz',a,b,1.37,4.91,.95);
        rect('white',a,b,5.26,6.14);
        sash(g,face,'white','lioz',a,b,6.14,9.32,.88);
      }
    }
    rect('lioz',0,w,4.91,5.26);
    if (g.detail) recessedCourse(g,face,{wall:'lioz',lining:'lioz',sill:9.32,head:9.78,margin:.35,depth:.28});
    else rect('lioz',0,w,9.32,9.78);
    hip(g,face,.12,27.23,.08,7.66,9.78,12.41);
    hip(g,face,.12,27.23,18.17,25.79,9.78,12.41);
    hip(g,face,27.34,37.27,.09,25.76,9.78,h);
    crest(g,face,7.1,9.78,12.85,'white','lioz',true);
  });
  roof(g,p,'tile',9.78);
  if (g.detail) {
    // White chimneys with lioz caps behind the garden front (edge 9).
    const ring=p.points[0], [x,z]=ring[9], [u,v]=ring[10];
    const len=Math.hypot(u-x,v-z), c=(u-x)/len, s=(v-z)/len;
    for (const t of [.3,.5,.7]) {
      const mx=x+c*len*t+s*2.5, mz=z+s*len*t-c*2.5, a=.45, b=.56, y0=10.3, y1=12.1, y2=12.35;
      quad(g,'white',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
      quad(g,'white',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'white',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
      quad(g,'white',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz-a]);
      quad(g,'lioz',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      quad(g,'lioz',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
      quad(g,'lioz',[mx-a,y1,mz-a],[mx-a,y1,mz+a],[mx-b,y2,mz+b],[mx+b,y2,mz-b]);
      quad(g,'lioz',[mx-b,y2,mz-b],[mx+b,y2,mz-b],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
    }
  }
}

export function hotel(g,[p],h) {
  const base=g.geographicElevation ? Math.min(...p.vertexGround)-.34 : 0;
  walls(g,p,face=>{
    const {w,i,rect}=face;
    rect('lioz',0,w,base,.63);
    if (i!==3 && i!==1 && i!==17) {
      ordinary(g,face,'white',.63,6.19,5.9,'lioz',.58,.28);
      for (let j=0;j<4;j++) ordinary(g,face,'white',6.19+j*3.86,10.05+j*3.86,5.9,'lioz',.58);
      return;
    }
    const count=Math.round(w/4.61), step=w/count;
    for (let j=0;j<count;j++) {
      const a=j*step,b=a+step;
      arcade(g,face,a,b,.63,5.7,'white','lioz',1.7);
      for (let k=0;k<4;k++) {
        const y=6.19+k*3.86;
        if (k===3) sash(g,face,'white','lioz',a,b,y,y+3.33,.78);
        else rail(g,face,a,b,y,y+3.86,'white',1.5);
      }
    }
    if (g.detail) recessedCourse(g,face,{wall:'lioz',lining:'lioz',sill:5.7,head:6.19,margin:.4,depth:.42});
    else rect('lioz',0,w,5.7,6.19);
    if (g.detail) recessedCourse(g,face,{wall:'lioz',lining:'lioz',sill:21.1,head:21.63,margin:.4,depth:.38});
    else rect('lioz',0,w,21.1,21.63);
    if (i===3) {
      hip(g,face,-18.68,1,2.45,26.67,21.63,h);
      hip(g,face,1,35.86,1.02,26.63,21.63,24.21);
      hip(g,face,36.37,54.85,.21,26.39,21.63,h);
      hip(g,face,36.4,51.57,26.51,95.41,21.63,24.36);
      hip(g,face,-17.29,54.9,96.53,107.97,21.63,h);
      crest(g,face,14.61,21.63,24.8,'white','lioz',false);
    }
  });
  roof(g,p,'tile',21.63);
  if (g.detail) {
    // White chimneys with lioz caps behind the north front (edge 3).
    const ring=p.points[0], [x,z]=ring[3], [u,v]=ring[4];
    const len=Math.hypot(u-x,v-z), c=(u-x)/len, s=(v-z)/len;
    for (const t of [.28,.5,.72]) {
      const mx=x+c*len*t+s*3, mz=z+s*len*t-c*3, a=.5, b=.62, y0=21.8, y1=23.9, y2=24.15;
      quad(g,'white',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
      quad(g,'white',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'white',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
      quad(g,'white',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz-a]);
      quad(g,'lioz',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      quad(g,'lioz',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
      quad(g,'lioz',[mx-a,y1,mz-a],[mx-a,y1,mz+a],[mx-b,y2,mz+b],[mx-b,y2,mz-b]);
      quad(g,'lioz',[mx-b,y2,mz-b],[mx+b,y2,mz-b],[mx+b,y2,mz+b],[mx-b,y2,mz-b]);
    }
  }
}

export function ajuda(g,[p,west],h) {
  walls(g,p,face=>{
    const {w,i,outer,rect}=face;
    if (outer && i>=9 && i<=12) return;
    if (g.detail) recessedCourse(g,face,{wall:'marble',lining:'marble',sill:0,head:.82,margin:.35,depth:.3});
    else rect('marble',0,w,0,.82);
    if (outer && [5,7,14,16].includes(i)) {
      const count=Math.round(w/5.65),step=w/count;
      const {recess}=face;
      for (let j=0;j<count;j++) {
        const a=j*step,b=a+step, mid=(a+b)/2, l=mid-.55, r=mid+.55;
        arcade(g,face,a,b,.82,7.1,'lioz','marble',1.55);
        if (g.detail===2) {
          // Marble keystone wedged into the crown of each arcade arch.
          const rise=Math.min((b-a)*.32,(7.1-.82)*.34), kw=.22;
          const ky0=7.1-.65-rise+rise*.72, ky1=ky0+.24, d0=.05, d1=.38, p=face.point;
          rect('marble',mid-kw,mid+kw,ky0,ky1,d0);
          quad(g,'marble',p(mid-kw,ky0,d0),p(mid-kw,ky0,d1),p(mid+kw,ky0,d1),p(mid+kw,ky0,d0));
          quad(g,'marble',p(mid-kw,ky1,d0),p(mid+kw,ky1,d0),p(mid+kw,ky1,d1),p(mid-kw,ky1,d1));
          quad(g,'marble',p(mid-kw,ky0,d0),p(mid-kw,ky1,d0),p(mid-kw,ky1,d1),p(mid-kw,ky0,d1));
          quad(g,'marble',p(mid+kw,ky0,d0),p(mid+kw,ky0,d1),p(mid+kw,ky1,d1),p(mid+kw,ky1,d0));
        }
        sash(g,face,'lioz','marble',a,b,7.74,14.05,1.0);
        // Square mezzanine lights cut into the entresol lioz band.
        rect('lioz',a,l,14.05,15.19);
        rect('lioz',l,r,14.05,14.33);
        recess('dark','marble',l,r,14.33,14.96,.36,0);
        rect('lioz',l,r,14.96,15.19);
        rect('lioz',r,b,14.05,15.19);
        sash(g,face,'lioz','marble',a,b,15.19,19.36,.78);
      }
      if (g.detail) recessedCourse(g,face,{wall:'marble',lining:'marble',sill:7.1,head:7.74,margin:.35,depth:.3});
      else rect('marble',0,w,7.1,7.74);
      rect('marble',0,w,19.36,20.18);
      if (g.detail) recessedCourse(g,face,{wall:'lioz',lining:'lioz',sill:20.18,head:20.79,margin:.35,depth:.38});
      else rect('lioz',0,w,20.18,20.79);
      rect('marble',0,w,20.79,21.35);
    } else {
      ordinary(g,face,'lioz',.82,7.74,6.9,'marble',.58);
      ordinary(g,face,'lioz',7.74,15.19,6.9,'marble',.58);
      ordinary(g,face,'lioz',15.19,21.35,6.9,'marble',.58,.3);
    }
    if (outer && i===7) {
      hip(g,face,.08,w-.12,.13,11.3,21.35,24.02);
      hip(g,face,-17.4,-.23,-1.97,14.13,21.35,h,3.42);
    }
    if (outer && i===14) {
      hip(g,face,.12,w-.12,.13,11.3,21.35,24.02);
      hip(g,face,w+.2,w+16.8,-1.87,14.91,21.35,h,3.42);
    }
  });
  roof(g,p,'tile',21.35);
  // One continuous portico over the four small survey edges.
  const porch={points:[[[-10.19,47.08],[13.34,47.08],[13.34,43],[-10.19,43]]]};
  for (const [j,k] of [[9,0],[13,1]]) {
    const [x,z]=p.points[0][j],[u,v]=porch.points[0][k];
    const side=[[x,0,z],[u,0,v],[u,21.35,v],[x,21.35,z]];
    quad(g,'marble',...(k ? side.reverse() : side));
  }
  walls(g,porch,face=>{
    const {w,i,rect,point}=face;
    if (i) {
      rect('marble',0,w,21.35,22.21);
      return;
    }
    rect('marble',0,w,0,.82);
    for (let j=0;j<3;j++) {
      const a=w*j/3,b=w*(j+1)/3;
      arcade(g,face,a,b,.82,7.1,'lioz','marble',1.55);
      rect('marble',a,b,7.1,7.74);
      // Keep the deep soffit at both distances so the columns stand
      // between the same pavement and lintel when the glazing simplifies.
      const edge=[[a+1.15,7.74],[b-1.15,7.74],[b-1.15,17.92],[a+1.15,17.92]];
      edge.forEach(([u,v],k)=>{
        const [s,t]=edge[(k+1)%4];
        quad(g,'marble',point(u,v),point(s,t),point(s,t,1.71),point(u,v,1.71));
      });
      rect('dark',a+1.15,b-1.15,7.74,17.92,1.71);
      rect('lioz',a,a+1.15,7.74,17.92);
      rect('lioz',b-1.15,b,7.74,17.92);
      for (const u of [a+1.83,b-1.83]) {
        const [x,,z]=point(u,0,.71);
        const n=g.detail ? 12 : 8;
        g.cylinder('marble',x,7.74,z,.67,.67,n);
        g.cylinder('marble',x,8.41,z,.53,8.62,n,.83);
        g.cylinder('marble',x,17.03,z,.46,.89,n,1.45);
      }
    }
    rect('marble',0,w,17.92,18.68);
    rect('lioz',0,w,18.68,20.48);
    rect('marble',0,w,20.48,21.35);
    rect('lioz',0,w,21.35,22.21);
    crest(g,face,w-.18,22.21,26.86,'lioz','marble',false);
  });
  roof(g,porch,'marble',22.21);
  walls(g,west,face=>{
    const {w,rect,bays}=face;
    rect('lioz',0,w,0,2.07);
    bays('marble','dark','lioz',2.07,17.98,4.8,.15,1.0);
    rect('marble',0,w,17.98,20.25);
  });
  roof(g,west,'marble',20.25);
  // Lioz and marble parapet on the west volume flat roof, set just inside
  // the surveyed perimeter.
  walls(g,west,face=>{
    const {w,rect,point}=face;
    const m=.32;
    if (w<2*m+.5) return;
    const d0=.18, d1=.44, y0=20.25, y1=20.95;
    rect('lioz',m,w-m,y0,y1,d0);
    if (g.detail) {
      quad(g,'marble',point(m,y1,d0),point(w-m,y1,d0),point(w-m,y1,d1),point(m,y1,d1));
      quad(g,'lioz',point(w-m,y0,d1),point(m,y0,d1),point(m,y1,d1),point(w-m,y1,d1));
    }
  });
  if (g.detail) {
    // Lioz chimneys with marble caps on the deck behind the front (edge 7).
    const ring=p.points[0], [x,z]=ring[7], [u,v]=ring[8];
    const len=Math.hypot(u-x,v-z), c=(u-x)/len, s=(v-z)/len;
    for (const t of [.28,.5,.74]) {
      const mx=x+c*len*t+s*2.5, mz=z+s*len*t-c*2.5, a=.5, b=.62, y0=21.7, y1=23.6, y2=23.85;
      quad(g,'lioz',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
      quad(g,'lioz',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'lioz',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
      quad(g,'lioz',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz-a]);
      quad(g,'marble',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
      quad(g,'marble',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      quad(g,'marble',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
      quad(g,'marble',[mx-a,y1,mz+a],[mx-a,y1,mz-a],[mx-b,y2,mz+b],[mx+b,y2,mz-b]);
      quad(g,'marble',[mx-b,y2,mz-b],[mx+b,y2,mz-b],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
    }
  }
  // Further lioz chimneys with marble caps on the east wing deck and the
  // west volume roof (silhouette visible above the cornices).
  const stack=(mx,mz,y0,y1,y2,a=.5,b=.62)=>{
    quad(g,'lioz',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
    quad(g,'lioz',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
    quad(g,'lioz',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
    quad(g,'lioz',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz-a]);
    quad(g,'marble',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
    quad(g,'marble',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
    quad(g,'marble',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
    quad(g,'marble',[mx-a,y1,mz-a],[mx-a,y1,mz+a],[mx-b,y2,mz+b],[mx+b,y2,mz-b]);
    quad(g,'marble',[mx-b,y2,mz-b],[mx+b,y2,mz-b],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
  };
  {
    const ring=p.points[0], [x,z]=ring[14], [u,v]=ring[15];
    const len=Math.hypot(u-x,v-z), c=(u-x)/len, s=(v-z)/len;
    for (const t of [.3,.54,.78]) {
      const mx=x+c*len*t+s*2.5, mz=z+s*len*t-c*2.5;
      stack(mx,mz,21.7,23.6,23.85);
    }
  }
  for (const [mx,mz] of [[0,-55],[20,-55.5],[40,-55.5]]) stack(mx,mz,20.35,22.25,22.5);
}
