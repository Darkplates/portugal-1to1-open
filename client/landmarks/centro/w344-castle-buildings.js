import { wall } from './fortifications.js';
import { at } from './geometry.js';
import { openGate } from './wave4-geometry.js';
import { portalRing } from './w344-round19.js';
import { shell, withRanges } from './w344-faces.js';
import { archCurve } from '../geometry.js';
import { archivolts, band, bays, wheel } from './w344-round3.js';
import { cornice } from './w344-round4.js';
import { pediment } from './w344-round6.js';
import { crown } from './w344-round9.js';

const sides=[-1,1];
const stone={palette:['stone','trim','stone','detail']};

function prison(g,p){
  const main=p.h===12;
  const eave=main?10.17:5.74;
  shell(g,p,eave,p.h-eave,main?[0,1]:[0.31,1],{},f=>{
    band(f,0.27,0.55);
    band(f,eave-0.58,0.32);
    if(main) for(const y of [3.51,6.52]) band(f,y,0.22);
    const entrance=main?f.edge===5:f.edge===0;
    const count=Math.max(1,Math.floor(f.half*2/3.15));
    for(let i=0;i<count;i++){
      const x=((i+0.5)/count-0.5)*2*f.half;
      for(let j=0;j<(main?3:2);j++){
        const y=(main?1.44:1.04)+j*(main?3.04:2.31);
        if(entrance&&i===Math.floor(count/2)&&!j){
          f.opening(x,0.25,1.66,2.38,0,true);
          continue;
        }
        f.box('detail',x,y,1.49,1.29,0.29);
        f.box('trim',x,y-0.16,1.83,0.18,0.075,1);
        f.box('trim',x,y+1.29,1.72,0.15,0.15,1);
        for(const s of [-1,0,1]) f.box('trim',x+s*0.36,y,0.068,1.29,0.19,0);
      }
    }
  });
}

function lodging(g,p){
  shell(g,p,5.72,1.28,[1,-0.039],{},f=>{
    bays(f,3.32,x=>{
      const light = (y, width, height, rise = 0, door = false) => {
        const border = door ? 0.22 : 0.145;
        if (rise) {
          const arch = delta => archCurve(width + 2 * delta, rise + delta, false, 8 + f.detail * 4)
            .map(([u, v]) => [x + u, y + height + v]);
          const inner = arch(0);
          for (let i = 1; i < inner.length; i++) {
            const a = f.point(inner[i - 1][0], y + height, 0.305);
            const b = f.point(inner[i][0], y + height, 0.305);
            const q = f.point(inner[i][0], inner[i][1], 0.305);
            const p = f.point(inner[i - 1][0], inner[i - 1][1], 0.305);
            g.triangle(f.dark, a, b, q);
            g.triangle(f.dark, a, q, p);
          }
          g.quad(f.dark, f.point(x - width / 2, y, 0.305), f.point(x + width / 2, y, 0.305),
            f.point(x + width / 2, y + height, 0.305), f.point(x - width / 2, y + height, 0.305));
          f.ribbon(f.stone, inner, arch(border), 0.15, false, 1);
          if (door && f.detail) {
            f.ribbon(f.stone, arch(border), arch(border + 0.11), 0.086, false, 0);
            for (const sign of sides) f.box(f.stone, x + sign * (width / 2 + border + 0.055), y, 0.11, height, 0.086, 0);
            f.box(f.stone, x, y + height + rise - 0.06, 0.24, border + 0.24, 0.05, 0);
          }
        } else {
          g.quad(f.dark, f.point(x - width / 2, y, 0.305), f.point(x + width / 2, y, 0.305),
            f.point(x + width / 2, y + height, 0.305), f.point(x - width / 2, y + height, 0.305));
          f.box(f.stone, x, y + height, width + 2 * border, 0.19, 0.14, 1);
        }
        for (const sign of sides) f.box(f.stone, x + sign * (width + border) / 2, y, border, height, 0.15, 1);
        f.box(f.stone, x, y - 0.12, width + 2 * border + 0.14, 0.12, 0.075, 1);
        if (f.detail) {
          f.box(door ? f.dark : f.stone, x, y, 0.065, height, 0.235, 0);
          for (const t of (door ? [0.2, 0.8] : [0.57]))
            f.box(door ? f.dark : f.stone, x, y + t * height, width, 0.065, 0.22, 0);
        }
        if (f.detail >= 2) {
          for (const sign of sides) {
            if (door) f.box(f.stone, x + sign * (width / 2 + border / 2), y + height - 0.18, border + 0.28, 0.18, 0.044, 0);
            else f.box(f.dark, x + sign * width / 4, y, 0.036, height, 0.265, 0);
          }
          if (!rise) f.box(f.stone, x, y + height + 0.19, width + 2 * border + 0.17, 0.095, 0.067, 0);
        }
      };
      if(Math.abs(x)<0.1) light(0.24,1.51,1.77,0.57,true);
      else light(0.88,1.11,1.26);
      light(3.38,1.09,1.31);
    });
  });
}

function chapel(g,p){
  const large=p.h>9, monsanto=p.role==='chapel'&&!large;
  const montemor=p.role==='chapel'&&large;
  const marialva=p.role==='marialva-church'||p.role==='roman-chapel';
  const eave=p.h-(large?2.45:1.53);
  const a=p.yaw*Math.PI/180;
  const ridge=monsanto?[Math.cos(a),Math.sin(a)]:[-Math.sin(a),Math.cos(a)];
  const edge=montemor?4:monsanto?2:0;
  shell(g,p,eave,p.h-eave,ridge,{[edge]:{draw(f){
    const w=large?2.39:1.71;
    for(const s of sides) f.pilaster(s*(f.half-0.44),0.27,eave-0.86,0.46);
    if(monsanto){
      f.opening(0,0.23,w,2.28,0.37,true);
      f.opening(1.81,1.29,0.7,0.71);
      f.box('trim',0,2.67,0.32,0.68,0.053);
      // Ember s0 r52 (Monsanto chapel only): threshold steps at the
      // granite portal, a sill under the flanking light, a ledge
      // under the wheel window, a string course over the portal and
      // a permanent plinth course; corbels carry the front cornice.
      f.box(f.stone,0,0.02,w+0.9,0.2,0.07,1);
      f.box(f.stone,0,0.19,w+0.45,0.16,0.05,1);
      f.box(f.stone,1.81,1.02,1.15,0.18,0.07,1);
      f.box(f.stone,0,3.45,1.5,0.18,0.07,1);
      f.box(f.stone,0,3.08,2*f.half,0.2,0.08,1);
      band(f,0.3,0.36);
      if(f.detail>=2) bays(f,3,x=>f.box(f.stone,x,eave-1.05,0.4,0.3,0.08,0));
    }else if(p.role==='marialva-church'){
      f.opening(0,0.29,w,2.84,1.36,true,true);
      for(const s of sides) f.pilaster(s*1.83,0.32,4.63,0.38);
      pediment(f,5.04,4.85,0.61);
    }else archivolts(f,0.26,w,large?2.79:2.06,w/2,large?3:2);
    wheel(f,large?7.34:4.29,large?0.98:0.51,8);
    cornice(f,eave-0.55);
  }}},f=>{
    if(f.half<1.98)return;
    band(f,eave-0.62,0.28);
    bays(f,5.24,(x,w)=>{
      f.opening(x,eave-3.54,0.84,1.91,0.54);
      if(large&&w>4.8) f.pilaster(x+0.36*w,0.27,eave-0.89,0.53);
    });
    if(monsanto){
      // Ember s0 r52: sills under the nave lights and division strips
      // on the Monsanto chapel sides; the plinth course is permanent
      // like the front one. (No side corbels: the recorded Round 27
      // near-tier budget for this castle leaves no room for them.)
      bays(f,5.24,(x,w)=>{
        f.box(f.stone,x,eave-3.8,1.3,0.18,0.07,1);
        f.box(f.stone,x-w/2+0.26,0.6,0.38,eave-1.6,0.08,1);
      });
      band(f,0.3,0.36);
    }
  });
}

function trancosoGate(g,p){
  const f=at(g,p), mid=at(g.ranges[1],p), fine=at(g.ranges[0],p);
  const {w,d,h}=p, span=w*.45, spring=h*.38, rise=h*.23;
  // The cut passage, jambs and mouldings share the same arch profile.
  openGate(f,w,d-.49,h-.84,span,spring,rise,true);
  portalRing(g,f,span,spring,rise,d/2-.30,.32);
  f.box('trim',0,h-.84,0,w,.29,d);
  const n=Math.floor(w/1.53);
  for(const s of sides){
    for(let i=0;i<n;i++) f.box('stone',w*((i+.5)/n-.5),h-.55,s*(d/2-.28),.82,.55,.49);
    for(const k of sides){
      const x=k*(span/2+.24);
      mid.box('trim',x,0,s*(d/2-.185),.48,spring,.34);
      mid.box('trim',x,spring-.33,s*(d/2-.18),.79,.32,.35);
    }
    if(w>7){
      f.box('trim',0,5.63,s*(d/2-.24),1.69,1.76,.39);
      f.profile('detail',[[-.5,6.32],[0,5.91],[.5,6.32],[.5,7.11],[-.5,7.11]],s*(d/2-.14),.18);
      for(const x of [-.26,0,.26]) fine.box('trim',x,6.46,s*(d/2-.075),.12,.42,.12);
    }
  }
}

function trancoso(g,p){
  const main=p.role==='trancoso-keep';
  if(!main){
    shell(g,p,p.h-0.88,0,[1,0],{},f=>{
      band(f,0.3,0.72);
      band(f,p.h-1.6,0.38);
      for(const x of [-.92,.92]){
        f.opening(x,4.31,.25,1.66);
        f.box('trim',x,5.27,.93,.21,.17,1);
      }
      if(p.role==='gate-tower'){
        band(f,2.14,.29);
        for(const s of sides) f.pilaster(s*(f.half-.36),.46,p.h-2.22,.43);
      }
    },stone);
    crown(g,p,p.h-0.88,0.88,true);
    return;
  }
  // Successively recessed courses give the early keep its battered
  // profile. Each level shares the terrace beneath it.
  for(let i=0;i<3;i++){
    const scale=1-i*0.09;
    const ring=p.rings[0].map(([x,z])=>[p.x+scale*(x-p.x),p.z+scale*(z-p.z)]);
    const part={...p,rings:[ring]};
    shell(g,part,4.06,0,[1,0],{},f=>{
      band(f,3.43,0.34);
      if(i===1&&f.edge===0) f.opening(0,0.28,1.49,1.88,0.94,true);
      else if(i) f.opening(0,1.21,0.43,1.42,0.24);
    },{...stone,lift:i*4});
    if(i===2)crown(g,part,12.06,0.94,true);
  }
}

// Preserve dispatch and grades for roles outside each site's composition.
const sites={
  'fortaleza-de-peniche':{'peniche-block':prison},
  'forte-sao-joao-baptista-berlenga':{'fort-lodging':lodging},
  'castelo-de-marialva':{'marialva-church':chapel,'roman-chapel':chapel},
  'muralhas-e-portas-de-trancoso':{
    'medieval-wall':(g,p)=>wall(g,p.path,p.h,{width:1.95,fitCorners:true}),
    'trancoso-keep':trancoso,'gate-tower':trancoso,keep:trancoso,'trancoso-gate':trancosoGate},
  'castelo-de-montemor-o-velho':{chapel},
  'castelo-de-monsanto':{chapel},
};

// Ember R9 (Marialva towers only): dressed corner pilasters, a
// sill under the front slit, a side slit with sill, a plinth course,
// a top band and corbel blocks below the battlements dress the
// granite keeps without touching the shared generic keep builder.
function marialvaTower(g,p,body){
  const f=at(g,p);
  for(const sx of sides) for(const sz of sides)
    f.box('trim',sx*(p.w/2-0.22),0.35,sz*(p.d/2-0.02),0.44,body-0.7,0.4);
  f.box('trim',0,body*0.57-0.85,p.d/2+0.06,0.95,0.2,0.18);
  f.box('detail',p.w/2+0.035,body*0.52,0,0.065,1.15,0.26);
  f.box('trim',p.w/2+0.06,body*0.52-0.28,0,0.18,0.2,0.85);
  f.box('trim',0,0.35,0,p.w+0.24,0.45,p.d+0.24);
  f.box('trim',0,body-0.28,0,p.w+0.28,0.32,p.d+0.28);
  const count=Math.max(2,Math.floor(p.w/1.7));
  for(let i=0;i<count;i++){
    const x=p.w*((i+0.5)/count-0.5);
    f.box('trim',x,body-0.72,p.d/2+0.07,0.45,0.38,0.2);
    f.box('trim',x,body-0.72,-p.d/2-0.07,0.45,0.38,0.2);
  }
}

function marialvaRuin(g,p){
  const f=at(g,p);
  for(const x of [-p.w*0.23,p.w*0.23]){
    f.box('trim',x,p.h*0.44-0.28,p.d/2+0.06,0.95,0.2,0.18);
    f.box('trim',x+0.55,0.35,0.1,0.36,p.h*0.44,0.22);
  }
}

export function castleBuildings(legacy,wave4){
  return Object.fromEntries(Object.entries(sites).map(([id,roles])=>[id,withRanges((g,parts)=>{
    const fallback=id==='castelo-de-montemor-o-velho'||id==='castelo-de-monsanto'?legacy:wave4;
    for(const p of parts){
      if(p.role==='reference') continue;
      (roles[p.role]??fallback[p.role])(g,p);
    }
  })]));
}
