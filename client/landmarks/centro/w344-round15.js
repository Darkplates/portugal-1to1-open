import { shell, withRanges } from './w344-faces.js';
import { archivolts, balcony, band, bays, wheel } from './w344-round3.js';
import { cornice } from './w344-round4.js';
import { clock } from './w344-round5.js';
import { pediment } from './w344-round6.js';
import { cap } from './w344-round13.js';
import { inset } from './w344-round14.js';

const sides=[-1,1];
const shape=(p,ring)=>({...p,rings:[ring]});
const flat=['stone','trim','trim','detail'];

function lights(f){
  cornice(f,f.eave-0.58);
  bays(f,5.3,x=>{
    f.opening(x,f.eave-4.5,0.79,2.38,0.68);
    f.box('trim',x,f.eave-4.5,0.09,2.93,0.11,0);
  });
}

// Ember R6: the shared lateral lights gain stone sills, bay
// division strips, a plinth course and corbels below the cornice
// on the three churches dressed in this round.
function dressedLights(f){
  lights(f);
  bays(f,5.3,(x,step)=>{
    f.box(f.stone,x,f.eave-4.78,1.25,0.2,0.07,1);
    if(step>3.5) f.box(f.stone,x-step/2+0.26,0.3,0.4,f.eave-1.2,0.09,1);
    // Ember s0 r80: keystones over the lateral lights and cap slabs
    // on the bay-division strips at close range.
    f.box(f.stone,x,f.eave-1.86,0.32,0.46,0.085,1);
    if(step>3.5) f.box(f.stone,x-step/2+0.26,f.eave-1.22,0.58,0.26,0.085,0);
  });
  band(f,0.3,0.38);
  if(f.detail>=2) bays(f,1.8,x=>f.box(f.stone,x,f.eave-1.0,0.4,0.3,0.08,0));
}

function olivais(g,p){
  // The apse has 80 short chords. Use the actual west portal chord
  // for both storeys, leaving the detached belfry to its own OSM way.
  const axis=[1,-0.138];
  shell(g,p,8.35,1.58,axis,{
    0:{draw(f){
      band(f,6.81,0.44);
      bays(f,4.2,(x,w)=>{
        f.opening(x,1.71,w-0.78,2.56,1.66);
        f.pilaster(x-w/2+0.12,1.64,5.14,0.34);
        // Ember R6: stone sills under the lateral lights.
        f.box(f.stone,x,1.43,w-0.35,0.22,0.07,1);
        // Ember s0 r80: keystones over the apse lights and sill brackets.
        f.box(f.stone,x,5.45,0.38,0.56,0.09,1);
        f.box(f.stone,x,1.20,0.62,0.22,0.075,0);
      });
      if(f.detail>=2) bays(f,1.7,x=>f.box(f.stone,x,6.43,0.4,0.3,0.08,0));
    }},
    101:{span:2,draw(f){
      archivolts(f,1.69,2.85,2.56,1.96,5,true);
      for(const s of sides) f.pilaster(s*3.23,1.66,6.41,0.54);
      band(f,7.56,0.34);
      // Ember R6: grounded threshold steps below the pointed west
      // portal, corner pilasters closing the sparsely node-spaced
      // front, and corbels under the portal band.
      f.box(f.stone,0,1.32,4.3,0.24,0.07,1);
      f.box(f.stone,0,1.54,3.6,0.18,0.05,1);
      for(const s of sides) f.pilaster(s*(f.half-0.38),1.66,5.9,0.42);
      if(f.detail>=2) bays(f,1.7,x=>f.box(f.stone,x,7.18,0.4,0.3,0.08,0));
      // Ember s0 r80: keystone and outer-order imposts frame the pointed
      // portal; plinth and spring blocks ground the outer jamb orders.
      f.box(f.stone,0,5.62,0.42,0.62,0.09,1);
      for(const s of sides){
        f.box(f.stone,s*2.41,4.03,0.38,0.24,0.095,1);
        f.box(f.stone,s*2.50,1.48,0.48,0.32,0.09,0);
        f.box(f.stone,s*2.49,4.10,0.24,0.40,0.08,0);
      }
    }},
  },dressedLights);
  const nave=inset(p,101,103,7.98,29.52,0.08);
  shell(g,shape(p,nave),4.97,1.88,axis,{0:{draw(f){
    wheel(f,2.39,1.97,12);
    for(const s of sides) f.pilaster(s*3.19,0.22,4.39,0.49);
    // Ember R6: a stone ledge under the rose and a plinth course on
    // the raised nave front.
    f.box(f.stone,0,0.18,4.5,0.2,0.07,1);
    band(f,0.42,0.3);
    // Ember s0 r80: a cusped crown of stone blocks encircles the rose
    // and a keystone and label stops frame it.
    for(let i=0;i<20;i++){
      const a=i*Math.PI/10, big=i%5===0;
      f.box(f.stone,Math.cos(a)*2.15,2.39+Math.sin(a)*2.15-(big?0.15:0.095),
        big?0.30:0.20,big?0.30:0.20,0.085,2);
    }
    f.box(f.stone,0,4.49,0.42,0.52,0.09,1);
    for(const s of sides) f.box(f.stone,s*2.16,2.18,0.24,0.42,0.08,0);
  }}},f=>{
    bays(f,5.73,(x,step)=>{
      f.opening(x,2.26,0.84,1.24,0.68);
      // Ember R6: sills under the nave lights, division strips
      // between them and corbels below the nave cornice.
      f.box(f.stone,x,1.98,1.25,0.2,0.07,1);
      if(step>3.5) f.box(f.stone,x-step/2+0.26,0.25,0.4,3.9,0.09,1);
      // Ember s0 r80: keystones over the nave lights and cap slabs on
      // the bay-division strips at close range.
      f.box(f.stone,x,3.96,0.30,0.42,0.085,1);
      if(step>3.5) f.box(f.stone,x-step/2+0.26,3.98,0.58,0.26,0.085,0);
    });
    band(f,0.28,0.36);
    if(f.detail>=2) bays(f,1.8,x=>f.box(f.stone,x,4.05,0.4,0.3,0.08,0));
    cornice(f,4.43);
  },{lift:8.15,pointed:true});
}

function encarnacao(g,p){
  // The approach is along the west steps. The central bay rises
  // above the six lateral arches of the galilee.
  shell(g,{...p,y:-0.78},9.43,2.88,[1,0.28],{7:{draw(f){
    for(let i=-3;i<=3;i++){
      const x=i*2.79;
      f.opening(x,0.31,2.16,i?3.13:4.19,1.09,!i);
      if(i!==3) f.pilaster(x+1.395,0.24,3.22,0.41);
      // Ember R6: keystones over the galilee arches.
      f.box(f.stone,x,i?4.42:5.48,0.42,0.55,0.07,1);
    }
    for(const s of sides){
      f.box('trim',s*5.87,4.96,7.56,0.41);
      for(let j=1;j<=3;j++){
        f.opening(s*j*2.79,5.94,1.21,1.87);
        // Ember R6: stone sills under the upper galilee lights.
        f.box(f.stone,s*j*2.79,5.66,1.6,0.2,0.07,1);
      }
    }
    pediment(f,5.99,4.35,1.16);
    f.box('trim',0,7.13,0.53,1.18,0.13);
    f.box('trim',0,8.28,0.38,0.34,0.095);
    cornice(f,8.94);
    // Ember R6: grounded threshold steps at the central door and
    // corbels carrying the crowning cornice of the galilee front.
    f.box(f.stone,0,0.03,2.7,0.2,0.07,1);
    f.box(f.stone,0,0.2,2.1,0.16,0.05,1);
    if(f.detail>=2) bays(f,1.8,x=>f.box(f.stone,x,8.56,0.42,0.3,0.08,0));
  }}},dressedLights);
  const bell=inset(p,7,0,3.42,3.36,0.21,7.67);
  shell(g,shape(p,bell),4.58,0,[1,0],{},f=>{
    f.opening(0,1.32,1.57,1.74,0.78,true);
    band(f,4.02,0.26);
    // Ember R6: a sill under the bell opening, corner strips, a
    // plinth course and corbels below the bell-stage band.
    f.box(f.stone,0,1.04,2.0,0.2,0.07,1);
    for(const s of sides) f.box(f.stone,s*(f.half-0.3),0.25,0.36,4.0,0.09,1);
    band(f,0.25,0.32);
    if(f.detail>=2) bays(f,1.4,x=>f.box(f.stone,x,3.64,0.36,0.3,0.08,0));
    // Ember s0 r80: a keystone closes the bell opening on every face.
    f.box(f.stone,0,3.56,0.34,0.44,0.085,1);
  },{lift:8.53,palette:flat,margin:0.29});
  cap(g,'roof',bell,[[13.11,1],[13.62,0.8],[14.27,0.65],[15.2,0]]);
}

function golega(g,p){
  const axis=[1,-0.228];
  shell(g,p,10.43,3.12,axis,{0:{draw(f){
    f.opening(0,0.48,3.61,3.93,2.27,true,true);
    for(const s of sides){
      f.pilaster(s*2.63,0.48,6.91,0.58);
      // Alternating diagonal ridges on the twisted shafts.
      for(let i=0;i<10;i++){
        const x=s*2.63,y=1.08+i*0.56;
        const line=[[x-0.31,y],[x+0.31,y+0.26]];
        f.ribbon('trim',line,line.map(([u,v])=>[u,v+0.17]),0.045,false,1);
      }
      f.opening(s*4.34,4.11,0.71,2.61,0.48);
    }
    f.box('trim',0,7.31,6.17,0.44,0.08);
    f.box('trim',0,6.47,1.16,0.84,0.11);
    wheel(f,9.43,1.16,8);
    // Ember R6: grounded threshold steps at the lobed Manueline
    // portal, a stone ledge under the rose, a pilaster strip beyond
    // each twisted shaft, sills under the flanking lights, and
    // corbels below the portal band.
    f.box(f.stone,0,0.12,4.4,0.24,0.07,1);
    f.box(f.stone,0,0.32,3.7,0.18,0.05,1);
    f.box(f.stone,0,7.95,3.2,0.2,0.07,1);
    for(const s of sides){
      f.pilaster(s*3.55,0.48,6.6,0.4);
      f.box(f.stone,s*4.34,3.84,1.08,0.2,0.07,1);
    }
    if(f.detail>=2) bays(f,1.7,x=>f.box(f.stone,x,6.93,0.4,0.3,0.08,0));
  }}},dressedLights);
  // South corner of the west front, inside the single church outline.
  const tower=inset(p,0,1,5.42,5.56,0.05,5.62);
  shell(g,shape(p,tower),8.65,0,axis,{},f=>{
    band(f,2.16,0.47);
    f.opening(0,3.38,2.16,2.61,1.19,true);
    for(const s of sides) f.pilaster(s*1.73,2.69,5.19,0.38);
    cornice(f,8.07);
    // Ember R6: a sill under the tower light, corner strips, a
    // plinth course and corbels below the tower cornice.
    f.box(f.stone,0,3.11,2.5,0.2,0.07,1);
    for(const s of sides) f.box(f.stone,s*(f.half-0.3),0.25,0.36,8.2,0.09,1);
    band(f,0.28,0.4);
    if(f.detail>=2) bays(f,1.5,x=>f.box(f.stone,x,7.69,0.36,0.3,0.08,0));
  },{lift:10.34,palette:flat});
  cap(g,'trim',tower,[[18.99,1],[19.36,0.81],[19.56,0.87],[24,0]]);
}

function almeida(g,p){
  shell(g,p,16.43,0,[1,0],{},f=>{
    band(f,1.04,0.47);
    for(const s of sides) f.pilaster(s*2,1.53,14.23,0.54);
    if(f.edge===1) f.opening(0,0.48,1.23,2.14,0.63,true);
    else f.opening(0,4.13,0.43,1.62,0.21);
    band(f,6.82,0.34);
    clock(f,9.11,1.47,'trim','detail');
    band(f,10.99,0.36);
    f.opening(0,11.67,2.42,2.35,1.18,true);
    f.box('trim',0,13.04,0.91,0.88,0.23,1);
    f.box('trim',0,12.88,1.23,0.18,0.17,1);
    f.box('trim',0,13.9,0.18,1.38,0.21,1);
    cornice(f,15.92);
    // Ember s0 r54: a granite plinth course at the foot of the
    // sandstone shaft, dressed sills under the shaft slit and the
    // bell opening with inner strips flanking both, a ledge under
    // the clock dial, threshold steps at the door face and corbels
    // carrying the crowning cornice at close range.
    band(f,0.32,0.42);
    f.box(f.stone,0,11.4,2.85,0.2,0.07,1);
    f.box(f.stone,0,7.3,2.4,0.18,0.07,1);
    for(const s of sides) f.box(f.stone,s*1.55,11.55,0.22,2.6,0.07,1);
    if(f.edge===1){
      f.box(f.stone,0,0.03,2.0,0.2,0.07,1);
      f.box(f.stone,0,0.22,1.6,0.17,0.05,1);
    }else{
      f.box(f.stone,0,3.86,0.95,0.2,0.07,1);
      for(const s of sides) f.box(f.stone,s*0.55,4.02,0.18,1.92,0.07,1);
    }
    if(f.detail>=2) bays(f,1.6,x=>f.box(f.stone,x,15.5,0.36,0.3,0.08,0));
  },{palette:flat});
  cap(g,'roof',p.rings[0],[[16.43,1],[16.84,0.8],[17.72,0.68],[18.54,0.37],[18.87,0.12],[19.5,0]]);
}

function lettering(f){
  const strokes={T:'0020 1013',E:'20000323 0121',A:'031023 0222',R:'030020211123',O:'0003232000',
    V:'001320',I:'1013',N:'03002320',S:'200001212303'};
  const text='TEATRO AVEIRENSE';
  for(let i=0;i<text.length;i++){
    if(text[i]===' ') continue;
    for(const path of strokes[text[i]].split(' ')){
      const pts=path.match(/../g).map(([a,b])=>[(i-7.5)*0.84+(a-1)*0.254,13.26-b*0.31]);
      for(let j=1;j<pts.length;j++){
        const [x,y]=pts[j-1],[u,v]=pts[j],len=Math.hypot(u-x,v-y);
        const edge=d=>[[x+d*(v-y)/len,y-d*(u-x)/len],[u+d*(v-y)/len,v-d*(u-x)/len]];
        f.ribbon('detail',edge(-0.066),edge(0.066),0.073,false,1);
      }
    }
  }
}

function aveirense(g,p){
  shell(g,p,14.32,0,[1,0],{7:{draw(f){
    for(const x of [-4,0,4]){
      f.opening(x,1.18,2.58,2.97);
      f.opening(x,5.26,2.75,4.37,1.38);
      for(const s of sides) f.box('trim',x+s*0.49,5.26,0.1,5.48,0.16,1);
      for(let i=1;i<=4;i++) f.box('trim',x,5.26+i,2.74,0.08,0.12,0);
      // Ember R2: keystones over the tall front arches and dressed
      // thresholds at the three ground openings.
      f.box(f.stone,x,10.82,0.36,0.72,0.06,1);
      f.box(f.stone,x,0.2,3.3,0.3,0.07,1);
    }
    // Poster cases fill the piers between the ground openings, and an
    // iron balcony serves the central upper window.
    for(const s of sides){
      f.box(f.dark,s*2.02,1.35,1.15,2.2,0.2);
      f.box(f.stone,s*2.02,3.58,1.4,0.18,0.09,1);
    }
    balcony(f,0,5.0,4.6);
    f.box('trim',0,4.37,15.73,0.48,0.018);
    for(const s of sides){
      f.pilaster(s*9.65,1.17,12.34,0.66);
      f.box('trim',s*7.58,5.26,2.15,5.91,0.23);
      f.box(f.stone,s*7.58,5.02,2.6,0.22,0.09,1);
      const x=s*7.58;
      f.ribbon('stone',[[x-0.86,5.6],[x,6.35],[x+0.86,5.6]],
        [[x-0.31,9.83],[x,10.36],[x+0.31,9.83]],0.13);
    }
    band(f,11.61,0.32);
    lettering(f);
    cornice(f,13.81);
    // Ember s0 r80: dressed imposts at the springing of the three tall
    // front arches, lintel hoods over the ground openings, a continuous
    // sill course under the upper arches, rusticated corner quoins,
    // outer archivolt jambs and crown blocks, balcony consoles and
    // relief roundels on the piers, following the 1881 theatre front.
    for (const x of [-4, 0, 4]) for (const s of sides)
      f.box(f.stone, x + s * 1.60, 9.43, 0.34, 0.24, 0.10, 1);
    for (const x of [-4, 0, 4]) f.box(f.stone, x, 4.16, 3.18, 0.22, 0.075, 1);
    f.box(f.stone, 0, 5.08, 15.4, 0.18, 0.085, 1);
    for (const s of sides) for (let j = 0; j < 8; j++)
      f.box(f.stone, s * (f.half - 0.12), 0.35 + j * 1.33, j % 2 ? 0.42 : 0.56, 0.55, 0.075, 0);
    for (const x of [-4, 0, 4]) {
      for (const s of sides) f.box(f.stone, x + s * 1.62, 5.45, 0.13, 4.0, 0.095, 0);
      f.box(f.stone, x, 10.83, 0.58, 0.22, 0.085, 0);
    }
    for (const s of sides) f.box(f.stone, s * 2.58, 4.6, 0.24, 0.38, 0.09, 0);
    for (const x of [-6, -2, 2, 6]) f.box(f.stone, x, 9.79, 0.36, 0.36, 0.08, 0);
  }}},f=>{
    cornice(f,13.81);
    bays(f,4.56,(x,w)=>{
      for(const y of [5.29,9.62]) f.opening(x,y,1.44,2.61);
      // Stone pilaster strips and sills articulate the long side fronts.
      f.box(f.stone,x-w/2+0.22,0.3,0.5,12.9,0.09,1);
      f.box(f.stone,x,5.05,1.95,0.2,0.09,1);
      // Ember s0 r80: dressed lintel blocks over both side window rows
      // and capital slabs on the side pilaster strips at close range.
      f.box(f.stone,x,7.9,0.72,0.17,0.075,0);
      f.box(f.stone,x,12.23,0.72,0.17,0.075,0);
      f.box(f.stone,x-w/2+0.22,12.95,0.68,0.25,0.08,0);
    });
  },{palette:flat});
  const stage=inset(p,7,0,14.32,10.72,21.39);
  shell(g,shape(p,stage),2.79,0.8,[0.47,0.88],{},f=>{
    band(f,2.19,0.31);
    bays(f,2.93,(x,w)=>{
      f.box('detail',x,0.72,1.29,0.48);
      f.box(f.stone,x,0.48,1.7,0.18,0.08,1);
    });
  },{lift:14.21});
}

function anto(g,p){
  function face(f){
    band(f,9.24,0.28);
    if(f.edge===3) f.opening(0,1.89,1.46,2.18,0.94,true);
    else f.opening(0,2.73,0.41,1.24,0.27);
    f.opening(0,6.42,1.07,1.59,0.74);
    for(const s of sides){
      f.opening(s*1.28,9.94,1.06,1.43,0.63);
      f.box('trim',s*1.28,10,0.09,1.82,0.11,0);
    }
    cornice(f,12.14);
    // Ember s0 r52: a permanent plinth course, a string course between
    // the shaft slit and the mid light, corner strips, dressed sills
    // under the mid and twin upper lights, threshold steps at the
    // south door and corbels carrying the crowning cornice.
    band(f,0.35,0.38);
    f.box(f.stone,0,5.35,2*f.half,0.22,0.08,1);
    for(const s of sides) f.box(f.stone,s*(f.half-0.3),0.3,0.36,8.6,0.09,1);
    f.box(f.stone,0,6.14,1.85,0.2,0.07,1);
    for(const s of sides) f.box(f.stone,s*1.28,9.66,1.45,0.18,0.07,1);
    if(f.edge===3){
      f.box(f.stone,0,1.48,2.3,0.22,0.07,1);
      f.box(f.stone,0,1.7,1.8,0.16,0.05,1);
    } else f.box(f.stone,0,2.45,0.85,0.18,0.07,1);
    if(f.detail>=2) bays(f,1.6,x=>f.box(f.stone,x,11.72,0.4,0.32,0.08,0));
  }
  shell(g,p,12.72,0,[1,0],{1:{span:2,draw:face},4:{span:3,draw:face}},face,
    {pointed:true,palette:flat});
  // Keep the small deviations along both long eaves of the survey.
  cap(g,'roof',p.rings[0],[[12.72,1],[14.4,0]]);
}

const models={
  'santa-maria-dos-olivais-tomar':olivais,
  'santuario-da-encarnacao-leiria':encarnacao,
  'igreja-matriz-da-golega':golega,
  'torre-do-relogio-de-almeida':almeida,
  'teatro-aveirense':aveirense,
  'torre-de-anto':anto,
};

export const thirdPass=Object.fromEntries(Object.entries(models).map(([id,draw])=>[
  id,withRanges((g,[p])=>{
    g.geographicElevation=true;
    draw(g,{...p,vertexGround:[0.18-p.foundation]});
  }),
]));
