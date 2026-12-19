import { archCurve } from '../geometry.js';
import { shell } from './w344-faces.js';
import { archivolts, balcony, band, bays, wheel } from './w344-round3.js';
import { cornice } from './w344-round4.js';
import { clock } from './w344-round5.js';
import { niche, pediment } from './w344-round6.js';
import { at, footprint } from './geometry.js';

const sides=[-1,1];
const stone=['stone','trim','stone','detail'];
const terrace={court:true,palette:stone,pointed:true};

// Build each merlon from two cross sections on the actual coping.
// Interpolate both the plan and grade so that no uphill end floats.
function parapet(g,a,b,level,height,pitch=1.89,depth=0.46,pointed=false) {
  const dx=b[0]-a[0], dz=b[1]-a[1], length=Math.hypot(dx,dz);
  if(length<1.53) return;
  const count=Math.max(1,Math.floor(length/pitch));
  const half=Math.min(0.52,length/count*0.26,(length-1.08)/2);
  const point=(u,d,y)=>[a[0]+(dx*u+dz*d)/length,level(u/length)+y,a[1]+(dz*u-dx*d)/length];
  for(let i=0;i<count;i++){
    const x=(i+0.5)*length/count;
    const ring=(y,inset)=>[[-1,0],[1,0],[1,1],[-1,1]].map(([sign,t])=>
      point(x+sign*(half-inset),0.025+inset*0.4+t*(depth-inset*0.8),y));
    const lower=ring(-0.035,0), upper=ring(pointed?height*0.73:height,0);
    const top=pointed?ring(height,half*0.88):upper;
    for(let j=0;j<4;j++){
      const k=(j+1)%4;
      g.quad('stone',lower[j],lower[k],upper[k],upper[j]);
      if(pointed) g.quad('trim',upper[j],upper[k],top[k],top[j]);
    }
    g.quad('trim',...top);
  }
}

export function crown(g,p,top,h,pointed=false,edges=null,pitch=1.89){
  const ring=p.rings[0];
  ring.forEach((a,i)=>{
    if(!edges || edges.includes(i)) parapet(g,a,ring[(i+1)%ring.length],()=>p.y+top,h,pitch,p.role==='pombal-wall'?0.28:0.42,pointed);
  });
}

// Small openings have one continuous silhouette. Keep carved orders
// for the major portals and omit the jambs beyond the middle tier.
function light(f,x,y,w,h,rise,pointed=true,sill=true){
  const curve=d=>archCurve(w+2*d,rise+d,pointed,4+2*f.detail)
    .map(([u,v])=>[x+u,y+h+v]);
  const arch=curve(0);
  f.ribbon('detail',arch.map(([u])=>[u,y]),arch,0.287);
  if(f.detail){
    f.ribbon('trim',arch,curve(0.15),0.17,false,1);
    for(const s of sides) f.box('trim',x+s*(w/2+0.075),y,0.15,h,0.17,1);
  }
  if(f.detail>=2 && sill) f.box('trim',x,y-0.13,w+0.41,0.14,0.09,0);
}

function lancet(f,y,w=0.52,sill=true){
  const broad=Math.max(0.32,Math.min(w+0.61,2*f.half-0.14));
  light(f,0,y,w,1.26,0.41,true,sill);
  f.box('trim',0,y-0.27,broad,0.15,0.104,1);
}

function keep(g,p,faces={},pointed=false) {
  const top=p.h-0.92;
  shell(g,p,top,0,[1,0],faces,f=>{
    lancet(f,top*0.49);
    band(f,top-0.76,0.18);
    if(f.detail>=2) for(const s of sides) f.box('trim',s*0.38,top*0.49-0.54,0.17,0.28,0.12,0);
  },terrace);
  crown(g,p,top,0.92,pointed);
}

export function ourem(g,[,east,west,south,north,right,left]){
  for(const p of [east,west,south]){
    // Recess long curtain faces between the three hollow towers.
    shell(g,p,p.h-.71,0,[1,0],{},f=>{
      band(f,.22,.97,.061);
      band(f,5.58,.36);
      bays(f,4.8,(x,w)=>{
        f.box('detail',x,3.74,.23,1.25,.25);
        f.box('trim',x,3.49,.74,.24,.082,1);
        for(const s of sides) f.box('trim',x+s*.23,3.74,.16,1.27,.14,0);
        // Ember R9 (Ourém curtains only): a deeper dressed sill
        // under each slit.
      });
      // Ember R9: corner strips close each curtain face, a plinth
      // course runs at its foot and corbels carry the top band.
    },{...terrace,minFace:4.7});
    crown(g,p,p.h-0.71,0.71,false,p===east?[0,1,2,3]:p===west?[0,1,2]:[0],2.22);
  }
  keep(g,north,{1:{span:2,draw(f){
    for(const s of sides) {
      f.pilaster(s*3.47,.47,9.81,.59);
      f.box('trim',s*2.52,5.84,1.31,.27,.12,1);
      f.opening(s*2.52,6.12,0.72,1.51,0.47);
      f.box('detail',s*2.52,2.54,0.15,1.32,0.27);
      // Ember R9 (Ourém north keep): sills under the paired upper
      // lights and pilaster strips between them and the centre.
    }
    f.opening(0,5.71,1.19,1.91,0.76);
    // Ember R9: a sill/ledge under the central opening and corbels
    // carrying the cornice at close range.
    cornice(f,10.32);
  }}});
  keep(g,right,{1:{draw(f){
    f.opening(0,5.88,1.13,1.97,0.78);
    band(f,.36,.77);
    balcony(f,0,5.62,2.37);
    band(f,9.82,0.31);
    // Ember R9 (Ourém east keep): a sill under the balcony, pilaster
    // strips flanking the opening and corbels under the top band.
  }}});
  keep(g,left,{5:{draw(f){
    archivolts(f,0.32,2.31,2.65,1.37,3,true);
    lancet(f,7.17);
    cornice(f,10.25);
    // Ember R9 (Ourém west keep): threshold steps at the pointed
    // portal, flanking pilasters and corbels below the cornice.
  }}});
}

export function novo(g,[curtain,ruin,tower]){
  // This survey carries ground samples on the outer line. The inner
  // arris contracts towards the courtyard, preserving every outer node.
  for(let i=1;i<curtain.path.length;i++){
    const [x,y,z]=curtain.path[i-1],[u,v,w]=curtain.path[i];
    const section=(t,h)=>[[x*t,y+h,z*t],[u*t,v+h,w*t]];
    const bottom=section(1,-0.35), top=section(1,4.5);
    const inner=section(0.93,4.5), foot=section(0.93,-0.35);
    // Broad limestone footing, recessed masonry and projecting parapet.
    const plinth=section(1,.86), toe=section(.987,1.13);
    const neck=section(.987,3.93), coping=section(1,4.09);
    for(const [a,b,key] of [[bottom,plinth,'stone'],[plinth,toe,'trim'],
      [toe,neck,'stone'],[neck,coping,'trim'],[coping,top,'stone']])
      g.quad(key,...a,b[1],b[0]);
    g.quad('trim',...top,inner[1],inner[0]);
    g.quad('stone',...inner,foot[1],foot[0]);
    parapet(g,[x,z],[u,w],t=>y+(v-y)*t+4.5,0.75,2.57);
  }
  keep(g,ruin,{4:{draw(f){
    archivolts(f,0.33,1.81,2.31,1.16,2,true);
    lancet(f,5.87);
    band(f,8.42,0.25);
    // Ember S0 R60 (Castelo Novo keep front): twin lancet lights
    // flanking the central lancet and dressed slits below them,
    // under a continuous sill course.
    for(const s of sides){
      light(f,s*2.75,5.9,0.36,1.3,0.35);
      f.box(f.stone,s*2.75,5.64,0.95,0.18,0.08,1);
      light(f,s*2.75,3.3,0.3,1.05,0.28);
      f.box(f.stone,s*2.75,3.04,0.85,0.18,0.08,1);
    }
    f.box(f.stone,0,4.9,2*f.half,0.22,0.08,1);
    // Ember S0 R56 (Castelo Novo keep front): threshold steps at
    // the pointed portal, a plinth course, a deeper sill under the
    // lancet and corbels carrying the top band.
    f.box(f.stone,0,0.03,3.4,0.22,0.07,1);
    f.box(f.stone,0,0.2,2.7,0.17,0.06,1);
    f.box(f.stone,0,0.3,2*f.half,0.42,0.08,1);
    f.box(f.stone,0,5.42,1.35,0.18,0.08,1);
    for(const s of sides) f.box(f.stone,s*1.95,0.3,0.4,7.9,0.09,1);
    if(f.detail>=2){
      bays(f,1.9,x=>f.box(f.stone,x,8.0,0.42,0.34,0.09,0));
      f.box(f.stone,0,3.55,0.34,0.5,0.05,0);
    }
  }}});
  const belfrySill=7.21, eave=10.14;
  shell(g,tower,belfrySill,0,[1,0],{},f=>{
    band(f,.26,.84);
    band(f,3.68,.32);
    if(f.edge===1 || f.edge===2) clock(f,5.42,1.12,'trim','detail');
    else lancet(f,4.69);
    for(const s of sides) f.pilaster(s*(f.half-0.26),0.28,belfrySill-.28,0.33);
    band(f,6.76,0.21);
    // Ember S0 R56 (Castelo Novo tower): a dressed ledge under the
    // clock dial, a deeper sill under the lancet on the side faces
    // and corbels flanking the dial below the top band.
    if(f.edge===1 || f.edge===2) f.box('trim',0,4.05,2.9,0.2,0.08,1);
    else f.box('trim',0,4.14,1.35,0.18,0.08,1);
    if(f.detail>=2) for(const s of sides)
      f.box(f.stone,s*(f.half-0.62),6.32,0.4,0.32,0.09,0);
    // Ember S0 R60 (Castelo Novo tower): a lintel over the side
    // lancets, mid-face pilaster strips flanking the dials and
    // the lancets, and a plinth course above the base band.
    if(!(f.edge===1 || f.edge===2)) f.box('trim',0,6.42,1.3,0.16,0.08,1);
    for(const s of sides) f.box(f.stone,s*1.5,0.3,0.34,6.4,0.09,1);
    f.box(f.stone,0,1.18,2*f.half,0.3,0.08,1);
  },{palette:stone});
  // The documented bell chamber has daylight through both axes. Build
  // the four corner piers, spandrels and reveals inside the same ring.
  const ring=tower.rings[0], spring=8.38, rise=.81, span=1.48;
  for(const [i,[x,z]] of ring.entries()){
    const [u,v]=ring[(i+1)%ring.length], length=Math.hypot(u-x,v-z);
    const dx=(u-x)/length,dz=(v-z)/length;
    const p=(s,h,depth=0)=>[x+dx*(s+length/2)+dz*depth,
      tower.y+h,z+dz*(s+length/2)-dx*depth];
    const panel=(a,b,h,k)=>g.quad('stone',p(a,h),p(b,h),p(b,k),p(a,k));
    for(const [a,b] of [[-length/2,-span/2],[span/2,length/2]]) panel(a,b,belfrySill,9.73);
    for(const [s,t] of [[-span/2,1],[span/2,-1]]){
      const jamb=[p(s,belfrySill),p(s,spring),p(s,spring,.57),p(s,belfrySill,.57)];
      g.quad('stone',...(t===1?jamb:jamb.reverse()));
    }
    const profile=archCurve(span,rise,false,g.detail?12:8);
    for(let j=1;j<profile.length;j++){
      const [a,h]=profile[j-1], [b,k]=profile[j];
      const upperA=spring+h+.18, upperB=spring+k+.18;
      g.quad('stone',p(a,upperA),p(b,upperB),p(b,9.73),p(a,9.73));
      g.quad('stone',p(b,spring+k),p(a,spring+h),p(a,spring+h,.57),p(b,spring+k,.57));
      g.quad('trim',p(a,spring+h),p(b,spring+k),p(b,upperB),p(a,upperA));
    }
    g.quad('trim',p(-length/2,9.73),p(length/2,9.73),p(length/2,eave),p(-length/2,eave));
  }
  // The hanging bell is recessed well behind the daytime silhouette;
  // a timber beam crosses the sealed stone band above each arch.
  const bellRings=[[.61,7.53],[.48,7.68],[.34,8.35],[.19,8.51]];
  const point=([r,y],i)=>[tower.x+r*Math.cos(i*Math.PI/4),tower.y+y,
    tower.z+r*Math.sin(i*Math.PI/4)];
  for(let j=1;j<bellRings.length;j++){
    for(let i=0;i<8;i++){
      g.quad('detail',point(bellRings[j-1],i+1),point(bellRings[j-1],i),
        point(bellRings[j],i),point(bellRings[j],i+1));
    }
  }
  const [a,b]=[0,2].map(i=>ring[i].map((v,j)=>(v+ring[i+1][j])/2));
  hip(g,tower,eave,'trim');
}

function hip(g,p,eave,key){
  const ring=p.rings[0], tip=[p.x,p.y+p.h,p.z];
  for(const [i,[x,z]] of ring.entries()){
    const [u,v]=ring.at(i-1);
    g.triangle(key,[u,p.y+eave,v],[x,p.y+eave,z],tip);
  }
}

export function pombal(g,[main,...parts]){
  keep(g,main,{2:{draw(f){
    archivolts(f,3.54,1.72,2.36,1.12,3,true);
    f.box('trim',0,3.23,2.91,0.29,0.065);
    for(const s of sides){
      f.box('trim',s*1.03,2.72,0.36,0.53,0.102);
      f.box('detail',s*2.34,8.41,0.18,1.67,0.21);
    }
    f.opening(0,8.09,1.39,1.57,0.85,false,true);
    f.box('trim',0,8.09,0.14,2.19,0.098);
    cornice(f,11.44);
  }}});
  for(const p of parts){
    if(p.role==='pombal-wall'){
      footprint(g,p,'stone',5.31,'trim');
      crown(g,p,5.31,0.69,false,null,2.31);
    }else keep(g,p);
  }
}

export function sabugal(g,[walls,main,...towers]){
  shell(g,walls,8.19,0,[1,0],{42:{draw(f){
    const threshold=walls.threshold??0;
    archivolts(f,0.31+threshold,3.27,3.29,1.89,3,true);
    for(const s of sides) f.pilaster(s*3.06,0.21+threshold,7.31-threshold,0.61);
    band(f,7.34,0.28);
  }}},f=>{
  },terrace);
  crown(g,walls,8.19,0.81,true,null,2.37);
  const top=27.02;
  shell(g,main,top,0,[1,0],{},f=>{
    if(f.edge===0) archivolts(f,8.92,1.81,2.49,1.12,3,true);
    else lancet(f,10.11);
    for(const s of sides){
      light(f,s*1.23,18.64,0.84,1.74,0.58);
      f.box('detail',s*1.17,5.02,0.18,1.63,0.24);
    }
    band(f,16.71,0.26);
    bays(f,1.22,x=>{
      f.box('trim',x,24.87,0.41,0.68,0.151);
      f.box('trim',x,25.55,0.59,0.36,0.073,1);
    });
    cornice(f,26.24);
  },terrace);
  crown(g,main,top,1,true);
  for(const p of towers) keep(g,p,{},true);
}

function frieze(f,y){
  f.box('roof',0,y,2*f.half,0.51,0.142);
  band(f,y+0.51,0.24,0.071);
  bays(f,0.79,x=>{
    f.ribbon('roof',[[x-0.09,y-0.57],[x+0.09,y-0.57]],[[x-0.36,y],[x+0.36,y]],0.189);
    f.box('trim',x,y-0.79,0.22,0.24,0.133,1);
    f.box('trim',x,y+0.23,0.28,0.13,0.095,0);
  });
}

export function palace(g,[body,,stair,base,...towers]){
  g.surfaces.set('roof',{positions:[],uvs:[],colors:[]});
  for(const p of [stair,base]) footprint(g,p,'stone',p.h,'trim');
  shell(g,body,18.46,0,[1,0],{2:{span:8,draw(f){
    for(const x of [-7.12,0,7.12]){
      for(const s of sides) f.opening(x+s*0.68,10.93,0.92,1.94,0.71);
      // Ember R8: dressed sills under the paired upper lights and the
      // lower central light of the palace front.
      for(const [yy,ww,hh,dd] of [[10.69,0.19,2.24,0.12],[10.69,0.19*1.29,0.36,0.065],[10.69+2.24-0.27,0.19*1.32,0.27,0.052]])
        f.box(f.stone,x,yy,ww,hh,dd);
      f.box('trim',x,10.46,3.37,0.24,0.077);
      f.opening(x,5.63,0.73,1.21,0.53);
    }
    band(f,9.78,0.21);
    // Ember R8: corbels carry the frieze band at close range.
    frieze(f,17.42);
  }},11:{span:8,draw(f){
    f.opening(-6.31,0.31,2.53,2.67,1.42,true);
    // Ember R8: grounded threshold steps and flanking strips at the
    // palace portal, sills under the upper lights, frieze corbels.
    if(f.detail>=2) bays(f,2.1,x=>f.box(f.stone,x,16.72,0.42,0.36,0.09,0));
    for(const x of [-7,0,7]) f.opening(x,10.87,1.33,2.03,0.84);
    frieze(f,17.42);
  }}},f=>{
    lancet(f,10.9,1.19,false);
    // Ember R8: corner pilasters and a granite plinth close each long
    // palace face, with corbels under the frieze at close range.
    frieze(f,17.42);
  },terrace);
  for(const p of towers){
    const eave=p.h-2.05;
    shell(g,p,eave,0,[1,0],{},f=>{
      f.opening(0,eave-5.67,1.11,1.68,0.64);
      // Ember R8: a sill under the tower light, corner strips and
      // corbels below the tower frieze.
      f.box('detail',0,eave-9.83,0.21,1.54,0.251);
      frieze(f,eave-1.11);
    },terrace);
    hip(g,p,eave,'roof');
  }
}

export function cathedral(g,[church,cloister]){
  shell(g,church,14.61,3.64,[0,1],{22:{span:2,draw(f){
    archivolts(f,0.34,3.04,3.41,1.58,5);
    archivolts(f,8.29,1.92,2.52,0.96,4);
    for(const s of sides) f.pilaster(s*2.59,0.22,13.71,0.48);
    // Ember R2: dressed thresholds at the west portal and a sill under
    // the upper archivolts opening.
    // Ember s0 r70: a third grounded step at the portal, keystones
    // closing both carved arch orders, base and cap slabs on the
    // corner pilasters, flanking strips beside the upper opening and
    // modillions under the gallery band.
    band(f,7.09,0.29);
    cornice(f,13.83);
    pediment(f,14.54,5.69,2.13);
  }},17:{draw(f){
    archivolts(f,0.26,2.23,3.21,1.12,3);
    for(const s of sides) f.pilaster(s*2.07,0.28,8.79,0.54);
    // Ember s0 r70: an upper step at the side portal, a keystone over
    // its arch, base and cap slabs on the flanking pilasters and
    // flanking strips below the pediment.
    niche(f,0,5.66);
    pediment(f,9.14,4.91,1.42);
    wheel(f,12.25,0.83,8);
  }}},f=>{
    bays(f,4.19,(x,w)=>{
      light(f,x,8.48,0.83,2.39,0.52,false);
      // Granite buttress strips between the nave lights, corbelled
      // below the eaves band (Ember R2).
      // Ember s0 r70: dressed base and cap blocks on the buttress
      // strips and keystones over the tall nave lights.
    });
    // Ember s0 r70: a dressed plinth course grounds every nave wall.
    band(f,13.56,0.31);
    if(f.edge===20 || f.edge===25) {
      // The nave roof slopes behind the horizontal crenellated parapets.
      // Both screens start in the stone eaves and close across the top.
      const level=17.68;
      f.ribbon('stone',[[-f.half,14.48],[f.half,14.48]],
        [[-f.half,level],[f.half,level]],0.084,true);
      const end=x=>{
        const [u,,v]=f.point(x,level,0.084);
        return [u,v];
      };
      parapet(g,end(-f.half),end(f.half),()=>church.y+level,0.89,1.58,0.25);
      f.pilaster(0,0.32,7.32,0.93);
      f.pilaster(0,11.65,1.89,0.83);
    }
  });
  const crossing={...church,rings:[[[-3.67,-9.41],[-3.67,-2.16],[3.67,-2.16],[3.67,-9.41]]]};
  shell(g,crossing,5.86,0,[1,0],{},f=>{
    for(const x of [-1.46,1.46]) light(f,x,2.72,0.97,1.38,0.52,false);
    // Corner pilasters and corbels under the crossing cornice (Ember R2).
    // Ember s0 r70: a dressed plinth and mid string course on every
    // crossing-tower face reinforce the granite tower base.
    cornice(f,5.21);
  },{lift:16.19,palette:stone});
  crown(g,crossing,22.05,0.94,false,null,1.62);
  shell(g,cloister,4.18,0.82,[1,0],{},f=>{
    bays(f,4.21,(x,w)=>{
      f.box('detail',x,1.47,0.26,1.39,0.24);
    });
    // Ember s0 r70: a dressed plinth course binds the cloister ranges.
    band(f,3.62,0.19);
  },{pointed:true,court:f=>{
    bays(f,3.26,(x,w)=>{
      light(f,x,0.42,w-0.74,1.56,1.29);
      f.box('trim',x,0.38,0.18,2.21,0.11,1);
      f.box('trim',x,2.43,0.43,0.16,0.083,0);
    });
    band(f,3.67,0.23);
  }});
}
