import { triangulatePolygon } from '../../buildings/polygon.js';
import { Masonry, distance, inset, mix, ordered } from './w240-masonry.js';
import { Face, arched, rectangle } from './w345-faces.js';
import { bays, frame, roof } from './w345-dedicated.js';

const block = (x,r,z,b) => [[x,b],[r,b],[r,z],[x,z]];
const base = p => p[2] - .8;

// Keep the local ground slope, cut the returns into the wall and leave
// courtyard rings open. All ranges share the site's material batches.
function range(m,rings,floor,y,wall,cap,decorate) {
  const paths=rings.map(r=>r.flatMap(([x,z])=>[x,z]));
  const {points,indices}=triangulatePolygon(paths[0],paths.slice(1));
  const top=points.map(([x,z])=>[x,y,z]);
  for (let i=0;i<indices.length;i+=3) m.triangle(cap,top[indices[i]],top[indices[i+2]],top[indices[i+1]]);
  rings.forEach((ring,k)=>ring.forEach((a,i)=>{
    const b=ring[(i+1)%ring.length], l=floor(a), r=floor(b);
    const f=new Face(m,a,b,Math.max(l,r),y);
    decorate?.(f,i,k);
    f.finish(wall,[[0,l],[f.w,r],[f.w,y],[0,y]]);
  }));
}

function recess(f,x,y,w,h,trim,tier,rise=0,depth=.46) {
  const path=rise?arched(x,y,w/2,h,rise,tier?3:6):rectangle(x-w/2,y,w,h);
  const layers=[[path,0]];
  if (!tier) layers.push([path.map(([u,v])=>[x+(u-x)*.78,y+.09+(v-y)*.91]),.09,trim]);
  layers.push([layers.at(-1)[0],depth,trim]);
  f.opening(layers,'dark');
}

// The parapet and its teeth have the same mitred back edge.
function battlements(m,trace,y,peak,stone,trim,tier) {
  const ring=ordered(trace), back=inset(ring,.64);
  ring.forEach((a,i)=>{
    const j=(i+1)%ring.length,b=ring[j],h=y+.48;
    m.course(stone,a,b,back[i],back[j],y,y,h,h);
    const count=Math.max(1,Math.round(distance(a,b)/(tier===2?3.9:2.48)));
    for(let n=0;n<count;n++){
      const l=(n+.22)/count,r=(n+.78)/count;
      const p=[mix(a,b,l),mix(a,b,r),mix(back[i],back[j],l),mix(back[i],back[j],r)];
      const shoulder=tier?peak:peak-.14;
      m.course(stone,...p,h,h,shoulder,shoulder,true);
      if (!tier) m.course(trim,...p,shoulder,shoulder,peak,peak,true);
    }
  });
}

export function silvesTower(m,trace,top,role,tier) {
  range(m,[trace],base,top,'redStone','sandstone',f=>{
    if (tier===2||f.w<3) return;
    bays(f,Math.max(1,Math.floor(f.w/3.6)),x=>{
      recess(f,x,top-3.85,.78,1.94,'sandstone',tier,.37);
      if (role==='keep'||role==='middle') recess(f,x,top-7.32,.42,1.35,'redStone',tier);
    });
  });
  battlements(m,trace,top,top+1.265,'redStone','sandstone',tier);
}

export function battery(m,tier) {
  const stone='sandstone';
  for(const x of [-16.49,10.43]){
    range(m,[block(x,x+5.9,-12.4,11.8)],()=>-.84,4.7,stone,'lioz',(f,i)=>{
      if(tier===2||i!==(x<0?1:3)) return;
      bays(f,5,u=>recess(f,u,.92,2.52,1.72,'lioz',tier,1.21,.88));
    });
  }
  range(m,[block(-16.5,16,-20.4,-12.4)],()=>-3.9,4.7,stone,stone,(f,i)=>{
    if(!i&&tier<2) bays(f,7,x=>recess(f,x,.82,2.1,1.83,'lioz',tier,.89,.73));
  });
  range(m,[block(-1.85,3.05,-18.3,-13.2)],()=>4.7,7.16,'lioz',stone,(f,i)=>{
    if(tier===2)return;
    if(!i) recess(f,f.w/2,4.73,1.53,1.51,stone,tier,.56);
    if(i%2) bays(f,2,x=>recess(f,x,5.57,.55,.77,stone,tier,.26));
  });
  m.hip('sandstone',.6,7.16,-15.75,4.9,5.1,.8,.82);
}

export function casemates(m,tier) {
  // Broken inward-facing cells. The centre is exposed to the sky.
  for(const [x,r,z,b,h] of [[-5.8,3.3,-2.14,-1.16,2.35],[-5.6,3.3,1.89,2.8,1.48],
    [3.3,4.2,-2.14,2.8,1.76],[9.3,11.48,-2.88,.5,2.82],[9.3,12.7,.5,1.34,1.37]]){
    range(m,[block(x,r,z,b)],()=>-.88,h,'sandstone','lioz',(f,i)=>{
      if(tier===2||i!==0||f.w<4)return;
      bays(f,3,u=>recess(f,u,.07,1.54,h-1,'lioz',tier,.73,.61));
    });
    if(!tier) for(let j=0;j<4;j++){
      const u=x+(r-x)*j/4;
      m.solid('sandstone',block(u,u+(r-x)*.24,z+.11,b-.13),()=>h,h+.12+.13*((j+2)%3));
    }
  }
}

export function cathedralRanges(m,trace,tier) {
  // Keep the west portal and clock stage. Step the aisle roofs down
  // below the clerestory and stop at the transept on either side.
  range(m,[trace],p=>p[2]-.65,8.18,'redStone','tile',(f,i)=>{
    if (tier===2 || ![9,11,13,23,25].includes(i)) return;
    bays(f,i===9?3:Math.ceil(f.w/6),(x,j)=>{
      if (i===9&&j===1) return; // Porta do Sol
      recess(f,x,3.54,1.34,2.52,'redStone',1,.84,.68);
    });
  });
  for (const [x,r,z,b,top,peak] of [[-7.5,5.5,-6.3,19.81,13.36,17.08],
    [-12.5,10.48,-13.8,-6.3,12.83,16.48]]) {
    range(m,[block(x,r,z,b)],()=>8.18,top,'redStone','redStone',(f,i)=>{
      if(tier===2||i%2===0)return;
      bays(f,f.w>12?4:1,u=>recess(f,u,10.21,1.22,1.36,'redStone',1,.63));
    });
    m.hip('tile',(x+r)/2,top,(z+b)/2,r-x,b-z,peak-top,.86);
  }
  m.hip('tile',-9.4,8.18,4,3.8,20.6,1.74,.81);
  m.hip('tile',10.8,8.18,5.5,10.6,11.4,1.88,.75);
  m.hip('tile',9.5,8.18,-3.13,8,6.26,1.74,.81);
}

function cloister(m,rings,y,wall,trim,tier) {
  range(m,rings,p=>p[2]-1,y,wall,'tile',(f,i,k)=>{
    if(tier===2||f.w<3.2)return;
    if(k){
      bays(f,Math.max(1,Math.floor(f.w/2.63)),u=>{
        recess(f,u,f.low+1.04,1.96,1.44,trim,tier,.91,.92);
        if(!tier)recess(f,u,y-2.2,.92,1.39,trim,1);
      });
    } else if (f.w>5) {
      bays(f,Math.floor(f.w/4.2),u=>recess(f,u,y-3.49,1.32,1.86,trim,tier,0));
    }
  });
}

function turret(m,ring,y,peak,stone,trim,tier) {
  range(m,[ring],()=>y,peak-1.325,stone,stone,f=>{
    if(tier===2||f.w<3)return;
    bays(f,Math.max(1,Math.floor(f.w/5)),u=>{
      const sill=Math.max(y+.13,peak-6.49);
      recess(f,u,sill,1.14,2.51,trim,tier,.79);
      if(!tier)f.bar(trim,u-.07,sill+.09,.14,2.48,.46,.13);
    });
  });
  battlements(m,ring,peak-1.325,peak,stone,trim,tier);
}

export function cadaval(m,parts,tier) {
  const ash='evoraAshlar';
  cloister(m,parts.convent.rings,8.95,'white',ash,tier);
  m.hip('tile',9.55,8.95,9.1,5.42,37,2,.92);
  m.hip('tile',23,8.95,11,21,10.8,2.17,.73);
  m.hip('tile',21,8.95,33,23,8.1,1.94,.76);
  m.hip('tile',24.8,8.95,-14.5,24.5,7.64,1.92,.88);
  const palace=parts.palace.rings[0];
  range(m,[palace],p=>p[2]-1.15,9.65,'white','tile',(f,i)=>{
    if(tier===2||f.w<4||i===14)return;
    bays(f,Math.max(1,Math.floor(f.w/4.35)),(u,j)=>{
      const entry=i===15&&j===4;
      recess(f,u,entry?-.51:.85,entry?3.26:1.04,entry?2.91:1.64,ash,entry?tier:1,entry?1.35:0);
      recess(f,u,5.23,1.64,2.54,ash,i===15 ? tier : 1,i===15 ? .32 : 0);
      if(!tier&&i===15)f.bar(ash,u-.068,5.33,.136,2.26,.46,.12);
    });
  });
  const {w,rect}=frame(palace[15],palace[16]);
  m.hip('tile',-38.2,9.65,-4.84,10.3,20.9,2.4,.78);
  const [a,b,c,d]=rect(.04,w-.04,.04,10.47);
  roof(m,[b,c,d,a],9.65,12.35);
  turret(m,block(-43,-33.5,8.9,19.5),9.65,17.375,ash,'lioz',tier);
  const tower=parts.tower.rings[0];
  range(m,[tower],p=>p[2]-1.15,13.95,ash,ash,f=>{
    if(tier<2)recess(f,f.w/2,8.57,.82,2.19,'lioz',tier,.57);
  });
  battlements(m,tower,13.95,15.275,ash,'lioz',tier);
}

export function flor(m,parts,tier) {
  const ash='evoraAshlar', granite='granite';
  range(m,parts.church.rings,p=>p[2]-1,12.35,ash,ash,(f,i)=>{
    if(i===4){
      const x=f.w/2;
      const arch=(w,y,h)=>[[x-w,y],[x+w,y],[x+w,2.86],[x+.7*w,3.92],[x,h],[x-.7*w,3.92],[x-w,2.86]];
      f.opening([[arch(1.93,.62,5.48),0],[arch(1.6,.64,5.09),.22,granite],
        [arch(1.26,.67,4.52),.76,ash]],'dark');
    }
    if(tier<2&&f.w>4)bays(f,Math.max(1,Math.floor(f.w/5)),u=>recess(f,u,6.54,.87,3.03,granite,tier,.66));
  });
  turret(m,block(-11.56,13.72,-5.42,12.95),12.35,24.665,ash,granite,tier);
  turret(m,block(-1.32,14.16,-15.96,-5.42),12.35,17.805,ash,granite,tier);
  m.hip('tile',1,23.34,3.6,23.5,16.5,1.21,.56);
  cloister(m,parts.monastery.rings,8.03,ash,granite,tier);
  m.hip('tile',-27.9,8.03,-17.4,9.7,23.5,2.33,.82);
  m.hip('tile',-7.5,8.03,-25.5,29.3,13,2.54,.73);
  for(const [x,r,z,b,h] of [[-37.84,-33,.18,9.3,16.225],[-32.71,-27,6.3,14.1,18.745],
    [-27,-24.44,9.6,14.49,14.095]])turret(m,block(x,r,z,b),8.03,h,ash,granite,tier);
}

export function troia(g,parts,tier) {
  const m=new Masonry(g);
  for(const [key,height] of [['main',1.68],['house',1.434],['wall',1.32],['vats',.89],['columbarium',3.24]]) {
    const ring=ordered(parts[key].rings[0]),back=inset(ring,.52);
    ring.forEach((a,i)=>{
      const j=(i+1)%ring.length,b=ring[j];
      if(key==='columbarium'&&i===0) return;
      const n=Math.max(1,Math.ceil(distance(a,b)/[5,12,80][tier]));
      for(let k=0;k<n;k++){
        const l=k/n,r=(k+1)/n;
        const p=mix(a,b,l),q=mix(a,b,r);
        const top=(v,t)=>v[2]+height*(key==='house'?1:.73+.27*Math.cos(i*13+t*19));
        m.course(key==='vats'?'brick':'sandstone',p,q,mix(back[i],back[j],l),mix(back[i],back[j],r),
          Math.max(-.47,p[2]-.38),Math.max(-.47,q[2]-.38),top(p,l),top(q,r),true);
      }
    });
  }
  // Opposed salting tanks, laid out on the long survey axis.
  for(const [key,width,start,end,rows] of [['main',12.6,4,58,8],['vats',3.8,.65,14.2,4]]){
    const {rect}=frame(...parts[key].rings[0]);
    const cols=key==='main'?2:1, span=(width-1.6)/cols;
    for(let i=0;i<rows;i++){
      const a=start+i*(end-start)/rows,b=start+(i+1)*(end-start)/rows;
      for(let j=0;j<cols;j++){
        const z=.8+span*j,r=z+span-.18;
        m.solid('brick',rect(a,b-.16,z,r),()=>-.42,.56);
        if(tier===2)continue;
        const tank=ordered(rect(a,b-.16,z,r)),inner=inset(tank,.35);
        tank.forEach((p,k)=>{
          const l=(k+1)%4;
          m.course('sandstone',p,tank[l],inner[k],inner[l],.56,.56,1,1);
        });
      }
    }
  }
  const nicheWall=parts.columbarium.rings[0];
  const {rect,w}=frame(nicheWall[3],nicheWall[4]);
  range(m,[rect(.09,w-.09,0,.81)],()=>-.29,3.29,'brick','sandstone',(f,i)=>{
    if(i||tier===2)return;
    for(const y of tier?[1.24]:[.58,1.82])bays(f,3,u=>recess(f,u,y,1.18,.59,'sandstone',tier,.39));
  });
  m.finish();
}

export function fountain(g,point,width,y,h,tier) {
  const m=new Masonry(g),w=width/2;
  const ring=(x,z,r,b)=>[[x,b],[r,b],[r,z],[x,z]].map(([u,v])=>point(u,v));
  range(m,[ring(-w,-.97,w,-.05)],()=>y-.34,y+h,'white','sandstone',(f,i)=>{
    if(i||tier===2)return;
    for(const x of [.27,.5,.73])recess(f,x*width,y+.26,width*.184,h-.94,'sandstone',tier,.49,.35);
  });
  for (const sign of [-1,1]){
    const x=sign*width*.397;
    m.solid('sandstone',ring(x-.032*width,-.04,x+.032*width,1.52),()=>y+.13,y+.44);
  }
  m.solid('sandstone',ring(-.365*width,1.37,.365*width,1.52),()=>y+.13,y+.44);
  m.solid('sandstone',ring(-w-.17,-1.02,w+.17,.02),()=>y+h,y+h+.13);
  m.solid('white',ring(-w,-.96,w,-.06),()=>y+h+.13,y+h+.24);
  m.finish();
}
