import { archCurve } from '../geometry.js';
import { quad } from '../lisboa/geometry.js';
import { foundation } from '../lisboa/wave7-geometry.js';
import { shell } from './w344-faces.js';
import { archivolts, balcony, band, bays, wheel } from './w344-round3.js';
import { bells, cornice, pavilion } from './w344-round4.js';
import { niche, pediment } from './w344-round6.js';

const sides=[-1,1];
const cream=['stone','trim','roof','detail'];
const grade=(g,p)=>g.geographicElevation?p.y:0;

// One coping block per surveyed interval, with the feet cut to grade.
function merlons(g,a,b,y,h,key,spacing=1.84){
  const dx=b[0]-a[0], dz=b[1]-a[1], length=Math.hypot(dx,dz);
  const count=Math.floor(length/spacing);
  for(let i=0;i<count;i++){
    const cut=(t,d,lift)=>[a[0]+dx*t+dz*d/length,y(t)+lift,a[1]+dz*t-dx*d/length];
    const section=lift=>[[-1,0.12],[1,0.12],[1,0.53],[-1,0.53]].map(([s,d])=>
      cut((i+0.5)/count+s*0.43/length,d,lift));
    const base=section(-0.02),top=section(h);
    for(let j=0;j<4;j++) quad(g,key,base.at(j-1),base[j],top[j],top.at(j-1));
    quad(g,key,...top);
  }
}

function turret(g,p,height,stone,features,skirt,walk=false,front=-1){
  const top=height-0.91;
  shell(g,p,top,0,[1,0],features,f=>{
    const sill=top*0.53;
    f.box('dark',0,sill,0.32,1.23,0.25);
    f.box('lioz',0,sill-0.14,0.59,1.52,0.31,1);
    f.box('lioz',0,sill-0.23,0.74,0.13,0.12,0);
    band(f,top-0.55,0.22);
    if(walk) band(f,top-.31,.14,.12);
    for(const s of sides) f.box('lioz',s*(f.half-0.19),0.38,0.32,top-1.11,0.23,1);
    if(!walk){
      // Ember R9 (Lousã keep tower only; the Torres towers walk
      // their parapet and keep the plain secondary face): a plinth
      // course at the foot and corbels under the top band.
      f.box('lioz',0,0.3,2*f.half,0.42,0.08,1);
      if(f.detail>=2 && f.half>1.8) bays(f,2.0,x=>f.box('lioz',x,top-1.02,0.42,0.34,0.09,0));
    }else{
      // Ember S0 R55 (Torres Novas walk towers): the same plinth
      // course and corbels under the top band dress the secondary
      // faces that carry the wall walk.
      f.box('lioz',0,0.3,2*f.half,0.42,0.08,1);
      if(f.detail>=2 && f.half>1.8) bays(f,3.2,x=>f.box('lioz',x,top-1.02,0.42,0.34,0.09,0));
    }
    // Ember swarm R80 (Torres Novas): an upper arrow loop with a
    // dressed limestone sill on the outward face of every tower.
    if(f.edge===front && f.half>2.4){
      const up=top*0.78;
      f.box('dark',0,up,0.28,0.9,0.14,1);
      f.box('lioz',0,up-0.16,0.52,0.14,0.09,1);
      if(p.role==='keep') f.box('lioz',0,up+0.92,0.52,0.14,0.09,1);
    }
  },{palette:[stone,'lioz',stone,'dark'],pointed:true,skirt});
  const ring=p.points[0];
  ring.forEach((b,i)=>merlons(g,ring.at(i-1),b,()=>grade(g,p)+top,0.91,stone,walk?2.36:1.84));
}

export function torres(g,[,wall,...towers]){
  // Tower outlines occupy the other intervals of this closed trace.
  // Keep the outside arris on the survey and set the rampart inward.
  const path=wall.points[0];
  for(const i of [3,7,14,15,19,23,27,31,32,36,40,44]){
    const a=path[i],b=path[i+1];
    const level=t=>g.geographicElevation?wall.vertexGround[i]*(1-t)+wall.vertexGround[i+1]*t:0;
    const edge=(r,h)=>[a,b].map(([x,z],j)=>[x*r,level(j)+h,z*r]);
    const front=edge(1,-0.3), back=edge(0.956,-0.3);
    const top=edge(1,6),stem=edge(0.991,6),lip=edge(0.991,5.08);
    const outerWalk=edge(1,5.08),inner=edge(0.956,5.08);
    quad(g,'sandstone',...front,top[1],top[0]);
    quad(g,'sandstone',...inner,back[1],back[0]);
    quad(g,'sandstone',...lip,stem[1],stem[0]);
    quad(g,'lioz',...top,stem[1],stem[0]);
    quad(g,'lioz',...lip,inner[1],inner[0]);
    for(const j of [0,1]){
      quad(g,'sandstone',front[j],back[j],inner[j],outerWalk[j]);
      quad(g,'sandstone',outerWalk[j],lip[j],stem[j],top[j]);
    }
    merlons(g,a,b,t=>level(t)+6,0.8,'sandstone',2.24);
  }
  const cx=path.reduce((sum,p)=>sum+p[0],0)/path.length;
  const cz=path.reduce((sum,p)=>sum+p[1],0)/path.length;
  for(const p of towers){
    const gate=p.role==='gate';
    const ring=p.points?.[0] ?? p.rings?.[0];
    let front=0, reach=-1;
    for(let i=0;i<ring.length;i++){
      const a=ring[i],b=ring[(i+1)%ring.length];
      const distance=Math.hypot((a[0]+b[0])/2-cx,(a[1]+b[1])/2-cz);
      if(distance>reach){reach=distance;front=i;}
    }
    turret(g,p,gate?8.9:p.role==='keep'?13:9.8,'sandstone',gate?{2:{draw(f){
      archivolts(f,0.29,3.62,2.78,1.93,3,true);
      for(const s of sides){
        f.pilaster(s*3.23,0.28,6.99,0.57);
        f.box('lioz',s*2.15,.39,.39,3.16,.065);
        f.box('lioz',s*2.15,3.38,.52,.21,.048,1);
        f.opening(s*6.66,3.74,0.78,1.63,0.54);
        // Ember S0 R55 (Torres Novas gate): a deeper dressed sill
        // under each flanking light.
        f.box('lioz',s*6.66,3.42,1.38,0.18,0.07,1);
      }
      band(f,7.27,0.34);
      // Ember S0 R55 (Torres Novas gate): grounded threshold steps
      // before the pointed portal, a plinth course along the front
      // and corbels carrying the gate band at close range.
      f.box('lioz',0,0.02,4.6,0.18,0.07,1);
      f.box('lioz',0,0.17,3.7,0.16,0.06,1);
      f.box('lioz',0,0.3,2*f.half,0.42,0.08,1);
      if(f.detail>=2) bays(f,3.2,x=>f.box('lioz',x,6.78,0.42,0.34,0.09,0));
      // Ember swarm R80: a carved keystone closes the pointed portal
      // and a projecting stone tablet with its inner relief sits under
      // the gate band.
      f.box('lioz',0,5.02,0.44,0.56,0.07,0);
      f.box('lioz',0,5.7,1.35,0.65,0.075,0);
      f.box('lioz',0,5.82,0.78,0.42,0.04,0);
    }}}:{},0.3,true,front);
  }
}

export function lousa(g,[walls,tower]){
  const granite=['granite','lioz','granite','dark'];
  shell(g,walls,6.87,0,[1,0],{38:{draw(f){
    archivolts(f,0.28,1.86,2.08,1.01,2,true);
    for(const s of sides) f.box('dark',s*2.15,4.52,0.19,1.07,0.24);
    band(f,6.28,0.17);
    // Ember R9 (Lousã gate only): threshold steps at the pointed
    // gate, a sill under each flanking slit, portal pilasters and
    // corbels below the gate band at close range.
    f.box(f.stone,0,0.03,3.2,0.22,0.07,1);
    f.box(f.stone,0,0.2,2.5,0.17,0.06,1);
    for(const s of sides){
      f.box(f.stone,s*2.15,4.27,0.75,0.18,0.08,1);
      f.box(f.stone,s*1.7,0.3,0.4,5.9,0.09,1);
    }
    if(f.detail>=2) bays(f,1.9,x=>f.box(f.stone,x,5.75,0.42,0.34,0.09,0));
  }}},f=>{
    // Ember R9 (Lousã curtains): a top cordon band, a recessed
    // slit on the long faces with its sill, corner strips and a
    // plinth course, all inside the surveyed wall line.
    if(f.half<2.2) return;
    band(f,6.28,0.17);
    if(f.half>5.5){
      f.opening(0,3.6,0.34,1.35,0.3);
      f.box(f.stone,0,3.35,0.9,0.18,0.08,1);
    }
    if(f.half>3.2) for(const s of sides) f.box(f.stone,s*(f.half-0.3),0.3,0.4,5.7,0.09,1);
    f.box(f.stone,0,0.3,2*f.half,0.42,0.08,1);
    if(f.detail>=2 && f.half>3) bays(f,2.2,x=>f.box(f.stone,x,5.8,0.42,0.34,0.09,0));
  },{palette:granite,skirt:0.25});
  const ring=walls.points[0];
  for(const i of [0,16,27,57,74,78]) merlons(g,ring[i],ring[i+1],()=>6.87,0.73,'granite');
  turret(g,tower,16.9,'granite',{3:{draw(f){
    archivolts(f,4.11,1.61,2.18,0.97,3,true);
    f.box('lioz',0,3.89,2.76,0.24,0.078);
    for(const s of sides) {
      f.opening(s*1.14,10.18,0.71,1.56,0.46);
      f.box('lioz',s*0.94,3.34,0.34,0.59,0.135);
    }
    cornice(f,15.26);
    // Ember R9 (Lousã keep front only): sills under the paired
    // upper lights, a deeper ledge below the high door, flanking
    // pilasters and corbels below the cornice.
    for(const s of sides){
      f.box(f.stone,s*1.14,9.93,1.2,0.2,0.08,1);
      f.pilaster(s*2.05,3.6,11.2,0.44);
    }
    f.box(f.stone,0,3.6,3.1,0.2,0.08,1);
    if(f.detail>=2) bays(f,2.0,x=>f.box(f.stone,x,14.45,0.44,0.34,0.09,0));
  }}},0.35);
}

// A single recessed backing keeps repetitive windows cheap at mid range.
function light(f,x,y,w,h){
  f.box(f.dark,x,y,w,h,0.26);
  if(f.detail) f.box(f.stone,x,y-0.14,w+0.28,h+0.28,0.32,1);
  if(f.detail>=2) f.box(f.stone,x,y,0.083,h,0.17,0);
}

function arcade(f,y,pitch,height){
  bays(f,pitch,(x,w)=>{
    const curve=d=>archCurve(w-0.92+2*d,(w-0.92)/2+d,false,6+f.detail)
      .map(([u,v])=>[x+u,y+height+v]);
    const arch=curve(0);
    f.ribbon(f.dark,arch.map(([u])=>[u,y]),arch,0.28);
    f.ribbon(f.stone,arch,curve(0.21),0.18,false,1);
    for(const s of sides) f.box(f.stone,x+s*(w/2-0.36),y,0.19,height,0.18,1);
    f.box(f.stone,x,y+height+(w-0.92)/2-0.12,0.26,0.42,0.087,0);
    f.box(f.stone,x-w/2+0.22,y-0.09,0.34,height+0.12,0.135);
    f.box(f.stone,x-w/2+0.28,y+height-0.17,0.54,0.29,0.062,1);
  });
  band(f,y-0.29,0.27);
}

export function machado(g,[outline,...parts]){
  // Two disjoint survey polygons make up the museum plinth.
  for(const ring of outline.points) foundation(g,{...outline,points:[ring]},'lioz');
  for(const p of parts){
    const ridge=p.w>p.d?[1,0]:[0,1];
    if(p.role==='loggia'){
      shell(g,p,13.7,3,ridge,{0:{draw(f){
        arcade(f,8.29,4.5,2.73);
        bays(f,4.58,x=>light(f,x,3.71,1.21,2.08));
        // The palace loggia has a continuous balustrade below the paired arches.
        bays(f,4.5,(x,w)=>{
          if(w<1.6) return;
          f.box('lioz',x,8.13,w-.26,.14,.14);
          for(const d of [-.32,-.16,0,.16,.32]) {
            f.box('lioz',x+d*w,8.28,.13,.69,.19,1);
          }
          f.box('lioz',x,8.97,w-.27,.16,.125);
          f.box('lioz',x-w/2+.24,8.17,.29,4.43,.071);
          f.box('lioz',x-w/2+.24,12.41,.48,.19,.058);
        });
        band(f,7.48,0.32);
        band(f,12.79,.23,.06);
        cornice(f,13.24);
        // Ember S0 R56 (Machado loggia): sills under the ground
        // lights, a plinth course at the foot and corbels under
        // the cornice band at close range.
        bays(f,4.58,x=>f.box('lioz',x,3.45,1.65,0.18,0.07,1));
        f.box('lioz',0,0.3,2*f.half,0.42,0.08,1);
        if(f.detail>=2) bays(f,2.2,x=>f.box('lioz',x,12.35,0.42,0.34,0.09,0));
        // Ember S0 R60: dentils under the loggia string band at
        // close range.
        if(f.detail>=2) bays(f,2.2,x=>f.box('lioz',x,7.05,0.4,0.32,0.09,0));
      }}},null);
    }else if(p.role==='modern'){
      shell(g,p,13.5,0,ridge,{},f=>{
        bays(f,4.34,(x,w)=>{
          f.box('dark',x,7.8,w-0.36,3.54,0.24);
          f.box('lioz',x,7.81,0.092,3.52,0.14,0);
        });
        band(f,7.51,0.2);
        // Ember S0 R56 (Machado modern range): a plinth course at
        // the foot of the white modern wing.
        f.box('lioz',0,0.3,2*f.half,0.42,0.08,1);
      },{palette:['white','lioz','white','dark']});
    }else if(p.role==='church'){
      shell(g,p,12.1,3.2,[0,1],{5:{span:2,draw(f){
        archivolts(f,0.34,2.91,2.86,1.21,3);
        wheel(f,8.71,1.13,8);
        for(const s of sides) f.pilaster(s*4.44,0.29,10.74,0.68);
        cornice(f,11.31);
        // Ember S0 R56 (Machado church front): threshold steps at
        // the portal, a plinth course, a sill under the wheel
        // light and corbels under the cornice.
        f.box('lioz',0,0.02,4.2,0.18,0.07,1);
        f.box('lioz',0,0.17,3.4,0.16,0.06,1);
        f.box('lioz',0,0.3,2*f.half,0.42,0.08,1);
        f.box('lioz',0,7.3,2.9,0.2,0.08,1);
        if(f.detail>=2) bays(f,2.0,x=>f.box('lioz',x,10.75,0.42,0.34,0.09,0));
      }}},null);
      pavilion(g,p,49.71,3.81,4.91,11.96,19.42,23,['white','lioz','tile','dark'],f=>bells(f,1.42));
    }else{
      shell(g,p,12,2.9,ridge,{},f=>{
        bays(f,5.15,x=>{
          light(f,x,2.68,1.21,2.11); light(f,x,7.45,1.38,2.34);
          // Ember S0 R60: a dressed sill under the upper light
          // row of the palace ranges.
          if(f.detail) f.box('lioz',x,7.19,1.85,0.18,0.08,1);
        });
        band(f,11.34,0.21);
        // Ember S0 R56 (Machado palace ranges): a plinth course
        // at the foot of the long elevations and sparse corbels
        // under the eaves band on those faces.
        f.box('lioz',0,0.3,2*f.half,0.42,0.08,1);
        if(f.detail>=2 && f.half>4) bays(f,5.15,x=>f.box('lioz',x,10.85,0.42,0.34,0.09,0));
      });
    }
  }
}

export function miniatures(g,parts){
  for(const [i,p] of parts.entries()){
    const ring=p.rings[0],palace=p.role==='mini-palace',church=p.role==='mini-church';
    const high=palace||church, tower=p.role==='mini-tower';
    const lengths=ring.map(([x,z],j)=>Math.hypot(x-ring.at(j-1)[0],z-ring.at(j-1)[1]));
    const index=(lengths.indexOf(Math.max(...lengths))+ring.length-1)%ring.length;
    const crest=[7.92,8.55,7.5,7.17][i]??(i===11?6.72:p.h);
    const eave=crest*(tower?0.79:0.73);
    const a=ring[index],b=ring[(index+1)%ring.length];
    shell(g,p,eave,crest-eave-(i===3?1.16:0),[b[0]-a[0],b[1]-a[1]],{[index]:{draw(f){
      const width=Math.min(f.half*0.68,high?1.26:0.83);
      const h=Math.min(eave*0.59,high?2.08:1.41);
      if(high || tower){
        f.opening(0,0.23,width,h,0.42,true);
        // Ember R7: grounded threshold steps at the miniature portal.
        f.box(f.stone,0,0.02,width+0.62,0.18,0.055,1);
        f.box(f.stone,0,0.16,width+0.42,0.14,0.045,1);
        if(church) wheel(f,eave-1.11,0.47,6);
        if(palace) {
          light(f,0,3.54,0.89,1.31);
          balcony(f,0,3.28,2.38);
          // Ember R7: a stone sill under the palace upper light.
          f.box(f.stone,0,3.26,1.28,0.2,0.07,1);
        }
        for(const s of sides) if(f.half>2.37) {
          f.pilaster(s*(f.half-0.31),0.23,eave-0.72,0.34);
          light(f,s*f.half*0.55,1.64,0.67,1.09);
          // Ember R7: sills under the flanking lights of the tall
          // miniatures and corner strips closing the front.
          f.box(f.stone,s*f.half*0.55,1.38,1.02,0.2,0.07,1);
          f.box(f.stone,s*(f.half-0.18),0.18,0.26,eave-0.62,0.09,1);
        }
      }else{
        light(f,0,0.19,width,h);
        // Ember R7: a threshold step and sill dress the small house front.
        f.box(f.stone,0,0.02,width+0.42,0.16,0.055,1);
        f.box(f.stone,0,h+0.22,width+0.34,0.18,0.07,1);
        for(const s of sides) if(f.half>1.46) {
          light(f,s*f.half*0.64,eave*0.42,0.48,0.56);
          f.box(f.stone,s*f.half*0.64,eave*0.42-0.24,0.78,0.18,0.07,1);
        }
      }
      // Ember R7: corbels carry the miniature eaves band on the front.
      if(f.detail>=2) bays(f,1.55,x=>f.box(f.stone,x,eave-0.66,0.34,0.28,0.08,0));
      band(f,eave-0.4,0.13);
      f.box('trim',0,0.32,width*0.08,h*0.71,0.12,0);
    }}},high?f=>bays(f,2.74,x=>{
      light(f,x,1.53,0.74,1.09);
      // Ember R7: sills under the side lights of the tall miniatures.
      f.box(f.stone,x,1.27,1.08,0.2,0.07,1);
    }):null,{margin:0.31});
    if(i===3){
      // A miniature bell turret sits inside the west end of the church.
      const ring=[[-13.73,27.98],[-11.65,27.98],[-11.65,25.9],[-13.73,25.9]];
      shell(g,{...p,rings:[ring]},1.56,0.53,[0,1],{0:{draw(f){
        f.opening(0,0.61,0.54,0.37,0.26);
      }}},null,{lift:5.08,margin:0.29});
    }
  }
}

function rangeWindows(f){
  bays(f,5.61,x=>{
    light(f,x,1.53,1.19,1.91);
    light(f,x,6.21,1.29,2.24);
  });
  band(f,f.eave-0.63,0.24);
}

export function schools(g,[main,east,chapel]){
  // The Via Latina follows the slightly skewed courtyard front. Break
  // the rhythm at the surveyed returns rather than spanning the corners.
  const gallery=f=>{
    arcade(f,0.57,4.35,2.83);
    bays(f,4.35,x=>{
      light(f,x,7.16,1.42,2.48);
      const column=x-1.64;
      f.pilaster(column,5.84,5.47,0.44);
      f.box('trim',column,5.85,.64,.27,.15,1);
      f.box('trim',column,10.94,.69,.34,.15,1);
    });
    band(f,5.52,0.34);
    cornice(f,11.38);
  };
  shell(g,main,12.05,3,[1,0],{25:{draw:gallery},27:{draw:f=>{
    f.opening(0,0.31,3.24,2.73,1.58,true);
    niche(f,0,6.41);
    for(const s of sides){
      f.pilaster(s*2.83,0.31,10.48,0.52);
      f.box('trim',s*2.83,5.86,.79,.28,.13);
      f.box('trim',s*2.83,9.82,.81,.39,.11);
      f.ribbon('trim',[[s*.34,8.04],[s*1.02,8.31],[s*1.65,8.87]],
        [[s*.34,8.26],[s*1.02,8.53],[s*1.65,9.03]],.13,false,1);
    }
    pediment(f,10.21,6.79,1.31);
    band(f,5.52,0.34);
  }},28:{draw:gallery},30:{draw:gallery}},rangeWindows,{court:true});
  shell(g,east,16.18,4.02,[0,1],{1:{draw:f=>{
    arcade(f,0.57,5.35,3.06);
    bays(f,5.35,x=>light(f,x,8.13,1.83,3.04));
    cornice(f,15.29);
  }},2:{draw:rangeWindows}},rangeWindows);
  shell(g,chapel,14.61,5.39,[0,1],{12:{draw(f){
    archivolts(f,0.29,2.49,3.42,1.86,4,true);
    for(const s of sides) f.pilaster(s*2.81,0.23,11.63,0.42);
    wheel(f,9.21,1.36,10);
    pediment(f,11.98,5.94,1.62);
  }}},f=>{
    bays(f,4.87,x=>f.opening(x,6.81,1.18,3.61,0.84));
    band(f,13.63,0.29);
  },{pointed:true});
}

export function clara(g,[church,convent]){
  // The monastery shares the church's long outside wall. Its lower
  // range stops at that line, leaving the full lateral portal exposed.
  const [outside,court]=convent.rings;
  const [,,east,west]=church.rings[0];
  const wall=[...outside.slice(0,3),west,east,...outside.slice(3)];
  shell(g,{...convent,rings:[wall,court]},11.12,2.93,[1,0],{2:{},3:{},4:{}},f=>{
    bays(f,6.17,x=>{
      f.box('detail',x,1.98,0.89,1.37,0.27);
      light(f,x,6.08,1.16,1.97);
      // Ember S0 R55 (convent outer walls): a dressed sill under
      // each upper light of the long elevations.
      if(f.detail && f.half>6) f.box(f.stone,x,5.84,1.62,0.18,0.08,1);
    });
    band(f,10.61,0.19);
    // Ember S0 R55 (convent outer walls): a plinth course at the
    // foot and corbels under the eaves band at close range.
    if(f.detail) f.box(f.stone,0,0.28,2*f.half,0.4,0.08,1);
    if(f.detail>=2 && f.half>6) bays(f,4.2,x=>f.box(f.stone,x,10.0,0.42,0.34,0.09,0));
  },{court:f=>{
    bays(f,5.32,x=>{
      light(f,x,5.39,1.16,1.9);
      // Ember S0 R60: a dressed sill under each cloister-court
      // upper light.
      if(f.detail) f.box(f.stone,x,5.13,1.6,0.18,0.08,1);
    });
    band(f,4.31,0.29);
  }});
  shell(g,church,19.86,5.49,[1,0],{0:{draw(f){
    archivolts(f,0.47,3.86,4.36,1.94,4);
    // Ember S0 R55 (church portal): grounded threshold steps
    // before the paired orders.
    if(f.detail){
      f.box(f.stone,0,0.02,5.4,0.18,0.07,1);
      f.box(f.stone,0,0.19,4.5,0.16,0.06,1);
    }
    // The stone frame projects in two registers around the portal.
    // Keep the doorway recessed behind the pilasters and armorial relief.
    for (const sign of sides) {
      f.pilaster(sign*2.88,0.33,7.36,0.56);
      f.box('trim',sign*2.88,0.20,0.91,0.58,0.036);
      f.box('trim',sign*2.88,7.23,1.08,0.42,0.062);
      const shoulder = [[sign*.74,8.52],[sign*1.21,8.45],[sign*1.89,8.67],[sign*2.29,9.17]];
      f.ribbon('trim',shoulder,shoulder.map(([x,y])=>[x,y+.39]),.052);
      f.box('trim',sign*1.69,8.88,.43,.70,.105,1);
    }
    const escutcheon = [[-.78,9.38],[-.71,8.66],[0,8.30],[.71,8.66],[.78,9.38]];
    f.ribbon('trim',escutcheon,escutcheon.map(([x])=>[x,9.53]),.044);
    f.box('trim',0,9.51,1.06,.24,.048);
    f.box('trim',0,9.73,.64,.20,.052,1);
    f.box('trim',0,2.14,.12,3.07,.049,1);
    for(const s of sides){
      for(const x of [3.58,4.83,11.81,19.47,26.83]) f.pilaster(s*x,0.39,17.92,0.81);
      for(const x of [8.52,15.57,23.08]){
        f.opening(s*x,10.87,1.76,3.52,0.86);
        light(f,s*x,3.39,1.36,2.37);
        // Ember S0 R55 (church front): a deeper dressed sill
        // under each upper opening.
        if(f.detail) f.box(f.stone,s*x,10.58,2.5,0.18,0.07,1);
        // Ember S0 R60: a dressed sill under each lower front
        // light of the church front.
        if(f.detail) f.box(f.stone,s*x,3.13,1.85,0.18,0.08,1);
      }
      niche(f,s*2.94,10.46);
    }
    // The broken pediment leaves a central seat for the shield.
    for (const sign of sides) {
      const lip = [[sign*4.09,7.85],[sign*2.12,8.63],[sign*1.01,8.63]];
      f.ribbon('trim',lip,lip.map(([x,y])=>[x,y+.25]),.063);
    }
    f.box('trim',0,7.62,8.18,.27,.078);
    f.opening(0,10.35,2.49,3.43,1.18);
    pediment(f,15.64,9.67,2.32);
    cornice(f,18.79);
    // Ember S0 R60: corbels carry the church-front cornice at
    // close range.
    if(f.detail>=2) bays(f,6.27,x=>f.box(f.stone,x,18.05,0.44,0.34,0.09,0));
  }  }},f=>{
    bays(f,6.27,(x,w)=>{
      light(f,x,11.86,1.84,3.28);
      // Ember S0 R55 (church long side opposite the portal
      // front): a dressed sill under each nave light.
      if(f.detail && f.edge===2) f.box(f.stone,x,11.62,2.35,0.2,0.08,1);
      // Ember S0 R60: granite division strips between the nave
      // lights of the long side opposite the portal front.
      if(f.detail && f.edge===2 && f.half>8)
        f.box(f.stone,x-w/2+0.2,11.5,0.36,3.4,0.08,1);
    });
    band(f,18.71,0.31);
    // Ember S0 R55 (church sides): a plinth course at the foot
    // and corbels under the eaves band of the long side at
    // close range.
    if(f.detail) f.box(f.stone,0,0.3,2*f.half,0.45,0.08,1);
    if(f.detail>=2 && f.edge===2) bays(f,4.2,x=>f.box(f.stone,x,18.05,0.44,0.34,0.09,0));
  });
  for(const x of [-25.67,25.67]) pavilion(g,church,x,6.11,6.61,19.64,25.62,29,cream,bells);
}
