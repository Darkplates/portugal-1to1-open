import { quad, triangle } from '../lisboa/geometry.js';
import { shell } from './w344-faces.js';
import { archivolts, band, bays, buttress, wheel } from './w344-round3.js';
import { bells, cornice, pavilion } from './w344-round4.js';

const sides=[-1,1];

function lancets(f) {
  bays(f,5.75,(x,step)=>{
    f.opening(x,7.36,1.44,5.51,1.43);
    if(step>4.7) buttress(f,x-step/2+0.78,14.61);
  });
  cornice(f,15.46);
}

export function guardaCathedral(g,p) {
  const ring=p.rings[0];
  const front={5:{span:2,draw(f){
    archivolts(f,0.43,3.54,4.52,2.64,5,true);
    band(f,8.15,0.27);
    f.opening(0,10.22,3.25,4.89,2.17,false,true);
    for(const sign of sides) {
      f.box('trim',sign*0.58,10.22,0.14,5.77,0.149);
      f.pilaster(sign*2.85,8.6,9.25,0.57);
    }
    wheel(f,18.86,0.86,6);
    cornice(f,20.13);
  }}};
  for(const i of [2,9]) front[i]={draw:f=>{
    for(const y of [6.22,13.54]) f.opening(0,y,0.51,2.86,0.59);
    cornice(f,20.13);
  }};
  shell(g,p,20.75,4.71,[0,1],front,lancets,{pointed:true});
  // Follow the faceted survey around each tower, returning inside the nave.
  const west=[...ring.slice(0,6),[-3.22,22.64],[-8.31,22.64],ring[39]];
  const east=[...ring.slice(7,14),[10.23,22.63],[4.71,22.63]];
  for(const plan of [west,east]) {
    const faces={};
    for(let i=0;i<plan.length;i++) faces[i]={draw(f){
      if(f.half>0.79) f.opening(0,5.14,0.89,1.76,0.75);
      band(f,8.46,0.27);
      bays(f,1.14,(x,w)=>{
        f.box('stone',x,8.95,w*0.63,1.6,0.094);
        f.box('trim',x,10.33,w*0.69,0.22,0.054,1);
      });
    }};
    shell(g,{...p,rings:[plan]},9.13,0,[1,0],faces,null,
      {lift:20.45,margin:0.31,pointed:true,palette:['stone','trim','stone','detail']});
  }
}

export function graca(g,p) {
  shell(g,p,16.53,7.47,[0,1],{21:{span:2,draw(f){
    archivolts(f,0.34,4.82,3.93,3.05,5,true);
    f.box(f.stone,0,0.03,5.42,0.16,0.085);
    band(f,8.65,0.21);
    band(f,9.08,0.16);
    for(const sign of sides){
      buttress(f,sign*7.54,15.59);
      f.opening(sign*5.49,11.38,0.91,2.53,0.87);
    }
    wheel(f,14.15,3.44,16);
    // Lobed tracery in the outer ring of the rose.
    for(let i=0;i<16;i++){
      const angle=(i+0.5)*Math.PI/8;
      const petal=r=>Array.from({length:11},(_,j)=>{
        const t=j*Math.PI/5;
        return [2.67*Math.cos(angle)+r*Math.cos(t),14.15+2.67*Math.sin(angle)+r*Math.sin(t)];
      });
      f.ribbon('trim',petal(0.35),petal(0.46),0.104,false,1);
    }
    const verge=[[-10.17,16.51],[0,22.83],[10.17,16.51]];
    f.ribbon('trim',verge.map(([x,y])=>[x,y-0.42]),verge,0.068);
  }}},f=>{
    lancets(f);
  },{pointed:true});
}

export function clock(f,y,r,light,dark) {
  const arc=(radius,sign)=>Array.from({length:17},(_,j)=>{
    const t=j*Math.PI/16;
    return [-radius*Math.cos(t),y+sign*radius*Math.sin(t)];
  });
  f.ribbon(dark,arc(r,-1),arc(r,1),0.24);
  f.ribbon(light,arc(r*0.86,-1),arc(r*0.86,1),0.19);
  for(let i=0;i<12;i++){
    const t=i*Math.PI/6;
    f.box(dark,r*0.69*Math.cos(t),y+r*0.69*Math.sin(t)-0.055,0.094,0.11,0.111,1);
  }
  f.ribbon(dark,[[-0.52*r,y-0.29*r],[0,y-0.07],[0.18*r,y+0.55*r]],
    [[-0.52*r,y-0.17*r],[-0.08,y+0.03],[0.06*r,y+0.55*r]],0.073);
}

export function covilha(g,p) {
  g.surfaces.set('trim',{positions:[],uvs:[],colors:[]});
  shell(g,p,12.58,4.53,[0,1],{2:{draw(f){
    f.box('trim',0,0.54,18.61,11.61,0.35);
    f.opening(0,0.33,3.32,3.11,1.21,true);
    for(const sign of sides) {
      f.box('stone',sign*6.37,2.46,3.27,5.39,0.23);
      f.box('trim',sign*6.37,2.78,2.72,4.73,0.17);
      f.opening(sign*6.37,8.67,1.36,1.85,0.67);
    }
    wheel(f,8.71,1.52,12);
    cornice(f,11.82);
    const pediment=[[-8.47,12.17],[-1.12,16.53],[8.47,12.17]];
    f.ribbon('trim',pediment.map(([x])=>[x,12.16]),pediment,0.26);
    f.ribbon('stone',pediment.map(([x,y])=>[x,y-0.29]),pediment,0.08);
  }}},f=>{
    bays(f,5.12,x=>f.opening(x,5.81,1.26,3.21,0.62));
    cornice(f,11.78);
  },{palette:['stone','stone','roof','detail']});
  pavilion(g,p,7.77,15.04,5.16,12.37,19.87,22,['stone','stone','roof','detail'],f=>{
    clock(f,1.37,0.87,'stone','detail');
    bells(f,2.03);
  });
}

export function ermida(g,p) {
  const ring=p.rings[0];
  shell(g,p,3.78,0,[1,0],{3:{span:2,draw(f){
    f.opening(0,0.26,1.09,1.52,0.39,true);
    f.box('stone',0,2.58,1.64,0.59,0.14);
    f.box('trim',0,2.65,1.49,0.45,0.082);
    // Limestone portal with a raised key below the blue cartouche.
    f.box('stone',0,2.19,.36,.38,.064);
    for(const s of sides){
      f.box('stone',s*.83,.23,.21,1.72,.071);
      f.box('stone',s*.83,1.84,.36,.22,.043,1);
      f.box('trim',s*1.22,.33,.31,.51,.046,1);
    }
    for(const sign of sides) f.pilaster(sign*1.25,0.25,3.02,0.24);
    cornice(f,3.33);
    // Ember s0 r54: grounded threshold steps at the limestone
    // portal, dressed bases on its jambs, ledge segments under the
    // cartouche panel flanking the raised key, and a plinth course
    // closing the foot of the front between the pilasters.
    f.box(f.stone,0,0.03,2.6,0.2,0.07,1);
    f.box(f.stone,0,0.2,2.0,0.16,0.05,1);
    for(const s of sides){
      f.box(f.stone,s*.83,0.23,0.42,0.2,0.06,1);
      f.box(f.stone,s*.95,2.32,1.3,0.18,0.07,1);
    }
    band(f,0.3,0.34);
  }},1:{draw(f){
    f.box('stone',0,0.92,2.54,2.11,0.14);
    f.box('trim',0,1.07,2.22,1.81,0.07);
    for(const s of sides){
      f.box('stone',s*1.02,1.13,.11,1.68,.038,1);
      f.box('stone',0,1.93+s*.76,2.03,.1,.036,1);
    }
    f.ribbon('stone',[[-.52,1.94],[0,1.37],[.52,1.94]],
      [[-.52,1.94],[0,2.51],[.52,1.94]],.04,false,0);
    f.box('trim',0,1.69,.42,.47,.02,0);
    cornice(f,3.33);
    // Ember s0 r54: a stone plinth and a continuous sill course
    // under the azulejo legend panel, closed by corner pilasters
    // between the panel face and the whitewashed side walls.
    band(f,0.25,0.5);
    band(f,0.72,0.18);
    for(const s of sides) f.pilaster(s*(f.half-0.26),0.25,3.0,0.3);
  }}},f=>{
    f.opening(0,1.71,0.56,0.65,0.28);
    // Ember s0 r54: a dressed sill and jamb strips framing the
    // small side lights of the whitewashed nave walls.
    f.box(f.stone,0,1.44,1.05,0.2,0.07,1);
    for(const s of sides) f.box(f.stone,s*0.52,1.71,0.18,0.65,0.07,1);
    band(f,.23,.51);
    for(const s of sides) f.pilaster(s*(f.half-.24),.32,2.98,.29);
    cornice(f,3.33);
  },{margin:0.33,palette:['stone','stone','roof','detail']});
  for(let i=0;i<ring.length;i++){
    const top=([x,z])=>[x,3.78,z];
    triangle(g,'roof',top(ring[i]),top(ring[(i+1)%ring.length]),[0,5.87,0]);
  }
  // Embed a capstone in the four pitches at the foot of the cross.
  const cap=(r,y)=>[[-r,y,r],[r,y,r],[r,y,-r],[-r,y,-r]];
  for(let i=0;i<4;i++){
    const j=(i+1)%4, a=cap(.21,5.6), b=cap(.14,5.89);
    quad(g,'stone',a[i],a[j],b[j],b[i]);
  }
  quad(g,'stone',...cap(.14,5.89));
  g.box('stone',0,5.72,0,0.089,0.68,0.089);
  g.box('stone',0,6.14,0,0.41,0.083,0.082);
}

export function leiriaMuseum(g,[convent,church]) {
  const ridge=[37.96,22.97];
  function range(f) {
    bays(f,4.52,(x,step)=>{
      f.opening(x,1.79,1.18,1.83);
      f.opening(x,6.12,1.41,2.14,0.42);
      // Ember R3: lioz sills under both convent window rows and a
      // pilaster strip at every bay division on the ranges.
      if(f.detail>=1){
        f.box(f.stone,x,5.85,1.75,0.24,0.08,1);
        f.box(f.stone,x,1.52,1.5,0.22,0.08,1);
        f.box(f.stone,x-step/2+0.24,0.3,0.34,9.5,0.09,1);
      }
      // Ember s0 r70: dressed granite base and cap slabs on the bay
      // strips, projecting hoods over the upper sash row and keystones
      // closing its arches.
      if(f.detail>=2){
        f.box(f.stone,x-step/2+0.24,0.2,0.58,0.26,0.085,1);
        f.box(f.stone,x-step/2+0.24,9.88,0.54,0.24,0.085,1);
        f.box(f.stone,x,8.74,1.68,0.19,0.08,0);
      }
    });
    band(f,4.84,0.19);
    cornice(f,10.06);
    // Ember R3: dressed corner strips close every convent range face.
    if(f.detail>=1) for(const s of sides) f.box(f.stone,s*(f.half-0.3),0.3,0.4,9.4,0.09);
  }
  function cloister(f) {
    bays(f,3.54,(x,w)=>{
      f.opening(x,0.46,w-0.8,2.34,(w-0.8)/2);
      f.opening(x,5.93,1.12,1.63);
      f.pilaster(x-w/2+0.29,0.23,2.61,0.36);
      // Ember R3: thresholds at the cloister arches and sills under
      // the upper cloister lights.
      if(f.detail>=1){
        f.box(f.stone,x,0.18,w-0.35,0.22,0.07,1);
        f.box(f.stone,x,5.66,1.45,0.22,0.08,1);
      }
      // Ember s0 r70: keystones closing the cloister arches, cap and
      // base slabs on the cloister colonnettes and hoods over the
      // upper cloister lights.
      if(f.detail>=2){
        f.box(f.stone,x,3.72,0.32,0.46,0.075,1);
        f.box(f.stone,x-w/2+0.29,2.68,0.54,0.24,0.085,0);
        f.box(f.stone,x-w/2+0.29,0.2,0.56,0.24,0.085,0);
      }
    });
    band(f,4.58,0.31);
    cornice(f,9.96);
  }
  // The return along the church is shared. Only the exposed ranges
  // receive windows. The inner ring winds towards the open court.
  shell(g,convent,10.7,2.5,ridge,{
    0:{},1:{},2:{},3:{},4:{},5:{},
    6:{draw(f){
      f.opening(0,0.34,2.69,2.58,1.11,true);
      // Ember s0 r70: grounded steps at the convent portal, a keystone
      // over its arch, base and cap slabs on the flanking pilasters,
      // sills under the ground-floor side lights, hoods over the upper
      // bays, corner strips and jamb blocks.
      if(f.detail>=2){
        f.box(f.stone,0,0.02,3.9,0.22,0.085,1);
        f.box(f.stone,0,0.2,3.2,0.18,0.075,1);
        f.box(f.stone,0,3.68,0.38,0.54,0.075,1);
      }
      for(const sign of sides) {
        f.pilaster(sign*2.08,0.28,4.21,0.53);
        if(f.detail>=2){
          f.box(f.stone,sign*2.08,0.2,0.8,0.28,0.085,1);
          f.box(f.stone,sign*2.08,4.28,0.76,0.26,0.085,1);
          f.box(f.stone,sign*1.72,0.6,0.28,2.1,0.08,1);
          f.box(f.stone,sign*(f.half-0.3),0.3,0.42,9.3,0.09,1);
        }
        for(let i=1;i<=4;i++) {
          f.opening(sign*4.58*i,1.75,1.23,1.94);
          if(f.detail>=2) f.box(f.stone,sign*4.58*i,1.5,1.62,0.22,0.085,1);
        }
      }
      bays(f,4.42,x=>{
        f.opening(x,6.1,1.41,2.17,0.47);
        if(f.detail>=2) f.box(f.stone,x,8.78,1.72,0.19,0.08,1);
      });
      band(f,4.81,0.34);
      cornice(f,10.03);
    }},
  },range,{court:cloister});
  shell(g,church,19.8,5.2,[-0.51,0.86],{
    7:{draw(f){
      f.opening(0,0.59,3.41,4.13,1.42,true);
      f.opening(0,10.93,2.61,2.92,1.22);
      for(const sign of sides) {
        for(const x of [3.19,5.59]) {
          f.pilaster(sign*x,0.29,18.31,0.66);
          // Ember s0 r70: dressed base and cap slabs on the church
          // front pilasters.
          if(f.detail>=2){
            f.box(f.stone,sign*x,0.22,0.94,0.3,0.085,1);
            f.box(f.stone,sign*x,18.34,0.88,0.26,0.085,1);
          }
        }
        f.opening(sign*4.38,6.15,0.83,1.92,0.46);
        // Ember R3: sills under the flanking church lights.
        f.box(f.stone,sign*4.38,5.9,1.15,0.22,0.08,1);
        // Ember s0 r70: hoods over the flanking lights, keystones and
        // flanking strips around the great upper window.
        if(f.detail>=2){
          f.box(f.stone,sign*4.38,8.6,1.16,0.18,0.08,1);
          f.box(f.stone,sign*4.38,8.34,0.28,0.4,0.075,0);
          f.box(f.stone,sign*1.78,10.9,0.3,3.5,0.085,1);
          f.box(f.stone,sign*(f.half-0.28),0.3,0.46,18.2,0.09,1);
        }
      }
      // Ember R3: grounded portal steps, a sill under the great upper
      // window, and corbels below the church cornice.
      f.box(f.stone,0,0.04,4.2,0.26,0.07,1);
      f.box(f.stone,0,0.28,3.5,0.18,0.05,1);
      f.box(f.stone,0,10.66,3.0,0.24,0.08,1);
      if(f.detail>=2){
        f.box(f.stone,0,0.44,2.9,0.14,0.07,1);
        f.box(f.stone,0,5.82,0.42,0.6,0.075,1);
        f.box(f.stone,0,14.76,0.38,0.52,0.075,1);
      }
      if(f.detail>=2) bays(f,1.8,x=>f.box(f.stone,x,18.4,0.44,0.34,0.08,0));
      band(f,8.52,0.33);
      cornice(f,18.95);
      const verge=[[-5.58,19.32],[0,21.61],[5.58,19.32]];
      f.ribbon('lioz',verge.map(([x,y])=>[x,y-0.36]),verge,0.048);
    }},9:{},10:{},11:{},12:{},13:{},
  },f=>{
    bays(f,5.62,(x,step)=>{
      f.opening(x,11.31,1.52,3.92,0.78);
      // Ember R3: sills under the church lancets and buttress strips
      // between them along the nave walls.
      if(f.detail>=1){
        f.box(f.stone,x,11.05,1.9,0.24,0.08,1);
        f.box(f.stone,x-step/2+0.3,0.3,0.55,18.3,0.09,1);
      }
      // Ember s0 r70: dressed base and cap blocks on the nave buttress
      // strips and keystones over the lancets.
      if(f.detail>=2){
        f.box(f.stone,x-step/2+0.3,0.2,0.82,0.27,0.085,1);
        f.box(f.stone,x-step/2+0.3,18.18,0.8,0.25,0.085,0);
        f.box(f.stone,x,15.82,0.32,0.46,0.075,0);
      }
    });
    // Ember R3: dressed corner strips close the church wall faces.
    if(f.detail>=1) for(const s of sides) f.box(f.stone,s*(f.half-0.3),0.3,0.5,18.3,0.09);
    if(f.detail>=2) f.box(f.stone,0,0.3,2*f.half-0.4,0.36,0.085,1);
    cornice(f,18.94);
  });
}

export function cabacas(g,[part],h) {
  const palette=['white','granite','granite','dark'];
  shell(g,part,0.44,0,[1,0],{},null,{palette});
  const shaft=[[-4.88,3.6],[4.88,3.6],[4.88,-3.6],[-4.88,-3.6]];
  function face(f,entry=false) {
    if(entry) {
      f.opening(0,0.59,1.79,2.16,0.83,true);
      clock(f,18.34,1.28,'white','dark');
      // Ember s0-r51 (entry face only): threshold steps at the door,
      // jamb pilasters with a keystone, and a sill under the clock.
      f.box(f.stone,0,0.06,2.6,0.22,0.07,1);
      f.box(f.stone,0,0.26,2.1,0.18,0.055,1);
      f.box(f.stone,0,3.35,0.36,0.6,0.07,1);
      f.box(f.stone,0,16.8,2.2,0.2,0.07,1);
      for(const sign of sides) f.pilaster(sign*1.3,0.59,2.75,0.3);
    }
    for(const sign of sides) {
      f.pilaster(sign*(f.half-0.32),0.23,24.27,0.39);
      f.opening(sign*1.43,21.34,1.64,1.86,0.71);
    }
    for(const y of [6.82,11.62,15.28]) f.opening(0,y,0.43,1.04,0.19);
    band(f,0.39,0.35);
    band(f,20.56,0.31);
    cornice(f,24.83);
    // Ember s0-r51: dressed sills and lintels on the upper lights
    // and shaft slits, shaft string courses between the slit rows,
    // and capitals and bases on the corner pilasters.
    for(const sign of sides){
      f.box(f.stone,sign*1.43,21.06,2.1,0.2,0.07,1);
      f.box(f.stone,sign*(f.half-0.32),23.85,0.56,0.35,0.07,1);
      f.box(f.stone,sign*(f.half-0.32),0.32,0.54,0.32,0.07,1);
    }
    for(const y of [6.82,11.62,15.28]){
      f.box(f.stone,0,y-0.28,0.85,0.18,0.07,1);
      f.box(f.stone,0,y+1.3,0.8,0.16,0.07,1);
    }
    f.box(f.stone,0,9.2,2*f.half,0.22,0.09,1);
    f.box(f.stone,0,13.45,2*f.half,0.22,0.09,1);
    f.box(f.stone,0,18.2,2*f.half,0.22,0.09,1);
  }
  shell(g,{...part,points:[shaft]},25.56,0,[1,0],{0:{draw:f=>face(f,true)}},
    f=>face(f),{palette,lift:0.44});

  // Keep the original iron frame and surveyed crest. The bell hangs from
  // the top cross bar and the eight vessels sit on a continuous lower ring.
  const y=g.geographicElevation ? part.y : 0;
  const peak=[0,y+h,0];
  for(const x of sides) for(const z of sides)
    g.chain('dark',[[x*1.76,y+26,z*1.76],[x*1.672,y+28.95,z*1.672],peak],0.11);
  for(const z of [-1.67,0,1.67]) g.box('dark',0,y+28.88,z,3.46,0.17,0.18);
  for(const x of sides) g.box('dark',x*1.67,y+28.88,0,0.18,0.17,3.34);
  g.lathe('dark',0,y+27.79,0,[[0.86,0],[0.89,0.13],[0.63,0.39],[0.49,0.99],[0.28,1.16]],12+g.detail*4);
  for(const sign of sides){
    g.box('dark',0,y+26.82,sign*1.72,3.59,0.17,0.32);
    g.box('dark',sign*1.72,y+26.82,0,0.32,0.17,3.42);
    for(const d of [-0.77,0.77]) for(const [x,z] of [[d,sign*1.72],[sign*1.72,d]])
      vessel(x,z);
  }
  function vessel(x,z) {
    const profile=[[0.14,0],[0.32,0.29],[0.29,0.53],[0.13,0.74],[0.16,0.87]];
    const count=8+g.detail*2;
    const point=(i,[radius,dy])=>[x+radius*Math.sin(i*2*Math.PI/count),
      y+26.95+dy,z+radius*Math.cos(i*2*Math.PI/count)];
    for(let i=0;i<count;i++) for(let j=1;j<profile.length;j++){
      const a=profile[j-1], b=profile[j];
      quad(g,'granite',point(i,a),point(i+1,a),point(i+1,b),point(i,b));
    }
  }
}
