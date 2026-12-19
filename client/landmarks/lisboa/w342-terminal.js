import { quad, series, solid } from './geometry.js';
import { walls, roof } from './w342-envelopes.js';
import { crest, doors } from './w342-courts.js';
import { roofed, soffit } from './wave4-geometry.js';
import { recessedCourse } from './w342-relief.js';

export function aquario(g,[p],h) {
  walls(g,p,face=>{
    const {w,i,rect,bays,recess}=face;
    rect('lioz',0,w,0,.52);
    if (i===36) {
      // The long south elevation has three large arched lights above
      // the doors. Each jamb terminates at the stone string course.
      const step=w/3;
      for (let j=0;j<3;j++) {
        const a=j*step,b=a+step,x=(a+b)/2,r=j===1 ? 1.68 : 1.16;
        rect('lioz',a,a+.47,.52,5.02);
        rect('straw',a+.47,x-r-.21,.52,5.02);
        rect('lioz',x-r-.21,x-r,.52,4.52);
        recess('dark','lioz',x-r,x+r,.52,4.52,1.08,2);
        rect('lioz',x+r,x+r+.21,.52,4.52);
        rect('lioz',x-r-.21,x+r+.21,4.52,5.02);
        rect('straw',x+r+.21,b-.47,.52,5.02);
        rect('lioz',b-.47,b,.52,5.02);
      }
      if (g.detail) recessedCourse(g,face,{wall:'lioz',lining:'lioz',sill:5.02,head:5.44,margin:.34,depth:.38});
      else rect('lioz',0,w,5.02,5.44);
      doors(g,face,'straw','lioz',3,5.44,9.34,.92);
      crest(g,face,w-.81,9.8,h,'straw','lioz',false);
    } else {
      rect('straw',0,w,.52,1.31);
      bays('straw','dark','lioz',1.31,4.42,5.9,.49,.64,1);
      rect('straw',0,w,4.42,4.98);
      if (g.detail && w>5) recessedCourse(g,face,{wall:'lioz',lining:'lioz',sill:4.98,head:5.28,margin:.34,depth:.3});
      else rect('lioz',0,w,4.98,5.28);
      rect('straw',0,w,5.28,5.94);
      bays('straw','dark','lioz',5.94,8.82,5.9,.49,.64,2);
      if (g.detail && w>10) recessedCourse(g,face,{wall:'straw',lining:'straw',sill:8.82,head:9.34,margin:.34,depth:.3});
      else rect('straw',0,w,8.82,9.34);
    }
    rect('lioz',0,w,9.34,9.8);
  });
  roofed(g,p,'straw','tile',9.8,.05,2.67,1);
  if (g.detail) {
    // Straw chimneys with lioz caps behind the south front (edge 36).
    const ring=p.points[0], [x,z]=ring[36], [u,v]=ring[37];
    const len=Math.hypot(u-x,v-z), c=(u-x)/len, s=(v-z)/len;
    for (const t of [.3,.65,.83]) {
      const mx=x+c*len*t+s*2.5, mz=z+s*len*t-c*2.5, a=.45, b=.56, y0=10.1, y1=12.4, y2=12.65;
      quad(g,'straw',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
      quad(g,'straw',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'straw',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
      quad(g,'straw',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz-a]);
      quad(g,'lioz',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      quad(g,'lioz',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx-a,y1,mz+a],[mx+b,y2,mz+b],[mx+b,y2,mz+b]);
      quad(g,'lioz',[mx-b,y2,mz-b],[mx+b,y2,mz-b],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
    }
  }
}

// The fanlight spans several near-collinear survey edges. Evaluate one
// ellipse by cumulative distance so each segment meets the next exactly.
function bookingHall(g,p,h) {
  const ring=p.points[0], stations=[0];
  for (let i=3;i<9;i++) {
    const [x,z]=ring[i],[u,v]=ring[i+1];
    stations.push(stations.at(-1)+Math.hypot(u-x,v-z));
  }
  const span=stations.at(-1);
  walls(g,p,face=>{
    const {w,i,point,rect,bays,recess}=face;
    rect('lioz',0,w,0,.58);
    if (i>=3 && i<9) {
      rect('lioz',0,.19,.58,4.62);
      recess('iron','lioz',.19,w-.19,.58,4.62,1.4,2);
      rect('lioz',w-.19,w,.58,4.62);
      rect('silver',0,w,4.62,5.11);
      rect('white',0,w,5.11,5.82);
      const n=g.detail ? 6 : 2;
      const at=(u,offset,d=0)=>{
        const t=2*(stations[i-3]+u)/span-1;
        return point(u,9.1+6.84*Math.sqrt(Math.max(0,1-t*t))+offset,d);
      };
      const d=g.detail ? .33 : 0;
      for (let k=0;k<n;k++) {
        const a=k*w/n,b=(k+1)*w/n;
        const key=g.detail && k===0 ? 'silver' : 'iron';
        rect(key,a,b,5.82,8.85,d);
        quad(g,key,point(a,9,d),point(b,9,d),at(b,0,d),at(a,0,d));
        if (d) quad(g,'lioz',at(a,0),at(a,0,d),at(b,0,d),at(b,0));
        quad(g,'lioz',at(a,0),at(b,0),at(b,.62),at(a,.62));
        quad(g,'white',at(a,.62),at(b,.62),point(b,16.79),point(a,16.79));
      }
      rect('silver',0,w,8.85,9,d);
      if (d) {
        quad(g,'lioz',point(0,5.82),point(w,5.82),point(w,5.82,d),point(0,5.82,d));
        for (const x of [0,w]) {
          const jamb=[point(x,5.82),point(x,5.82,d),at(x,0,d),at(x,0)];
          quad(g,'silver',...(x ? jamb.reverse() : jamb));
        }
      }
    } else {
      bays('white','iron','lioz',.58,4.62,3.8,.64,.34,1);
      rect('lioz',0,w,4.62,5.11);
      rect('white',0,w,5.11,6.51);
      bays('white','iron','silver',6.51,13.43,3.8,.41,.26,2);
      rect('white',0,w,13.43,16.79);
    }
    rect('lioz',0,w,16.79,17.13);
    rect('white',0,w,17.13,h-.38);
    rect('silver',0,w,h-.38,h);
  });
  roof(g,p,'silver',h);
}

export function sodre(g,[station,shed,east,entrance,north],h) {
  solid(g,station,'lioz',0,.32);
  solid(g,shed,'silver',7.1,.52);
  soffit(g,shed,'silver',7.1);
  // Pairs of braces terminate in the underside of the train shed. Shorten
  // the eastern rows as the waiting hall cuts diagonally across the plan.
  for (const [x,count] of [[-16,10],[-5,10],[6,9],[17,8]]) {
    for (const z of series(count,-39,8.5)) {
      g.box('iron',x,.32,z,.34,6.78,.34);
      if (g.detail) for (const sign of [-1,1]) {
        g.beam('iron',[x,5.34,z],[x+2.35*sign,7.1,z],.17,.17);
      }
    }
  }
  for (const hall of [east,north]) {
    walls(g,hall,({w,rect,bays})=>{
      rect('lioz',0,w,0,.62);
      bays('white','iron','lioz',.62,4.34,3.28,.6,.35,1);
      rect('lioz',0,w,4.34,4.87);
      rect('white',0,w,4.87,5.61);
      bays('white','iron','silver',5.61,8.76,3.28,.57,.29,1);
      rect('white',0,w,8.76,9.61);
      rect('lioz',0,w,9.61,10.1);
    });
    roof(g,hall,'silver',10.1);
  }
  bookingHall(g,entrance,h);
}
