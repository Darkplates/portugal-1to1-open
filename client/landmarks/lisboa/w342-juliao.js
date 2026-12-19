import { figure } from '../geometry.js';
import { bounds, quad, series, triangle } from './geometry.js';
import { frustum, ringAt, roofed } from './wave4-geometry.js';
import { walls } from './w342-envelopes.js';
import { arch } from './w342-industrial.js';

function portal(g,face,centre,r) {
  const {w,rect,recess}=face;
  rect('lioz',0,w,0,.24);
  arch(g,face,'white','lioz','dark',centre,r,.24,4.14,1.31,6.45,.52,.65,true);
  for (const [a,b] of [[0,centre-r-.52],[centre+r+.52,w]]) {
    rect('white',a,b,.24,1.13);
    rect('lioz',a,b,1.13,1.34);
    if(b-a>1.3) {
      // The Manueline door is framed by a narrow limestone jamb and
      // a recessed vertical panel continuous with the plinth band.
      const end=a===0 ? b : a, sign=a===0 ? -1 : 1;
      const first=Math.min(end,end+sign*.7),last=Math.max(end,end+sign*.7);
      rect('white',a,first,1.34,6.45);
      rect('white',last,b,1.34,6.45);
      rect('lioz',first,last,1.34,1.62);
      rect('lioz',first,last,4.14,6.45);
      recess('lioz','lioz',first,last,1.62,4.14,.11);
    } else rect('white',a,b,1.34,6.45);
  }
}

// A short stone screen follows the front edge. Its lower edge beds into
// the pitched roof. The stepped coping returns over both ends.
function pediment(g,point,w) {
  const n=g.detail ? 24 : 10;
  const path=series(n+1,0,1/n).map(t=>{
    const f=1-Math.abs(2*t-1);
    return [w*t,13+3.6*f,14.2+3.85*f+.43*Math.sin(2*Math.PI*f)];
  });
  const at=(i,d,k)=>point(path[i][0],path[i][k===0 ? 1 : 2]-(k===1 ? .35 : 0),d);
  for (let i=0;i<n;i++) {
    for (const d of [0,.62]) for (const k of [0,1]) {
      const strip=[at(i,d,k),at(i+1,d,k),at(i+1,d,k+1),at(i,d,k+1)];
      quad(g,k ? 'lioz' : 'white',...(d ? strip.reverse() : strip));
    }
    quad(g,'lioz',at(i,0,2),at(i+1,0,2),at(i+1,.62,2),at(i,.62,2));
  }
  for (const i of [0,n]) {
    const end=[at(i,0,0),at(i,.62,0),at(i,.62,2),at(i,0,2)];
    quad(g,'lioz',...(i ? end : end.reverse()));
  }
  const [x,,z]=point(w/2,0,.31);
  g.box('lioz',x,17.92,z,.25,1.91,.25);
  g.box('lioz',x,19.1,z,1.28,.21,.23);
}

export function bocage(g,[church,square],h) {
  walls(g,church,face=>{
    const {w,i,rect,bays,point}=face;
    if (i===8 || i===7) portal(g,face,w/2,i===8 ? 2 : 1.75);
    else {
      rect('lioz',0,w,0,1.34);
      if (g.detail && w>4) {
        rect('white',0,w,1.34,2.05);
        bays('white','dark','lioz',2.05,5.72,5.5,.34,.42,1);
        rect('white',0,w,5.72,6.45);
      } else rect('white',0,w,1.34,6.45);
    }
    rect('lioz',0,w,6.45,6.73);
    rect('white',0,w,6.73,7.44);
    if (i===8) {
      const step=w/3;
      for (let j=0;j<3;j++) {
        const x=step*(j+.5);
        rect('lioz',j*step,j*step+.47,7.44,12.41);
        rect('white',j*step+.47,x-1.42,7.44,12.41);
        arch(g,face,'white','lioz','dark',x,1.14,7.44,10.48,1.1,12.41,.28,.36);
        rect('white',x+1.42,(j+1)*step-.47,7.44,12.41);
        rect('lioz',(j+1)*step-.47,(j+1)*step,7.44,12.41);
      }
      pediment(g,(u,y,d)=>point(u,y,d+.07),w);
    } else {
      bays('white','dark','lioz',7.44,10.8,6,.35,.32,1);
      rect('white',0,w,10.8,12.41);
    }
    rect('lioz',0,w,12.41,13.2);
  });
  roofed(g,church,'white','tile',13.2,.06,4.14,0);
  const x=-7.55,z=-16.6;
  walls(g,{points:[ringAt(x,z,7,7)]},face=>{
    const {w,rect}=face;
    rect('white',0,w,13.2,16.75);
    rect('lioz',0,w,16.75,17.12);
    rect('lioz',0,.49,17.12,21.5);
    rect('white',.49,1.91,17.12,21.5);
    arch(g,face,'white','lioz','dark',3.5,1.26,17.12,19.46,1.31,21.5,.33,.52);
    rect('white',5.09,6.51,17.12,21.5);
    rect('lioz',6.51,w,17.12,21.5);
    rect('lioz',0,w,21.5,22);
    if (g.detail) for (const y of [17.85,18.65,19.45])
      rect('lioz',3.5-1.12,3.5+1.12,y,y+.16,.18);
  });
  frustum(g,'tile',x,z,22,7,7,2.52,.17);
  for (const [sx,sz] of [[-1,-1],[-1,1],[1,-1],[1,1]]) {
    const cx=x+sx*(3.5-.52), cz=z+sz*(3.5-.52), a=.3, y0=22, y1=23.35, y2=24.25;
    quad(g,'lioz',[cx+a,y0,cz-a],[cx-a,y0,cz-a],[cx-a,y1,cz-a],[cx+a,y1,cz-a]);
    quad(g,'lioz',[cx-a,y0,cz+a],[cx+a,y0,cz+a],[cx+a,y1,cz+a],[cx-a,y1,cz+a]);
    quad(g,'lioz',[cx+a,y0,cz+a],[cx+a,y0,cz-a],[cx+a,y1,cz-a],[cx+a,y1,cz+a]);
    quad(g,'lioz',[cx-a,y0,cz-a],[cx-a,y0,cz+a],[cx-a,y1,cz+a],[cx-a,y1,cz-a]);
    const apex=[cx,y2,cz];
    triangle(g,'lioz',[cx+a,y1,cz-a],[cx-a,y1,cz-a],apex);
    triangle(g,'lioz',[cx-a,y1,cz+a],[cx+a,y1,cz+a],apex);
    triangle(g,'lioz',[cx+a,y1,cz+a],[cx+a,y1,cz-a],apex);
    triangle(g,'lioz',[cx-a,y1,cz-a],[cx-a,y1,cz+a],apex);
  }
  g.cylinder('lioz',x,24.52,z,.49,h-24.52,10,.4);

  // The monument occupies the first exclusion in the pedestrian paving.
  const {x:a,z:b}=bounds(square.points[1]);
  for (let i=0;i<4;i++) g.cylinder('lioz',a,i*.23,b,2.75-i*.4,.23,8);
  g.box('lioz',a,.92,b,1.89,1.7,1.89);
  g.cylinder('lioz',a,2.62,b,.65,6.79,16,.84);
  g.cylinder('lioz',a,9.36,b,.79,.27,12);
  g.box('lioz',a,9.6,b,1.62,.46,1.62);
  figure(g,'lioz',a,10,b,2,1);
}
