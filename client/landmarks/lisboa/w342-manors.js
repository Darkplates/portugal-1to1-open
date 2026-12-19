import { bounds, quad, triangle } from './geometry.js';
import { roofed } from './wave4-geometry.js';
import { walls } from './w342-envelopes.js';
import { crest, doors, sash } from './w342-courts.js';
import { arch } from './w342-industrial.js';
import { recessedCourse } from './w342-relief.js';

// Keep each pane and its stonework on a single elevation, including the
// short returns of the wings and the inside of the manor courtyard.
function row(g,face,wall,trim,y,top,pitch,deep=.26) {
  const {w,rect}=face;
  if (w<pitch*.65) return rect(wall,0,w,y,top);
  const n=Math.max(1,Math.floor(w/pitch));
  for (let j=0;j<n;j++) sash(g,face,wall,trim,w*j/n,w*(j+1)/n,y,top,deep);
}

function entrance(g,face,wall,size,archDepth=.62,sashDepth=.26,centreDepth=.53) {
  const {w,rect}=face,x=w/2;
  const r=size*.31, l=x-size/2, u=x+size/2;
  rect('lioz',l,u,0,.24);
  arch(g,face,wall,'lioz','dark',x,r,.24,3.54,.96,5.04,.39,archDepth);
  for (const [a,b] of [[l,x-r-.39],[x+r+.39,u]]) rect('lioz',a,b,.24,5.04);
  rect('lioz',l,u,5.04,5.47);
  rect(wall,l,u,5.47,5.93);
  sash(g,face,wall,'lioz',l,u,5.93,9.43,centreDepth);
  rect('lioz',l,u,9.43,9.82);
  for (const [a,b] of [[0,l],[u,w]]) {
    const n=Math.max(1,Math.round((b-a)/3.83));
    rect('lioz',a,b,0,.76);
    rect(wall,a,b,.76,1.51);
    for (let j=0;j<n;j++) {
      const left=a+j*(b-a)/n, right=left+(b-a)/n;
      sash(g,face,wall,'lioz',left,right,1.51,4.35,sashDepth);
      sash(g,face,wall,'lioz',left,right,6.32,9.02,sashDepth);
    }
    rect(wall,a,b,4.35,4.98);
    rect('lioz',a,b,4.98,5.26);
    rect(wall,a,b,5.26,6.32);
    rect(wall,a,b,9.02,9.82);
  }
}

export function pimenta(g,[p],h) {
  const foot=g.geographicElevation ? Math.min(...p.vertexGround)-.35 : 0;
  walls(g,p,face=>{
    const {w,i,rect}=face;
    rect('lioz',0,w,foot,0);
    if (i===11 || i===20) {
      entrance(g,face,'white',5.51,1.25,.62,.95);
      crest(g,face,7.37,10.6,13.43,'white','lioz',true);
    } else {
      if (g.detail>=2 && w>=3) {
        rect('lioz',0,w,foot,.12);
        recessedCourse(g,face,{wall:'lioz',lining:'lioz',sill:.12,head:.76,margin:.35,depth:.25});
      } else rect('lioz',0,w,foot,.76);
      rect('white',0,w,.76,1.51);
      row(g,face,'white','lioz',1.51,4.35,5.6,.62);
      rect('white',0,w,4.35,4.98);
      if (g.detail>=2 && w>=3) recessedCourse(g,face,{wall:'lioz',lining:'lioz',sill:4.98,head:5.26,margin:.35,depth:.3});
      else rect('lioz',0,w,4.98,5.26);
      if (g.detail>=2 && w>=3) {
        rect('white',0,w,5.26,5.62);
        recessedCourse(g,face,{wall:'white',lining:'white',sill:5.62,head:5.96,margin:.35,depth:.24});
        rect('white',0,w,5.96,6.32);
      } else rect('white',0,w,5.26,6.32);
      row(g,face,'white','lioz',6.32,9.02,5.6,.62);
      rect('white',0,w,9.02,9.82);
    }
    if (g.detail) recessedCourse(g,face,{wall:'lioz',lining:'lioz',sill:9.82,head:10.11,margin:.35,depth:.38});
    else rect('lioz',0,w,9.82,10.11);
    rect('white',0,w,10.11,10.36);
    rect('lioz',0,w,10.36,10.6);
  });
  roofed(g,p,'white','tile',10.6,.06,h-10.66);
  if (g.detail) {
    // White chimneys with lioz caps behind the entrance front (edge 11).
    const ring=p.points[0], [x,z]=ring[11], [u,v]=ring[12];
    const len=Math.hypot(u-x,v-z), c=(u-x)/len, s=(v-z)/len;
    for (const t of [.3,.5,.7]) {
      const mx=x+c*len*t+s*2.5, mz=z+s*len*t-c*2.5, a=.45, b=.56, y0=11.1, y1=13.0, y2=13.28;
      quad(g,'white',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
      quad(g,'white',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'white',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
      quad(g,'white',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'lioz',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      quad(g,'lioz',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
      quad(g,'lioz',[mx-a,y1,mz+a],[mx-a,y1,mz-a],[mx-b,y2,mz+b],[mx+b,y2,mz+b]);
      quad(g,'lioz',[mx-b,y2,mz-b],[mx-b,y2,mz+b],[mx+b,y2,mz+b],[mx+b,y2,mz-b]);
    }
  }
}

export function fronteira(g,[palace,gallery],h) {
  walls(g,palace,face=>{
    const {w,i,rect,bays}=face;
    rect('white',0,w,0,.42);
    if (i===5) doors(g,face,'white','azulejo',3,.42,5.11,1.35);
    else {
      rect('azulejo',0,w,.42,1.41);
      bays('white','dark','azulejo',1.41,4.48,4.18,.5,.68,1);
      rect('white',0,w,4.48,5.11);
    }
    rect('azulejo',0,w,5.11,5.67);
    rect('white',0,w,5.67,6.42);
    row(g,face,'white','azulejo',6.42,9.77,4.18,.66);
    if (i===5 && g.detail) {
      // Iron rail across the central noble window, flush with the sash.
      const n=Math.max(1,Math.floor(w/4.18)), a=w*(n-1)/2/n, b=a+w/n;
      rect('dark',a+.12,b-.12,7.32,7.52);
      for (let j=1;j<8;j++) {
        const u=a+.12+(b-a-.24)*j/8;
        rect('dark',u-.045,u+.045,6.42,7.32);
      }
    }
    rect('white',0,w,9.77,10.34);
    if (i===5 && g.detail) recessedCourse(g,face,{wall:'azulejo',lining:'azulejo',sill:10.34,head:10.68,margin:.35,depth:.26});
    else rect('azulejo',0,w,10.34,10.68);
    rect('white',0,w,10.68,11);
  });
  roofed(g,palace,'white','tile',11,.05,h-11.05);
  if (g.detail) {
    // Chimneys set into the roof behind the principal facade (edge 5).
    const ring=palace.points[0], [x,z]=ring[5], [u,v]=ring[6];
    const len=Math.hypot(u-x,v-z), c=(u-x)/len, s=(v-z)/len;
    for (const t of [-6,0,6]) {
      const mx=x+c*(len/2+t)+s*2.5, mz=z+s*(len/2+t)-c*2.5, a=.45, b=.56, y0=12.2, y1=14.3, y2=14.54;
      quad(g,'white',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
      quad(g,'white',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'white',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
      quad(g,'white',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz-a]);
      quad(g,'azulejo',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
      quad(g,'azulejo',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      quad(g,'azulejo',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
      quad(g,'azulejo',[mx-a,y1,mz-a],[mx-a,y1,mz+a],[mx-b,y2,mz+b],[mx-b,y2,mz-b]);
      quad(g,'azulejo',[mx-b,y2,mz-b],[mx-b,y2,mz+b],[mx+b,y2,mz+b],[mx+b,y2,mz-b]);
    }
  }
  walls(g,gallery,face=>{
    const {w,i,point,rect,recess,bays}=face;
    rect('white',0,w,0,.72);
    if (i===25) {
      // The Kings' Gallery faces the tank. Each portrait occupies its
      // own niche, with a plinth starting on the recessed sill.
      const step=w/12;
      for (let j=0;j<12;j++) {
        const a=j*step,b=a+step;
        rect('white',a,a+.24,.72,4.91);
        rect('white',b-.24,b,.72,4.91);
        recess('azulejo','white',a+.24,b-.24,.72,3.04,.55);
        rect('white',a+.24,b-.24,3.04,3.3);
        recess('azulejo','white',a+.24,b-.24,3.3,4.91,1.05);
        if (g.detail) {
          const [x,,z]=point((a+b)/2,0,.45);
          g.cylinder('white',x,3.3,z,.32,.49,8,.82);
          g.ball('white',x,3.94,z,.31,.25,.56);
          g.ball('white',x,4.37,z,.28,.35,.27);
        }
      }
    } else {
      rect('azulejo',0,w,.72,1.34);
      bays('white','azulejo','white',1.34,4.41,4,.79,.42);
      rect('white',0,w,4.41,4.91);
    }
    if (i===25 && g.detail) recessedCourse(g,face,{wall:'azulejo',lining:'azulejo',sill:4.91,head:5.2,margin:.3,depth:.24});
    else rect('azulejo',0,w,4.91,5.2);
  });
  roofed(g,gallery,'white','tile',5.2,.06,1.64);
}

function atticRow(g,face,wall,trim,bandLo,ys,ye,bandHi,pitch,depth) {
  const {w,rect,recess}=face;
  if (w<pitch*.6) { rect(wall,0,w,bandLo,bandHi); return; }
  const n=Math.max(1,Math.floor(w/pitch)), step=w/n;
  rect(wall,0,w,bandLo,ys);
  for (let j=0;j<n;j++) {
    const a=j*step, b=a+step, c=(a+b)/2, hw=Math.min(.78,step*.19);
    if (c-hw>a) rect(wall,a,c-hw,ys,ye);
    recess('dark',trim,c-hw,c+hw,ys,ye,depth,0);
    if (b>c+hw) rect(wall,c+hw,b,ys,ye);
  }
  rect(wall,0,w,ye,bandHi);
}

function roofDormer(g,cx,zf,zb,yBase,detail) {
  const panel=(u,v,y,h,z)=>quad(g,'lioz',[u,y,z],[v,y,z],[v,h,z],[u,h,z]);
  if (detail) {
    const hw=.70, yE=yBase+1.05, yP=yBase+1.55, wy0=yBase+.28, wy1=yE-.22, ww=.4;
    panel(cx-hw,cx+ww,yBase,wy0,zf); panel(cx-hw,cx+ww,wy1,yE,zf);
    panel(cx-hw,cx-ww,wy0,wy1,zf); panel(cx+ww,cx+hw,wy0,wy1,zf);
    quad(g,'dark',[cx-ww,wy0,zf-.08],[cx+ww,wy0,zf-.08],[cx+ww,wy1,zf-.08],[cx-ww,wy1,zf-.08]);
    triangle(g,'lioz',[cx-hw,yE,zf],[cx+hw,yE,zf],[cx,yP,zf]);
    quad(g,'lioz',[cx-hw,yBase,zf],[cx-hw,yE,zf],[cx-hw,yE,zb],[cx-hw,yBase,zb]);
    quad(g,'lioz',[cx+hw,yBase,zb],[cx+hw,yE,zb],[cx+hw,yE,zf],[cx+hw,yBase,zf]);
    quad(g,'tile',[cx,yP,zf],[cx,yP,zb],[cx-hw,yE,zb],[cx-hw,yE,zf]);
    quad(g,'tile',[cx,yP,zb],[cx,yP,zf],[cx+hw,yE,zf],[cx+hw,yE,zb]);
  } else {
    const hw=.64, yE=yBase+.95, yP=yBase+1.4;
    quad(g,'lioz',[cx-hw,yBase,zf],[cx+hw,yBase,zf],[cx+hw,yE,zf],[cx-hw,yE,zf]);
    triangle(g,'lioz',[cx-hw,yE,zf],[cx+hw,yE,zf],[cx,yP,zf]);
    quad(g,'tile',[cx,yP,zf],[cx,yP,zb],[cx-hw,yE,zb],[cx-hw,yE,zf]);
    quad(g,'tile',[cx,yP,zb],[cx,yP,zf],[cx+hw,yE,zf],[cx+hw,yE,zb]);
  }
}

export function antiga(g,[,palace,extension,chapel,stair],h) {
  for (const [p,wall,eave,top] of [
    [palace,'straw',18.2,h],[extension,'lioz',14.1,18],
    [chapel,'lioz',12.8,15.3],[stair,'straw',13,14.8],
  ]) {
    walls(g,p,face=>{
      const {w,i,rect,bays}=face;
      if (p===palace && i===0) {
        entrance(g,face,wall,5.73,1.3,.6,.95);
        if (g.detail) recessedCourse(g,face,{wall, lining:'lioz',sill:9.82,head:10.6,margin:.35,depth:.28});
        else rect(wall,0,w,9.82,10.6);
      } else if (p===chapel && !i) {
        rect('lioz',0,w,0,.32);
        doors(g,face,'lioz','straw',3,.32,5.83,1);
        rect('straw',0,w,5.83,6.24);
        bays('lioz','dark','straw',6.24,9.67,7.5,.31,.8,1);
        rect('lioz',0,w,9.67,10.6);
        crest(g,face,10.7,eave,15.95,'lioz','straw',false);
      } else {
        const trim=p===extension ? 'straw' : 'lioz';
        rect('lioz',0,w,0,1.12);
        rect(wall,0,w,1.12,2.38);
        row(g,face,wall,trim,2.38,5.11,5.4,.5);
        if (g.detail===2 && w>=8 && (p===palace || p===extension)) {
          // Recessed dressings between the two sash registers on the long
          // palace and museum wing fronts.
          rect(wall,0,w,5.11,5.34);
          recessedCourse(g,face,{wall,lining:trim,sill:5.34,head:5.84,margin:.34,depth:.26});
          rect(wall,0,w,5.84,6.07);
        } else rect(wall,0,w,5.11,6.07);
        rect(trim,0,w,6.07,6.36);
        row(g,face,wall,trim,6.36,9.65,5.4,.5);
        rect(wall,0,w,9.65,10.6);
      }
      if (p===palace || p===extension) {
        row(g,face,wall,'lioz',10.6,13.38,5.4,.55);
        if (p===palace && w>=4.2) atticRow(g,face,wall,'lioz',13.38,14.5,16.1,eave-.62,4.3,.44);
        else rect(wall,0,w,13.38,eave-.62);
      } else rect(wall,0,w,10.6,eave-.62);
      if (g.detail && (i===0 || p===palace || p===extension)) recessedCourse(g,face,{wall:'lioz',lining:'lioz',sill:eave-.62,head:eave,margin:.3,depth:.24});
      else rect('lioz',0,w,eave-.62,eave);
    });
    roofed(g,p,wall,'tile',eave,.06,top-eave-.06);
  }
  // Lioz roof dormers with tile caps on the palace and extension slopes.
  for (const [part,eave,top,xs] of [
    [palace,18.2,h,[38.6,43.2,47.8,52.4]],
    [extension,14.1,18,[-85,-73,-61,-49,-37,-25,-13,-1]],
  ]) {
    const box=bounds(part.points.flat()), rise=top-eave-.06, half=box.d/2;
    const roofAt=z=>eave+.06+rise*(1-Math.abs(z-box.z)/half);
    const zf=Math.min(box.z1-2.8,12.7), zb=zf-2.0;
    for (const cx of xs) roofDormer(g,cx,zf,zb,roofAt(zf)-.1,g.detail);
  }
  if (g.detail) {
    // Chimneys behind the palace, extension and chapel fronts (edge 0).
    for (const [part,stack,cap,y0,y1,y2,ts] of [
      [palace,'straw','lioz',18.8,20.9,21.15,[.24,.42,.58,.76]],
      [extension,'lioz','straw',14.8,16.7,16.95,[.35,.65]],
      [chapel,'lioz','straw',13.3,14.9,15.15,[.3,.7]],
    ]) {
      const ring=part.points[0], [x,z]=ring[0], [u,v]=ring[1];
      const len=Math.hypot(u-x,v-z), c=(u-x)/len, s=(v-z)/len;
      for (const t of ts) {
        const mx=x+c*len*t+s*2.5, mz=z+s*len*t-c*2.5, a=.45, b=.56;
        quad(g,stack,[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
        quad(g,stack,[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
        quad(g,stack,[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
        quad(g,stack,[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz-a]);
        quad(g,cap,[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-b,y2,mz-b],[mx+b,y2,mz-b]);
        quad(g,cap,[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
        quad(g,cap,[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+b,y2,mz-b],[mx+b,y2,mz+b]);
        quad(g,cap,[mx-a,y1,mz+a],[mx-a,y1,mz-a],[mx-b,y2,mz+b],[mx+b,y2,mz-b]);
        quad(g,cap,[mx-b,y2,mz-b],[mx+b,y2,mz-b],[mx+b,y2,mz+b],[mx-b,y2,mz+b]);
      }
    }
  } else {
    // Distant tier keeps the same chimney silhouettes as plain capped stacks.
    for (const [part,stack,cap,y0,y1,y2,ts] of [
      [palace,'straw','lioz',18.8,20.9,21.15,[.24,.42,.58,.76]],
      [extension,'lioz','straw',14.8,16.7,16.95,[.35,.65]],
      [chapel,'lioz','straw',13.3,14.9,15.15,[.3,.7]],
    ]) {
      const ring=part.points[0], [x,z]=ring[0], [u,v]=ring[1];
      const len=Math.hypot(u-x,v-z), c=(u-x)/len, s=(v-z)/len;
      for (const t of ts) {
        const mx=x+c*len*t+s*2.5, mz=z+s*len*t-c*2.5, a=.45;
        quad(g,stack,[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
        quad(g,stack,[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
        quad(g,stack,[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
        quad(g,stack,[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz-a]);
        quad(g,cap,[mx-a,y1,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      }
    }
  }
}
