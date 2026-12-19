import { shell, withRanges } from './w344-faces.js';
import { archivolts, band, bays, wheel } from './w344-round3.js';
import { cornice, pavilion } from './w344-round4.js';
import { pediment } from './w344-round6.js';
import { crown } from './w344-round9.js';
import { wall } from './fortifications.js';
import { PENELA_CASTELEJO_WAY, penelaCastelejo } from './w344-round28-repairs.js';

const sides=[-1,1];
const masonry=['stone','trim','roof','detail'];
const terrace={palette:['stone','trim','stone','detail']};

function glasshouse(g,p){
  const [a,b,c,d]=p.rings[0];
  const at=(u,v,t)=>u.map((x,i)=>x+t*(v[i]-x));
  const stops=[0,0.38,0.62,1];
  for(let i=0;i<3;i++){
    const u=stops[i],v=stops[i+1];
    const ring=[at(a,d,u),at(b,c,u),at(b,c,v),at(a,d,v)];
    const centre=i===1, eave=centre?7.34:4.91, rise=centre?2.708:1.75;
    const frame=f=>{
      f.box('stone',0,0.19,2*f.half,0.71,0.09);
      for(const y of [0.91,3.35,eave-0.44]) band(f,y,0.17);
      bays(f,2.38,(x,w)=>{
        if((!centre && (f.edge===0 || f.edge===2)) || (!centre && (f.edge===1 || f.edge===3) && x>10)) f.box('trim',x,0.8,0.17,eave-1.08,0.093,0);
        else f.box('trim',x,0.8,0.17,eave-1.08,0.093);
        f.box('roof',x+w*0.45,0.96,0.071,eave-1.32,0.21,1);
        if(!centre && (f.edge===1 || f.edge===3) && x!==0 && x<=11.5) f.box('trim',x,2.14,w,0.064,0.15,0);
        if(centre && f.detail && (f.edge===1||f.edge===3)) f.box('trim',x,eave-1.35,w*0.82,0.09,0.12,0);
      });
      if(!centre && (f.edge===1 || f.edge===3)){
        // Side ranges of the Estufa have their own glazed doors with a
        // shallow stone pediment and a dressed threshold.
        f.box('stone',0,0.22,2.7,3.55,0.07);
        f.box('roof',0,0.22,2.25,3.3,0.05);
        f.box('trim',0,0.86,0.09,3.3,0.14,0);
        pediment(f,3.95,3.4,0.85);
        if(f.detail) f.box('trim',0,0.02,3.1,0.18,0.07,0);
      }
      if(centre && (f.edge===1 || f.edge===3)){
        f.box('stone',0,0.22,5.04,4.21,0.076);
        f.box('roof',0,0.22,3.79,3.83,0.051);
        pediment(f,4.49,5.86,1.52);
        for(const s of sides) f.box('detail',s*0.86,0.42,1.44,3.38,0.035);
        if(f.detail) f.box('trim',0,0.02,4.2,0.18,0.07,0);
      }
    };
    shell(g,{...p,rings:[ring]},eave,rise,[1,0],{},frame,
      {palette:['detail','trim','detail','roof']});
    const count=centre?7:11;
    for(let j=0;j<count;j++){
      const x=ring[0][0]+(ring[3][0]-ring[0][0])*(j+0.5)/count;
      for(const s of sides)
        g.beam('trim',[x,eave+rise-0.085,0],[x,eave+0.05,4.95*s],0.17,0.17);
    }
    g.box('trim',(ring[0][0]+ring[3][0])/2,eave+rise-0.14,0,ring[3][0]-ring[0][0]-0.18,0.14,0.37);
  }
}

// West doors follow the measured end walls, including intermediate nodes.
function church(g,p,edge,span,ridge,style){
  const pointed=style==='abrantes', wide=style==='penela';
  const rise=wide?2.91:pointed?3.56:2.26, eave=p.h-rise;
  shell(g,p,eave,rise,ridge,{[edge]:{span,draw(f){
    const w=wide?3.16:pointed?2.93:2.14, y=pointed?8.47:wide?6.62:5.48;
    archivolts(f,0.25,w,pointed?3.12:2.38,pointed?2.14:w/2,wide?4:3,pointed);
    wheel(f,y,wide?1.13:pointed?1.26:0.77,wide?12:8);
    for(const s of sides){
      f.pilaster(s*(f.half-0.38),0.23,eave-0.79,0.51);
      if(wide) f.opening(s*4.68,3.27,0.89,2.55,0.47);
    }
    if(wide) pediment(f,4.91,5.36,0.38);
    if(style==='abrantes'){
      f.box(f.stone,0,0.03,4.2,0.22,0.07,1);
    }
    if(style==='torres'){
      // Ember R8 (Torres Vedras church only): grounded threshold
      // steps at the west portal, a sill under the wheel window and
      // corbels carrying the portal cornice at close range.
      f.box(f.stone,0,0.03,3.6,0.22,0.07,1);
      f.box(f.stone,0,0.22,3.0,0.17,0.06,1);
      f.box(f.stone,0,y-1.02,2.0,0.2,0.08,1);
      if(f.detail>=2) bays(f,2.0,x=>f.box(f.stone,x,eave-1.12,0.42,0.34,0.09,0));
    }
    cornice(f,eave-0.52);
  }}},f=>{
    if(f.half<2.1) return;
    band(f,0.25,0.42);
    band(f,eave-0.59,0.31);
    bays(f,5.1,(x,w)=>{
      f.opening(x,eave-3.87,0.87,2.18,0.52);
      if(w>5.6) f.pilaster(x+w*0.36,0.62,eave-1.23,0.43);
      if(style==='torres'){
        // Ember R8: a sill under each nave light and a division
        // strip between the bays on the Torres Vedras walls.
        f.box(f.stone,x,eave-4.12,1.45,0.2,0.08,1);
        f.box(f.stone,x-w/2+0.28,0.6,0.4,eave-1.5,0.09,1);
      }
    });
    if(style==='torres'){
      // Ember R8: a plinth course at the foot of the Torres Vedras
      // walls and corbels under the eaves band at close range.
      f.box(f.stone,0,0.3,2*f.half,0.4,0.08,1);
      if(f.detail>=2 && f.half>2) bays(f,2.0,x=>f.box(f.stone,x,eave-1.05,0.42,0.34,0.09,0));
    }
  },{pointed});
  if(pointed) pavilion(g,p,-40.17,-26.44,4.62,11.86,15.03,16,masonry,f=>{
    f.opening(0,0.49,1.29,1.51,0.69);
    band(f,2.69,0.21);
  });
}

function belfry(g,p,torres=false,rodrigo=false){
  const top=p.h-1.31;
  shell(g,p,top,1.31,[1,0],{},f=>{
    band(f,top-4.39,0.46);
    band(f,top-0.54,0.26);
    const n=f.half>1.91?2:1;
    for(let i=0;i<n;i++){
      const x=(i-(n-1)/2)*1.79;
      f.opening(x,top-3.53,1.21,1.77,0.66);
      f.ribbon('trim',[[x-0.48,top-2.83],[x+0.48,top-2.83]],
        [[x-0.19,top-1.84],[x+0.19,top-1.84]],0.16);
      f.box('trim',x,top-1.89,0.15,0.57,0.22,1);
      // Ember R8 (Torres Vedras belfry only): sills under the paired
      // bell openings.
      if(torres) f.box(f.stone,x,top-3.8,1.75,0.2,0.08,1);
      // Ember R9 (Castelo Rodrigo belfry only): a sill under each
      // paired bell opening.
      if(rodrigo) f.box(f.stone,x,top-3.8,1.75,0.2,0.08,1);
    }
    f.opening(0,top-6.98,0.45,1.49);
    if(torres && n===2) f.box(f.stone,0,top-3.53,0.36,1.77,0.09,1);
    if(torres){
      // Ember R8: a sill under the shaft light, corner strips and
      // corbels below the belfry top band at close range.
      f.box(f.stone,0,top-7.24,1.0,0.2,0.08,1);
      for(const s of sides) f.box(f.stone,s*(f.half-0.32),0.3,0.42,top-1.2,0.09,1);
      if(f.detail>=2 && f.half>1.6) bays(f,1.8,x=>f.box(f.stone,x,top-1.25,0.4,0.34,0.09,0));
    }
  });
}

function castleTower(g,p){
  const hip=p.role==='keep',top=p.h-(hip?1.91:1.16);
  const abrantes=p.role==='abrantes-keep';
  shell(g,p,top,0,[1,0],{},f=>{
    band(f,0.24,0.74);
    band(f,top-0.69,0.39);
    if(f.edge===(hip?1:0)){
      archivolts(f,hip?3.86:5.17,1.67,1.91,1.08,3,true);
      const y=hip?8.34:11.83;
      for(const s of sides) f.box('trim',s*0.91,y-0.71,0.41,0.76,0.12);
      f.box('trim',0,y,3.14,0.39,0.04);
      f.box('detail',0,y+0.39,1.71,1.61,0.25);
      f.box('stone',0,y+0.39,2.83,0.75,0.061,1);
    } else bays(f,6.45,x=>{
      for(const y of [3.71,top-3.41]) f.opening(x,y,0.37,1.44);
    });
    for(const s of sides){
      for(let j=0;j<top-1.81;j++)
        f.box('trim',s*(f.half-0.49),1+j,j%2?0.86:0.65,0.94,0.16,0);
    }
  },{...terrace,pointed:true});
  crown(g,p,top,hip?0.91:1.16,false,null,hip?1.95:2.34);
  if(hip){
    const ring=p.rings[0].map(([x,z])=>[p.x+0.81*(x-p.x),p.z+0.81*(z-p.z)]);
    ring.forEach(([x,z],i)=>{
      const [a,b]=ring.at(i-1);
      g.triangle('roof',[a,p.y+top,b],[x,p.y+top,z],[p.x,p.y+p.h,p.z]);
    });
  }
}

function rodrigo(g,p){
  if(p.role==='rodrigo-church') return church(g,p,0,1,[1,0.21],'rodrigo');
  if(p.role==='simple-belfry') return belfry(g,p,false,true);
  if(p.role==='round-keep'){
    shell(g,p,6.29,0,[1,0],{},f=>{
      f.opening(0,3.35,0.34,1.51);
    },terrace);
    crown(g,p,6.29,0.71);
    return;
  }
  const court=[[-3.61,-11.27],[3.61,-11.27],[3.61,11.27],[-3.61,11.27]];
  shell(g,{...p,rings:[p.rings[0],court]},7.96,0,[1,0],{3:{draw(f){
    archivolts(f,0.27,2.96,2.83,1.49,3);
    for(const s of sides) f.opening(s*2.83,4.67,0.76,1.81);
  }}},f=>{
    bays(f,4.52,x=>{
      f.opening(x,4.62,1.03,1.97);
    });
  },{...terrace,court:true});
  for(const s of sides) g.box('stone',s*4.15,p.y+7.88,-8.3,1.01,1.12,8.16);
}

// Leave the surveyed linear ramparts and standalone point objects unchanged.
export function historicModels(legacy){
  const compositions={
    'jardim-botanico-de-coimbra':glasshouse,
    'castelo-rodrigo':rodrigo,
    'castelo-de-penela':(g,p)=>church(g,p,0,2,[-0.55,0.835],'penela'),
    'castelo-de-torres-vedras':(g,p)=>p.role==='simple-belfry'?belfry(g,p,true):church(g,p,2,2,[1,-0.025],'torres'),
    'castelo-de-abrantes':(g,p)=>p.role==='abrantes-keep'?castleTower(g,p):church(g,p,0,1,[-0.32,0.95],'abrantes'),
    'castelo-de-linhares-da-beira':castleTower,
  };
  return Object.fromEntries(Object.entries(compositions).map(([id,draw])=>[id,withRanges((g,parts)=>{
    for(const p of parts) {
      if (id === 'castelo-de-penela' && p.id === PENELA_CASTELEJO_WAY) penelaCastelejo(g,p);
      else if(p.rings) draw(g,p);
      else if (p.fittedGround) wall(g,p.path,p.h,{
        width:p.role==='medieval-wall' ? 1.95 : 2.2,fitCorners:true,spacingScale:1.04,rearMerlons:false,
      });
      else legacy[p.role](g,p);
    }
  })]));
}
