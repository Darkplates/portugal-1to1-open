import { quad, triangle, TAU } from './geometry.js';
import { arch } from './w342-industrial.js';
import { walls, roof } from './w342-envelopes.js';
import { crest, sash } from './w342-courts.js';
import { roofed } from './wave4-geometry.js';
import { recessedCourse } from './w342-relief.js';

// The stone surround replaces a strip of wall, with the reveal running inward.
function doorway(g,face,wall,x,r,base,top,ogee=false) {
  const rise=Math.min(r*.82,(top-base)*.32);
  arch(g,face,wall,'lioz','dark',x,r,base,top-rise-.51,rise,top,.29,.85,ogee);
}

function row(g,face,wall,y,h,n,doors=false) {
  const {w,rect}=face, step=w/n;
  for (let j=0;j<n;j++) {
    const a=step*j,b=a+step,x=(a+b)/2;
    const r=Math.min(step*.29,1.65), l=a+.33,u=b-.33;
    rect('lioz',a,l,y,h);
    rect('lioz',u,b,y,h);
    if (doors) {
      rect(wall,l,x-r-.29,y,h);
      rect(wall,x+r+.29,u,y,h);
      doorway(g,face,wall,x,r,y,h);
    } else sash(g,face,wall,'lioz',l,u,y,h);
  }
}

function windows(face,wall,y,h,pitch=4.5,depth=.31) {
  const {rect,w,bays}=face;
  rect(wall,0,w,y,y+.83);
  rect('lioz',0,w,y+.83,y+1.06);
  bays(wall,'dark','lioz',y+1.06,h-.57,pitch,.48,depth,1);
  rect(wall,0,w,h-.57,h-.31);
  rect('lioz',0,w,h-.31,h);
}

function base(g,p) {
  return g.geographicElevation && p.vertexGround ? Math.min(...p.vertexGround)-.34 : 0;
}

// A continuous front across collinear survey splits. The short jambs
// connect the inset face to its neighbours at both ends.
function span(g,p,i,j,y,h,inset) {
  const [x,z]=p.points[0][i],[u,v]=p.points[0][j],w=Math.hypot(u-x,v-z);
  const point=(a,b,d=0)=>{
    // Taper the return on splayed corners.
    if (d>=0) a+=a ? -.02 : .02;
    return [x+((u-x)*a+(v-z)*(inset+d))/w,b,z+((v-z)*a-(u-x)*(inset+d))/w];
  };
  for (const a of [0,w]) {
    const side=[point(a,y,-inset),point(a,y),point(a,h),point(a,h,-inset)];
    quad(g,'lioz',...(a ? side.reverse() : side));
  }
  let front;
  const ring=[[0,0],[w,0],[w,-1],[0,-1]].map(([a,d])=>{
    const [X,,Z]=point(a,0,-d);
    return [X,Z];
  });
  walls(g,{points:[ring]},face=>{ if (!face.i) front=face; });
  return front;
}

function belfry(g,x,z,size,y,h) {
  const r=size/2;
  const p={points:[[[x-r,z-r],[x-r,z+r],[x+r,z+r],[x+r,z-r]]]};
  const top=h-1.65;
  walls(g,p,face=>{
    const {w,rect}=face;
    const sill=Math.max(y+.53,top-size*.99);
    rect('lioz',0,.52,y,sill);
    rect('lioz',w-.52,w,y,sill);
    if (sill-y>6) {
      rect('white',.52,w-.52,y,sill-6);
      sash(g,face,'white','lioz',.52,w-.52,sill-6,sill-1.24);
      rect('white',.52,w-.52,sill-1.24,sill-.43);
    } else rect('white',.52,w-.52,y,sill-.43);
    rect('lioz',.52,w-.52,sill-.43,sill);
    const radius=w*.22;
    rect('white',0,w/2-radius-.29,sill,top-.56);
    rect('white',w/2+radius+.29,w,sill,top-.56);
    doorway(g,face,'white',w/2,radius,sill,top-.56);
    rect('lioz',0,w,top-.56,top);
    if (g.detail) for (let k=1;k<=3;k++) {
      rect('lioz',w/2-radius,w/2+radius,sill+k*.43,sill+k*.43+.12,.5);
    }
  });
  roof(g,p,'lioz',top);
  const n=g.detail ? 12 : 8;
  g.cylinder('lioz',x,top,z,r*.95,1.07,n,.28);
  g.cylinder('lioz',x,h-.58,z,.42,.58,n,.21);
}

export function vicente(g,[abbey,church,...wings],h) {
  walls(g,abbey,face=>{
    const {i,w,rect,outer}=face;
    if (outer && (i===18 || i===19)) return;
    rect('lioz',0,w,0,.51);
    windows(face,'white',.51,4.81,5.25);
    windows(face,'white',4.81,9.1,5.25);
  });
  roof(g,abbey,'tile',9.1);
  const porch=span(g,abbey,18,20,0,9.1,.04);
  porch.rect('lioz',0,porch.w,0,.51);
  row(g,porch,'white',.51,7.88,3,true);
  porch.rect('white',0,porch.w,7.88,8.52);
  porch.rect('lioz',0,porch.w,8.52,9.1);
  for (const [j,p] of wings.entries()) {
    const crossing=j===4;
    const start=crossing ? 21 : 9.1, top=[13.3,15.2,15.8,13.9,25.9][j];
    walls(g,p,face=>windows(face,'white',start,top,5.8));
    roofed(g,p,'white','tile',top,.06,crossing ? 2.8 : 1.41,0);
  }
  walls(g,church,face=>{
    const {w,i,rect}=face;
    if (i===8 || i===9) return;
    rect('lioz',0,w,9.1,10.12);
    windows(face,'white',10.12,17.33,6);
    rect('white',0,w,17.33,20.55);
    rect('lioz',0,w,20.55,21.13);
    rect('white',0,w,21.13,21.73);
    rect('lioz',0,w,21.73,22.17);
  });
  const upper=span(g,church,8,10,9.1,22.17,.04);
  upper.rect('lioz',0,upper.w,9.1,10.12);
  row(g,upper,'white',10.12,16.75,3);
  upper.rect('lioz',0,upper.w,16.75,17.33);
  row(g,upper,'white',17.33,20.55,4,true);
  upper.rect('lioz',0,upper.w,20.55,22.17);
  roofed(g,church,'white','tile',22.17,.06,2.4,0);
  for (const x of [-31.54,-9.61]) belfry(g,x,52.46,7.08,9.1,h);
}

export function benfica(g,[p],h) {
  walls(g,p,face=>{
    const {w,i,rect}=face;
    rect('lioz',0,w,base(g,p),.41);
    if (i===0) {
      row(g,face,'white',.41,4.97,3,true);
      if (g.detail) recessedCourse(g,face,{wall:'lioz',lining:'lioz',sill:4.97,head:5.39,margin:.35,depth:.3});
      else rect('lioz',0,w,4.97,5.39);
      row(g,face,'white',5.39,8.95,3);
      crest(g,face,13,9.55,13.19,'white','lioz',true);
    } else {
      rect('white',0,w,.41,4.97);
      windows(face,'white',4.97,8.95,7.4,.58);
    }
    if (i===0 && g.detail) recessedCourse(g,face,{wall:'lioz',lining:'lioz',sill:8.95,head:9.26,margin:.35,depth:.28});
    else rect('lioz',0,w,8.95,9.26);
    rect('white',0,w,9.26,9.4);
    rect('lioz',0,w,9.4,9.55);
  });
  roofed(g,p,'white','tile',9.55,.06,1.71,1);
  belfry(g,-20.3,9.2,5.9,9.55,h);
}

// The Madre de Deus church overlaps a lower survey wing. Keep the nave
// exterior continuous and close the lower section inside the nave.
export function azulejo(g,[church,cloister,inner,...wings],h) {
  walls(g,church,face=>{
    const {w,i,rect,bays,recess}=face;
    rect('lioz',0,w,0,.62);
    if (i===3) {
      const x=w*.68;
      rect('lioz',0,x-3.1,.62,8.35);
      rect('lioz',x+3.1,w,.62,8.35);
      for (const l of [x-3.1,x+2.2]) {
        rect('lioz',l,l+.9,.62,1.3);
        recess('azulejo','lioz',l,l+.9,1.3,6.32,.52);
        rect('lioz',l,l+.9,6.32,8.35);
      }
      arch(g,face,'lioz','lioz','dark',x,1.71,.62,4.59,2.77,8.35,.49,1.05,true);
      bays('lioz','dark','lioz',8.35,11.86,6.6,.36,.95,2);
    } else {
      rect('lioz',0,w,.62,8.35);
      bays('lioz','dark','lioz',8.35,11.86,6.6,.36,.95,2);
    }
    rect('azulejo',0,w,11.86,12.31);
    if (g.detail) recessedCourse(g,face,{wall:'lioz',lining:'lioz',sill:12.31,head:12.77,margin:.34,depth:.38});
    else rect('lioz',0,w,12.31,12.77);
  });
  // Pitch perpendicular to the long wall rather than across the site axes.
  const [a,b]=church.points[0].slice(3,5);
  const angle=Math.atan2(b[1]-a[1],b[0]-a[0]);
  const c=Math.cos(angle),s=Math.sin(angle);
  const local=church.points[0].map(([x,z])=>[c*x+s*z,c*z-s*x]);
  const mapped={...g,surfaces:new Map()};
  roofed(mapped,{points:[local]},'lioz','tile',12.77,.06,h-12.83,1);
  for (const [key,{positions}] of mapped.surfaces) {
    const at=i=>{
      const [x,y,z]=positions.slice(i,i+3);
      return [c*x-s*z,y,s*x+c*z];
    };
    for (let i=0;i<positions.length;i+=9) triangle(g,key,at(i),at(i+3),at(i+6));
  }
  if (g.detail) {
    // Lioz chimneys with tile caps behind the south church front (edge 3).
    const ring=church.points[0], [x,z]=ring[3], [u,v]=ring[4];
    const len=Math.hypot(u-x,v-z), c=(u-x)/len, s=(v-z)/len;
    for (const t of [.12,.3,.5,.7,.88]) {
      const mx=x+c*len*t+s*3, mz=z+s*len*t-c*3, a=.45, b=.56, y0=13.1, y1=15.5, y2=15.75;
      quad(g,'lioz',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
      quad(g,'lioz',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'lioz',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
      quad(g,'lioz',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz-a]);
      quad(g,'tile',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
      quad(g,'tile',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      quad(g,'tile',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
      quad(g,'tile',[mx-a,y1,mz+a],[mx-a,y1,mz+a],[mx+b,y2,mz+b],[mx+b,y2,mz+b]);
      quad(g,'tile',[mx-b,y2,mz-b],[mx+b,y2,mz-b],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
    }
    // Gabled lioz dormers with dark lights and tiled cheeks on the street
    // slope of the church roof.
    const toW=(Lx,y,Lz)=>[c*Lx-s*Lz,y,s*Lx+c*Lz];
    const LzF=2.85, LzB=1.55, y0=14.55, sh=15.45, ap=15.95, half=.86;
    for (const Lx of [-15,-8,-1,6,13]) {
      const p=(a,y,d)=>toW(a,y,d);
      quad(g,'dark',p(Lx-.44,y0+.22,LzF+.03),p(Lx+.44,y0+.22,LzF+.03),
        p(Lx+.44,sh-.16,LzF+.03),p(Lx-.44,sh-.16,LzF+.03));
      quad(g,'lioz',p(Lx-half,y0,LzF),p(Lx-.44,y0,LzF),p(Lx-.44,sh,LzF),p(Lx-half,sh,LzF));
      quad(g,'lioz',p(Lx+.44,y0,LzF),p(Lx+half,y0,LzF),p(Lx+half,sh,LzF),p(Lx+.44,sh,LzF));
      quad(g,'lioz',p(Lx-half,y0,LzF),p(Lx+half,y0,LzF),p(Lx+half,y0+.22,LzF),p(Lx-half,y0+.22,LzF));
      quad(g,'lioz',p(Lx-half,sh-.16,LzF),p(Lx+half,sh-.16,LzF),p(Lx+half,sh,LzF),p(Lx-half,sh,LzF));
      triangle(g,'lioz',p(Lx-half,sh,LzF),p(Lx+half,sh,LzF),p(Lx,ap,LzF));
      quad(g,'lioz',p(Lx-half,y0,LzF),p(Lx-half,sh,LzF),p(Lx-half,sh,LzB),p(Lx-half,y0,LzB));
      quad(g,'lioz',p(Lx+half,y0,LzF),p(Lx+half,sh,LzF),p(Lx+half,sh,LzB),p(Lx+half,y0,LzB));
      quad(g,'tile',p(Lx-half,sh,LzF),p(Lx,ap,LzF),p(Lx,ap,LzB),p(Lx-half,sh,LzB));
      quad(g,'tile',p(Lx+half,sh,LzF),p(Lx,ap,LzF),p(Lx,ap,LzB),p(Lx+half,sh,LzB));
    }
    // Lioz chimneys with tile caps on the convent wing roof ridges.
    for (const [mx,mz,base,top] of [
      [30,-2,10.6,12.3],[40,-5,9.9,11.8],[30,-26.5,10.2,12.4],
      [28.5,-33,10.3,12.4],[20,17,9.6,11.5],
    ]) {
      const a=.45, b=.56, y0=base, y1=top, y2=top+.25;
      quad(g,'lioz',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
      quad(g,'lioz',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'lioz',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
      quad(g,'lioz',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz-a]);
      quad(g,'tile',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
      quad(g,'tile',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      quad(g,'tile',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
      quad(g,'tile',[mx-a,y1,mz-a],[mx-a,y1,mz+a],[mx-b,y2,mz+b],[mx-b,y2,mz-b]);
      quad(g,'tile',[mx-b,y2,mz-b],[mx+b,y2,mz-b],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
    }
  }
  roof(g,inner,'lioz',0);
  walls(g,cloister,face=>{
    const {rect,outer,w}=face;
    rect('lioz',0,w,0,.39);
    if (!outer) row(g,face,'lioz',.39,4.7,Math.max(1,Math.floor(w/3.65)),true);
    else windows(face,'lioz',.39,4.7,5.5,.68);
    rect('azulejo',0,w,4.7,5.21);
    if (outer && g.detail) recessedCourse(g,face,{wall:'lioz',lining:'lioz',sill:5.21,head:5.63,margin:.35,depth:.32});
    else rect('lioz',0,w,5.21,5.63);
    rect('lioz',0,w,5.63,6.28);
  });
  roofed(g,cloister,'lioz','tile',6.28,.06,1.39,0);
  for (const p of wings) {
    walls(g,p,face=>{
      windows(face,'lioz',0,4.19,5.5,.68);
      face.rect('azulejo',0,face.w,4.19,4.75);
      windows(face,'lioz',4.75,8.72,5.5,.68);
    });
    roofed(g,p,'lioz','tile',8.72,.06,2.62,0);
  }
}

export function militar(g,[,...parts],h) {
  // The parent plan is the union. Give each wing its own sloping-site
  // footing, so no second skin obscures the stone returns.
  for (const p of parts) {
    const portal=p.role==='portal-wing';
    const y=g.geographicElevation ? p.y : 0;
    const top=portal ? 10.37 : y+7.86;
    walls(g,p,face=>{
      const {i,w,rect}=face;
      if (portal && (i===1 || i===2)) return;
      rect('lioz',0,w,base(g,p),y+.51);
      windows(face,'rosePlaster',y+.51,y+4.18,6.9,.68);
      if (g.detail) recessedCourse(g,face,{wall:'lioz',lining:'lioz',sill:y+4.18,head:y+4.54,margin:.35,depth:.34});
      else rect('lioz',0,w,y+4.18,y+4.54);
      windows(face,'rosePlaster',y+4.54,top,6.9,.68);
    });
    if (portal) {
      const f=span(g,p,1,3,base(g,p),top,.04);
      const {w,rect}=f,x=w/2;
      rect('lioz',0,w,base(g,p),y+.51);
      for (const [a,b] of [[0,x-5.31],[x+5.31,w]]) {
        rect('rosePlaster',a,b,y+.51,y+1.6);
        for (let k=0;k<2;k++) {
          const m=(a+b)/2;
          for (const [l,r] of [[a,m],[m,b]]) {
            const low=k ? 5.41 : y+1.6;
            sash(g,f,'rosePlaster','lioz',l,r,low,k ? 9.46 : 4.93,.68);
          }
        }
        rect('lioz',a,b,4.93,5.41);
      }
      for (const l of [x-5.31,x+2.75]) {
        rect('lioz',l,l+2.56,y+.51,y+1.53);
        f.recess('rosePlaster','lioz',l,l+2.56,y+1.53,8.73,1.4);
        if (g.detail) for (const t of [.65,1.91]) {
          const [X,,Z]=f.point(l+t,y,.53);
          g.cylinder('lioz',X,y+1.53,Z,.49,7.2-y,12,.87);
        }
        rect('lioz',l,l+2.56,8.73,9.46);
      }
      arch(g,f,'lioz','lioz','dark',x,2.3,y+.51,4.58,2.39,7.62,.45,1.55);
      f.recess('rosePlaster','lioz',x-2.75,x+2.75,7.62,9.46,.75);
      rect('lioz',0,w,9.46,9.88);
      rect('rosePlaster',0,w,9.88,10.06);
      rect('lioz',0,w,10.06,top);
      roof(g,p,'tile',top);
      crest(g,f,12.75,top,h,'lioz','lioz',false);
      if (g.detail) {
        // Rose chimneys with lioz caps on the portal-wing roof deck.
        const ring=p.points[0], [x,z]=ring[1], [u,v]=ring[3];
        const len=Math.hypot(u-x,v-z), c=(u-x)/len, s=(v-z)/len;
        for (const t of [.28,.5,.72]) {
          const mx=x+c*len*t+s*2.2, mz=z+s*len*t-c*2.2, a=.45, b=.56, y0=top, y1=top+2.1, y2=top+2.35;
          quad(g,'rosePlaster',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
          quad(g,'rosePlaster',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
          quad(g,'rosePlaster',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
          quad(g,'rosePlaster',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz-a]);
          quad(g,'lioz',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
          quad(g,'lioz',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
          quad(g,'lioz',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
          quad(g,'lioz',[mx-a,y1,mz+a],[mx-a,y1,mz+a],[mx+b,y2,mz+b],[mx+b,y2,mz+b]);
          quad(g,'lioz',[mx-b,y2,mz-b],[mx+b,y2,mz+b],[mx-b,y2,mz+b],[mx-b,y2,mz+b]);
        }
        // Lioz pedestals with rose urns on the portal roof deck.
        for (const u of [w*.2,w*.8]) {
          const ring=(y,size)=>{
            const dC=1.4;
            return [[-size,-size],[size,-size],[size,size],[-size,size]]
              .map(([du,dd])=>f.point(u+du,y,dC+dd));
          };
          const base=ring(top,.36), mid=ring(top+.34,.28);
          const bodyTop=ring(top+.98,.2), cap=ring(top+1.18,.02);
          for (let i=0;i<4;i++) {
            const j=(i+1)%4;
            quad(g,'lioz',base[i],base[j],mid[j],mid[i]);
            quad(g,'rosePlaster',mid[i],mid[j],bodyTop[j],bodyTop[i]);
            quad(g,'lioz',bodyTop[i],bodyTop[j],cap[j],cap[i]);
          }
        }
      }
    } else roofed(g,p,'rosePlaster','tile',top,.06,1.93,0);
  }
  if (g.detail) {
    // Rose chimneys with tile caps on the long wing roof ridges.
    const chimney=(mx,mz,y0,y1)=>{
      const a=.45, b=.56, y2=y1+.25;
      quad(g,'rosePlaster',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
      quad(g,'rosePlaster',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'rosePlaster',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
      quad(g,'rosePlaster',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz-a]);
      quad(g,'tile',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
      quad(g,'tile',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      quad(g,'tile',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
      quad(g,'tile',[mx-a,y1,mz-a],[mx-a,y1,mz+a],[mx-b,y2,mz+b],[mx-b,y2,mz-b]);
      quad(g,'tile',[mx-b,y2,mz-b],[mx+b,y2,mz-b],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
    };
    for (const [mx,mz,y0,y1] of [
      [-42,0,7.3,9.9],[-42,-10,7.3,9.6],[-18.9,5,8.7,11.6],
      [38.5,-5,6.3,9.2],[-10,10,8.7,11.7],
      [-27.5,5,7.3,10.2],[-27.5,-8,7.3,9.9],[15,21.5,4.2,7.4],
    ]) chimney(mx,mz,y0,y1);
    // Lioz gabled dormers with dark lights and tiled cheeks on the
    // east-facing roof slopes of the long central wings.
    const dormer=(mx,mz,y0,sh,ap)=>{
      const d=1.0, half=.72, pane=.4;
      const P=(u,y,x)=>[x,y,mz+u];
      quad(g,'dark',P(-pane,y0+.22,mx+.03),P(pane,y0+.22,mx+.03),
        P(pane,sh-.16,mx+.03),P(-pane,sh-.16,mx+.03));
      quad(g,'lioz',P(-half,y0,mx),P(-pane,y0,mx),P(-pane,sh,mx),P(-half,sh,mx));
      quad(g,'lioz',P(pane,y0,mx),P(half,y0,mx),P(half,sh,mx),P(pane,sh,mx));
      quad(g,'lioz',P(-half,y0,mx),P(half,y0,mx),P(half,y0+.22,mx),P(-half,y0+.22,mx));
      quad(g,'lioz',P(-half,sh-.16,mx),P(half,sh-.16,mx),P(half,sh,mx),P(-half,sh,mx));
      triangle(g,'lioz',P(-half,sh,mx),P(half,sh,mx),P(0,ap,mx));
      quad(g,'lioz',P(-half,y0,mx),P(-half,sh,mx),P(-half,sh,mx-d),P(-half,y0,mx-d));
      quad(g,'lioz',P(half,y0,mx),P(half,sh,mx),P(half,sh,mx-d),P(half,y0,mx-d));
      quad(g,'tile',P(-half,sh,mx),P(0,ap,mx),P(0,ap,mx-d),P(-half,sh,mx-d));
      quad(g,'tile',P(half,sh,mx),P(0,ap,mx),P(0,ap,mx-d),P(half,sh,mx-d));
    };
    for (const mz of [-8,2,12]) dormer(-15.8,mz,8.15,9.2,9.65);
    for (const mz of [-8,4,14]) dormer(-7.2,mz,8.15,9.2,9.65);
  }
}

export function campoDeOurique(g,[p],h) {
  walls(g,p,face=>{
    const {i,w,rect,bays}=face;
    if (g.detail>=2 && w>=3) {
      rect('lioz',0,w,base(g,p),.1);
      recessedCourse(g,face,{wall:'lioz',lining:'lioz',sill:.1,head:.49,margin:.35,depth:.22});
    } else rect('lioz',0,w,base(g,p),.49);
    if (i===16 || i===4) {
      row(g,face,'straw',.49,4.11,9,true);
      if (g.detail) recessedCourse(g,face,{wall:'lioz',lining:'lioz',sill:4.11,head:4.47,margin:.35,depth:.4});
      else rect('lioz',0,w,4.11,4.47);
      bays('straw','dark','lioz',4.47,6.18,5.8,.77,.75,3);
    } else {
      windows(face,'straw',.49,4.47,5.6,.68);
      bays('straw','dark','lioz',4.47,6.18,5.6,.71,.62,2);
    }
    if ((i===16 || i===4) && g.detail>=2 && w>=3) recessedCourse(g,face,{wall:'lioz',lining:'lioz',sill:6.18,head:6.51,margin:.35,depth:.32});
    else rect('lioz',0,w,6.18,6.51);
    rect('straw',0,w,6.51,6.91);
    rect('lioz',0,w,6.91,7.16);
  });
  roof(g,p,'tile',7.16);
  // Four corner turrets and a central ventilated lantern on the deck.
  const n=g.detail ? 24 : 12;
  for (const [x,z] of [[-23.06,27.07],[22.75,13.43],[-22.89,-27.5],[23.25,-27.39]]) {
    g.cylinder('lioz',x,7.16,z,2.71,.28,n);
    g.cylinder('straw',x,7.44,z,2.56,1.24,n);
    g.cylinder('lioz',x,8.68,z,2.71,.3,n);
    g.cylinder('tile',x,8.98,z,2.61,h-8.98,n,.18);
  }
  const lantern={points:[[[-12,-22],[-12,14],[12,14],[12,-22]]]};
  walls(g,lantern,({w,rect,bays})=>{
    rect('lioz',0,w,7.16,7.52);
    bays('straw','dark','lioz',7.52,8.47,4.5,.8,.6,2);
    rect('lioz',0,w,8.47,8.76);
  });
  roofed(g,lantern,'straw','tile',8.76,.06,1.18,0);
  if (g.detail) {
    // Straw chimneys with lioz caps on the hall deck, clear of the lantern.
    for (const mx of [-18,18]) {
      const mz=-4, a=.45, b=.56, y0=7.16, y1=8.6, y2=8.85;
      quad(g,'straw',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
      quad(g,'straw',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'straw',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
      quad(g,'straw',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'lioz',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      quad(g,'lioz',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
      quad(g,'lioz',[mx-b,y2,mz-b],[mx+b,y2,mz-b],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
    }
  }
  if (g.detail>=2) {
    // Lioz parapet pinnacles and louvred roof vents on the tiled hall
    // deck, kept below the 10 m turret peaks.
    for (const [x,z] of [[-22,-22],[-22,-12],[-22,-2],[-22,8],[22,-22],[22,-12],[22,-2],[22,8],
      [0,20],[0,-26],[-14,22],[14,17],[-14,-20],[14,-20]]) {
      const a=.26,y0=7.16,y1=8.55,c=[[x-a,z-a],[x+a,z-a],[x+a,z+a],[x-a,z+a]];
      for (let i=0;i<4;i++) {
        const j=(i+1)%4;
        quad(g,'lioz',[c[i][0],y0,c[i][1]],[c[j][0],y0,c[j][1]],[c[j][0],y1,c[j][1]],[c[i][0],y1,c[i][1]]);
        triangle(g,'lioz',[c[i][0],y1,c[i][1]],[c[j][0],y1,c[j][1]],[x,9.10,z]);
      }
    }
    for (const [x,z] of [[-15.5,-10],[15.5,-10],[0,17.5]]) {
      const square=(r)=>[[x-r,z-r],[x+r,z-r],[x+r,z+r],[x-r,z+r]];
      for (const [lo,hi,key] of [[7.16,7.55,'straw'],[7.55,8.05,'dark'],[8.05,8.32,'straw']]) {
        const c=square(.42);
        for (let i=0;i<4;i++) {
          const j=(i+1)%4;
          quad(g,key,[c[i][0],lo,c[i][1]],[c[j][0],lo,c[j][1]],[c[j][0],hi,c[j][1]],[c[i][0],hi,c[i][1]]);
        }
      }
      const cap=square(.52);
      for (let i=0;i<4;i++) {
        const j=(i+1)%4;
        triangle(g,'lioz',[cap[i][0],8.32,cap[i][1]],[cap[j][0],8.32,cap[j][1]],[x,8.95,z]);
      }
    }
  }
}

function clock(g,{point,w,rect,recess}) {
  const x=w/2;
  rect('powderBlue',0,x-1.6,9,12.2);
  rect('powderBlue',x+1.6,w,9,12.2);
  recess('powderBlue','lioz',x-1.6,x+1.6,9,12.2,.23);
  if (!g.detail) return;
  const at=(a,r,d)=>point(x+r*Math.cos(a),10.6+r*Math.sin(a),d);
  for (let k=0;k<36;k++) {
    const a=TAU*k/36,b=TAU*(k+1)/36;
    quad(g,'dark',at(a,1.14,.13),at(a,1.38,.23),at(b,1.38,.23),at(b,1.14,.13));
    triangle(g,'lioz',at(0,0,.13),at(a,1.14,.13),at(b,1.14,.13));
    if (!(k%3)) g.beam('dark',at(a,.92,.1),at(a,1.09,.1),.08,.08);
  }
  for (const [a,r] of [[.52,.86],[2.61,.62]]) g.beam('dark',at(0,0,.09),at(a,r,.09),.11,.11);
}

export function apolonia(g,[station,shed,left,right,front,side,centre,platform],h) {
  walls(g,station,({w,rect})=>rect('lioz',0,w,0,.28));
  roof(g,station,'lioz',.28);
  for (const p of [left,right,front]) {
    const main=p===front;
    walls(g,p,face=>{
      const {w,i,rect}=face;
      if (main && i>=7 && i<=10) return;
      if (main && [5,6,11,12].includes(i)) {
        const n=Math.max(1,Math.floor(w/3.82));
        row(g,face,'powderBlue',.28,4.87,n,true);
        rect('lioz',0,w,4.87,5.23);
        row(g,face,'powderBlue',5.23,8.35,n);
      } else {
        windows(face,'powderBlue',.28,4.87,5.31);
        windows(face,'powderBlue',4.87,8.35,5.31);
      }
      rect('lioz',0,w,8.35,8.68);
      rect('powderBlue',0,w,8.68,9.12);
      rect('lioz',0,w,9.12,9.51);
    });
    const ring=p.points[0].slice();
    if (main) ring.splice(8,3,[-9.96,70.81],[10.73,70.74]);
    roofed(g,{points:[ring]},'powderBlue','silver',9.51,.06,main ? 1.21 : 1.61,main ? 1 : 0);
  }
  // The headhouse occupies a surveyed subdivision of the front wing.
  const f=span(g,centre,0,4,.28,12.2,.045);
  row(g,f,'powderBlue',.28,5.11,5,true);
  f.rect('lioz',0,f.w,5.11,5.54);
  row(g,f,'powderBlue',5.54,8.55,5);
  f.rect('lioz',0,f.w,8.55,9);
  clock(g,f);
  walls(g,centre,({i,w,rect})=>{
    if (i<4) return;
    rect('powderBlue',0,w,9.51,11.73);
    rect('lioz',0,w,11.73,12.2);
  });
  roof(g,centre,'silver',12.2);
  crest(g,f,f.w-.41,12.2,h,'powderBlue','lioz',false);
  walls(g,side,face=>windows(face,'powderBlue',9.51,12.53,5.91));
  roofed(g,side,'powderBlue','silver',12.53,.06,1.22,0);
  // A glazed train hall and a low service platform replace the unsupported slab.
  walls(g,shed,({w,rect,bays})=>{
    rect('silver',0,w,0,.51);
    bays('silver','dark','silver',.51,8.42,6.41,.84,.21,2);
  });
  roofed(g,shed,'silver','silver',8.42,.34,2.4,0);
  walls(g,platform,({w,rect})=>{
    rect('lioz',0,w,0,.36);
    rect('silver',0,w,.36,.53);
  });
  roof(g,platform,'silver',.53);
}
