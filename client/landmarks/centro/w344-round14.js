import { shell, withRanges } from './w344-faces.js';
import { archivolts, balcony, band, bays, wheel } from './w344-round3.js';
import { cornice } from './w344-round4.js';
import { clock } from './w344-round5.js';
import { pediment } from './w344-round6.js';
import { crown } from './w344-round9.js';
import { cap } from './w344-round13.js';

const sides=[-1,1];
const shape=(p,ring)=>({...p,rings:[ring]});

// Place a rectangular upper storey inside a surveyed chord.
export function inset(p,start,end,w,d,setback=0.1,offset=0){
  const [x,z]=p.rings[0][start], [u,v]=p.rings[0][end];
  const len=Math.hypot(u-x,v-z), c=(u-x)/len,s=(v-z)/len;
  return [[-w/2,0],[w/2,0],[w/2,d],[-w/2,d]].map(([a,b])=>[
    (x+u)/2+c*(a+offset)+s*(b+setback),(z+v)/2+s*(a+offset)-c*(b+setback)]);
}

function sideLights(f){
  if(f.half<1.63) return;
  band(f,f.eave-0.64,0.28);
  bays(f,4.26,x=>{
    f.box('detail',x,f.eave-3.94,1.35,2.4,0.27);
    f.box('trim',x,f.eave-4.12,1.78,0.21,0.081,1);
    f.box('trim',x,f.eave-1.54,1.78,0.18,0.12,1);
    f.box('trim',x,f.eave-3.94,0.09,2.4,0.15,0);
  });
}

function saint(f,x,y){
  f.opening(x,y,1.39,1.82,0.72);
  f.ribbon('trim',[[x-0.44,y+0.12],[x+0.44,y+0.12]],
    [[x-0.24,y+1.47],[x+0.24,y+1.47]],0.17);
  f.box('trim',x,y+1.42,0.36,0.47,0.13);
  f.box('trim',x,y-0.21,1.87,0.27,0.06,1);
}

function santarem(g,p){
  // The square is lower than the nave centre. Four tiers on the east
  // front, with an attic and scrolls in place of bell towers.
  shell(g,{...p,y:-2},18.48,3.54,[1,0.045],{2:{draw(f){
    for(const y of [0.26,6.42,12.13,17.41]) band(f,y,0.46);
    for(const s of sides){
      for(const x of [2.26,5.51,8.52]) f.pilaster(s*x,0.65,16.75,0.58);
      f.opening(s*3.89,0.68,1.72,3.56,0,true);
      f.opening(s*7.06,1.97,1.31,2.24);
      for(const y of [7.95,13.43]){
        saint(f,s*7.04,y);
        f.opening(s*3.91,y-0.31,1.49,2.74,0.39);
      }
    }
    archivolts(f,0.43,2.65,3.02,1.34,3);
    pediment(f,5.31,4.23,0.89);
    f.opening(0,7.53,2.43,2.91,0.96);
    wheel(f,14.93,1.22,10);
    cornice(f,17.99);
  }}},sideLights);
  const attic=inset(p,2,3,8.32,3.23);
  shell(g,shape(p,attic),5.93,0,[1,0],{0:{draw(f){
    saint(f,0,1.31);
    for(const s of sides) f.pilaster(s*2.83,0.31,4.86,0.52);
    pediment(f,4.29,4.47,0.68);
    cornice(f,5.4);
  }}},null,{lift:16.28,palette:['stone','trim','trim','detail']});
  for(const sign of sides){
    const cheek=inset(p,2,3,4.43,1.62,0.14,sign*6.37);
    const top=sign>0?[4.64,0.48]:[0.48,4.64];
    const vertices=cheek.map(([x,z],i)=>[x,16.38+top[i===0||i===3?0:1],z]);
    for(let i=0;i<4;i++){
      const j=(i+1)%4,[x,z]=cheek[i],[u,v]=cheek[j];
      g.quad('trim',[x,16.29,z],[u,16.29,v],vertices[j],vertices[i]);
    }
    g.quad('trim',...vertices);
    const [x,z]=inset(p,2,3,0,0,0.83,sign*8.01)[0];
    g.cylinder('trim',x,16.74,z,0.41,2.39,8,0.07);
  }
  const [x,z]=inset(p,2,3,0,0,0.81)[0];
  g.box('detail',x,22.13,z,0.18,1.37,0.18);
  g.box('detail',x,22.97,z,0.16,0.17,0.89);
}

function coimbra(g,p){
  const r=p.rings[0];
  const hall=inset(p,8,10,7.03,4.09,0.22);
  shell(g,p,9.78,1.86,[0.68,0.73],{8:{span:2,draw(f){
    band(f,4.64,0.44);
    cornice(f,9.22);
    for(let i=-2;i<=2;i++){
      const x=i*3.03;
      f.opening(x,0.26,1.99,2.9,1.01,i===0);
      f.opening(x,5.62,1.57,2.12,0.83);
      if(i!==2) f.pilaster(x+1.51,0.31,8.71,0.36);
    }
    f.box('trim',0,4.19,9.57,0.33,0.041);
  }}},f=>{
    if(f.half<1.51) return;
    band(f,4.67,0.32);
    bays(f,4.14,x=>{
      f.opening(x,1.02,1.38,2.27,0.71);
      f.opening(x,5.96,1.39,1.98);
    });
  });
  // The two rounded ends retain all the vertices of the surveyed arcs.
  for(const ring of [r.slice(0,6),r.slice(13,20)]){
    shell(g,shape(p,ring),2.71,0,[1,0],{},f=>{
      band(f,2.16,0.26);
      f.box('detail',0,0.71,1.23,1.02,0.22);
    },{lift:9.58});
    cap(g,'roof',ring,[[12.29,1],[13.89,0.67],[14.4,0]]);
  }
  shell(g,shape(p,hall),5.45,0,[1,0],{0:{draw(f){
    clock(f,2.56,1.62,'trim','detail');
    for(const s of sides) f.pilaster(s*2.48,0.32,4.56,0.47);
    cornice(f,4.93);
  }}},null,{lift:9.6});
  cap(g,'roof',hall,[[15.05,1],[16.51,0.69],[17,0]]);
}

function passal(g,p){
  shell(g,{...p,y:-1.67},9.78,1.41,[0.62,0.79],{11:{recess:0.91,draw(f){
    band(f,0.31,0.56);
    band(f,4.45,0.41);
    cornice(f,9.24);
    for(let i=-2;i<=2;i++){
      const x=2.89*i;
      f.opening(x,0.76,1.52,2.37,0.81);
      f.opening(x,5.24,1.51,2.89);
      f.box('trim',x,8.24,2.01,0.26,0.087,1);
      // Ember R6: granite sills under the upper windows, a grounded
      // threshold step at the central door below the balcony, and
      // corbels carrying the eaves cornice.
      f.box(f.stone,x,4.96,1.95,0.22,0.07,1);
      if(i===0){
        f.box(f.stone,x,0.48,2.05,0.2,0.07,1);
        f.box(f.stone,x,0.66,1.65,0.16,0.05,1);
      }
    }
    for(const x of [-4.25,-1.47,1.47,4.25]) f.pilaster(x,0.31,4.14,0.42);
    for(const x of [-4.33,-1.45,1.45,4.33]) f.pilaster(x,4.62,3.45,0.36);
    if(f.detail>=2) bays(f,1.7,x=>f.box(f.stone,x,8.86,0.4,0.3,0.08,0));
    balcony(f,0,4.74,9.03);
    f.ribbon('trim',[[-0.74,8.97],[0,8.49],[0.74,8.97]],
      [[-0.74,9.53],[0,9.53],[0.74,9.53]],0.054);
  }}},f=>{
    sideLights(f);
    bays(f,4.17,(x,step)=>{
      f.opening(x,2.27,1.34,1.72,0.57);
      // Ember R6: granite sills under the secondary lights and a
      // trim strip at every bay division of the side walls.
      f.box(f.stone,x,1.98,1.72,0.22,0.07,1);
      if(step>3) f.box(f.stone,x-step/2+0.26,0.3,0.4,8.6,0.09,1);
    });
  });
  const upper=inset(p,11,12,14.13,11.86,0.21,-0.28);
  cap(g,'roof',upper,[[8.04,1],[11.96,0.8],[13,0]]);
  for(const x of [-4.58,0,4.58]){
    const dormer=inset(p,11,12,2.3,1.92,0.68,x);
    shell(g,shape(p,dormer),2.62,0.59,[0.59,0.81],{0:{draw(f){
      f.opening(0,0.54,1.01,1.47);
      // Ember R6: a sill and corner strips dress each slate dormer.
      f.box(f.stone,0,0.26,1.4,0.2,0.07,1);
      for(const s of sides) f.box(f.stone,s*(f.half-0.2),0.25,0.26,2.2,0.08,1);
    }}},null,{lift:8.52,margin:0.25});
  }
}

function santana(g,p){
  // The outside of the quarter-circle is lower than the south shops.
  // Keep the measured inner ring open right through the roof.
  const fronts={};
  for(let i=1;i<=7;i++) fronts[i]={draw(f){
    const main=i===4;
    f.opening(0,0.42,main?2.19:1.26,3.06,main?1.12:0.71);
    band(f,4.96,0.34);
    f.opening(0,5.87,1.21,2.38);
    if(!main) balcony(f,0,5.56,1.76);
    band(f,8.74,0.31);
    // Ember R3: lioz sills and thresholds dress each shopfront arch,
    // end pier strips mark the piers between the arcade bays, and
    // corbels carry the top band on the close tier.
    f.box(f.stone,0,5.6,1.55,0.24,0.08,1);
    f.box(f.stone,0,4.6,2*f.half-0.6,0.2,0.06);
    f.box(f.stone,0,0.14,main?2.6:1.7,0.26,0.07,1);
    f.box(f.stone,0,0.34,main?2.0:1.3,0.16,0.05,1);
    for(const s of sides) f.box(f.stone,s*(f.half-0.3),0.3,0.36,8.3,0.09,1);
    if(f.detail>=2) bays(f,1.5,x=>f.box(f.stone,x,8.3,0.4,0.32,0.08,0));
    // Ember s1-r70 (Mercado de Santana arcade front): keystones over
    // the ground arches, lintels over the upper lights, pier capitals
    // at the top band, window mullions, threshold steps and pier
    // plinth blocks ground the curved shopfronts.
    if(f.detail) {
      f.box(f.stone,0,main?4.05:3.66,0.38,0.56,0.08,1);
      f.box(f.stone,0,8.27,1.65,0.24,0.08,1);
      for(const s of sides) f.box(f.stone,s*(f.half-0.3),8.45,0.55,0.28,0.1,1);
      f.box(f.stone,0,5.87,0.07,2.38,0.07,0);
      f.box(f.stone,0,7.34,1.21,0.07,0.07,0);
      for(const s of sides) f.box(f.stone,s*(f.half-0.3),0.12,0.52,0.28,0.1,0);
      f.box(f.stone,0,0.02,main?3.4:2.3,0.14,0.06,0);
      if(f.detail>=2) bays(f,1.5,x=>f.box(f.stone,x,4.55,0.32,0.28,0.08,0));
    }
  }};
  shell(g,{...p,y:-1.19},9.38,1.43,[1,-0.16],fronts,f=>{
    const sill=f.edge>=9&&f.edge<21?5.86:2.41;
    band(f,8.68,0.34);
    // Ember s1-r70: a string course and plinth cap tie the market
    // side elevations, with a plinth block at every bay pier.
    if(f.detail) {
      f.box(f.stone,0,6.05,2*f.half,0.2,0.08,1);
      f.box(f.stone,0,0.26,2*f.half,0.28,0.08,1);
    }
    bays(f,4.31,(x,w)=>{
      const width=Math.min(2.56,w-0.77);
      f.opening(x,sill,width,sill>5?1.51:2.78,sill>5?0.76:1.07);
      if(sill<5) f.box('trim',x,6.75,width+0.32,0.18,0.15,1);
      // Ember R3: sills under the secondary openings and limestone
      // pier strips between the market bays.
      f.box(f.stone,x,sill-0.26,width+0.34,0.22,0.08,1);
      f.box(f.stone,x-w/2+0.26,sill<5?0.3:5.6,0.34,sill<5?5.5:2.8,0.09,1);
      if(f.detail) f.box(f.stone,x-w/2+0.26,0.16,0.56,0.3,0.09,0);
    });
  },{court:true,margin:0.28});
  const ped=inset(p,4,5,7.88,2.63,0.19);
  shell(g,shape(p,ped),1.25,2.37,[0.69,0.73],{0:{draw(f){
    pediment(f,1.04,7.05,2.12);
    f.ribbon('trim',[[-0.65,1.72],[0,1.16],[0.65,1.72]],
      [[-0.65,2.35],[0,2.35],[0.65,2.35]],0.12);
    // Ember s1-r70: plinth blocks ground the pediment posts.
    if(f.detail) for(const s of sides) f.box(f.stone,s*(f.half-0.35),0.12,0.36,1.0,0.08,1);
  }}},null,{lift:8.06});
  for(const [a,b,x] of [[0,1,-10.65],[8,9,-11.72],[10,11,10.38]]){
    const ring=inset(p,a,b,5.51,5.41,0.23,x);
    shell(g,shape(p,ring),3.12,0,[1,0],{},f=>{
      for(const s of sides) f.opening(s*0.99,0.54,1.04,1.7);
      // Ember R3: sills under the turret lights dress the three
      // corner turrets of the market.
      for(const s of sides) f.box(f.stone,s*0.99,0.28,1.35,0.22,0.08,1);
      // Ember s1-r70: a stone pilaster divides the paired turret
      // lights and a cap course finishes the turret shaft.
      if(f.detail) f.box(f.stone,0,0.4,0.32,1.9,0.08,1);
      band(f,2.57,0.31);
    },{lift:8.03});
    cap(g,'roof',ring,[[11.15,1],[12.15,0.73],[12.23,0.81],[13.17,0.55],[13.8,0]]);
  }
}

function longroiva(g,p){
  // The tagged way is the enclosure. The roofless keep occupies the
  // north-west end, clear of the separate building against the east wall.
  const stone={court:true,palette:['stone','trim','stone','detail']};
  const court=p.rings[0].map(([x,z])=>[0.79*x-0.51,0.79*z]).reverse();
  shell(g,{...p,rings:[p.rings[0],court]},4.65,0,[1,0],{1:{draw(f){
    archivolts(f,0.21,1.87,2.04,1.19,3,true);
    // Ember R4: granite threshold steps at the pointed gate, sills
    // under its flanking slits and corbels under the gate band.
    f.box('trim',0,0.03,2.9,0.2,0.07,1);
    f.box('trim',0,0.2,2.3,0.15,0.05,1);
    for(const s of sides){
      f.pilaster(s*1.96,.26,3.72,.51);
      f.box('trim',s*1.96,3.96,.84,.29,.069);
      f.box('detail',s*4.29,1.98,.28,1.18,.27);
      f.box('trim',s*4.29,1.7,.72,.18,.07,1);
    }
    if(f.detail>=2) bays(f,2.0,x=>f.box('trim',x,3.98,.34,.3,.07,0));
    band(f,4.32,.21);
  }}},f=>{
    // Broken courses in the surviving enclosure below the roofless keep.
    band(f,.29,.74);
    band(f,4.1,.29);
    bays(f,4.17,(x,step)=>{
      f.box('detail',x,2.46,.27,1.04,.28);
      f.box('trim',x,2.26,.83,.21,.094,1);
      f.box('trim',x,3.54,.71,.22,.13,1);
      // Ember R4: a deeper granite sill under each enclosure slit and
      // a trim strip at every bay division of the broken curtain.
      f.box('trim',x,2.12,1.05,.18,.06,1);
      f.box('trim',x-step/2+0.22,0.32,0.36,3.6,0.09,1);
    });
    if(f.detail>=2 && f.half>1.8) bays(f,2.2,x=>f.box('trim',x,3.78,.34,.3,.07,0));
  },{...stone,pointed:true});
  const r=inset(p,0,1,8.13,6.75,0.66,-5.43);
  const c=inset(p,0,1,5.15,3.91,2.08,-5.43).reverse();
  const tower={...p,rings:[r,c]};
  shell(g,tower,18.97,0,[1,0],{0:{draw(f){
    f.opening(0,6.48,1.53,2.12,0.81,true);
    f.box('trim',0,9.64,1.88,0.41,0.08);
    f.opening(0,12.42,1.42,2.03);
    // Ember R4: a dressed stone ledge below the high keep door, and
    // corner pilasters rising from the gallery band to the crown.
    f.box('trim',0,6.16,2.05,0.22,0.07,1);
    for(const s of sides) f.pilaster(s*(f.half-0.35),5.5,12.1,0.42);
    for(const s of sides) {
      f.pilaster(s*1.26,6.21,3.32,.34);
      f.box('trim',s*.72,11.63,.37,.58,.048,1);
    }
    f.box('trim',0,12.13,2.52,.29,.066);
    f.box('trim',0,14.58,2.1,.38,.081);
    for(const s of sides) f.box('trim',s*.93,12.42,.25,2.16,.11,1);
    sockets(f);
  }}},f=>{
    for(const y of [6.91,12.71]){
      f.box('detail',0,y,0.24,1.67,0.27);
      f.box('detail',0,y+1.04,1.06,0.19,0.26);
      f.box('trim',0,y-0.24,0.77,0.21,0.12,1);
      // Ember R4: deeper granite sills under both keep slits.
      f.box('trim',0,y-0.44,1.02,0.18,0.06,1);
    }
    for(const s of sides) f.box('trim',s*(f.half-0.32),5.4,0.38,12.4,0.09,1);
    sockets(f);
  },stone);
  function sockets(f){
    band(f,18.18,0.36);
    band(f,5.14,.37);
    // The wooden gallery is gone. Keep its exposed beam sockets.
    bays(f,1.37,x=>{
      f.box('detail',x,16.53,.57,.67,.23);
      f.box('trim',x,16.28,.75,.24,.1,1);
      f.box('trim',x,17.22,.71,.23,.16,1);
    });
    if(f.detail>=2 && f.half>1.5) bays(f,3.0,x=>f.box('trim',x,17.62,.36,.28,.07,0));
    for(const s of sides) for(let j=0;j<13;j++)
      f.box('trim',s*(f.half-0.39),4.78+j*0.89,j%2?0.71:0.45,0.85,0.16,0);
  }
  crown(g,tower,18.97,1.03,false,null,2.42);
}

function avanca(g,p){
  shell(g,p,7.31,1.76,[0.3,0.95],{3:{draw(f){
    band(f,1.48,0.38);
    for(const x of [-2.87,0,2.87]){
      f.opening(x,1.89,1.91,1.43,0.94);
      f.opening(x,4.87,1.38,1.72);
      // Ember R3: lioz sills under the piano-nobile lights, threshold
      // steps at the three entrance arches and pilasters between them.
      f.box(f.stone,x,4.6,1.72,0.24,0.08,1);
      f.box(f.stone,x,1.62,2.2,0.24,0.07,1);
      f.box(f.stone,x,1.82,1.7,0.16,0.05,1);
    }
    for(const x of [-4.3,-1.44,1.44,4.3]) f.pilaster(x,0.3,6.6,0.4);
    band(f,4.36,0.31);
    cornice(f,6.95);
  }},1:{draw(f){
    band(f,0.46,0.46);
    bays(f,3.44,(x,step)=>{
      f.opening(x,1.13,1.61,1.87,0.78);
      f.opening(x,4.69,1.27,1.72);
      // Ember R3: sills under both rows and a lioz strip at every bay
      // division on the long south front.
      f.box(f.stone,x,4.42,1.6,0.24,0.08,1);
      f.box(f.stone,x,0.86,1.9,0.24,0.08,1);
      f.box(f.stone,x-step/2+0.24,0.3,0.34,6.9,0.09,1);
    });
    band(f,4.04,0.31);
  }}},sideLights);
  const tower=inset(p,5,6,6.37,5.61,0.21);
  shell(g,shape(p,tower),3.56,0,[1,0],{},f=>{
    for(const x of [-1.24,0,1.24]){
      f.opening(x,1.13,0.74,1.25,0.36);
      // Ember R3: sills under the tower lights.
      f.box(f.stone,x,0.9,1.05,0.2,0.08,1);
    }
    band(f,2.93,0.31);
    // Ember R3: corner pilasters and corbels under the tower eaves band
    // give the hipped towers their dressed granite corners.
    for(const s of sides) f.pilaster(s*(f.half-0.34),0.25,3.2,0.38);
    if(f.detail>=2 && f.half>2) bays(f,1.7,x=>f.box(f.stone,x,2.55,0.42,0.3,0.08,0));
  },{lift:7.18});
  cap(g,'roof',tower,[[10.74,1],[11.27,0.89],[13.6,0]]);
  const side=inset(p,25,26,7.53,6.25,0.18);
  shell(g,shape(p,side),2.87,0,[1,0],{},f=>{
    f.opening(0,0.87,1.39,1.29,0.34);
    // Ember R3: sill and threshold dress the side-wing opening, with
    // corner pilasters closing the wing faces.
    f.box(f.stone,0,0.6,1.7,0.22,0.08,1);
    f.box(f.stone,0,0.05,1.9,0.2,0.07,1);
    for(const s of sides) f.pilaster(s*(f.half-0.34),0.25,2.5,0.38);
    band(f,2.43,0.22);
  },{lift:7.1});
  cap(g,'roof',side,[[9.97,1],[12.74,0]]);
}

const models={
  'se-de-santarem':santarem,
  'estacao-de-coimbra-a':coimbra,
  'casa-do-passal':passal,
  'mercado-santana-leiria':santana,
  'castelo-de-longroiva':longroiva,
  'casa-museu-egas-moniz':avanca,
};
export const remainingModels=Object.fromEntries(Object.entries(models).map(([id,draw])=>[
  id,withRanges((g,[p])=>{
    g.geographicElevation=true;
    draw(g,{...p,vertexGround:[0.18-p.foundation]});
  }),
]));
