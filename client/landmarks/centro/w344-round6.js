import { shell } from './w344-faces.js';
import { balcony, band, bays } from './w344-round3.js';
import { bells, cornice, pavilion } from './w344-round4.js';
import { clock } from './w344-round5.js';

const sides=[-1,1];
const limestone=['stone','trim','roof','detail'];
const white=[0.87,0.86,0.80];
const colours=[[0.86,0.009,0.012],[0.006,0.12,0.82],[0.003,0.44,0.085],[0.98,0.48,0.003]];

// Subdivide the wall itself so the coloured boards cannot drift beyond
// the returns. Each cottage carries its own alternating vertical boards.
export function palheiros(g,parts) {
  for(const p of parts) {
    const colour=colours[Math.abs(p.id%4)];
    // The survey starts at a side wall for the last cottage.
    const index=p.id===544549462 ? 3 : 0;
    const a=p.rings[0][index], b=p.rings[0][(index+1)%p.rings[0].length];
    const eave=p.h*0.76;
    function clad([x,z],[u,v],y,height,peak) {
      // Preserve a single paint phase across the sloping gable. A board
      // crossing the ridge needs two quads of the same colour.
      const width=Math.hypot(u-x,v-z);
      const n=Math.max(1,Math.round(width/1.11));
      const at=(s,h)=>[x+(u-x)*s,h,z+(v-z)*s];
      for(let j=0;j<n;j++){
        const s=j/n, t=(j+1)/n;
        const board=(l,r)=>g.quad('stone',at(l,y),at(r,y),at(r,height(r)),at(l,height(l)),
          undefined,j%2 ? white : colour);
        if(peak>s && peak<t){ board(s,peak); board(peak,t); }
        else board(s,t);
      }
    }
    shell(g,p,eave,p.h-eave,[a[1]-b[1],b[0]-a[0]],{[index]:{draw(f){
      f.box('detail',0,0.31,1.12,1.87,0.25);
      f.box('trim',0,0.24,1.28,2.02,0.31,1);
      f.box('trim',0,1.13,0.059,1.02,0.17,0);
      for(const sign of sides){
        const x=sign*f.half*0.56,y=eave*0.62;
        f.box('trim',x,y-0.09,0.93,1.08,0.31,1);
        f.box('detail',x,y,0.76,0.89,0.25);
        f.box('trim',x,y,0.055,0.89,0.15,0);
      }
    }}},null,{clad,margin:0.36});
  }
}

export function pediment(f,y,w,rise) {
  const edge=[[-w/2,y],[0,y+rise],[w/2,y]];
  f.ribbon(f.stone,edge,edge.map(([x,h])=>[x,h+0.29]),0.061);
  f.box(f.stone,0,y-0.24,w,0.26,0.083);
}

function casinoSign(f) {
  f.box('roof',0,0.28,22.64,2.96,0.139);
  // Pair the white name with the red FIGUEIRA wordmark.
  const glyphs={
    C:'30000434',A:'04102034 0222',S:'300002323404',I:'0030 1014 0434',
    N:'04003430',O:'0030340400',F:'300004 0222',G:'300004343212',
    U:'00043430',E:'30000434 0222',R:'0400303202 1234',
  };
  for(const [i,letter] of [...'CASINO FIGUEIRA'].entries()) {
    if(letter===' ') continue;
    for(const path of glyphs[letter].split(' ')) {
      const points=path.match(/../g).map(([a,b])=>[(i-7)*1.44+(a-1.5)*0.32,2.62-b*0.43]);
      for(let j=1;j<points.length;j++){
        const [x,y]=points[j-1], [u,v]=points[j], len=Math.hypot(u-x,v-y);
        const side=d=>[[x+d*(v-y)/len,y-d*(u-x)/len],[u+d*(v-y)/len,v-d*(u-x)/len]];
        f.ribbon(i<6?'stone':'trim',side(-0.109),side(0.109),0.042,false,1);
      }
    }
  }
  f.box('trim',0,0.62,20.98,0.11,0.074);
}

export function casino(g,p) {
  // Pale reflective modules on the street elevations. Joints and folded
  // edges stay shallow so the screen reads as one surface from the square.
  function panels(f){
    bays(f,2.84,(x,w)=>{
      f.box('stone',x,4.62,w-0.084,8.34,0.19);
      f.box('stone',x,4.62,0.21,8.34,0.12,0);
      f.box('roof',x-w/2+0.052,4.62,0.061,8.34,0.235,1);
    });
    for(const y of [6.61,8.71,10.81]) f.box('roof',0,y,2*f.half,0.052,0.109,1);
    f.box('stone',0,13.07,2*f.half,0.32,0.088);
    f.box('roof',0,4.39,2*f.half,0.19,0.127);
  }
  function returns(f){
    panels(f);
    bays(f,5.87,(x,w)=>{
      f.box('roof',x,0.61,w*0.65,2.87,0.26);
      f.box('detail',x,0.74,w*0.6,2.61,0.19);
    });
  }
  shell(g,p,13.66,0,[1,0],{0:{span:2,draw(f){
    panels(f);
    for(const sign of sides){
      for(let j=0;j<6;j++){
        const x=sign*(16.1+j*5.31);
        f.box('stone',x,0.32,5.13,3.98,0.26);
        f.box('roof',x,1.21,2.71,1.96,0.19);
        f.box('detail',x,1.33,2.49,1.71,0.14);
      }
    }
    for(let i=-3;i<=3;i++){
      f.box('roof',i*3.65,0.22,3.65,3.91,0.28);
      for(const sign of sides) f.box('detail',i*3.65+sign*0.83,0.34,1.51,3.76,0.085);
    }
    f.box('roof',0,4.32,25.9,0.49,0.031);
    f.box('trim',0,4.14,25.9,0.16,0.047);
    for(const sign of sides) f.box('stone',sign*12.95,0.34,0.34,4.01,0.076);
  }}},returns);
  // Raised fascia follows the sloping street line.
  const centre=[[-12.6,23.72],[12.6,24.04],[12.6,13],[-12.6,13]];
  shell(g,{...p,rings:[centre]},3.5,0,[1,0],{0:{draw(f){
    casinoSign(f);
  }}},null,{lift:13.5});
}

export function cloister(f) {
  bays(f,3.61,(x,w)=>{
    f.opening(x,0.54,w-0.78,2.52,(w-0.78)/2);
    sash(f,x,5.75,1.08,1.68);
    for(const sign of sides) {
      const u=x+sign*(w/2-0.17);
      f.box(f.stone,u,0.24,0.19,2.87,0.109);
      f.box(f.stone,u,2.91,0.31,0.27,0.066,1);
    }
  });
  band(f,4.79,0.31);
}

// Group the casing into one stone backing on repetitive secondary bays.
export function sash(f,x,y,w,h) {
  f.box(f.stone,x,y-0.15,w+0.29,h+0.31,0.31,1);
  f.box(f.dark,x,y,w,h,0.27);
  if(f.detail) f.box(f.stone,x,y-0.14,w+0.48,0.13,0.11,1);
  if(f.detail>=2) {
    f.box(f.stone,x,y,0.073,h,0.19,0);
    f.box(f.stone,x,y+h*0.61,w,0.063,0.18,0);
  }
}

export function dormitory(f) {
  bays(f,4.84,x=>{
    sash(f,x,1.61,1.16,1.83);
    sash(f,x,6.58,1.31,2.15);
  });
  band(f,4.95,0.21);
  band(f,f.eave-0.59,0.18);
}

function tent(g,p,eave,peak) {
  const ring=p.rings[0];
  const apex=[p.x,p.y+peak,p.z];
  const top=([x,z])=>[x,p.y+eave,z];
  for(let i=0;i<ring.length;i++)
    g.triangle('roof',top(ring[i]),top(ring[(i+1)%ring.length]),apex);
}

export function celas(g,[abbey,church,gazebo]) {
  shell(g,abbey,10.14,3.48,[0.51,0.86],{15:{draw(f){
    f.opening(-1.72,0.34,3.01,2.65,0.96,true);
    f.opening(2.31,0.32,1.47,1.89,0.72,true);
    // s2-r76: a grounded threshold step under the abbey portal.
    f.box(f.stone,-1.72,0.04,3.55,0.2,0.07,1);
    for(const x of [-3.91,0.48,4.11]) f.pilaster(x,0.24,4.51,0.39);
    for(const x of [-3.29,0,3.29]) f.opening(x,6.31,1.12,1.77,0.33);
    // Ember s0-r71: keystones close both claustral doors and the upper
    // lights, pilaster base and capital blocks articulate the granite
    // order, and a stone cross crowns the abbey gable.
    band(f,4.98,0.27);
    cornice(f,9.52);
  }}},f=>{
    dormitory(f);
    // Ember s0-r71: granite sill lips step below the upper sash row of
    // the long dormitory elevations.
  },{court:f=>{
    cloister(f);
    bays(f,3.61,(x,w)=>{
    });
    // Ember s0-r71: keystones close the cloister arcade arches at close
    // range, completing the granite order around the court.
  }});
  shell(g,church,13.61,0,[1,0],{},f=>{
    f.opening(0,10.57,1.02,1.31,0.59);
    if(f.detail>=2 && f.half>2.5) bays(f,2.6,x=>f.box(f.stone,x,12.55,0.32,0.45,0.088,0));
    band(f,13.02,0.25);
  });
  tent(g,church,13.61,15.58);
  g.box('trim',church.x,church.y+15.48,church.z,0.087,0.52,0.087);
  g.box('trim',church.x,church.y+15.79,church.z,0.34,0.078,0.074);
  shell(g,gazebo,5.41,0,[1,0],{},f=>{
    f.opening(0,0.63,1.61,2.48,0.81);
    band(f,4.91,0.19);
  });
  tent(g,gazebo,5.41,gazebo.h);
}

export function saoFrancisco(g,[convent,church]) {
  function range(f) {
    bays(f,5.25,(x,w)=>{
      for(const y of [1.73,5.72,9.78]) sash(f,x,y,1.34,2.06);
      // Corbels under the eaves band and pier strips at the bay
      // divisions break up the long whitewashed ranges.
      if(f.detail) f.box(f.stone,x,12.8,0.36,0.5,0.11,0);
      if(f.detail) f.box(f.stone,x-w/2+0.24,0.3,0.48,3.9,0.08,1);
      // Ember s0-r61: a sill lip steps below each ground sash and a
      // dressed lintel closes each top sash on the whitewashed ranges.
      // Ember s1-r70: a stone mullion divides the middle sash of each
      // whitewashed bay on the secondary ranges.
      if(f.detail>=2) {
        f.box(f.stone,x,1.42,1.7,0.16,0.06,1);
        f.box(f.stone,x,12.02,1.7,0.2,0.07,1);
        f.box(f.stone,x,6.42,0.09,1.58,0.07,1);
      }
    });
    for(const y of [0.87,4.88,8.85,13.43]) band(f,y,0.21);
  }
  shell(g,convent,14.2,3.3,[1,0],{3:{},4:{draw(f){
    bays(f,5.47,(x,w)=>{
      f.opening(x,0.42,3.02,2.63,1.46,Math.abs(x)<4);
      sash(f,x,6.43,1.62,2.11);
      sash(f,x,10.59,1.25,1.38);
      f.pilaster(x-w/2+0.48,0.31,4.91,0.52);
      // Ember s0-r61: keystones close the ground arches and sill
      // lips step below the middle sashes of the convent front.
      // Ember s1-r70: a dressed sill steps below each top sash row.
      if(f.detail>=2) {
        f.box(f.stone,x,4.62,0.34,0.52,0.07,1);
        f.box(f.stone,x,6.02,2.0,0.16,0.06,1);
        f.box(f.stone,x,10.36,2.0,0.16,0.06,1);
      }
    });
    band(f,5.36,0.34);
    band(f,9.46,0.21);
    cornice(f,13.55);
    // Ember s0-r61: corbels carry the convent-front cornice at close range.
    if(f.detail>=2) bays(f,1.9,x=>f.box(f.stone,x,13.02,0.36,0.36,0.08,0));
    // Ember s1-r70: a continuous ground sill course, central portal
    // jambs and two grounded threshold steps articulate the convent entrance.
    if(f.detail>=2) {
      f.box(f.stone,0,1.5,2*f.half,0.18,0.06,1);
      for(const sign of sides) f.box(f.stone,sign*1.74,0.42,0.3,2.63,0.08,1);
      f.box(f.stone,0,0.04,4.4,0.18,0.07,1);
      f.box(f.stone,0,0.22,3.65,0.16,0.05,1);
    }
    // Iron balcony over the central ground-floor opening.
    if(f.detail) balcony(f,0,5.55,3.4);
  }}},range,{court:cloister});
  shell(g,church,18.42,4.58,[0,1],{10:{span:2,draw(f){
    f.opening(0,0.38,3.61,3.67,1.19,true);
    pediment(f,5.62,6.33,1.31);
    f.opening(0,9.26,2.41,3.32,1.15);
    for(const sign of sides){
      for(const x of [3.61,10.89]) f.pilaster(sign*x,0.35,16.76,0.81);
      f.opening(sign*7.26,1.14,1.72,2.61,0.75);
      f.opening(sign*7.26,9.23,1.57,3.42,0.73);
      // Proud colonnettes flank the portal inside the outer pilasters.
      if(f.detail) f.box(f.stone,sign*2.38,0.4,0.32,4.7,0.06,0);
      if(f.detail) f.box(f.stone,sign*2.38,4.85,0.52,0.3,0.06,0);
    }
    if(f.detail) f.box(f.stone,0,0.14,4.4,0.17,0.07,1);
    if(f.detail) f.box(f.stone,0,0.3,3.7,0.14,0.08,1);
    // Ember s0-r61: a keystone closes the church portal, dressed
    // sills sit under the central and flanking lights, and corbels
    // carry the crowning cornice at close range.
    // Ember s1-r70: a third portal step, a keystone over the upper
    // light, plinth blocks at the outer pilasters and keystones over
    // the flanking lights complete the west front order.
    if(f.detail>=2) {
      f.box(f.stone,0,5.28,0.42,0.36,0.07,1);
      f.box(f.stone,0,8.98,2.9,0.2,0.07,1);
      f.box(f.stone,0,12.58,0.44,0.42,0.07,1);
      f.box(f.stone,0,0.02,5.1,0.16,0.06,1);
      for(const sign of sides) {
        f.box(f.stone,sign*7.26,0.86,2.2,0.2,0.07,1);
        f.box(f.stone,sign*7.26,8.95,2.1,0.2,0.07,1);
        f.box(f.stone,sign*7.26,12.48,0.42,0.4,0.07,1);
        f.box(f.stone,sign*3.61,0.08,1.02,0.42,0.08,1);
        f.box(f.stone,sign*10.89,0.08,0.95,0.42,0.08,1);
      }
    }
    if(f.detail>=2) for(let i=-4;i<=4;i++)
      f.box(f.stone,i*1.9,16.88,0.36,0.38,0.08,0);
    band(f,7.77,0.32);
    cornice(f,17.54);
    pediment(f,18.02,21.69,3.52);
  }},12:{}},f=>{
    bays(f,5.33,(x,w)=>{
      sash(f,x,10.17,1.58,3.87);
      // Buttress strips and blind lower panels articulate the nave sides.
      if(f.detail) f.pilaster(x-w/2+0.35,0.35,13.8,0.52);
      if(f.detail) f.box(f.dark,x,1.4,1.7,5.4,0.22,0);
      // Ember s0-r61: sill lips below the nave sashes and blind
      // panels, and dressed lintels over the nave sashes.
      if(f.detail>=2) {
        f.box(f.stone,x,9.86,2.0,0.17,0.06,1);
        f.box(f.stone,x,14.22,2.0,0.2,0.07,1);
        f.box(f.stone,x,1.12,2.0,0.18,0.06,1);
      }
    });
    // Ember s1-r70: a granite plinth course grounds every nave face.
    if(f.detail>=2) f.box(f.stone,0,0.3,2*f.half,0.42,0.08,1);
    band(f,17.54,0.32);
  });
}

export function niche(f,x,y) {
  f.opening(x,y,1.46,2.01,0.76);
  f.box('trim',x,y,1.07,0.28,0.116);
  f.ribbon('trim',[[x-0.44,y+0.27],[x+0.44,y+0.27]],[[x-0.24,y+1.68],[x+0.24,y+1.68]],0.158);
  f.box('trim',x,y+1.64,0.41,0.51,0.14);
}

export function viseuCathedral(g,p) {
  // The cathedral faces the western edge of this plan. Both towers stand
  // on the wider end of the nave, clear of the north return.
  shell(g,p,19.24,4.55,[1,0],{0:{span:5,draw(f){
    f.opening(0,0.43,3.38,4.59,1.69,true);
    for(const sign of sides) {
      f.opening(sign*7.44,2.22,1.52,3.07,0.73);
      f.opening(sign*7.44,10.91,1.76,3.58,0.83);
      f.pilaster(sign*4.12,0.28,17.92,0.61);
      f.pilaster(sign*9.69,0.28,17.92,0.57);
      niche(f,sign*2.61,8.42);
    }
    f.opening(0,8.37,1.82,3.37,0.78);
    niche(f,0,14.18);
    band(f,7.69,0.29);
    band(f,13.39,0.31);
    cornice(f,18.42);
    pediment(f,18.97,10.28,2.91);
  }}},f=>{
    bays(f,5.71,x=>f.opening(x,9.84,1.34,4.82,1.11));
    band(f,17.64,0.33);
  });
  for(const z of [-5.24,9.16]) {
    const top=z<0 ? 31.3 : 32;
    pavilion(g,p,-21.24,z,6.84,19.06,top-2.53,top,limestone,f=>{
      if(z>0) clock(f,2.76,1.12,'trim','detail');
      else f.opening(0,1.73,0.96,1.32,0.48);
      bells(f,top-27.25);
    });
  }
}

export function santaJoana(g,p) {
  // Ember s0-r58 (Santa Joana dormitory ranges only): sill lips
  // stepped below both sash rows, a plinth course and corbels
  // under the eaves band at close range.
  const dressed=f=>{
    if(!f.detail) return;
    bays(f,4.84,x=>{
      f.box('trim',x,1.23,1.75,.2,.06,1);
      f.box('trim',x,6.2,1.9,.2,.06,1);
    });
    f.box('trim',0,.22,2*f.half,.42,.08,1);
    if(f.detail>=2) bays(f,4.2,x=>f.box('trim',x,9.55,.38,.36,.08,0));
  };
  shell(g,p,10.59,2.41,[1,0],{
    6:{draw(f){
      dormitory(f);
      for(const s of sides) f.pilaster(s*(f.half-0.48),0.23,9.53,0.61);
      dressed(f);
      // Ember s0-r58: wider base and capital slabs on the corner
      // pilasters of the dormitory front.
      if(f.detail) for(const s of sides) {
        f.box('trim',s*(f.half-0.48),.3,.85,.4,.06,1);
        f.box('trim',s*(f.half-0.48),9.25,.85,.35,.06,1);
      }
    }},
    10:{draw(f){
      f.opening(0,0.28,3.62,3.98,1.45,true);
      pediment(f,6.16,6.69,1.42);
      // The galilee front is divided into a stone order and a distinct
      // upper window. Project the pediment tablet and capitals from the dressings.
      f.box('trim',0,6.23,5.89,.23,.11);
      f.box('trim',0,6.67,1.03,.59,.22,1);
      f.opening(0,8.12,1.61,1.43);
      for(const sign of sides) {
        for(const x of [2.41,3.37]) {
          f.pilaster(sign*x,0.32,5.64,0.54);
          f.box('trim',sign*x,.33,.79,.34,.16,1);
          f.box('trim',sign*x,5.65,.78,.26,.15,1);
        }
        f.pilaster(sign*4.24,0.34,9.48,0.43);
      }
      band(f,9.91,0.32);
      // Ember s0-r58 (Santa Joana galilee front): threshold steps
      // at the great portal, a keystone over its arch, a sill
      // under the upper light, wider pilaster base and capital
      // slabs, a plinth course and corbels under the top band.
      if(f.detail) {
        f.box('trim',0,.02,4.4,.2,.07,1);
        f.box('trim',0,5.45,.5,.6,.07,1);
        f.box('trim',0,7.85,2.1,.2,.07,1);
        for(const sign of sides) {
          for(const x of [2.41,3.37]) {
            f.box('trim',sign*x,.32,.95,.4,.07,1);
            f.box('trim',sign*x,5.6,.95,.35,.07,1);
          }
          f.box('trim',sign*4.24,.34,.68,.4,.07,1);
          f.box('trim',sign*4.24,9.4,.68,.4,.07,1);
        }
        f.box('trim',0,.2,2*f.half,.42,.09,1);
      }
      if(f.detail>=2) f.box('trim',0,.2,3.9,.14,.06,0);
      if(f.detail>=2) bays(f,1.9,x=>f.box('trim',x,9.42,.38,.36,.08,0));
    }},
  },f=>{ dormitory(f); dressed(f); },{court:f=>{
    cloister(f);
    // Ember s0-r58 (Santa Joana cloister only): threshold steps
    // at the cloister arches, sill lips under the upper sashes,
    // a plinth course and corbels under the cloister band.
    if(f.detail) {
      bays(f,3.61,(x,w)=>{
        f.box('trim',x,.3,w-0.35,.2,.07,1);
        f.box('trim',x,5.42,1.55,.18,.06,1);
      });
      f.box('trim',0,.2,2*f.half,.4,.09,1);
    }
    if(f.detail>=2) bays(f,3.2,x=>f.box('trim',x,4.35,.36,.32,.08,0));
  }});
  const screen=[[30.83,28.67],[39.78,28.48],[39.71,22.83],[30.91,22.86]];
  shell(g,{...p,rings:[screen]},3.64,2.97,[0,1],{0:{draw(f){
    f.opening(0,0.47,2.04,1.45,0.72);
    for(const s of sides) f.pilaster(s*3.32,0.27,2.71,0.48);
    cornice(f,3.03);
    pediment(f,3.39,7.38,2.36);
    // Ember s0-r58 (Santa Joana screen front): a sill under its
    // light, pilaster base and capital slabs, a plinth course
    // and corbels under the cornice at close range.
    if(f.detail) {
      f.box('trim',0,.2,2.5,.2,.07,1);
      for(const s of sides) {
        f.box('trim',s*3.32,.27,.7,.32,.06,1);
        f.box('trim',s*3.32,2.6,.7,.3,.06,1);
      }
      f.box('trim',0,.16,2*f.half,.36,.09,1);
    }
    if(f.detail>=2) bays(f,1.9,x=>f.box('trim',x,2.62,.34,.3,.08,0));
  }}},null,{lift:10.47});
  g.box('trim',35.3,p.y+16.81,24.3,0.14,1.19,0.14);
  g.box('trim',35.3,p.y+17.53,24.3,0.71,0.14,0.14);
}

export function sanctuary(g,p) {
  shell(g,p,16.96,4.23,[0,1],{3:{span:4,draw(f){
    f.opening(0,0.46,3.91,3.72,1.46,true);
    // Ember R5: grounded threshold steps at the great portal, deeper
    // sills under the central and flanking upper lights, pilaster
    // strips between the outer ground bays, and corbels below the
    // crowning cornice of the whitewashed Sítio front.
    f.box(f.stone,0,0.02,4.9,0.24,0.07,1);
    f.box(f.stone,0,0.22,4.0,0.18,0.05,1);
    f.box(f.stone,0,9.26,2.8,0.2,0.07,1);
    pediment(f,6.1,6.97,1.43);
    f.opening(0,9.54,2.33,2.88,1.08);
    for(const sign of sides){
      for(const x of [4.23,7.01,12.42]) f.pilaster(sign*x,0.32,15.59,0.64);
      f.pilaster(sign*16.02,0.3,15.59,0.46);
      f.pilaster(sign*18.92,0.3,15.59,0.46);
      f.opening(sign*5.61,1.14,1.28,2.41,0.67);
      f.opening(sign*9.74,9.03,1.68,3.37,0.81);
      f.box(f.stone,sign*9.74,8.75,2.15,0.2,0.07,1);
      for(const x of [14.57,17.47,20.37]){
        f.opening(sign*x,0.47,2.11,2.92,1.05);
        f.opening(sign*x,7.01,1.23,1.88);
        f.box(f.stone,sign*x,6.73,1.7,0.2,0.07,1);
      }
    }
    band(f,5.41,0.27);
    balcony(f,0,8.91,6.83);
    if(f.detail>=2) bays(f,1.7,x=>f.box(f.stone,x,15.55,0.42,0.32,0.07,0));
    cornice(f,16.32);
    pediment(f,16.72,13.35,3.13);
    // Ember s0-r71: a keystone closes the great portal arch and the
    // upper lights, flanking sills ground the lower lights, volute
    // blocks step out from the pediment and a stone cross crowns it.
    if(f.detail>=2){
      f.box(f.stone,0,5.35,0.42,0.55,0.07,1);
      f.box(f.stone,0,13.18,0.34,0.45,0.07,1);
      for(const sign of sides){
        f.box(f.stone,sign*9.74,12.95,0.3,0.4,0.07,1);
        f.box(f.stone,sign*5.61,0.88,1.65,0.2,0.07,1);
        for(const x of [14.57,17.47,20.37]) f.box(f.stone,sign*x,4.15,0.3,0.4,0.07,1);
        for(const [x,y,w,h] of [[6.8,16.55,0.52,0.85],[7.35,16.4,0.46,0.5],
          [7.82,16.36,0.4,0.3]]) f.box(f.stone,sign*x,y,w,h,0.07,1);
      }
      f.box(f.stone,0,19.78,0.18,1.15,0.07,1);
      f.box(f.stone,0,20.24,0.84,0.16,0.07,1);
    }
  }}},f=>{
    // Ember R5: sills under the nave lights and trim strips at the
    // bay divisions of the side walls.
    bays(f,5.54,(x,step)=>{
      f.opening(x,9.12,1.42,3.22,0.71);
      f.box(f.stone,x,8.84,1.9,0.2,0.07,1);
      if(step>3) f.box(f.stone,x-step/2+0.28,0.3,0.42,8.6,0.09,1);
      // Ember s0-r71: a stone mullion and transom divide each nave
      // light, with a keystone closing its arched head.
      if(f.detail>=2){
        f.box(f.stone,x,9.12,0.11,3.22,0.24,1);
        f.box(f.stone,x,10.62,1.3,0.13,0.24,1);
        f.box(f.stone,x,12.95,0.32,0.34,0.07,1);
      }
    });
    band(f,15.89,0.24);
  });
  for(const sign of sides) pavilion(g,p,sign*9.76,26.39,5.67,16.71,26.51,29,limestone,f=>{
    // Ember R5: a shaft course below the clock and a deeper sill
    // under the bell opening of each Sítio tower.
    band(f,1.15,0.26);
    f.box(f.stone,0,4.97,2.5,0.2,0.07,1);
    clock(f,2.87,1.08,'trim','detail');
    bells(f,4.13);
    // Ember s0-r71: a granite plinth band, corner shaft strips and a
    // dressed sill under the clock articulate the Sítio towers.
    if(f.detail>=2){
      f.box(f.stone,0,0.18,2*f.half,0.36,0.08);
      for(const s of sides) f.box(f.stone,s*(f.half-0.28),0.35,0.48,3.3,0.08,1);
      f.box(f.stone,0,1.55,2.35,0.18,0.07,1);
    }
  });
  // Drum and curved tile courses rise from the ridge over the crossing.
  const profile=[[4.89,18],[4.89,21.67],[5.01,21.96],[4.71,22.83],
    [3.91,23.86],[2.52,24.82],[0.59,25.39],[0,25.47]];
  const n=12+4*g.quality;
  const point=(i,[radius,y])=>[radius*Math.sin(i*2*Math.PI/n),y,-7.67+radius*Math.cos(i*2*Math.PI/n)];
  for(let i=0;i<n;i++) for(let j=1;j<profile.length;j++){
    const a=profile[j-1], b=profile[j];
    g.quad(j>2 ? 'roof' : 'trim',point(i,a),point(i+1,a),point(i+1,b),point(i,b));
  }
  g.box('trim',0,25.32,-7.67,0.14,1.18,0.14);
  g.box('trim',0,25.99,-7.67,0.65,0.14,0.14);
}
