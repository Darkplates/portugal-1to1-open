import { quad } from './geometry.js';
import { walls } from './w342-envelopes.js';
import { arch } from './w342-industrial.js';
import { crest, sash } from './w342-courts.js';
import { roofed } from './wave4-geometry.js';
import { grade } from './wave8-geometry.js';
import { recessedCourse } from './w342-relief.js';

function balcony(g,face,x,y,width) {
  const {point,rect,recess}=face;
  const a=x-width/2,b=x+width/2;
  rect('lioz',a-.23,b+.23,y,y+.23);
  rect('lioz',a-.23,a,y+.23,y+3.3);
  rect('lioz',b,b+.23,y+.23,y+3.3);
  recess('dark','lioz',a,b,y+.23,y+3.3,1.2,2);
  rect('lioz',a-.23,b+.23,y+3.3,y+3.62);
  if (!g.detail) return;
  const count=Math.ceil(width/.31);
  for (const v of [y+.35,y+1.23]) {
    g.beam('dark',point(a,v,.11),point(b,v,.11),.086,.092);
  }
  for (let j=1;j<count;j++) {
    const u=a+width*j/count;
    g.beam('dark',point(u,y+.23,.11),point(u,y+1.25,.11),.056,.059);
  }
}

export function traje(g,[p],h) {
  const y=grade(g,p),foot=g.geographicElevation ? Math.min(...p.vertexGround)-.34 : 0;
  walls(g,p,face=>{
    const {w,i,rect,bays}=face;
    rect('lioz',0,w,foot,y+.44);
    if (i===20) {
      // The centre of the long Lumiar elevation has a wider stone portal.
      const step=w/9;
      for (let j=0;j<9;j++) {
        const a=step*j,b=a+step,x=(a+b)/2;
        if (j===4) {
          rect('lioz',a,x-1.91,y+.44,y+5.23);
          rect('lioz',x+1.91,b,y+.44,y+5.23);
          arch(g,face,'rosePlaster','lioz','dark',x,1.56,y+.44,y+3.47,1.03,y+5.23,.35,1.15);
        } else {
          rect('rosePlaster',a,b,y+.44,y+1.53);
          sash(g,face,'rosePlaster','lioz',a,b,y+1.53,y+4.42,.62);
          rect('rosePlaster',a,b,y+4.42,y+5.23);
        }
        const width=j===4 ? 2.98 : 1.94;
        const margin=(step-width)/2-.23;
        rect('rosePlaster',a,a+margin,y+5.68,y+9.3);
        rect('rosePlaster',b-margin,b,y+5.68,y+9.3);
        balcony(g,face,x,y+5.68,width);
      }
      crest(g,face,8.35,y+11.1,y+13.72,'rosePlaster','lioz',true);
    } else {
      rect('rosePlaster',0,w,y+.44,y+1.53);
      bays('rosePlaster','dark','lioz',y+1.53,y+4.42,5.15,.42,.62,1);
      rect('rosePlaster',0,w,y+4.42,y+5.23);
      rect('rosePlaster',0,w,y+5.68,y+6.32);
      bays('rosePlaster','dark','lioz',y+6.32,y+9.3,5.15,.45,.66,1);
    }
    if (g.detail && [19,20,21].includes(i)) recessedCourse(g,face,{wall:'lioz',lining:'lioz',sill:y+5.23,head:y+5.68,margin:.35,depth:.34});
    else rect('lioz',0,w,y+5.23,y+5.68);
    rect('rosePlaster',0,w,y+9.3,y+10.48);
    if (i===20 && g.detail) recessedCourse(g,face,{wall:'lioz',lining:'lioz',sill:y+10.48,head:y+10.78,margin:.35,depth:.26});
    else rect('lioz',0,w,y+10.48,y+10.78);
    rect('rosePlaster',0,w,y+10.78,y+10.93);
    rect('lioz',0,w,y+10.93,y+11.1);
  });
  roofed(g,p,'rosePlaster','tile',y+11.1,.06,h-11.16,0);
  if (g.detail) {
    // Rose chimneys with lioz caps behind the Lumiar front (edge 20).
    const ring=p.points[0], [x,z]=ring[20], [u,v]=ring[21];
    const len=Math.hypot(u-x,v-z), c=(u-x)/len, s=(v-z)/len;
    for (const t of [.24,.42,.58,.76]) {
      const mx=x+c*len*t+s*2.5, mz=z+s*len*t-c*2.5, a=.45, b=.56, y0=y+11.7, y1=y+13.15, y2=y+13.4;
      quad(g,'rosePlaster',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
      quad(g,'rosePlaster',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'rosePlaster',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
      quad(g,'rosePlaster',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz-a]);
      quad(g,'lioz',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      quad(g,'lioz',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
      quad(g,'lioz',[mx-a,y1,mz-a],[mx-a,y1,mz+a],[mx-b,y2,mz+b],[mx+b,y2,mz-b]);
      quad(g,'lioz',[mx-b,y2,mz-b],[mx+b,y2,mz-b],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
    }
  }
}

function fadoSign(g,face,y) {
  const {w,point,rect,recess}=face;
  const x=w/2;
  rect('rosePlaster',0,x-3,y,y+1.35);
  rect('rosePlaster',x+3,w,y,y+1.35);
  recess('dark','lioz',x-3,x+3,y,y+1.35,.5);
  if (g.detail<2) return;
  const letters=['200004 0222','04002024 0222','04001021231404','0004242000'];
  letters.forEach((letter,j)=>{
    const at=(u,v)=>point(x-2.15+j*1.21+u*.36,y+1.08-v*.21,.44);
    for (const s of letter.split(' ')) for (let k=2;k<s.length;k+=2) {
      g.beam('lioz',at(+s[k-2],+s[k-1]),at(+s[k],+s[k+1]),.096,.092);
    }
  });
}

export function fado(g,[p,annex],h) {
  for (const part of [p,annex]) {
    const y=grade(g,part),main=part===p,eave=main ? h-2.8 : 7;
    const foot=g.geographicElevation ? Math.min(...part.vertexGround)-.35 : 0;
    walls(g,part,face=>{
      const {w,i,rect,bays}=face;
      rect('lioz',0,w,foot,y+.32);
      if (main && i===3) {
        const step=w/5;
        for (let j=0;j<5;j++) {
          const a=j*step,b=a+step,x=(a+b)/2;
          for (const [l,r] of [[a,a+.29],[b-.29,b]]) {
            rect('lioz',l,r,y+.32,y+4.58);
            rect('lioz',l,r,y+5.93,y+9.56);
          }
          rect('rosePlaster',a+.29,x-1.83,y+.32,y+4.58);
          arch(g,face,'rosePlaster','lioz','dark',x,1.52,y+.32,y+2.86,1.23,y+4.58,.31,1.3);
          rect('rosePlaster',x+1.83,b-.29,y+.32,y+4.58);
          sash(g,face,'rosePlaster','lioz',a+.29,b-.29,y+5.93,y+9.56,.7);
        }
        fadoSign(g,face,y+4.58);
      } else {
        rect('rosePlaster',0,w,y+.32,y+1.39);
        bays('rosePlaster','dark','lioz',y+1.39,y+4.26,5.6,.51,.68,1);
        rect('lioz',0,w,y+4.26,y+4.58);
        rect('rosePlaster',0,w,y+4.58,y+5.32);
        bays('rosePlaster','dark','lioz',y+5.32,y+eave-.64,5.6,.5,.65,1);
      }
      if (main && g.detail===2 && w>3) recessedCourse(g,face,{wall:'lioz',lining:'lioz',sill:y+eave-.64,head:y+eave-.38,margin:.3,depth:.3});
      else rect('lioz',0,w,y+eave-.64,y+eave-.38);
      rect('rosePlaster',0,w,y+eave-.38,y+eave-.19);
      rect('lioz',0,w,y+eave-.19,y+eave);
    });
    roofed(g,part,'rosePlaster','tile',y+eave,.06,main ? 2.74 : 1.74,main ? 1 : 0);
    if (main && g.detail) {
      // Rose chimneys with lioz caps behind the Alfama front (edge 3).
      const ring=p.points[0], [x,z]=ring[3], [u,v]=ring[4];
      const len=Math.hypot(u-x,v-z), c=(u-x)/len, s=(v-z)/len;
      for (const t of g.detail===2 ? [.3,.5,.7] : [.3,.7]) {
        const mx=x+c*len*t+s*2.5, mz=z+s*len*t-c*2.5, a=.45, b=.56, y0=y+eave+.4, y1=y+eave+1.9, y2=y+eave+2.15;
        quad(g,'rosePlaster',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
        quad(g,'rosePlaster',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
        quad(g,'rosePlaster',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
        quad(g,'rosePlaster',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz-a]);
        quad(g,'lioz',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
        quad(g,'lioz',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
        quad(g,'lioz',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
        quad(g,'lioz',[mx-a,y1,mz+a],[mx-a,y1,mz+a],[mx+b,y2,mz+b],[mx+b,y2,mz+b]);
        quad(g,'lioz',[mx-b,y2,mz-b],[mx+b,y2,mz-b],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      }
    }
  }
}
