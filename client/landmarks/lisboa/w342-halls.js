import { quad, triangle, TAU, series } from './geometry.js';
import { walls, roof } from './w342-envelopes.js';
import { arch } from './w342-industrial.js';
import { roofed } from './wave4-geometry.js';
import { recessedCourse } from './w342-relief.js';

// The 50 m iron dome fits at the centre of the inscribed circle in the
// auditorium, well behind the street frontage. Ribs share panel edges.
function auditorium(g,h) {
  const x=10.25,z=-3.25,n=g.detail ? 36 : 24;
  const levels=[6,10,14,18][g.detail];
  const ring=j=>{
    const a=1.43*j/levels;
    const r=25*Math.cos(a),y=17.4+(h-18.92)*Math.sin(a);
    const angles=series(n,0,TAU/n);
    return angles.flatMap((angle,i)=>{
      const at=(theta,dy)=>[x+r*Math.cos(theta),y+(j ? dy : 0),z-r*Math.sin(theta)];
      return g.detail && !(i%2) ?
        [at(angle,0),at(angle+.012,.45),at(angle+.024,0)] : [at(angle,0)];
    });
  };
  let last=ring(0);
  for (let j=1;j<=levels;j++) {
    const next=ring(j);
    for (let i=0;i<last.length;i++) {
      const k=(i+1)%last.length;
      const seam=g.detail && i%4<2;
      quad(g,seam || j===1 ? 'iron' : 'silver',last[i],last[k],next[k],next[i]);
    }
    last=next;
  }
  g.cylinder('iron',x,h-1.72,z,3.66,.35,n);
  g.cylinder('silver',x,h-1.37,z,3.17,.69,n);
  g.cylinder('iron',x,h-.68,z,3.48,.21,n);
  g.cylinder('silver',x,h-.47,z,3.42,.47,n,.12);
}

function theatreSign(g,{w,rect,recess,point}) {
  const x=w/2;
  rect('white',0,x-5.3,4.81,6.83);
  rect('white',x+5.3,w,4.81,6.83);
  recess('iron','silver',x-5.3,x+5.3,4.81,6.83,.45);
  if (!g.detail) return;
  const glyphs=['20000424','0004242000','000424','1014','200002222404','20000424 0222','00042420'];
  glyphs.forEach((glyph,j)=>{
    const at=(u,v)=>point(x-4.34+j*1.32+u*.37,6.42-v*.3,.122);
    for (const stroke of glyph.split(' ')) for (let i=2;i<stroke.length;i+=2) {
      g.beam('white',at(+stroke[i-2],+stroke[i-1]),at(+stroke[i],+stroke[i+1]),.127,.129);
    }
  });
}

export function coliseu(g,[p],h) {
  walls(g,p,face=>{
    const {w,i,rect,recess,bays}=face;
    const front=i===29 || i===30, main=i===30;
    rect('silver',0,w,0,.24);
    if (front) {
      const count=main ? 3 : 2;
      for (let j=0;j<count;j++) {
        const a=w*j/count,b=a+w/count,x=(a+b)/2,r=(b-a)*.31;
        rect('white',a,x-r-.21,.24,4.81);
        arch(g,face,'rosePlaster','white','iron',x,r,.24,3.43,.97,4.81,.21,1.1);
        rect('white',x+r+.21,b,.24,4.81);
        rect('white',a,a+.49,6.83,10.43);
        recess('iron','white',a+.49,b-.49,6.83,10.43,1.2,2);
        rect('white',b-.49,b,6.83,10.43);
        if (g.detail) {
          rect('silver',a+.49,b-.49,7.63,7.81,.12);
          for (let k=1;k<8;k++) {
            const u=a+.49+(b-a-.98)*k/8;
            rect('iron',u-.044,u+.044,6.83,7.63,.12);
          }
        }
      }
      if (main) theatreSign(g,face);
      else rect('rosePlaster',0,w,4.81,6.83);
    } else {
      rect('white',0,w,.24,2.1);
      bays('white','iron','silver',2.1,4.81,6.8,.46,.55,1);
      rect('white',0,w,4.81,6.83);
      bays('white','iron','silver',6.83,10.43,6.8,.43,.55,1);
    }
    if (g.detail) recessedCourse(g,face,{wall:'white',lining:'white',sill:10.43,head:11.02,margin:.4,depth:.25});
    else rect('white',0,w,10.43,11.02);
    bays(front ? 'rosePlaster' : 'white','iron','white',11.02,14.61,front ? 3.9 : 6.8,.61,.6,1);
    if (g.detail) recessedCourse(g,face,{wall:'white',lining:'white',sill:14.61,head:15.08,margin:.4,depth:.22});
    else rect('white',0,w,14.61,15.08);
    if (front && g.detail) recessedCourse(g,face,{wall:'rosePlaster',lining:'rosePlaster',sill:15.08,head:16.62,margin:.4,depth:.42});
    else rect(front ? 'rosePlaster' : 'white',0,w,15.08,16.62);
    rect('white',0,w,16.62,17.14);
    rect('silver',0,w,17.14,17.4);
  });
  roof(g,p,'silver',17.4);
  auditorium(g,h);
  // White stone parapet crown the silver cornice, and short white
  // pedestals with silver caps rhythm the two main street fronts.
  walls(g,p,face=>{
    const {w,i,point}=face;
    if(w<4.2) return;
    const a=.07,b=w-.07,y0=17.4,y1=17.92,d0=.07,d1=.32;
    quad(g,'white',point(a,y0,d0),point(b,y0,d0),point(b,y1,d0),point(a,y1,d0));
    quad(g,'white',point(b,y0,d1),point(a,y0,d1),point(a,y1,d1),point(b,y1,d1));
    quad(g,'silver',point(a,y1,d0),point(b,y1,d0),point(b,y1,d1),point(a,y1,d1));
    quad(g,'white',point(a,y0,d0),point(a,y1,d0),point(a,y1,d1),point(a,y0,d1));
    quad(g,'white',point(b,y0,d0),point(b,y1,d0),point(b,y1,d1),point(b,y0,d1));
    if(g.detail===2 && (i===29 || i===30)) {
      const count=Math.max(1,Math.floor(w/2.4));
      for(let j=0;j<count;j++) {
        const u=a+(b-a)*(j+.5)/count, hw=.17, y2=18.54, pad=.06;
        quad(g,'white',point(u-hw,y1,pad),point(u+hw,y1,pad),point(u+hw,y2,pad),point(u-hw,y2,pad));
        quad(g,'white',point(u+hw,y1,d1-pad),point(u-hw,y1,d1-pad),point(u-hw,y2,d1-pad),point(u+hw,y2,d1-pad));
        quad(g,'white',point(u-hw,y1,pad),point(u-hw,y1,d1-pad),point(u-hw,y2,d1-pad),point(u-hw,y2,pad));
        quad(g,'white',point(u+hw,y1,d1-pad),point(u+hw,y1,pad),point(u+hw,y2,pad),point(u+hw,y2,d1-pad));
        quad(g,'silver',point(u-hw,y2,pad),point(u+hw,y2,pad),point(u+hw,y2,d1-pad),point(u-hw,y2,d1-pad));
      }
    }
  });
}

// A wall clock recessed into the central parapet. Its lower edge sits
// in the roof, with the rim, dial and fixed hands inside the façade.
function clock(g,{w,point}) {
  const x=w/2, n=g.detail ? 20 : 16;
  const at=(a,r,d)=>point(x+r*Math.cos(a),12.28+r*Math.sin(a),d);
  const corners=[[-3.4,10.2],[3.4,10.2],[3.4,14.36],[-3.4,14.36]];
  const panel=(j,d)=>point(x+corners[j][0],corners[j][1],d);
  for (let i=0;i<n;i++) {
    const a=TAU*i/n,b=TAU*(i+1)/n;
    const edge=t=>at(t,2.08/Math.max(Math.abs(Math.cos(t)),Math.abs(Math.sin(t))),.09);
    quad(g,'pink',at(a,1.55,.09),edge(a),edge(b),at(b,1.55,.09));
    quad(g,'sage',at(a,1.26,.19),at(a,1.55,.09),at(b,1.55,.09),at(b,1.26,.19));
    triangle(g,'lioz',point(x,12.28,.19),at(a,1.26,.19),at(b,1.26,.19));
  }
  for (const sign of [-1,1]) {
    const l=sign<0 ? x-3.4 : x+2.08;
    quad(g,'lioz',point(l,10.2,.09),point(l+1.32,10.2,.09),point(l+1.32,14.36,.09),point(l,14.36,.09));
  }
  for (let j=0;j<4;j++) {
    const k=(j+1)%4;
    quad(g,'lioz',panel(j,.09),panel(j,1.2),panel(k,1.2),panel(k,.09));
  }
  quad(g,'pink',panel(3,1.2),panel(2,1.2),panel(1,1.2),panel(0,1.2));
  if (g.detail) for (const a of series(12,0,TAU/12)) {
    g.beam('sage',at(a,1,.15),at(a,1.2,.15),.096,.096);
  }
  for (const [a,r] of [[2.6,.67],[.52,.98]]) g.beam('sage',at(a,0,.14),at(a,r,.14),.12,.12);
}

export function livramento(g,[p],h) {
  walls(g,p,face=>{
    const {w,i,rect,bays,recess}=face;
    rect('lioz',0,w,0,.28);
    if (i===2) {
      for (let j=0;j<3;j++) {
        const a=w*j/3,b=w*(j+1)/3,x=(a+b)/2;
        for (const [l,r] of [[a,x-2.85],[x+2.85,b]]) {
          rect('pink',l,r,.28,1.39);
          rect('lioz',l,l+.82,1.39,5.97);
          recess('sage','lioz',l+.82,r-.82,1.39,5.97,.5,3);
          rect('lioz',r-.82,r,1.39,5.97);
          rect('pink',l,r,5.97,6.35);
        }
        arch(g,face,'pink','lioz','sage',x,2.41,.28,3.65,2.14,6.35,.44,.95);
        rect('lioz',a,b,6.35,6.71);
        rect('pink',a,x-2.58,6.71,8.63);
        recess('azulejo','lioz',x-2.58,x+2.58,6.71,8.63,.32);
        rect('pink',x+2.58,b,6.71,8.63);
      }
      clock(g,face);
    } else {
      rect('pink',0,w,.28,1.68);
      bays('pink','sage','lioz',1.68,5.35,4.18,.54,.45,2);
      rect('lioz',0,w,5.35,5.73);
      bays('pink','sage','lioz',5.73,8.63,4.18,.52,.35,1);
    }
    rect('pink',0,w,8.63,9.43);
    rect('lioz',0,w,9.43,9.85);
    rect('pink',0,w,9.85,10.2);
  });
  // Set the roof back from the clock, closing the strip with a flat deck.
  const ring=p.points[0].slice();
  const [x,z]=ring[2],[u,v]=ring[3],w=Math.hypot(u-x,v-z);
  const back=a=>[x+((u-x)*a+(v-z)*1.12)/w,z+((v-z)*a-(u-x)*1.12)/w];
  ring.splice(3,0,back(1),back(w-1));
  roof(g,p,'sage',10.2);
  roofed(g,{points:[ring]},'pink','sage',10.2,.06,h-10.26,0);
  if (g.detail) {
    // Two pink chimneys flank the ridge inside the mapped roof.
    const cx=ring.reduce((s,[px])=>s+px,0)/ring.length, cz=ring.reduce((s,[,pz])=>s+pz,0)/ring.length;
    const ex=(u-x)/w, ez=(v-z)/w;
    for (const t of [-5,5]) {
      const mx=cx+ex*t, mz=cz+ez*t, a=.45, b=.56, y0=12.2, y1=14.55, y2=14.79;
      quad(g,'pink',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
      quad(g,'pink',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'pink',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
      quad(g,'pink',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz-a]);
      quad(g,'lioz',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      quad(g,'lioz',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
      quad(g,'lioz',[mx-a,y1,mz-a],[mx-a,y1,mz+a],[mx-b,y2,mz+b],[mx-b,y2,mz-b]);
      quad(g,'lioz',[mx-b,y2,mz-b],[mx-b,y2,mz+b],[mx+b,y2,mz+b],[mx+b,y2,mz-b]);
    }
  }
}
