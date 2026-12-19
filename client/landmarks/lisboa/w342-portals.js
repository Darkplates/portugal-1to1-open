import { quad, triangle, TAU } from './geometry.js';
import { walls, roof } from './w342-envelopes.js';
import { hip, storey } from './w342-complexes.js';
import { doors, crest } from './w342-courts.js';
import { arch } from './w342-industrial.js';
import { frontage } from './w342-parishes.js';
import { recessedCourse } from './w342-relief.js';

function rose(g,f,b,t,key) {
  const c=f.w/2,y=(b+t)/2,r=(t-b)*.42,n=[12,24,36][g.detail];
  const at=(i,k,d=0)=>{
    const a=TAU*i/n,x=Math.cos(a),v=Math.sin(a);
    const s=k ?? 1/Math.max(Math.abs(x)/c,Math.abs(v)*2/(t-b));
    return f.point(c+x*s,y+v*s,d);
  };
  for(let i=0;i<n;i++) {
    quad(g,key,at(i),at(i+1),at(i+1,r),at(i,r));
    const a=at(i,r*.78,.58),z=at(i+1,r*.78,.58);
    quad(g,'lioz',at(i,r),at(i+1,r),z,a);
    triangle(g,g.detail && !(i%(n/6)) ? 'lioz' : 'dark',f.point(c,y,.58),a,z);
  }
}

export function shaareTikva(g,[p],h) {
  const base=g.geographicElevation ? Math.min(...p.vertexGround)-.34 : 0;
  walls(g,p,f=>{
    const {w,i,rect}=f;
    rect('lioz',0,w,base,.63);
    if(i===2) {
      doors(g,f,'white','lioz',3,.63,5.25,1.15);
      rect('lioz',0,w,5.25,5.72);
      rose(g,f,5.72,10.18,'white');
      crest(g,f,w-.2,10.59,h,'white','lioz',false);
    } else {
      storey(g,f,'white',.63,4.35,5,'lioz',.5);
      doors(g,f,'white','lioz',i===0 ? 3 : 6,4.35,10.18,.75);
    }
    if(g.detail===2 && i===2) recessedCourse(g,f,{wall:'lioz',lining:'lioz',sill:10.18,head:10.59,margin:.3,depth:.22});
    else rect('lioz',0,w,10.18,10.59);
  });
  roof(g,p,'tile',10.59);
  hip(g,-6.41,-14.42,6.41,13.55,10.59,12.88);
  for(const x of [-5.94,5.94]) g.cylinder('lioz',x,10.59,13.03,.44,1.96,8,.21);
  if(g.detail===2) {
    // White chimneys with lioz caps behind the principal front (edge 2).
    const ring=p.points[0], [x,z]=ring[2], [u,v]=ring[3];
    const len=Math.hypot(u-x,v-z), c=(u-x)/len, s=(v-z)/len;
    for(const t of [.35,.65]) {
      const mx=x+c*len*t+s*2.5, mz=z+s*len*t-c*2.5, a=.45, b=.56, y0=10.85, y1=12.35, y2=12.6;
      quad(g,'white',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
      quad(g,'white',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'white',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
      quad(g,'white',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'lioz',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      quad(g,'lioz',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx-a,y1,mz-a],[mx-b,y2,mz+b],[mx+b,y2,mz+b]);
      quad(g,'lioz',[mx-b,y2,mz-b],[mx+b,y2,mz-b],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
    }
  }
  // Lioz corner acroteria and roof-turret finials give the front and
  // roofline their stepped silhouette at every distance.
  for (const sx of [-1,1]) {
    const cx=sx*5.78, cz=14.16, a=.18, y0=10.59, y1=11.34, y2=11.84;
    quad(g,'lioz',[cx+a,y0,cz-a],[cx-a,y0,cz-a],[cx-a,y1,cz-a],[cx+a,y1,cz-a]);
    quad(g,'lioz',[cx-a,y0,cz+a],[cx+a,y0,cz+a],[cx+a,y1,cz+a],[cx-a,y1,cz+a]);
    quad(g,'lioz',[cx+a,y0,cz+a],[cx+a,y0,cz-a],[cx+a,y1,cz-a],[cx+a,y1,cz+a]);
    quad(g,'lioz',[cx-a,y0,cz-a],[cx-a,y0,cz+a],[cx-a,y1,cz+a],[cx-a,y1,cz-a]);
    triangle(g,'lioz',[cx-a,y1,cz-a],[cx+a,y1,cz-a],[cx,y2,cz]);
    triangle(g,'lioz',[cx+a,y1,cz+a],[cx-a,y1,cz+a],[cx,y2,cz]);
    triangle(g,'lioz',[cx+a,y1,cz+a],[cx+a,y1,cz-a],[cx,y2,cz]);
    triangle(g,'lioz',[cx-a,y1,cz-a],[cx-a,y1,cz+a],[cx,y2,cz]);
  }
  for (const sx of [-1,1]) {
    const cx=sx*5.94, cz=13.03, a=.34, y0=12.55, y1=12.84, y2=12.99;
    quad(g,'lioz',[cx+a,y0,cz-a],[cx-a,y0,cz-a],[cx-a,y1,cz-a],[cx+a,y1,cz-a]);
    quad(g,'lioz',[cx-a,y0,cz+a],[cx+a,y0,cz+a],[cx+a,y1,cz+a],[cx-a,y1,cz+a]);
    quad(g,'lioz',[cx+a,y0,cz+a],[cx+a,y0,cz-a],[cx+a,y1,cz-a],[cx+a,y1,cz+a]);
    quad(g,'lioz',[cx-a,y0,cz-a],[cx-a,y0,cz+a],[cx-a,y1,cz+a],[cx-a,y1,cz-a]);
    triangle(g,'lioz',[cx-a,y1,cz-a],[cx+a,y1,cz-a],[cx,y2,cz]);
    triangle(g,'lioz',[cx+a,y1,cz+a],[cx-a,y1,cz+a],[cx,y2,cz]);
    triangle(g,'lioz',[cx+a,y1,cz+a],[cx+a,y1,cz-a],[cx,y2,cz]);
    triangle(g,'lioz',[cx-a,y1,cz-a],[cx-a,y1,cz+a],[cx,y2,cz]);
  }
  if (g.detail===2) {
    // Two more white chimneys with lioz caps across the rear of the
    // principal roof, three lioz ridge finials, and four corner pinnacles.
    const ring=p.points[0], [x,z]=ring[2], [u,v]=ring[3];
    const len=Math.hypot(u-x,v-z), c=(u-x)/len, s=(v-z)/len;
    for(const t of [.2,.8]) {
      const mx=x+c*len*t+s*2.5, mz=z+s*len*t-c*2.5, a=.45, b=.56, y0=10.85, y1=12.35, y2=12.6;
      quad(g,'white',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
      quad(g,'white',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'white',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
      quad(g,'white',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz-a]);
      quad(g,'lioz',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      quad(g,'lioz',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
      quad(g,'lioz',[mx-a,y1,mz-a],[mx-a,y1,mz+a],[mx-b,y2,mz+b],[mx-b,y2,mz-b]);
      quad(g,'lioz',[mx-b,y2,mz-b],[mx+b,y2,mz-b],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
    }
    for (const cz of [-6,0,6]) {
      const a=.16, y0=12.88, y1=12.94, y2=12.98;
      quad(g,'lioz',[a,y0,cz-a],[-a,y0,cz-a],[-a,y1,cz-a],[a,y1,cz-a]);
      quad(g,'lioz',[-a,y0,cz+a],[a,y0,cz+a],[a,y1,cz+a],[-a,y1,cz+a]);
      quad(g,'lioz',[a,y0,cz+a],[a,y0,cz-a],[a,y1,cz-a],[a,y1,cz+a]);
      quad(g,'lioz',[-a,y0,cz-a],[-a,y0,cz+a],[-a,y1,cz+a],[-a,y1,cz-a]);
      triangle(g,'lioz',[-a,y1,cz-a],[a,y1,cz-a],[0,y2,cz]);
      triangle(g,'lioz',[a,y1,cz+a],[-a,y1,cz+a],[0,y2,cz]);
      triangle(g,'lioz',[a,y1,cz+a],[a,y1,cz-a],[0,y2,cz]);
      triangle(g,'lioz',[-a,y1,cz-a],[-a,y1,cz+a],[0,y2,cz]);
    }
    for (const sx of [-1,1]) for (const sz of [-1,1]) {
      const cx=sx*6.12, cz=sz*14.12, a=.22, y0=10.59, y1=11.32, y2=11.82;
      quad(g,'lioz',[cx+a,y0,cz-a],[cx-a,y0,cz-a],[cx-a,y1,cz-a],[cx+a,y1,cz-a]);
      quad(g,'lioz',[cx-a,y0,cz+a],[cx+a,y0,cz+a],[cx+a,y1,cz+a],[cx-a,y1,cz+a]);
      quad(g,'lioz',[cx+a,y0,cz+a],[cx+a,y0,cz-a],[cx+a,y1,cz-a],[cx+a,y1,cz+a]);
      quad(g,'lioz',[cx-a,y0,cz-a],[cx-a,y0,cz+a],[cx-a,y1,cz+a],[cx-a,y1,cz-a]);
      triangle(g,'lioz',[cx-a,y1,cz-a],[cx+a,y1,cz-a],[cx,y2,cz]);
      triangle(g,'lioz',[cx+a,y1,cz+a],[cx-a,y1,cz+a],[cx,y2,cz]);
      triangle(g,'lioz',[cx+a,y1,cz+a],[cx+a,y1,cz-a],[cx,y2,cz]);
      triangle(g,'lioz',[cx-a,y1,cz-a],[cx-a,y1,cz+a],[cx,y2,cz]);
    }
  }

}

export function conceicao(g,[p],h) {
  walls(g,p,f=>{
    if(f.i===4 || f.i===5) return;
    f.rect('marble',0,f.w,0,.71);
    storey(g,f,'lioz',.71,6.29,6,'marble',.48);
    storey(g,f,'lioz',6.29,11.46,6,'marble',.48);
  });
  frontage(g,p,[4,5],f=>{
    const {w,rect}=f,c=w/2;
    rect('marble',0,w,0,.48);
    // Paired doors share a central stone mullion under a pointed tympanum.
    for(const s of [-1,1]) {
      const m=c+s*1.72;
      arch(g,f,'marble','lioz','dark',m,1.42,.48,3.54,1.15,5.24,.3,1.45,true);
    }
    arch(g,f,'lioz','marble','lioz',c,2.93,5.24,5.86,3.27,10.66,.51,.7,true);
    // Carved central boss rooted in the recessed tympanum.
    if(g.detail) {
      const centre=f.point(c,6.91,.35);
      const rim=i=>f.point(c+.86*Math.cos(TAU*i/12),6.91+1.01*Math.sin(TAU*i/12),.48);
      for(let i=0;i<12;i++) triangle(g,i%2 ? 'marble' : 'lioz',centre,rim(i),rim(i+1));
    }
    for(const s of [-1,1]) {
      const a=s<0 ? 0 : c+3.44,b=s<0 ? c-3.44 : w,m=(a+b)/2;
      for(const [x,z] of [[a,m-1.42],[m+1.42,b]]) {
        rect('marble',x,x+.39,.48,10.66);
        rect('lioz',x+.39,z-.39,.48,10.66);
        rect('marble',z-.39,z,.48,10.66);
      }
      rect('lioz',m-1.42,m+1.42,.48,3.33);
      arch(g,f,'lioz','marble','dark',m,1.03,3.33,7.88,1.91,10.66,.39,.9,true);
    }
    if (g.detail===2) recessedCourse(g,f,{wall:'marble',lining:'lioz',sill:10.66,head:11.46,margin:.35,depth:.25});
    else rect('marble',0,w,10.66,11.46);
    crest(g,f,w-.32,11.46,13.83,'lioz','marble',false);
    const [x,,z]=f.point(c,0,.46);
    g.box('marble',x,13.75,z,.19,h-13.75,.19);
    g.box('marble',x,14.48,z,.94,.18,.16);
  });
  roof(g,p,'tile',11.46);
  hip(g,-8.84,-11.91,8.06,10.31,11.46,14.85);
  if (g.detail===2) {
    // Marble chimneys with lioz caps behind the principal front (edge 4).
    const ring=p.points[0], [x,z]=ring[4], [u,v]=ring[5];
    const len=Math.hypot(u-x,v-z), c=(u-x)/len, s=(v-z)/len;
    for (const t of [.35,.65]) {
      const mx=x+c*len*t+s*2.5, mz=z+s*len*t-c*2.5, a=.45, b=.56, y0=12.0, y1=13.8, y2=14.08;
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
