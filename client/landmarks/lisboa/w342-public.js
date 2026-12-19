import { quad, series, SIDES } from './geometry.js';
import { ringAt } from './wave4-geometry.js';
import { walls, roof } from './w342-envelopes.js';
import { recessedCourse } from './w342-relief.js';

// The relief skirt is part of the wall, never a second coplanar volume.
export function building(g, part, height, material, draw) {
  const base = g.geographicElevation ? part.y : 0;
  const foot = g.geographicElevation ? Math.min(base, ...part.vertexGround) - .35 : base;
  roof(g, part, material, base + height);
  walls(g, part, face => {
    // Both Wave 8 museums start with a continuous plinth. Extend it to
    // the low corner without changing topology between preview and terrain.
    if (part.role==='museum') {
      const rect=(key,a,b,y,h,d)=>face.rect(key,a,b,y===base ? foot : y,h,d);
      draw({...face,rect},base);
    } else {
      face.rect(material,0,face.w,foot,base);
      draw(face,base);
    }
  });
}

// Deep entrance cut into the surveyed elevation. The recess supplies the
// paving, soffit and both returns. The columns span the cut from sill to head.
function loggia(g, face, stone, metal, y, h, depth, count) {
  const { w, rect, recess, point } = face;
  const margin = Math.min(w * .14, depth + .2);
  const span = w - 2 * margin;
  rect(stone, 0, margin, y, y+h);
  rect(stone, w-margin, w, y, y+h);
  recess('glass', stone, margin, w-margin, y, y+h, depth, count*3-1);
  if (!g.detail) return;
  for (let i=1; i<count; i++) {
    const x = margin + span*i/count;
    const r = Math.min(.32, depth*.22);
    const section = [[x-r,.07],[x+r,.07],[x+r,.07+2*r],[x-r,.07+2*r]];
    section.forEach(([u,d],j) => {
      const [v,e] = section[(j+1)%4];
      quad(g, stone, point(u,y,d), point(v,y,e), point(v,y+h,e), point(u,y+h,d));
    });
  }
  rect(metal, margin, w-margin, y+h*.72, y+h*.72+.13, depth-.015);
}

export function library(g, [main,...annexes], h) {
  building(g, main, 11.75, 'concrete', ({i,w,rect,bays,...rest}) => {
    const front = i===56;
    rect('lioz',0,w,0,.54);
    if (front) loggia(g,{w,rect,...rest},'lioz','dark',.54,5.25,3.8,9);
    else {
      bays('concrete','glass','dark',.54,4.64,5.4,.62,.27,2);
      rect('concrete',0,w,4.64,5.79);
    }
    rect('lioz',0,w,5.79,6.34);
    bays('concrete','glass','dark',6.34,9.96,4.9,.78,.31,2);
    rect('concrete',0,w,9.96,11.3);
    rect('lioz',0,w,11.3,11.75);
  });
  for (const annex of annexes) building(g,annex,8.5,'concrete',({w,rect,bays},y)=>{
    rect('concrete',0,w,y,y+2.2);
    bays('lioz','glass','dark',y+2.2,y+5.9,5,.62,.2,1);
    rect('concrete',0,w,y+5.9,y+8.5);
  });
  // The ten-storey book stack intersects the public building. Its upper
  // five ribbons remain visible above the reading-room roof.
  const stack = {points:[ringAt(-64,-4,59,15)]};
  roof(g,stack,'lioz',h);
  walls(g,stack,({w,rect,bays})=>{
    if (w<20) {
      rect('lioz',0,w,11.75,h);
      return;
    }
    const step = (h-12.65)/5;
    rect('dark',0,w,11.75,12.25);
    for (let j=0;j<5;j++) {
      const y = 12.25+j*step;
      rect('lioz',0,w,y,y+.69);
      bays('concrete','glass','dark',y+.69,y+1.68,3.45,.91,.35,1);
      rect('lioz',0,w,y+1.68,y+step);
    }
    rect('concrete',0,w,h-.4,h);
  });
}

export function terminal(g,[part],h) {
  building(g,part,11.8,'concrete',face=>{
    const {w,i,rect,bays,outer}=face;
    rect('concrete',0,w,0,.4);
    if (i===1) loggia(g,face,'white','concrete',.4,4.55,3.6,14);
    else {
      rect('white',0,w,.4,2.1);
      bays('white','glass','concrete',2.1,4.95,5.6,.52,.7,1);
    }
    if (g.detail && outer) recessedCourse(g,face,{wall:'concrete',lining:'concrete',sill:4.95,head:5.38,margin:.34,depth:.42});
    else rect('concrete',0,w,4.95,5.38);
    for (const y of [5.38,8.38]) {
      rect('white',0,w,y,y+.48);
      bays('white','glass','concrete',y+.48,y+2.52,4.35,.72,.68,1);
      rect('white',0,w,y+2.52,y+3);
    }
    if (g.detail && outer) recessedCourse(g,face,{wall:'concrete',lining:'concrete',sill:11.38,head:11.8,margin:.34,depth:.34});
    else rect('concrete',0,w,11.38,11.8);
  });
  // Raised passenger hall. Long clerestory, rounded rear return and a
  // continuous concrete roof band above the main river elevation.
  const arc=series(13,0,Math.PI/12).map(a=>[-20+11.6*Math.cos(a),-5-5.7*Math.sin(a)]);
  const hall={points:[[[-31.6,2.5],[-8.4,2.5],...arc]]};
  roof(g,hall,'concrete',h);
  walls(g,hall,({w,rect,bays})=>{
    rect('white',0,w,11.8,13.12);
    bays('white','glass','concrete',13.12,16.54,3.3,.84,.6,2);
    rect('white',0,w,16.54,17.6);
    rect('concrete',0,w,17.6,h);
  });
}

// Block capitals cast into the sheltered strip below the museum windows.
function museumName(g,point,base) {
  const letters={
    M:'0400122024', U:'00042420', S:'200002222404', E:'20000424 0222',
    D:'04001021231404', T:'0020 1014', N:'04002420', O:'0004242000',
    L:'000424', G:'200004242212', I:'1014', A:'04002024 0222',
  };
  for (const [j,letter] of [...'MUSEU DE ETNOLOGIA'].entries()) {
    if (letter===' ') continue;
    const at=(u,v)=>point(14+j*.96+u*.285,base+3.86-v*.18,-.018);
    for (const stroke of letters[letter].split(' ')) {
      for (let k=2;k<stroke.length;k+=2) {
        g.beam('silver',at(+stroke[k-2],+stroke[k-1]),at(+stroke[k],+stroke[k+1]),.086,.065);
      }
    }
  }
}

export function etnologia(g,[part],h) {
  building(g,part,h,'concrete',(face,y)=>{
    const {w,i,outer,rect,bays,point,recess}=face;
    const front=outer && i===21;
    rect('concrete',0,w,y,y+.19);
    if (front) {
      loggia(g,face,'concrete','silver',y+.19,2.74,2.8,7);
      if (g.detail>=2) museumName(g,(x,v,d)=>point(x,v,d+.44),y);
    } else bays('concrete','glass','silver',y+.19,y+2.93,7.5,.47,.68,1);
    if (front) {
      rect('concrete',0,12,y+2.93,y+4.13);
      recess('concrete','concrete',12,33,y+2.93,y+4.13,.5);
      rect('concrete',33,w,y+2.93,y+4.13);
    } else if (g.detail && w>=3) {
      rect('concrete',0,w,y+2.93,y+3.35);
      recessedCourse(g,face,{wall:'concrete',lining:'concrete',sill:y+3.35,head:y+3.7,margin:.35,depth:.25});
      rect('concrete',0,w,y+3.7,y+4.13);
    } else rect('concrete',0,w,y+2.93,y+4.13);
    for (const offset of [4.13,7.53,10.93]) {
      const b=y+offset;
      bays('concrete','glass','silver',b,b+2.44,5.75,front || !outer ? .91 : .61,front ? 1.05 : .72,2);
      if (g.detail) recessedCourse(g,face,{wall:'silver',lining:'silver',sill:b+2.44,head:b+2.56,margin:.35,depth:.26});
      else rect('silver',0,w,b+2.44,b+2.56);
      if (offset===10.93 && g.detail) {
        recessedCourse(g,face,{wall:'concrete',lining:'concrete',sill:b+2.56,head:b+2.9,margin:.35,depth:.25});
        rect('concrete',0,w,b+2.9,b+3.4);
      } else rect('concrete',0,w,b+2.56,b+3.4);
    }
    rect('concrete',0,w,y+14.33,y+h);
  });
}

export function neoRealismo(g,[part],h) {
  building(g,part,h,'concrete',(face,y)=>{
    const {w,i,rect,recess,bays,point}=face;
    if (i!==7) {
      rect('concrete',0,w,y,y+3.9);
      for (const offset of [3.9,6.3,8.7,11.1]) {
        const b=y+offset;
        bays('concrete','glass','iron',b,b+1.12,7.8,.36,.72);
        rect('concrete',0,w,b+1.12,b+2.4);
      }
      if (g.detail) {
        rect('iron',0,w,y+13.5,y+13.75);
        recessedCourse(g,face,{wall:'iron',lining:'iron',sill:y+13.75,head:y+h-.15,margin:.3,depth:.3});
      } else rect('iron',0,w,y+13.5,y+h);
      return;
    }
    rect('concrete',0,w,y,y+.2);
    rect('iron',0,1.3,y+.2,y+3.94);
    recess('glass','iron',1.3,w*.7,y+.2,y+3.94,1.85,6);
    rect('oxidized',w*.7,w*.93,y+.2,y+3.94);
    rect('iron',w*.93,w,y+.2,y+3.94);
    if (g.detail) recessedCourse(g,face,{wall:'iron',lining:'iron',sill:y+3.94,head:y+4.4,margin:.3,depth:.28});
    else rect('iron',0,w,y+3.94,y+4.4);
    const split=w*.804;
    rect('iron',0,1,y+4.4,y+h);
    rect('iron',split,w*.835,y+4.4,y+h);
    recess('glass','oxidized',w*.835,w-.7,y+4.4,y+h-.48,.9,1);
    rect('iron',w-.7,w,y+4.4,y+h);
    rect('iron',w*.835,w-.7,y+h-.48,y+h);
    // Set the screen back so the folds stay inside the surveyed line.
    const depth=g.detail ? .62 : 0;
    if (depth) {
      for (const x of [1,split]) {
        const side=[point(x,y+4.4),point(x,y+4.4,depth),point(x,y+13.6,depth),point(x,y+13.6)];
        quad(g,'iron',...(x===1 ? side : side.reverse()));
      }
      for (const b of [y+4.4,y+13.6]) {
        const ledge=[point(1,b),point(split,b),point(split,b,depth),point(1,b,depth)];
        quad(g,'iron',...(b===y+4.4 ? ledge : ledge.reverse()));
      }
    }
    for (let j=0;j<4;j++) {
      const b=y+4.4+2.3*j;
      rect('iron',1,split,b,b+.73,depth);
      rect('glass',1,split,b+.73,b+1.23,depth);
      rect('iron',1,split,b+1.23,b+2.3,depth);
    }
    rect('iron',1,split,y+13.6,y+h);
    if (g.detail) for (const x of series(23,1.2,(split-1.4)/22)) {
      // The slight fold returns directly to the plane between glazing slots.
      for (const side of SIDES) {
        const a=point(x,y+4.4,.04), b=point(x+side*.16,y+4.4,depth);
        const fold=[a,b,[b[0],y+13.6,b[2]],[a[0],y+13.6,a[2]]];
        quad(g,'iron',...(side>0 ? fold : fold.reverse()));
      }
    }
  });
  if (g.detail) {
    // Concrete roof vents with iron caps, set over the gallery roof.
    const ring=part.points[0];
    const cx=ring.reduce((sum,[x])=>sum+x,0)/ring.length;
    const cz=ring.reduce((sum,[,z])=>sum+z,0)/ring.length;
    const b=g.geographicElevation ? part.y : 0;
    for (const dx of [-5,-2.5,0,2.5,5]) {
      const mx=cx+dx, mz=cz, a=.55, bb=.68, y0=b+12.65, y1=b+13.7, y2=b+13.95;
      quad(g,'concrete',[mx+a,y0,mz-a],[mx-a,y0,mz-a],[mx-a,y1,mz-a],[mx+a,y1,mz-a]);
      quad(g,'concrete',[mx-a,y0,mz+a],[mx+a,y0,mz+a],[mx+a,y1,mz+a],[mx-a,y1,mz+a]);
      quad(g,'concrete',[mx+a,y0,mz+a],[mx+a,y0,mz-a],[mx+a,y1,mz-a],[mx+a,y1,mz+a]);
      quad(g,'concrete',[mx-a,y0,mz-a],[mx-a,y0,mz+a],[mx-a,y1,mz+a],[mx-a,y1,mz-a]);
      quad(g,'iron',[mx+a,y1,mz-a],[mx-a,y1,mz-a],[mx-bb,y2,mz-bb],[mx+bb,y2,mz-bb]);
      quad(g,'iron',[mx-a,y1,mz+a],[mx+a,y1,mz+a],[mx+bb,y2,mz+bb],[mx-bb,y2,mz+bb]);
      quad(g,'iron',[mx+a,y1,mz+a],[mx+a,y1,mz-a],[mx+bb,y2,mz-bb],[mx+bb,y2,mz+bb]);
      quad(g,'iron',[mx-a,y1,mz-a],[mx-a,y1,mz+a],[mx-bb,y2,mz+bb],[mx-bb,y2,mz-bb]);
      quad(g,'iron',[mx-bb,y2,mz-bb],[mx+bb,y2,mz-bb],[mx+bb,y2,mz+bb],[mx-bb,y2,mz+bb]);
    }
  }
}
