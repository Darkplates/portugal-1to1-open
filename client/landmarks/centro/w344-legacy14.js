import { portalRing } from './w344-round19.js';
import { at } from './geometry.js';
import { wall } from './fortifications.js';
import { openGate } from './wave4-geometry.js';
import { shell, withRanges } from './w344-faces.js';
import { band, bays, balcony } from './w344-round3.js';
import { crown } from './w344-round9.js';

const sides=[-1,1];
const masonry={palette:['stone','trim','stone','detail'],pointed:true};
function block(p,x,z,w,d){
  return {...p,rings:[[[-1,1],[1,1],[1,-1],[-1,-1]].map(([i,j])=>[x+i*w/2,z+j*d/2])]};
}

function slits(f){
  band(f,f.eave-0.72,0.28);
  bays(f,4.7,x=>f.opening(x,f.eave*0.52,0.36,1.35,0.22));
}

function sortelhaGate(g,p){
  const f=at(g,p), mid=at(g.ranges[1],p), near=at(g.ranges[0],p);
  openGate(f,7.06,2.83,6.47,3.2,2.75,1.6);
  portalRing(g,f,3.2,2.75,1.6,1.415,.43);
  // A corbelled stone balcony over the passage, with a recessed gap
  // behind its breastwork. All work stays inside the old 4.5 m depth.
  f.box('trim',0,6.47,0,7.06,.53,3.16);
  f.box('stone',0,5.41,1.78,3.36,.98,.89);
  mid.box('trim',0,6.35,1.78,3.52,.23,.94);
  for(const x of [-1.34,-.45,.45,1.34]){
    f.box('trim',x,5.07,1.68,.42,.39,.91);
    mid.box('stone',x,4.85,1.55,.37,.27,.68);
    near.box('detail',x,5.62,2.19,.13,.43,.105);
  }
  for(const s of sides){
    f.box('trim',s*1.83,0,1.42,.42,2.75,.39);
    mid.box('trim',s*1.88,2.49,1.48,.68,.26,.45);
  }
  // Ember s0 r54: dressed threshold slabs at both mouths of the
  // town-gate passage, inside the surveyed 4.5 m gate envelope.
  for(const s of sides) f.box('stone',0,0.02,s*1.85,2.6,0.12,0.5);
}

function sortelha(g,p){
  // Ember s0 r54: dressed sills under every keep slit and granite
  // division strips between the bays, applied only on Sortelha's
  // own faces so the shared slit helper keeps its other towers.
  function dressedSlits(f){
    slits(f);
    bays(f,4.7,(x,step)=>{
      f.box(f.stone,x,10.48*0.52-0.27,0.85,0.2,0.07,1);
      f.box(f.stone,x,10.48*0.52+1.42,0.8,0.16,0.07,1);
      if(step>3.5) f.box(f.stone,x-step/2+0.26,0.95,0.36,4.1,0.09,1);
    });
    if(f.detail>=2) bays(f,1.7,x=>f.box(f.stone,x,9.35,0.38,0.3,0.08,0));
  }
  shell(g,p,10.48,0,[1,0],{0:{span:2,draw(f){
    dressedSlits(f);
    band(f,.37,.83);
    for(const s of sides) f.pilaster(s*(f.half-0.3),0.83,8.85,0.4);
  }},2:{span:2,draw(f){
    f.opening(0,4.2,1.34,1.8,0.74,true);
    balcony(f,0,3.98,2.52);
    for(const s of sides) f.box('trim',s*0.91,3.12,0.39,0.91,0.063);
    band(f,9.78,0.32);
    f.opening(0,7.55,0.42,1.1,0.27);
    // Ember s0 r54: a dressed ledge below the elevated door
    // balcony, pilasters flanking the pointed door, a sill under
    // the upper slit and a plinth course with corner pilasters
    // closing the door face of the granite keep.
    f.box(f.stone,0,3.62,3.0,0.22,0.08,1);
    f.box(f.stone,0,4.2,1.9,0.18,0.07,1);
    f.box(f.stone,0,7.28,0.9,0.2,0.08,1);
    for(const s of sides) f.pilaster(s*1.08,4.2,2.55,0.34);
    band(f,.37,.83);
    for(const s of sides) f.pilaster(s*(f.half-0.3),0.83,8.85,0.4);
    if(f.detail>=2) bays(f,1.7,x=>f.box(f.stone,x,9.35,0.38,0.3,0.08,0));
  }}},f=>{
    dressedSlits(f);
    band(f,.37,.83);
    f.box('detail',0,6.18,1.13,.21,.25);
    for(const s of sides) f.box('trim',s*(f.half-.31),.83,.41,8.85,.19,1);
  },{...masonry,court:true});
  crown(g,p,10.48,1.02,false,null,1.56);
}

export function belmonteInterior(g,p){
  const keep=block(p,-12.6,-21,8.3,8.4);
  shell(g,keep,13.2,0,[1,0],{0:{draw(f){
    f.opening(0,3.1,1.83,2.2,1.06,true);
    for(const s of sides) f.opening(1.95*s,8.12,0.46,1.64,0.24);
    band(f,12.46,0.4);
  }}},slits,masonry);
  crown(g,keep,13.2,1.18);
  const house=block(p,8.7,13.8,13,7.2);
  shell(g,house,9.5,0,[1,0],{0:{draw(f){
    for(const s of sides){
      f.opening(s*0.76,4.7,1.21,1.92,0.83,false,true);
      f.pilaster(s*1.83,4.5,3.19,0.39);
      f.opening(s*4.3,5.1,0.51,1.38,0.34);
    }
    f.box('trim',0,4.39,4.66,0.31,0.048);
    f.box('trim',0,7.71,4.23,0.25,0.071);
    f.box('detail',0,7.99,1.17,0.98,0.22);
    f.box('trim',0,8.09,0.89,0.82,0.13,1);
    f.box('detail',0,8.2,0.18,0.61,0.068,0);
  }}},slits,masonry);
}

function palace(g,p){
  shell(g,p,12,0,[1,0],{},slits,masonry);
  // A walkable loggia between the corner towers. Keep the rear wall
  // well back from the eight pointed through arches.
  const hall=block(p,-0.2,-2.2,30.6,14.4);
  shell(g,hall,7,3,[1,0],{},f=>{
    bays(f,5.1,x=>f.opening(x,1.05,1.52,2.53,1.14));
    band(f,6.32,0.31);
  },{pointed:true,lift:12});
  for(let i=0;i<8;i++){
    const a=at(g,{x:(i-3.5)*2.6,y:p.y+12,z:8.37,yaw:0});
    openGate(a,2.6,2.32,6.8,2.02,4,1.67,true);
    a.box('trim',0,0,1.02,2.6,0.84,0.45);
    for(const s of sides) a.box('trim',s*1.12,3.73,0,0.36,0.27,2.46);
  }
  g.box('roof',0,p.y+18.8,7.07,21.1,0.47,5.5);
  for(const s of sides){
    const tower=block(p,s*12.98,6.08,5.35,5.32);
    shell(g,tower,10.04,0,[1,0],{},slits,{...masonry,lift:12});
    crown(g,tower,22.04,0.96);
  }
}

function roman(g,p){
  const f=at(g,p);
  // Two chambers separated by an internal arch and paired piers.
  for(const s of sides){
    const face=at(g,{...p,z:s*1.22});
    openGate(face,9.5,.68,5.62,3.8,2.44,1.93);
    f.box('stone',s*3.59,0,0,2.32,5.62,1.78);
  }
  openGate(f,5.05,.46,5.62,3.74,2.39,1.91);
  f.box('stone',0,4.55,0,5,1.07,1.78);
  portalRing(g,f,3.8,2.44,1.93,1.56,.52);
  f.box('trim',0,5.62,0,9.5,0.43,3.68);
  for(const s of sides){
    const x=s*4.65;
    f.cylinder('stone',x,-0.48,-0.51,2.21,6.86,16,0.95);
    f.cylinder('trim',x,6.38,-0.51,2.17,0.36,16,0.94);
    f.cylinder('stone',x,6.74,-0.51,2,0.47,16,0.95);
    // Stagger the visible drum joints in alternate courses.
    const near=at(g.ranges[0],p);
    for(let i=0;i<8;i++){
      const radius=2.21-.11*(i+.5)/8;
      for(let j=0;j<5;j++){
        const a=s*(j*2+(i%2))*Math.PI/8;
        near.box('trim',x+Math.sin(a)*(radius-.061),.11+i*.73,
          -.51+Math.cos(a)*(radius-.061),.078,.68,.106,a);
      }
    }
    for(const t of sides){
      f.box('trim',s*2.39,0,t*1.63,0.91,2.44,0.32);
      f.box('trim',s*2.47,2.25,t*1.69,1.14,0.32,0.29);
      f.box('trim',0,4.35,t*1.66,0.65,0.78,0.33);
      for(const y of [0.46,1.14,1.82])
        at(g.ranges[0],p).box('stone',s*2.39,y,t*1.78,0.91,0.06,0.1);
    }
    for(const y of [1.32,5.59])
      at(g.ranges[1],p).cylinder('trim',x,y,-0.51,2.21-y*0.015,0.21,16,0.99);
  }
}

// The four portals have very different shoulders. Clip each side of
// the actual plan against the through passage in the gate's own axes.
const portals={
  414028326:[3,17,-0.5],414028325:[0,28,0],
  414028323:[0,22,0],491943195:[-8,18,-1],
};
function almeida(g,p){
  const [offset,d,z]=portals[p.id];
  const origin=at(g,p).pos([offset,0,z]);
  const centre={...p,x:origin[0],z:origin[2]};
  const f=at(g,centre), a=p.yaw*Math.PI/180;
  const h=p.h-0.64, w=8.6;
  for(const sign of sides){
    const ring=p.rings[0], clipped=[];
    const gap=([x,z])=>sign*((x-centre.x)*Math.cos(a)+(z-centre.z)*Math.sin(a))-w/2;
    for(let i=0;i<ring.length;i++){
      const u=ring.at(i-1),v=ring[i],m=gap(u),n=gap(v);
      if((m>0)!==(n>0)) clipped.push(u.map((x,j)=>x+(v[j]-x)*m/(m-n)));
      if(n>0) clipped.push(v);
    }
    shell(g,{...p,rings:[clipped]},h-.16,0,[1,0],{},face=>{
      band(face,.24,.68);
      band(face,h-.92,.34);
      bays(face,4.75,x=>{
        face.box('detail',x,h*.44,.41,1.13,.28);
        face.box('trim',x,h*.44-.24,.94,.23,.084,1);
      });
    },{...masonry,minFace:5.4});
  }
  openGate(f,w,d,h,4.12,h*0.435,h*0.29);
  portalRing(g,f,4.12,h*.435,h*.29,d/2,.45);
  f.box('trim',0,h,0,w,0.24,d+0.55);
  f.box('stone',0,h+0.24,0,6.18,0.4,d);
  for(const t of sides){
    for(const s of sides){
      const x=s*3.23;
      f.box('trim',x,0,t*(d/2+0.12),0.84,h,0.38);
      for(const y of [0,h-0.57])
        at(g.ranges[1],centre).box('trim',x,y,t*(d/2+0.23),1.25,0.52,0.46);
      for(let i=1;i<6;i++)
        at(g.ranges[0],centre).box('stone',x,i*h/6,t*(d/2+0.31),0.85,0.08,0.08);
    }
    // Raised central shield and raking cornice below the coping.
    const front=t*(d/2+.18);
    f.profile('trim',[[-1.95,h-.29],[0,h+.5],[1.95,h-.29]],t*(d/2+.04),.21);
    f.box('trim',0,h*.73,t*(d/2+.1),.98,h*.21,.33);
    f.profile('detail',[[-.35,h-.6],[0,h-.84],[.35,h-.6],
      [.35,h-.06],[-.35,h-.06]],front,.26);
    f.box('trim',0,h-0.25,t*(d/2+0.14),w,0.25,0.45);
  }
}

export function terminus(g,p){
  const lower=p.role==='lower-station', e=p.h-1.42;
  function side(f){
    band(f,0.24,0.74);
    band(f,e-0.59,0.26);
    bays(f,3.25,x=>f.opening(x,1.46,1.66,2.09,0.34));
  }
  function entry(f){
    band(f,e-0.62,0.34);
    f.opening(0,0.21,3.7,2.61,1.18,true);
    for(const s of sides){
      const x=s*(f.half+2.35)/2;
      f.box('trim',x,0.25,f.half-2.35,0.67);
      f.opening(x,1.25,2.34,2,0.32);
      f.box('trim',x,1.25,0.11,2.21,0.107,0);
    }
    if(lower) f.box('trim',0,4.92,5.45,1.18);
  }
  shell(g,p,e,1.42,lower?[1,-0.028]:[1,1.11],lower?
    {6:{span:3,draw:entry}}:{0:{span:3,draw:entry}},side);
}

const sites={
  'porta-romana-de-idanha-a-velha':{'roman-gate':roman},
  'castelo-de-belmonte':{'belmonte-wall':(g,p)=>{
    // The west curtain carries the courtyard's paired Manueline light
    // and larger panoramic windows. Retain the surveyed width at grade.
    wall(g,p.path.slice(0,22),p.h,{width:2.35});
    wall(g,p.path.slice(22),p.h,{width:2.35});
    const [x,y,z]=p.path[21], end=p.path[22][2];
    const front={...p,y:y-.35,rings:[[[x-1.175,z],[x-1.175,end],
      [x+1.175,end],[x+1.175,z]]]};
    shell(g,front,8.35,0,[0,1],{0:{draw(f){
      band(f,.31,.89);
      band(f,7.88,.27);
      for(const s of sides){
        f.opening(s*.84,3.54,1.39,2.14,.86,false,true);
        f.pilaster(s*1.94,3.18,3.72,.44);
        for(const x of [4.57,8.24]){
          f.opening(s*x,3.62,2.19,2.38);
          f.box('trim',s*x,3.59,.18,2.45,.14,1);
          f.box('trim',s*x,3.28,2.94,.26,.084);
        }
      }
      f.box('trim',0,3.17,4.76,.36,.049);
      f.box('trim',0,6.83,1.49,.95,.092);
      f.box('detail',0,6.96,.89,.64,.06,1);
    }}},null,masonry);
    crown(g,front,8.35,.72,false,[0]);
    belmonteInterior(g,p);
  }},
  'castelo-de-sortelha':{keep:sortelha,'town-gate':sortelhaGate},
  'castelo-de-leiria':{'leiria-palace':palace},
  'fortaleza-de-almeida':{'almeida-gate':almeida},
};

export function legacy14(legacy,wave4){
  return Object.fromEntries(Object.entries(sites).map(([id,roles])=>[id,withRanges((g,parts)=>{
    const fallback=id.startsWith('castelo-')?legacy:wave4;
    for(const p of parts) if(p.role!=='reference') (roles[p.role]??fallback[p.role])(g,p);
  })]));
}
