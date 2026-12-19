import { round13 } from './w344-r13-data.js';
import { shell, withRanges } from './w344-faces.js';
import { archivolts, band, bays, wheel } from './w344-round3.js';
import { bells, cornice } from './w344-round4.js';
import { clock } from './w344-round5.js';
import { pediment } from './w344-round6.js';

const sides=[-1,1];
const shape=(p,ring)=>({...p,rings:[ring]});
const interpolate=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const allFaces=(ring,draw)=>Object.fromEntries(ring.map((_,i)=>[i,{draw}]));

// Profiles are relative to the centre of each roof. Use the actual wall
// corners for the first course so there is no seam under a hip or dome.
export function cap(g,key,ring,profile){
  const centre=[0,1].map(i=>ring.reduce((sum,v)=>sum+v[i],0)/ring.length);
  const row=([h,r])=>ring.map(v=>{
    const [x,z]=interpolate(centre,v,r);
    return [x,h,z];
  });
  let a=row(profile[0]);
  for(const entry of profile.slice(1)){
    const b=row(entry);
    for(let i=0;i<ring.length;i++){
      const j=(i+1)%ring.length;
      if(entry[1]) g.quad(key,a[i],a[j],b[j],b[i]);
      else g.triangle(key,a[i],a[j],b[i]);
    }
    a=b;
  }
}

function figueira(g,p){
  const r=p.rings[0];
  const base=r.map(v=>v.map(n=>n*0.94));
  // Bow the seaward face towards the surveyed west edge.
  const west=[0,0.25,0.5,0.75,1].map(t=>{
    const s=0.76+0.24*Math.sin(Math.PI*t);
    return interpolate(base[3],base[0],t).map((v,i)=>i?v:v*s);
  });
  const shaft=[west[4],base[1],base[2],...west.slice(0,4)];
  shell(g,shape(p,shaft),14.66,0,[1,0],{0:{draw:blocks},2:{draw:blocks},1:{draw(f){
    f.box('detail',0,0.34,0.87,2.1,0.23);
    f.box('trim',0,3.2,0.52,10.44,0.12);
  }}},null,{margin:0.25});
  function blocks(f){
    for(let j=0;j<7;j++){
      f.box('trim',0,3.12+j*1.52,1.08,0.98,0.035);
      f.box('detail',0,3.23+j*1.52,0.59,0.62,0.022,1);
    }
  }
  g.box('stone',0,14.53,0,1.29,3.06,1.29);
  shell(g,p,2.54,0,[1,0],allFaces(r,f=>{
    clock(f,1.27,0.94,'trim','detail');
    band(f,0.19,0.14);
    band(f,2.22,0.11);
    for(const s of sides) f.box('trim',s*0.96,0.46,0.06,1.61,0.08,0);
  }),null,{margin:0.24,lift:17.46,palette:['stone','trim','stone','detail']});
}

function cathedral(g,p,tiled){
  const edge=tiled?11:0, r=p.rings[0], a=r[edge],b=r[edge+1];
  const len=Math.hypot(b[0]-a[0],b[1]-a[1]);
  const dx=(b[0]-a[0])/len,dz=(b[1]-a[1])/len;
  const eave=tiled?12.4:14.25;
  const front=f=>{
    band(f,0.29,0.51);
    band(f,6.53,0.41);
    cornice(f,eave-0.58);
    for(const s of sides){
      f.pilaster(s*(f.half-0.5),0.73,eave-1.42,0.64);
      f.pilaster(s*3.09,0.71,eave-1.31,0.48);
      if(tiled){
        f.box('trim',s*6.92,1.6,2.04,3.43,0.21);
        f.box('detail',s*6.92,1.83,1.56,2.95,0.18);
        f.opening(s*6.92,7.56,1.57,2.38,0.81);
        // Ember R5 (Cortegaça tiled front only): a granite sill under
        // the side panel and under its upper light.
        f.box(f.stone,s*6.92,1.32,2.35,0.2,0.07,1);
        f.box(f.stone,s*6.92,7.28,2.05,0.2,0.07,1);
      }else{
        const x=s*5.42;
        f.opening(x,0.32,2.19,3.76,0,true);
        const line=[[x-1.71,4.52],[x,5.63],[x+1.71,4.52]];
        f.ribbon('trim',line,line.map(([u,v])=>[u,v+0.34]),0.058);
        f.opening(x,8.04,2.01,3.21,0.75);
        f.box('trim',x,7.59,2.83,0.34,0.06);
        // Ember R3 (Castelo Branco only): granite thresholds under the
        // side portals, sills under the upper side lights, and an
        // intermediate pilaster dividing the long west frontage.
        f.box(f.stone,x,0.03,2.7,0.26,0.07,1);
        f.box(f.stone,x,0.24,2.1,0.16,0.05,1);
        f.box(f.stone,x,7.76,2.4,0.24,0.08,1);
        f.pilaster(s*8.6,0.7,eave-2.1,0.46);
      }
    }
    archivolts(f,0.32,3.14,3.42,1.54,3);
    if(tiled) {
      pediment(f,5.46,5.38,0.91);
      wheel(f,9.37,1.68,10);
      // Ember R5 (Cortegaça tiled front only): granite threshold
      // steps at the portal, a ledge under the rose, pilasters
      // flanking the archivolt and corbels below the front cornice.
      f.box(f.stone,0,0.03,4.4,0.26,0.07,1);
      f.box(f.stone,0,0.24,3.6,0.18,0.05,1);
      f.box(f.stone,0,7.42,4.0,0.2,0.07,1);
      for(const s of sides) f.pilaster(s*2.15,0.3,5.6,0.4);
      if(f.detail>=2) bays(f,1.8,x=>f.box(f.stone,x,eave-1.15,0.44,0.32,0.08,0));
    }else{
      for(const s of sides){
        const line=[[s*2.39,5.18],[s*1.64,5.89],[s*0.69,6.14]];
        f.ribbon('trim',line,line.map(([u,v])=>[u,v+0.27]),0.07);
      }
      f.opening(0,8.01,1.96,2.91,0.99);
      f.box('trim',0,8.08,0.75,1.78,0.14);
      f.box('trim',0,9.83,0.47,0.5,0.13,1);
      wheel(f,14.96,0.98,8);
      // Ember R3 (Castelo Branco only): threshold steps at the great
      // west portal, a sill under the central upper light, pilasters
      // flanking the archivolt and corbels below the front cornice.
      f.box(f.stone,0,0.03,4.4,0.26,0.07,1);
      f.box(f.stone,0,0.24,3.5,0.18,0.05,1);
      f.box(f.stone,0,7.74,2.4,0.24,0.08,1);
      for(const s of sides) f.pilaster(s*2.15,0.3,5.6,0.4);
      if(f.detail>=2) bays(f,1.8,x=>f.box(f.stone,x,eave-1.15,0.44,0.32,0.08,0));
    }
    pediment(f,eave-0.06,tiled?9:11.42,2.47);
  };
  shell(g,p,eave,3.82,[dz,-dx],{[edge]:{draw:front}},f=>{
    if(f.half<2.1) return;
    band(f,eave-0.63,0.36);
    bays(f,5.64,(x,step)=>{
      f.opening(x,eave-5.67,1.55,3.15,0.76);
      // Ember R3 (Castelo Branco only): sills under the nave lancets
      // and granite buttress strips between them on the side walls.
      if(!tiled){
        f.box(f.stone,x,eave-5.94,1.95,0.24,0.08,1);
        f.box(f.stone,x-step/2+0.3,0.3,0.55,eave-1.3,0.09,1);
      }
      // Ember R5 (Cortegaça only): the same granite dressings on the
      // azulejo nave walls, set between the tile fields.
      if(tiled){
        f.box(f.stone,x,eave-5.94,1.95,0.24,0.08,1);
        if(step>3) f.box(f.stone,x-step/2+0.3,0.3,0.45,eave-1.5,0.09,1);
      }
    });
  });
  for(const s of sides){
    const w=tiled?3.92:6.84, h=tiled?19.3:24.11;
    const start=s<0?0.28:len-w-0.28;
    const ring=[[0,0],[w,0],[w,w],[0,w]].map(([u,d])=>[
      a[0]+dx*(u+start)+dz*(d+0.16),a[1]+dz*(u+start)-dx*(d+0.16)]);
    const lift=eave-0.51;
    shell(g,shape(p,ring),h-lift,0,[1,0],{},f=>{
      if(!tiled) f.opening(0,1.05,1.28,1.73,0.65);
      // Ember R3 (Castelo Branco only): a sill under the lower tower
      // light and corner pilasters dress the paired belfry shafts.
      if(!tiled){
        f.box(f.stone,0,0.79,1.6,0.22,0.08,1);
        for(const s of sides) f.pilaster(s*(f.half-0.32),0.25,h-lift-6.2,0.38);
      }
      // Ember R5 (Cortegaça only): a sill under the bell opening and
      // corner strips on the azulejo-clad tower shafts.
      if(tiled){
        f.box(f.stone,0,h-lift-4.89,1.9,0.2,0.07,1);
        if(f.half>1.2) for(const s of sides) f.box(f.stone,s*(f.half-0.32),0.25,0.38,Math.max(0.6,h-lift-6.0),0.09,1);
      }
      bells(f,h-lift-5.75);
      band(f,h-lift-0.55,0.27);
    },{lift,margin:0.31});
    cap(g,'trim',ring,tiled?[[h,1],[h+0.67,0.79],[25.15,0.09],[26,0]]:
      [[h,1],[h+0.61,0.82],[26.58,0.69],[27.72,0.29],[29,0]]);
  }
}

function astoria(g,p){
  const r=p.rings[0];
  function bay(f,x,narrow){
    const w=narrow?1.03:1.55;
    f.box('detail',x,0.36,w+0.38,3.72,0.27);
    // Ember R6: a dressed stone threshold at every ground-floor bay
    // of the hotel frontage.
    f.box(f.stone,x,0.08,w+0.55,0.22,0.07,1);
    for(const y of [5.24,9.26,13.28]){
      f.box('detail',x,y,w,2.72,0.3);
      f.box('trim',x,y-0.24,w+0.37,0.23,0.06);
      // Ember R6: a deeper stone sill below each piano-nobile window.
      if(y===5.24) f.box(f.stone,x,y-0.36,w+0.55,0.2,0.07,1);
      f.box('trim',x,y+2.72,w+0.37,0.19,0.11,1);
      f.box('trim',x,y,0.087,2.72,0.19,0);
      if(y===5.24||narrow){
        f.box('detail',x,y+0.83,w+0.31,0.105,0.045,1);
        for(const t of [-0.38,0,0.38]) f.box('detail',x+t*w,y,0.066,0.85,0.055,0);
      }
    }
  }
  shell(g,p,17.41,0,[1,0],allFaces(r,f=>{
    band(f,4.32,0.43);
    band(f,16.58,0.46,0.054);
    // Ember R6: corbels carry the top band, and corner pilasters
    // close the narrow faces of the mansard block.
    if(f.detail>=2) bays(f,2.4,x=>f.box(f.stone,x,16.18,0.4,0.3,0.08,0));
    if(f.half<1.6){
      bay(f,0,true);
      for(const s of sides) f.pilaster(s*(f.half-0.28),0.3,16.0,0.3);
    }
    else bays(f,3.32,(x,w)=>{
      bay(f,x,false);
      f.pilaster(x+0.41*w,4.78,11.67,0.26);
    });
  }),null,{margin:0.27});
  cap(g,'roof',r,[[17.41,1],[20.82,0.81],[21.06,0]]);
  // The river corner has its own round drum and zinc-coloured cupola.
  const turret=Array.from({length:16},(_,i)=>[8.94+3.46*Math.sin(i*Math.PI/8),8.48+3.46*Math.cos(i*Math.PI/8)]);
  shell(g,shape(p,turret),4.56,0,[1,0],allFaces(turret,f=>{
    f.box('detail',0,1.08,0.73,2.36,0.19);
    band(f,3.81,0.39);
    // Ember R6: a sill under the turret light and a corbel below the
    // turret band of the rounded river corner.
    f.box(f.stone,0,0.8,1.05,0.2,0.07,1);
    if(f.detail>=2) f.box(f.stone,0,3.43,0.34,0.3,0.08,0);
  }),null,{lift:17.28,margin:0.13});
  cap(g,'roof',turret,[[21.84,1],[22.97,0.93],[24.19,0.71],[25.01,0.32],[25.5,0]]);
}

function leiria(g,p){
  shell(g,p,17.48,0,[1,0],{},f=>{
    band(f,1.26,0.59);
    band(f,9.41,0.57);
    for(const s of sides) f.pilaster(s*2.68,1.82,7.61,0.71);
    for(const y of [3.58,6.46]) f.opening(0,y,0.58,1.32);
    bells(f,10.89);
    cornice(f,16.91);
    // Ember s0 r52: a permanent plinth course at the foot of the
    // lioz bell tower, dressed sills and lintels framing both shaft
    // slits, inner strips flanking the slits, a string course
    // between them, jamb strips beside the bell opening and corbels
    // carrying the crowning cornice at close range.
    band(f,0.35,0.4);
    for(const y of [3.58,6.46]){
      f.box(f.stone,0,y-0.28,1.05,0.18,0.07,1);
      f.box(f.stone,0,y+1.32,1.05,0.16,0.07,1);
    }
    for(const s of sides){
      f.box(f.stone,s*0.62,3.3,0.22,4.4,0.08,1);
      f.box(f.stone,s*1.25,12.03,0.2,2.13,0.07,1);
    }
    f.box(f.stone,0,5.25,2*f.half,0.22,0.08,1);
    if(f.detail>=2) bays(f,2.2,x=>f.box(f.stone,x,16.45,0.4,0.32,0.08,0));
  });
  cap(g,'trim',p.rings[0],[[17.48,1],[17.95,0.84],[19.63,0.51],[20.48,0.15],[21,0]]);
}

function formoso(g,p){
  function platform(f){
    band(f,0.26,0.67);
    band(f,4.92,0.36);
    band(f,8.46,0.33);
    bays(f,4.67,(x,w)=>{
      f.opening(x,0.31,1.51,3.1,0.59);
      f.opening(x,5.65,1.3,1.94);
      const u=x+w*0.27;
      f.box('trim',u,1.23,w*0.32,2.47,0.28);
      f.box('trim',u,3.7,w*0.22,0.34,0.26);
      f.box('stone',u,1.38,w*0.28,0.1,0.15,1);
      f.box('stone',u,3.47,w*0.28,0.1,0.15,0);
    });
  }
  shell(g,p,9,2.5,[1,0.0275],{0:{span:2,draw:platform},7:{span:2,draw:platform}},f=>{
    band(f,4.92,0.36);
    f.opening(0,0.31,1.79,3.46,0.63,true);
    f.opening(0,5.83,1.26,1.74);
  });
}

const builders=[figueira,(g,p)=>cathedral(g,p,false),astoria,(g,p)=>cathedral(g,p,true),leiria,formoso];
export const regionalModels=Object.fromEntries(round13.map(([id],index)=>[
  id,withRanges((g,[p])=>{
    g.geographicElevation=true;
    builders[index](g,{...p,vertexGround:[0.18-p.foundation]});
  }),
]));
