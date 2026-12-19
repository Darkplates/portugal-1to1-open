import { shell, withRanges } from './w344-faces.js';
import { archivolts, band, bays, balcony } from './w344-round3.js';
import { cornice } from './w344-round4.js';
import { crown } from './w344-round9.js';
import { cap } from './w344-round13.js';
import { inset } from './w344-round14.js';
import { liftArenaMasonry } from './w344-r27-nazare.js';

const sides=[-1,1];
const shape=(p,ring)=>({...p,rings:[ring]});
const flat=['stone','trim','stone','detail'];

// Reading room behind the curved Ria screen. Recess the complete wave
// so its crests and both returns stay behind the surveyed chord.
function library(g,p){
  function stack(f){
    for(const y of [1.32,5.08,8.84]){
      bays(f,4.38,(x,w)=>{
        f.box('detail',x,y,w-0.65,1.81,0.28);
        f.box('trim',x,y-0.13,w-0.34,0.17,0.15,1);
        f.box('trim',x,y,0.11,1.81,0.14,0);
      });
    }
    // Ember S0 R56 (Aveiro library): a plinth course at the foot of
    // the stacks, a string course above the top row and corbels
    // carrying it at close range.
    f.box('trim',0,0.25,2*f.half,0.45,0.08,1);
    f.box('trim',0,12.6,2*f.half,0.25,0.07,1);
    if(f.detail>=2 && f.half>3) bays(f,2.4,x=>f.box('trim',x,12.15,0.4,0.32,0.09,0));
  }
  shell(g,p,15.1,0,[1,1],{
    10:{span:2,recess:1.75,draw(f){
      // The Ria elevation is a freestanding brick screen. Narrow slits
      // retain the horizontal reading-room views behind its two lobes.
      const slots=[[2.45,.64],[6.68,.74],[10.49,.91]];
      for(const [y,height] of slots) f.box('detail',0,y,2*f.half,height,1.63);
      const n=28;
      const curve=i=>0.12+1.18*(0.5+0.5*Math.cos(i*4*Math.PI/n));
      const v=(i,y,d)=>f.point((2*i/n-1)*f.half,y,d);
      for(let i=0;i<n;i++){
        for(const [y,h] of [[.18,2.27],[3.09,3.59],[7.42,3.07],[11.4,3.45]]){
          const a=curve(i),b=curve(i+1);
          const u=2*f.half/n;
          g.quad('stone',v(i,y,a),v(i+1,y,b),v(i+1,y+h,b),v(i,y+h,a),
            [[i*u/2.5,y/2.5],[(i+1)*u/2.5,y/2.5],
              [(i+1)*u/2.5,(y+h)/2.5],[i*u/2.5,(y+h)/2.5]]);
          for(const k of [y,y+h]) g.quad('trim',v(i,k,a),v(i+1,k,b),v(i+1,k,1.75),v(i,k,1.75));
          if(i===0||i===n-1){
            const j=i===0?0:n;
            g.quad('stone',v(j,y,curve(j)),v(j,y+h,curve(j)),v(j,y+h,1.75),v(j,y,1.75));
          }
        }
      }
    }},
    20:{recess:1.56,draw(f){
      // White concrete canopy framing the elevated campus entry.
      f.box('detail',0,2.24,2*f.half,1.52,1.29);
      bays(f,2.26,x=>f.box('trim',x,2.24,0.18,1.52,1.08));
      f.box('trim',0,3.75,2*f.half,0.46,0.05);
      f.box('trim',0,1.94,2*f.half,.30,.15);
      // Ember S0 R56 (Aveiro library entry): corbel brackets under
      // the white concrete canopy at close range.
      if(f.detail>=2) bays(f,2.26,x=>f.box('trim',x,3.28,0.34,0.42,0.55,0));
      for(const y of [6.22,10.05]){
        f.box('detail',0,y,2*f.half-3,1.53,1.03);
        // Ember swarm R80 (Aveiro library entry): white transoms divide
        // both upper ribbon lights and a projecting sill grounds each one.
        bays(f,2.26,x=>f.box('trim',x,y,0.14,1.53,0.09,1));
        f.box('trim',0,y-0.15,2*f.half-2.8,0.17,0.08,1);
      }
      // Ember swarm R80: plinth and string courses continue the reading
      // room's white dressings across the entrance canopy front.
      f.box('trim',0,0.25,2*f.half,0.45,0.08,1);
      f.box('trim',0,12.6,2*f.half,0.25,0.07,1);
    }},
    23:{draw(f){
      for(const y of [1.12,4.89,8.65]){
        f.box('detail',0,y,2*f.half-1,1.89,0.31);
        f.box('trim',0,y-0.21,2*f.half-0.54,0.25,0.09);
        bays(f,2.63,x=>f.box('trim',x,y,0.15,1.89,0.13,1));
        // Ember S0 R56 (Aveiro library): a deeper sill under each
        // glazed row of the rear elevation.
        f.box('trim',0,y-0.45,2*f.half-0.3,0.18,0.07,1);
        // Ember swarm R80: a white lintel band caps each glazed ribbon.
        f.box('trim',0,y+1.89,2*f.half-1.4,0.14,0.09,1);
      }
      // Ember S0 R56 (Aveiro library rear): plinth and string
      // courses with corbels under the string course.
      f.box('trim',0,0.25,2*f.half,0.45,0.08,1);
      f.box('trim',0,12.6,2*f.half,0.25,0.07,1);
      if(f.detail>=2) bays(f,2.4,x=>f.box('trim',x,12.15,0.4,0.32,0.09,0));
      // Ember swarm R80 (Aveiro library rear): a regular order of white
      // piers divides the long ribbon-window elevation into bays.
      bays(f,7.6,x=>f.box('trim',x,0.55,0.34,10.4,0.10,1));
    }},
  },stack);
  for(const u of [-15,-7.5,0,7.5,15]){
    for(const d of [4,11,18]){
      const [x,z]=inset(p,10,12,0,0,d,u)[0];
      g.cylinder('trim',x,15.08,z,1.62,0.79,12,0.83);
      g.cylinder('detail',x,15.87,z,1.32,0.33,12,0.7);
    }
  }
}

// Rectilinear hip lines for the two wings on either side of the bend.
function hip(g,r,y,h){
  const at=i=>[r[i][0],y,r[i][1]];
  const ridge=(a,b)=>a.map((v,i)=>i===1?y+h:v*0.86+b[i]*0.14);
  const mid=(i,j)=>at(i).map((v,k)=>(v+at(j)[k])/2);
  const a=mid(0,3), b=mid(1,2), l=ridge(a,b), t=ridge(b,a);
  g.quad('roof',at(0),at(1),t,l);
  g.quad('roof',at(2),at(3),l,t);
  g.triangle('roof',at(3),at(0),l);
  g.triangle('roof',at(1),at(2),t);
}

function sanatorium(g,p){
  function rooms(f){
    const loggia=[18,27,36,37,42,44].includes(f.edge);
    band(f,6.77,0.41);
    band(f,18.75,0.34);
    // Ember R2: granite pilaster strips between the ward windows on
    // the closed fronts.
    bays(f,4.26,(x,w)=>{
      for(const y of [7.73,11.58,15.43]){
        const width=Math.min(w-0.52,loggia?2.74:1.46);
        f.box('detail',x,y,width,2.49,0.31);
        if(f.detail) f.box('trim',x,y-0.17,width+0.26,0.23,0.079,1);
        if(f.detail>=2 && y===11.58) f.box('stone',x,y,0.11,2.49,0.13,0);
        if(loggia) {
          f.box('trim',x,y+0.87,w,0.14,0.055);
          if(f.detail) for(const side of sides) if(y!==11.58 || side===1) f.box('trim',x+side*0.77,y,0.12,0.9,0.076,1);
          if(f.detail>=2) for(const side of sides) if(y!==11.58 || side===1) f.box('stone',x+side*w*0.25,y,0.1,2.49,0.12,0);
        }
      }
      if(loggia) f.box('trim',x-w/2+0.18,7.14,0.36,11.61,0.15);
      if(f.edge>=38 && f.edge<=49){
        f.box('detail',x,4.02,1.35,1.91,0.21);
        f.box('detail',x,0.89,1.35,1.91,0.21);
        f.box(f.stone,x,0.62,1.85,0.24,0.08,1);
        f.box(f.stone,x,3.75,1.85,0.24,0.08,1);
      }
    });
  }
  shell(g,{...p,y:-3.5},19.39,0,[1,0],{},rooms);
  for(const [i,j,w,d,offset,setback] of [[18,19,57,8.1,21,1.22],[37,38,42,8.4,0,0.38],
    [42,43,21,11.1,0,0.27],[42,43,19,7.9,20.5,4.18]]){
    hip(g,inset(p,i,j,w,d,setback,offset),15.89,2.92);
  }
  for(const [i,j,w] of [[17,18,8.82],[39,41,12.96],[45,46,8.14]]){
    const r=inset(p,i,j,w,7.44,0.19,i===45?-1.49:0);
    shell(g,shape({...p,footing:undefined},r),2.34,0,[1,0],{},f=>{
      bays(f,3.56,x=>f.opening(x,0.46,1.24,1.18));
    },{lift:15.79});
    cap(g,'roof',r,[[18.13,1],[20.5,0]]);
  }
}

function cardiga(g,p){
  function front(f){
    band(f,4.38,0.31);
    band(f,8.46,0.39);
    bays(f,4.94,(x,w)=>{
      for(const y of [1.01,5.16]){
        f.box('detail',x,y,1.55,2.38,0.29);
        if(f.detail) for(const s of sides) f.box('trim',x+s*0.86,y,0.18,2.4,0.13,1);
        f.box('trim',x,y+2.38,2.17,0.24,0.11);
        if(f.detail) f.box('trim',x,y-0.18,2.05,0.18,0.07,1);
        if(f.detail>=2) f.box('stone',x,y+1.23,1.55,0.09,0.14,0);
        // Ember s0-r58 (Cardiga secondary fronts): a deeper sill
        // lip stepped below the existing sill of the upper row.
        if(y>3) f.box('trim',x,y-0.42,2.3,.2,.06,1);
      }
    });
    // Ember s0-r58: a plinth course and corbels under the top band.
    f.box('trim',0,.22,2*f.half,.42,.08,1);
    // Ember s0-r62 (Cardiga secondary fronts): continuous sill
    // and lintel courses tie the window rows together.
    f.box('trim',0,.8,2*f.half,.16,.07,1);
    f.box('trim',0,7.85,2*f.half,.18,.07,1);
    if(f.detail>=2) bays(f,3.4,x=>f.box('trim',x,7.98,.38,.34,.08,0));
  }
  shell(g,p,9.13,0,[1,0],{3:{draw(f){
    archivolts(f,0.25,3.92,2.42,1.97,3);
    // The Quinta's principal entrance is Manueline. The second rolled
    // moulding and its shoulder stops give the portal a deeper stone profile.
    const southRoll=[[-2.25,2.65],[-1.88,3.69],[-1.21,4.52],[0,4.96],
      [1.21,4.52],[1.88,3.69],[2.25,2.65]];
    f.ribbon('trim',southRoll,southRoll.map(([x,y])=>[x*1.08,y+.12]),.15);
    for (const sign of sides) {
      f.box('trim',sign*2.35,.27,.15,2.39,.16);
      f.box('trim',sign*2.35,.24,.31,.34,.15,1);
      f.box('trim',sign*2.35,2.53,.32,.24,.15,1);
    }
    for(const s of sides) for(const x of [5.36,9.21]){
      f.opening(x*s,1.17,1.36,2.34);
      f.opening(x*s,5.21,1.56,2.31);
    }
    f.opening(0,5.72,2.12,2.12);
    balcony(f,0,5.48,4.17);
    band(f,8.54,0.29);
    f.box('trim',0,8.82,2*f.half,.13,.16);
    // Ember s0-r58 (Cardiga Manueline front): threshold steps at
    // the archivolt portal, a keystone over its crown, sills under
    // the flanking lights, division strips between the bays, a
    // plinth course, corbels under the balcony slab at close
    // range and corbels under the top band.
    f.box('trim',0,.02,4.8,.22,.06,1);
    if(f.detail>=2) f.box('trim',0,.22,4.2,.16,.05,0);
    f.box('trim',0,4.55,.5,.62,.07,1);
    for(const s of sides) for(const x of [5.36,9.21]) {
      f.box('trim',s*x,.95,1.85,.2,.07,1);
      f.box('trim',s*x,4.99,2.05,.2,.07,1);
    }
    for(const s of sides) for(const x of [3.5,7.28])
      f.box('trim',s*x,.9,.4,7.8,.08,1);
    // Ember s0-r62 (Cardiga Manueline front): a keystone over
    // the central upper light, lintel lips over the flanking
    // upper lights and cheeks grounding the portal steps.
    f.box('trim',0,7.6,.4,.55,.07,1);
    for(const s of sides) for(const x of [5.36,9.21])
      f.box('trim',s*x,7.56,1.95,.18,.07,1);
    if(f.detail>=2) for(const s of sides) f.box('trim',s*2.65,.02,.5,.3,.06,0);
    f.box('trim',0,.18,2*f.half,.42,.09,1);
    if(f.detail>=2) {
      for(const s of sides) f.box('trim',s*1.55,5.08,.34,.4,.1,0);
      bays(f,1.9,x=>f.box('trim',x,8.05,.38,.34,.08,0));
    }
  }}},front,{court:f=>{
    bays(f,4.56,(x,w)=>{
      arch(f,x,0.29,w-0.86,2.42,1.47,'round');
      f.box('detail',x,5.34,1.43,2.18,0.28);
      // Ember s0-r58 (Cardiga courts): a sill under each upper
      // court light and a keystone over each ground arch.
      f.box('trim',x,5.08,1.75,.2,.07,1);
      f.box('trim',x,3.95,.42,.55,.07,1);
      // Ember s0-r62 (Cardiga courts): pier strips between the
      // ground arches.
      f.box('trim',x-w/2+0.18,.29,.36,4.2,.08,1);
    });
    band(f,4.41,0.33);
    f.box('trim',0,.2,2*f.half,.4,.08,1);
  }});
  // Separate ridges around the two measured courts. Coordinates run
  // along and inward from the long north wall (edge 7).
  const rect=(x,z,w,d)=>inset(p,7,8,w,d,z,x+w/2-54.07);
  for(const [x,z,w,d] of [[0.35,0.28,107.3,8.56],[0.31,32.61,64.9,11.3],
    [0.4,8.82,10.94,23.76],[20.56,8.83,7.59,23.73],[47.17,8.84,14.4,23.69],
    [61.6,22.58,46.05,13.2],[90.42,35.81,17.14,6.84]]){
    const r=rect(x,z,w,d);
    if(w<d) r.push(r.shift());
    hip(g,r,9.13,2.37);
  }
  const keep=shape(p,rect(56.48,34.92,8.14,8.57));
  shell(g,keep,5.94,0,[1,0],{},f=>{
    f.opening(0,2.67,1.52,1.72,0.81);
    cornice(f,5.51);
    // Ember s0-r58 (Cardiga keep): a sill under its lancet, corner
    // strips, a plinth course and corbels under the cornice.
    f.box(f.stone,0,2.42,2.0,.2,.07,1);
    // Ember s0-r62 (Cardiga keep): a keystone over the lancet
    // and a stepped sill lip below it at close range.
    f.box(f.stone,0,4.85,.36,.65,.07,1);
    if(f.detail>=2) f.box(f.stone,0,2.18,2.15,.16,.06,0);
    if(f.half>1.6) for(const s of sides) f.box(f.stone,s*(f.half-0.32),.3,.38,5.3,.08,1);
    f.box(f.stone,0,.2,2*f.half,.42,.08,1);
    if(f.detail>=2) bays(f,1.9,x=>f.box(f.stone,x,5.05,.36,.32,.08,0));
  },{lift:9.06,palette:flat});
  crown(g,keep,15,1);
  for(const [u,v] of [[3.46,3.52],[3.46,40.86],[104.42,3.59],[104.42,39.46]]){
    const [x,z]=rect(u,v,0,0)[0];
    const ring=Array.from({length:16},(_,i)=>[x+3.06*Math.cos(i*Math.PI/8),z-3.06*Math.sin(i*Math.PI/8)]);
    g.cylinder('stone',x,9.04,z,3.06,3.12,16,1);
    g.cylinder('trim',x,12.16,z,3.23,0.41,16,1);
    cap(g,'roof',ring,[[12.57,1],[13.46,0.91],[14.36,0.62],[14.96,0.21],[15.48,0]]);
  }
}

// Follow every chord of the actual arena. The steps grow outwards
// from the original inner boundary to the foot of the covered gallery.
function seating(g,p,scale,h,count){
  const ring=p.rings[1];
  const mid=[0,1].map(k=>ring.reduce((s,v)=>s+v[k],0)/ring.length);
  const grade=-p.foundation;
  const row=(i,y)=>ring.map(([x,z])=>[x+(x-mid[0])*scale*i/count,y,z+(z-mid[1])*scale*i/count]);
  const strip=(a,b,key)=>{
    for(let i=0;i<ring.length;i++) g.quad(key,a[i],a.at(i-1),b.at(i-1),b[i]);
  };
  for(let i=0;i<count;i++){
    const y=1.48+(h-1.48)*i/(count-1);
    strip(row(i,i?1.48+(h-1.48)*(i-1)/(count-1):grade),row(i,y),i?'stone':'trim');
    strip(row(i,y),row(i+1,y),'stone');
  }
  return row(count,0).map(([x,,z])=>[x,z]);
}

// Batch the upper arcade as one recessed panel per opening. The profile
// survives at every distance, with separate surrounds in the closer tiers.
function arch(f,x,y,w,h,rise,type){
  const n=type==='lobed'?8:4;
  const curve=d=>Array.from({length:n+1},(_,i)=>{
    const t=i*2/n-1;
    const arc=type==='pointed'?1-Math.abs(t)**1.62:
      Math.sqrt(1-t*t)*(type==='lobed'?0.83+0.17*Math.cos(3*Math.PI*t):1);
    return [x+t*(w/2+d),y+h+(rise+d)*arc];
  });
  const a=curve(0);
  f.ribbon('detail',a.map(([u])=>[u,y]),a,0.29);
  if(f.detail){
    f.ribbon('trim',a,curve(0.14),0.17,false,1);
    if(f.detail>1) for(const s of sides) f.box('trim',x+s*(w/2+0.07),y,0.14,h,0.16,1);
  }
}

function arena(g,p,nazare){
  const height=nazare?10.6:10.91, base=nazare?5.23:5.76;
  const court=seating(g,p,nazare?0.25:0.36,base,nazare?7:10);
  const faces={};
  if(nazare){
    p.rings[0].forEach((_,i)=>{
      if(i===36)return;
      faces[i]={draw(f){
        band(f,4.57,0.38);
        if(f.detail) f.box('trim',0,4.09,0.62,0.48,0.12,1);
        arch(f,0,6.12,1.21,1.81,1.01,'lobed');
        if(i%4===0) arch(f,0,0.24,1.72,2.57,0.93,'round');
        else if(i%2) arch(f,0,1.17,1.27,1.12,0.44,'round');
        f.box('trim',0,9.85,f.half*2-0.02,0.29,0.14);
        if(f.detail>1) f.box('trim',0,5.11,0.32,0.59,0.09,0);
      }};
    });
  }else{
    faces[23]={draw(f){
      archivolts(f,0.36,3.78,3.18,2.48,4,true);
      for(const s of sides){
        f.pilaster(s*4.83,0.31,10.03,0.72);
        f.opening(s*3.59,6.61,1.19,1.93,0.93);
        // Poster cases at street level flank the gate arch.
        f.box('detail',s*3.59,0.5,1.35,2.1,0.2,1);
        f.box('trim',s*3.59,2.66,1.55,0.15,0.09,1);
      }
      f.opening(0,7.47,1.51,1.01,0.97);
      cornice(f,10.4);
      f.box('trim',0,0.08,4.4,0.16,0.07,1);
      // Ember s0-r62 (Coliseu Figueirense gate front only): sills
      // under the three upper lights, a keystone over the gate
      // arch, pilaster base and capital slabs, corbels carrying
      // the cornice at close range and a wider threshold step.
      f.box('trim',0,7.25,2.0,.2,.08,1);
      f.box('trim',0,5.55,.44,.75,.09,1);
      for(const s of sides){
        f.box('trim',s*3.59,6.39,1.65,.2,.08,1);
        f.box('trim',s*4.83,.31,.95,.35,.08,1);
        f.box('trim',s*4.83,9.68,.95,.35,.08,1);
      }
      if(f.detail>=2){
        bays(f,2.4,x=>f.box(f.stone,x,9.85,.38,.4,.09,0));
        f.box(f.stone,0,0,5,.14,.06,0);
      }
    }};
    crown(g,p,height,1.59,false,[23],1.53);
  }
  shell(g,{...p,rings:[p.rings[0],court]},height,0,[1,0],faces,f=>{
    band(f,4.61,0.36);
    bays(f,3.89,(x,w)=>{
      arch(f,x,1.01,1.49,2.02,0.91,'pointed');
      arch(f,x,6.16,1.8,2.06,1.28,'pointed');
      f.box('trim',x,9.72,w,0.21,0.084,1);
      if(!nazare){
        // Figueira only: pier strips between the pointed arches and
        // corbels carrying the crown below the parapet.
        f.box('trim',x-w/2+0.2,1.01,0.32,8.1,0.1,1);
        if(f.detail) f.box('trim',x,10.18,0.36,0.46,0.12,0);
        f.box('detail',x-w/2+0.2,4.35,0.5,0.3,0.08,0);
        // Ember s0-r62 (Figueira arena only): sills under both
        // pointed arches and a keystone over the upper arch.
        // Ember s1-r70 (Figueira arena only): a matching keystone
        // closes the lower pointed street arcade of every bay.
        f.box(f.stone,x,0.8,1.85,.2,.08,1);
        f.box(f.stone,x,5.92,2.2,.2,.08,1);
        f.box(f.stone,x,8.95,.38,.7,.09,1);
        f.box(f.stone,x,3.38,.38,.68,.09,1);
      }
    });
  },{margin:0.27,minFace:2.4,pointed:!nazare,court:f=>{
    const n=nazare?1:2;
    const w=2*f.half/n;
    for(let i=0;i<n;i++){
      const x=(i-(n-1)/2)*w;
      arch(f,x,base+0.35,w-0.37,2.16,1.11,nazare?'lobed':'pointed');
      if(f.detail) f.box('detail',x,base+0.98,w,0.12,0.045,1);
      if(f.detail>1) f.box('detail',x,base+0.31,0.11,0.67,0.08,0);
    }
  }});
}

// Only the masonry perimeter survives at Bobadela. Keep the excavated
// projections at the axial entrances and the full inner ellipse open.
function bobadela(g,p){
  function masonry(f){
    band(f,2.57,0.22);
    bays(f,1.28,(x,w)=>{
      f.box('trim',x,2.28,w-0.06,0.26,0.12,1);
      f.box('roof',x,0.38,0.09,1.87,0.23,0);
      f.box('roof',x,1.29,w,0.07,0.24,1);
    });
  }
  const gate={draw(f){
    f.opening(0,0.21,Math.min(3.12,2*f.half-0.56),1.86,0.49,true);
    band(f,2.76,0.17);
  }};
  shell(g,p,3,0,[1,0],{16:gate,35:gate},masonry,
    {court:masonry,palette:['stone','trim','roof','detail'],margin:0.34});
  liftArenaMasonry(g, p.groundLift);
}

const models={
  'biblioteca-universidade-aveiro':library,
  'coliseu-figueirense':(g,p)=>arena(g,p,false),
  'pousada-serra-da-estrela':sanatorium,
  'palacio-da-quinta-da-cardiga':cardiga,
  'anfiteatro-romano-de-bobadela':bobadela,
  'praca-de-touros-da-nazare':(g,p)=>arena(g,p,true),
};
export const finalSix=Object.fromEntries(Object.entries(models).map(([id,draw])=>[
  id,withRanges((g,[p])=>{
    g.geographicElevation=true;
    draw(g,{...p,vertexGround:[0.18-p.foundation]});
  }),
]));
