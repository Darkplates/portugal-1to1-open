import { bounds, quad, series, triangle } from './geometry.js';
import { ringAt, roofed, soffit } from './wave4-geometry.js';
import { roof, walls } from './w342-envelopes.js';
import { recessedCourse } from './w342-relief.js';

export function arena(g,[base,hull,annex],h) {
  roof(g,base,'concrete',8.8);
  walls(g,base,({w,rect,bays,recess})=>{
    rect('concrete',0,w,0,.49);
    if (w>4) bays('iron','slateBlue','silver',.49,5.75,3.8,.89,.45,2);
    else if (w>1.3) {
      rect('iron',0,.2,.49,5.75);
      recess('slateBlue','silver',.2,w-.2,.49,5.75,.12,1);
      rect('iron',w-.2,w,.49,5.75);
    } else rect('iron',0,w,.49,5.75);
    rect('silver',0,w,5.75,6.12);
    rect('slateBlue',0,w,6.12,8.05);
    rect('iron',0,w,8.05,8.42);
    rect('silver',0,w,8.42,8.8);
  });
  // Every seam is part of the skin itself. The standing folds turn down
  // towards the glazing and converge beneath the smooth crown.
  const contour=hull.points[0], b=bounds(contour);
  const steps=g.detail ? 17 : 8;
  const section=(a,t)=>contour.map(([x,z])=>[
    b.x+(x-b.x)*Math.cos(a)*t,8.8+(h-8.8)*Math.sin(a),b.z+(z-b.z)*Math.cos(a)*t,
  ]);
  let last=section(0,1);
  function course(a,t,material) {
    const next=section(a,t);
    for (let i=0;i<last.length;i++) {
      const j=(i+1)%last.length;
      quad(g,material,last[i],last[j],next[j],next[i]);
    }
    last=next;
  }
  for (let i=1;i<steps;i++) {
    const a=i/steps*Math.PI/2;
    course(a,1,i===1 ? 'iron' : 'silver');
    if (g.detail && i<steps-2) {
      course(a+.004,.997,'iron');
      course(a+.009,1,'silver');
    }
  }
  last.forEach((v,i)=>triangle(g,'silver',v,last[(i+1)%last.length],[b.x,h,b.z]));
  walls(g,annex,({rect,w,bays})=>{
    rect('silver',0,w,8.8,9.3);
    bays('iron','slateBlue','silver',9.3,12.6,4.2,.82,.29,2);
    rect('silver',0,w,12.6,14);
  });
  roofed(g,annex,'silver','iron',14,.05,5.75,1);
}

function stationName(g,point) {
  const strokes={S:'200002222404',U:'00042420',L:'000424',E:'20000424 0222',T:'0020 1014'};
  for (const [j,key] of [...'SUL E SUESTE'].entries()) {
    if (key===' ') continue;
    const at=(a,b)=>point(5.5+j+Number(a)*.31,11.31-Number(b)*.21,.3);
    for (const line of strokes[key].split(' ')) for (let i=2;i<line.length;i+=2) {
      g.beam('lioz',at(line[i-2],line[i-1]),at(line[i],line[i+1]),.11,.095);
    }
  }
}

export function fluvial(g,[station,awning],h) {
  roof(g,station,'concrete',7.5);
  walls(g,station,({w,i,rect,bays,point})=>{
    rect('lioz',0,w,0,.37);
    bays('lioz','glass','concrete',.37,4.76,i===1 ? 5.2 : 4.6,.74,.85,3);
    rect('lioz',0,w,4.76,5.14);
    bays('white','glass','lioz',5.14,6.54,i===1 ? 5.2 : 4.6,.74,.55,2);
    rect('white',0,w,6.54,6.87);
    if (g.detail) recessedCourse(g,{w,point,rect},{wall:'lioz',lining:'lioz',sill:6.87,head:7.23,margin:.35,depth:.25});
    else rect('lioz',0,w,6.87,7.23);
    rect('white',0,w,7.23,7.5);
  });
  const upper={points:[ringAt(-.4,12.7,23,9.6)]};
  roof(g,upper,'lioz',h);
  walls(g,upper,({w,rect,point,recess,bays})=>{
    rect('white',0,w,7.5,7.97);
    bays('white','glass','lioz',7.97,10.06,2.9,.62,.55,1);
    if (point(0,0)[2]>17 && w>20) {
      rect('white',0,4,10.06,11.58);
      recess('concrete','lioz',4,w-4,10.06,11.58,.35);
      if (g.detail>=2) stationName(g,point);
      rect('white',w-4,w,10.06,11.58);
    } else rect('white',0,w,10.06,11.58);
    rect('lioz',0,w,11.58,h);
  });
  roof(g,awning,'white',4.7);
  soffit(g,awning,'concrete',4.3);
  walls(g,awning,({rect,w})=>{
    rect('lioz',0,w,4.3,4.51);
    rect('white',0,w,4.51,4.7);
  });
  for (const x of series(9,-24.5,6)) {
    g.cylinder('lioz',x,0,-15.53,.32,.49,8);
    g.cylinder('white',x,.49,-15.53,.22,3.55,8);
    g.box('concrete',x,4.04,-15.53,.72,.26,2.84);
  }
}
