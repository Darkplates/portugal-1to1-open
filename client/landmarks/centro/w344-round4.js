import { quad } from '../lisboa/geometry.js';
import { shell } from './w344-faces.js';
import { balcony, band, bays, wheel } from './w344-round3.js';

const sides = [-1,1];
const limestone = ['stone','trim','roof','detail'];
const granite = ['white','granite','tile','dark'];

function shoulders(f,y,w,rise) {
  const profile=[[-w,y],[-w*0.68,y+rise*0.14],[-w*0.49,y+rise*0.65],
    [0,y+rise],[w*0.49,y+rise*0.65],[w*0.68,y+rise*0.14],[w,y]];
  f.ribbon(f.stone,profile,profile.map(([x,v])=>[x,v+0.29]),0.058);
  f.ribbon(f.stone,profile.map(([x,v])=>[x,v-0.18]),profile,0.12,false,1);
}

export function cornice(f,y) {
  band(f,y,0.21,0.065);
  f.box(f.stone,0,y-0.21,2*f.half,0.12,0.16,1);
  if (f.detail>=2) bays(f,0.64,x=>f.box(f.stone,x,y-0.45,0.17,0.25,0.11,0));
}

// Each section starts inside the roof below it. The upper faces and
// their cap share exactly the same four corners.
export function pavilion(g,p,x,z,size,lift,top,height,palette,draw,checked=false) {
  const ring=[[-1,-1],[-1,1],[1,1],[1,-1]].map(([u,v])=>[x+u*size/2,z+v*size/2]);
  const part=p.rings ? {...p,rings:[ring]} : {...p,points:[ring]};
  shell(g,part,top-lift,0,[1,0],{},draw,{palette,lift});
  const base=(p.rings || g.geographicElevation) ? p.y : 0;
  const rows=checked ? (g.detail>=2 ? 8 : 4) : 1;
  for (let k=0;k<4;k++) {
    const [a,b]=ring[k], [c,d]=ring[(k+1)%4];
    const pos=(i,j)=>{
      const u=i/rows, t=j/rows;
      return [(a+(c-a)*u)*(1-t)+x*t,base+top+t*(height-top),(b+(d-b)*u)*(1-t)+z*t];
    };
    for(let i=0;i<rows;i++) for(let j=0;j<rows;j++) {
      const key=checked ? ((i+j+k)%2 ? 'white' : 'sage') : palette[1];
      quad(g,key,pos(i,j),pos(i+1,j),pos(i+1,j+1),pos(i,j+1));
    }
  }
}

export function bells(f,y=0) {
  band(f,y+0.45,0.28);
  f.opening(0,y+1.14,1.94,2.13,0.98);
  for (const sign of sides) f.pilaster(sign*(f.half-0.32),y+0.78,4.1,0.34);
  f.box(f.stone,0,y+2.66,0.19,1.33,0.22,1);
  f.ribbon(f.stone,[[-0.57,y+2.19],[0.57,y+2.19]],[[-0.29,y+3.05],[0.29,y+3.05]],0.16,false,1);
  f.box(f.stone,0,y+2.08,1.17,0.13,0.11,1);
  cornice(f,y+4.97);
}

export function goncalinho(g,p) {
  shell(g,p,6.85,0,[1,0],{2:{draw(f){
    f.opening(0,0.24,2.14,2.22,0.91,true);
    shoulders(f,3.56,1.88,0.65);
    f.opening(0,4.57,0.74,0.75,0.37);
    for(const sign of sides) f.pilaster(sign*2.65,0.23,5.91,0.49);
    cornice(f,6.28);
    // Ember s0-r51: threshold steps at the portal, a sill and lintel
    // dressing the upper light, strips linking door and pilasters,
    // pilaster capitals and bases, and a plinth course.
    f.box(f.stone,0,0.04,3.0,0.2,0.07,1);
    f.box(f.stone,0,0.18,2.5,0.16,0.055,1);
    f.box(f.stone,0,4.3,1.25,0.2,0.07,1);
    f.box(f.stone,0,5.72,1.2,0.18,0.07,1);
    band(f,0.28,0.36);
    for(const sign of sides){
      f.box(f.stone,sign*1.95,0.28,0.36,5.5,0.08,0);
      f.box(f.stone,sign*2.65,5.72,0.66,0.3,0.07,0);
      f.box(f.stone,sign*2.65,0.26,0.64,0.3,0.07,0);
    }
  }}},f=>{
    f.opening(0,2.73,1.04,1.41,0.52);
    for(const sign of sides) f.pilaster(sign*2.62,0.24,5.9,0.41);
    cornice(f,6.28);
    // Ember s0-r51: a sill under the side light, flanking division
    // strips, pilaster capitals and bases, and a plinth course.
    f.box(f.stone,0,2.45,1.5,0.2,0.07,1);
    band(f,0.28,0.36);
    for(const sign of sides){
      f.box(f.stone,sign*1.3,0.3,0.36,5.6,0.08,0);
      f.box(f.stone,sign*2.62,5.72,0.6,0.3,0.07,0);
      f.box(f.stone,sign*2.62,0.26,0.58,0.3,0.07,0);
    }
  });
  // Hexagonal drum, shallow curved dome and lantern on a continuous terrace.
  const profile=[[1,6.85],[0.99,7.04],[0.79,7.04],[0.77,7.33],[0.69,7.94],
    [0.55,8.48],[0.36,8.91],[0.14,9.12],[0.14,9.81],[0,10.06]];
  const ring=p.rings[0];
  for(let i=0;i<6;i++) {
    const corner=(k,[s,y])=>[ring[k%6][0]*s,y,ring[k%6][1]*s];
    for(let j=1;j<profile.length;j++){
      const a=profile[j-1], b=profile[j];
      quad(g,j>=4 && j<=7 ? 'roof' : 'trim',corner(i,a),corner(i+1,a),corner(i+1,b),corner(i,b));
    }
  }
  g.box('trim',0,9.93,0,0.14,1.07,0.14);
  g.box('trim',0,10.58,0,0.66,0.13,0.13);
}

export function aveiroCathedral(g,p) {
  shell(g,p,15.9,4.54,[0,1],{0:{draw(f){
    f.opening(0,0.46,3.47,3.73,1.35,true);
    for(const sign of sides) {
      f.pilaster(sign*6.79,0.33,14.61,0.72);
      f.opening(sign*9.42,6.8,1.75,5.01,0.89);
      for(const offset of [2.4,3.34]) {
        const x=sign*offset;
        f.pilaster(x,0.47,6.14,0.55);
        if(f.detail) for(let j=0;j<10;j++){
          const y=1.15+j*0.48;
          f.ribbon(f.stone,[[x-0.27,y],[x+0.27,y+0.24]],
            [[x-0.27,y+0.12],[x+0.27,y+0.36]],0.044,false,0);
        }
      }
    }
    f.box(f.stone,0,6.61,8.12,0.48,0.041);
    shoulders(f,7.29,4.02,1.17);
    f.opening(0,9.17,2.63,3.35,0.88);
    cornice(f,15.11);
    shoulders(f,15.43,7.01,3.38);
    wheel(f,16.78,0.63,6);
    // Ember R6: grounded threshold steps at the great portal, a
    // keystone over its arch, granite sills under the tall side and
    // central upper lights, an upper pilaster strip in each outer
    // bay, and corbels below the front cornice.
    f.box(f.stone,0,0.05,4.3,0.22,0.07,1);
    f.box(f.stone,0,0.24,3.6,0.2,0.05,1);
    f.box(f.stone,0,5.45,0.44,0.62,0.07,1);
    f.box(f.stone,0,8.89,3.05,0.22,0.07,1);
    for(const sign of sides){
      f.box(f.stone,sign*9.42,6.52,2.15,0.22,0.07,1);
      f.pilaster(sign*5.4,7.2,7.6,0.44);
    }
    if(f.detail>=2) bays(f,1.8,x=>f.box(f.stone,x,14.73,0.42,0.3,0.08,0));
  }}},f=>{
    bays(f,5.27,(x,step)=>{
      f.opening(x,8.24,1.33,4.27,0.65);
      // Ember R6: sills under the nave lights, division strips
      // between them, a plinth course and corbels below the cornice.
      f.box(f.stone,x,7.96,1.75,0.22,0.07,1);
      if(step>3.5) f.box(f.stone,x-step/2+0.28,0.3,0.45,14.7,0.09,1);
    });
    band(f,0.3,0.42);
    if(f.detail>=2) bays(f,1.8,x=>f.box(f.stone,x,14.73,0.42,0.3,0.08,0));
    cornice(f,15.11);
  });
  pavilion(g,p,10.52,10.24,6.13,15.65,26.67,30,limestone,f=>{
    f.opening(0,2.34,1.18,1.92,0.54);
    band(f,5.37,0.26);
    bells(f,5.52);
    // Ember R6: a sill under the tower light, corner pilasters and
    // corbels below the tower band.
    f.box(f.stone,0,2.06,1.55,0.2,0.07,1);
    for(const s of sides) f.pilaster(s*(f.half-0.34),0.25,9.8,0.38);
    if(f.detail>=2) bays(f,1.5,x=>f.box(f.stone,x,4.99,0.38,0.3,0.08,0));
  });
}

export function viseu(g,[p]) {
  // Limewashed panels stand proud of the recessed shell but behind the
  // granite reveals. Keep the rusticated bases and tower caps exposed.
  g.materials.white.color.setHex(0xffffff);
  shell(g,p,16.29,3.31,[0,1],{0:{span:3,draw(f){
    for (const sign of sides) {
      f.box('white',sign*10.08,0.72,5.74,13.03,0.338);
      f.box('white',sign*4.63,0.72,2.88,13.03,0.338);
      f.pilaster(sign*12.98,0.27,13.93,0.51);
      f.pilaster(sign*6.12,0.27,13.93,0.71);
      f.pilaster(sign*3.13,0.36,6.25,0.51);
      f.opening(sign*4.63,1.58,1.21,2.71,0.58);
      f.opening(sign*4.63,7.89,1.63,3.09,0.72);
      const hood=[[-1.28,11.98],[0,12.67],[1.28,11.98]].map(([x,y])=>[x+sign*4.63,y]);
      f.ribbon(f.stone,hood,hood.map(([x,y])=>[x,y+0.19]),0.063,false,1);
      balcony(f,sign*4.63,7.58,2.44);
      for (const y of [2.31,9.13]) f.opening(sign*10.08,y,1.53,2.73,0.87);
      // Ember R6: granite sills under both window registers and a
      // pilaster strip dividing the outer bays of the Rococo front.
      f.box(f.stone,sign*4.63,1.3,1.6,0.22,0.07,1);
      f.box(f.stone,sign*4.63,7.61,2.05,0.22,0.07,1);
      f.box(f.stone,sign*10.08,2.03,1.9,0.22,0.07,1);
      f.box(f.stone,sign*10.08,8.85,1.9,0.22,0.07,1);
      f.pilaster(sign*7.35,0.3,13.2,0.42);
    }
    f.box('white',0,0.72,5.82,13.03,0.338);
    f.opening(0,0.39,3.27,3.69,1.36,true);
    shoulders(f,5.58,2.67,0.83);
    f.opening(0,7.14,2.32,3.75,1.14);
    balcony(f,0,6.81,5.83);
    cornice(f,13.97);
    // Ember R6: grounded threshold steps at the great portal, a sill
    // under the central upper light and corbels below the cornice.
    f.box(f.stone,0,0.03,4.1,0.2,0.07,1);
    f.box(f.stone,0,0.2,3.4,0.16,0.05,1);
    f.box(f.stone,0,6.86,2.75,0.22,0.07,1);
    if(f.detail>=2) bays(f,1.8,x=>f.box(f.stone,x,13.59,0.42,0.3,0.08,0));
    shoulders(f,14.52,6.49,3.67);
    wheel(f,15.83,0.83,8);
  }}},f=>{
    bays(f,5.66,(x,step)=>{
      f.opening(x,7.11,1.46,3.32,0.76);
      // Ember R6: granite sills under the nave lights, division
      // strips between them, a plinth course and corbels below the
      // side cornice.
      f.box(f.stone,x,6.83,1.85,0.22,0.07,1);
      if(step>3.5) f.box(f.stone,x-step/2+0.28,0.3,0.45,13.8,0.09,1);
    });
    band(f,0.3,0.4);
    if(f.detail>=2) bays(f,1.8,x=>f.box(f.stone,x,14.52,0.42,0.3,0.08,0));
    cornice(f,14.9);
  },{palette:granite,skirt:0.35});
  for(const x of [-7.64,12.76]) pavilion(g,p,x,10.55,5.96,16.1,21.9,25,granite,f=>{
    f.box('white',0,0.74,3.93,4.14,0.338);
    bells(f);
    // Ember R6: a sill under the bell opening and corner pilasters
    // on the paired tower shafts.
    f.box(f.stone,0,0.88,2.25,0.2,0.07,1);
    for(const s of sides) f.pilaster(s*(f.half-0.34),0.25,4.6,0.36);
  });
}

// Letter strokes are relief on the central tile tablet.
function stationName(f) {
  f.box('trim',0,4.32,5.22,0.97,0.17);
  const glyphs=['031023 0222','001320','20000323 0121','1013','0300202101 1123','0003232000'];
  for(const [i,glyph] of glyphs.entries()) for(const path of glyph.split(' ')) {
    const points=path.match(/../g).map(([a,b])=>[(i-2.5)*0.79+(a-1)*0.21,5.1-b*0.2]);
    for(let j=1;j<points.length;j++){
      const [x,y]=points[j-1], [u,v]=points[j], len=Math.hypot(u-x,v-y);
      const side=d=>[[x+d*(v-y)/len,y-d*(u-x)/len],[u+d*(v-y)/len,v-d*(u-x)/len]];
      f.ribbon('stone',side(-0.042),side(0.042),0.087,false,0);
    }
  }
}

export function station(g,p) {
  const ring=p.rings[0];
  function wing(f){
    bays(f,3.04,(x,w)=>{
      f.opening(x,0.62,1.36,2.52,0.54);
      f.box('trim',x,4.23,w-0.46,1.26,0.22);
      f.box('stone',x,4.36,w-0.77,1.01,0.18,1);
      f.box('trim',x,4.46,w-0.96,0.8,0.14,1);
    });
    cornice(f,5.88);
  }
  shell(g,p,6.42,1.61,[1,0],{
    1:{span:3,draw:wing},5:{span:6,draw:wing},13:{span:8,draw(f){
      for(const x of [-3.34,0,3.34]) f.opening(x,0.31,1.67,2.61,0.82,true);
      stationName(f);
      cornice(f,5.88);
    }},23:{span:6,draw:wing},30:{span:3,draw:wing},33:{span:2,draw:wing},
    35:{span:28,draw:wing},
  },wing);
  // Raised booking hall follows both the projecting front and rear nodes.
  const centre=[...ring.slice(13,22),...ring.slice(46,53)];
  shell(g,{...p,rings:[centre]},3.44,2.26,[0,1],{0:{span:8,draw(f){
    for (const x of [-3.41,0,3.41]) {
      f.box('trim',x,0.32,2.67,2.42,0.34);
      f.opening(x,0.53,1.13,1.52,0.43);
    }
    band(f,2.96,0.22);
    wheel(f,4.03,0.49,4);
  }},9:{span:6,draw:f=>band(f,2.96,0.22)}},null,{lift:6.3});
}

export function patudos(g,[p]) {
  const palette=['white','ochre','tile','sage'];
  function upper(f) {
    bays(f,4.22,(x,w)=>{
      f.opening(x,4.74,1.31,1.82,0.42);
      // Ember s0-r58 (Patudos upper register): ochre sills stepped
      // below the openings and division strips between the bays.
      f.box(f.stone,x,4.46,1.85,.2,.07,1);
      if(w>3) f.box(f.stone,x-w/2+0.22,4.3,.38,2.9,.08,1);
    });
    band(f,3.83,0.22);
    cornice(f,7.44);
    // Ember s0-r58: corbels carrying the cornice at close range.
    if(f.detail>=2) bays(f,1.9,x=>f.box(f.stone,x,6.95,.36,.34,.08,0));
    // Ember s0-r61: dentils step below the sill band at close range.
    if(f.detail>=2) bays(f,1.9,x=>f.box(f.stone,x,3.48,.34,.28,.08,0));
  }
  shell(g,p,8,2.45,[1,0],{
    2:{recess:1.02,draw(f){
      for(let i=-2;i<=2;i++) {
        const x=i*3.86;
        f.opening(x,0.44,2.71,2.02,1.07,true);
        f.opening(x,4.65,1.66,1.61,0.73);
        f.box('sage',x,4.79,.075,1.42,.25,0);
        f.box('ochre',x,4.47,2,.14,.10,1);
      }
      // Raul Lino's courtyard gallery reads as a deep veranda with clear
      // masonry piers, a lintel course and shadow below its open edge.
      for(let i=0;i<6;i++) f.pilaster((i-2.5)*3.86,.32,4.07,.42);
      band(f,3.94,.27,.12);
      f.box('ochre',0,4.21,18.42,.18,.065);
      balcony(f,0,4.31,18.42);
      cornice(f,7.44);
      // Ember s0-r58 (Patudos courtyard gallery): threshold steps at
      // the five arched ground openings, wider pier base and capital
      // slabs, sill lips stepped below the upper ochre sills, a
      // plinth course and corbels under the cornice at close range.
      for(let i=-2;i<=2;i++) {
        const x=i*3.86;
        f.box(f.stone,x,.12,3.15,.22,.08,1);
        if(f.detail>=2) f.box(f.stone,x,.32,2.9,.18,.06,0);
        f.box(f.stone,x,4.28,2.3,.18,.06,1);
        // Ember s0-r61: keystones close the five gallery arches and
        // corbel brackets carry the balcony slab at close range.
        if(f.detail>=2) {
          f.box(f.stone,x,3.58,.34,.34,.07,0);
          f.box(f.stone,x,3.98,.3,.24,.06,0);
        }
      }
      for(let i=0;i<6;i++) {
        const x=(i-2.5)*3.86;
        f.box(f.stone,x,.32,.62,.34,.06,1);
        f.box(f.stone,x,4.05,.62,.32,.06,1);
      }
      f.box(f.stone,0,.14,2*f.half,.38,.07,1);
      if(f.detail>=2) bays(f,1.9,x=>f.box(f.stone,x,6.95,.36,.34,.08,0));
    }},
    4:{draw(f){
      upper(f);
      f.opening(0,0.3,2.61,2.14,0.97,true);
      for(const sign of sides) {
        f.pilaster(sign*2.39,0.27,3.48,0.51);
        for(let i=1;i<=4;i++) f.opening(sign*4.11*i,1.23,1.29,1.66,0.49);
      }
      // Ember s0-r58 (Patudos street front): threshold steps at the
      // arched door, dressed pilaster bases and capitals, sills
      // under the flanking lights, division strips between them
      // and a plinth course.
      f.box(f.stone,0,.04,3.2,.22,.07,1);
      if(f.detail>=2) f.box(f.stone,0,.24,2.8,.16,.06,0);
      // Ember s0-r61: a keystone closes the street-door arch and a
      // stepped sill lip runs below each ground-floor sill at close range.
      if(f.detail>=2) f.box(f.stone,0,3.5,.36,.42,.07,0);
      for(const sign of sides) {
        f.box(f.stone,sign*2.39,.27,.74,.34,.06,1);
        f.box(f.stone,sign*2.39,3.38,.74,.32,.06,1);
        for(let i=1;i<=4;i++) {
          f.box(f.stone,sign*4.11*i,.97,1.85,.2,.07,1);
          if(f.detail>=2) f.box(f.stone,sign*4.11*i,.76,2.05,.17,.07,0);
          if(i<4) f.box(f.stone,sign*(4.11*i+2.055),1.1,.36,2.5,.08,1);
        }
      }
      f.box(f.stone,0,.16,2*f.half,.4,.07,1);
    }},
  },f=>{
    upper(f);
    bays(f,4.22,(x,w)=>{
      f.opening(x,1.25,1.29,1.66);
      // Ember s0-r58 (Patudos secondary fronts): sills under the
      // ground lights and division strips between the bays.
      f.box(f.stone,x,.99,1.85,.2,.07,1);
      if(w>3) f.box(f.stone,x-w/2+0.22,1.15,.36,2.5,.08,1);
    });
    f.box(f.stone,0,.16,2*f.half,.4,.07,1);
  },{palette});
  pavilion(g,p,-12.975,-1.1045,5.55,7.79,13.73,17,palette,f=>{
    for(const x of [-0.94,0.94]) f.opening(x,3.05,1.14,1.29,0.58);
    band(f,2.77,.18,.12);
    band(f,5.36,.18,.075);
    cornice(f,5.41);
    // Ember s0-r58 (Patudos coach-house tower): sills under its two
    // lights, a centre mullion strip, corner strips, a plinth
    // course and corbels under the cap cornice at close range.
    for(const x of [-0.94,0.94]) f.box(f.stone,x,2.79,1.6,.2,.07,1);
    // Ember s0-r61: sill lips step below the tower-light sills.
    if(f.detail) for(const x of [-0.94,0.94]) f.box(f.stone,x,2.58,1.75,.16,.06,1);
    f.box(f.stone,0,2.9,.4,2.2,.08,1);
    for(const s of sides) f.box(f.stone,s*(f.half-0.25),.3,.4,5.2,.08,1);
    f.box(f.stone,0,.2,2*f.half,.4,.07,1);
    if(f.detail>=2) bays(f,1.9,x=>f.box(f.stone,x,4.95,.34,.3,.08,0));
  },true);
}

export function library(g,p) {
  // A hip facing the courtyard exposes the tile slope above the entablature.
  const eaves=p.rings[0].map(([x,z])=>[x,14.6,z]);
  const north=[0,18,-11.6], south=[0,18,11.6];
  g.triangle('roof',eaves[0],eaves[1],north);
  g.quad('roof',eaves[1],eaves[2],south,north);
  for (let i=2;i<4;i++) g.triangle('roof',eaves[i],eaves[i+1],south);
  for (let i=4;i<8;i++) g.triangle('roof',eaves[i],eaves[(i+1)%8],north);
  g.triangle('roof',eaves[4],north,south);
  shell(g,p,14.6,0,[0,1],{2:{span:2,recess:0.94,draw(f){
    // Narrow shadow reveals trace the inside of each shaft.
    for(const sign of sides) for(const x of [3.39,4.87])
      f.box('detail',sign*x,1.67,1.09,6.65,0.853);
    f.opening(0,0.96,4.63,4.16,2.11,true);
    for(const sign of sides){
      for(const x of [3.39,4.87]) {
        const centre=sign*x;
        // Tapered engaged shafts intersect the backing and both moulded ends.
        const n=12+4*f.detail;
        function shaft(i,y,r){
          const t=i*Math.PI*2/n;
          return f.point(centre+r*Math.sin(t),y,0.53-r*Math.cos(t));
        }
        for(let i=0;i<n;i++) g.quad('trim',shaft(i,1.81,0.478),shaft(i+1,1.81,0.478),
          shaft(i+1,8.22,0.425),shaft(i,8.22,0.425));
        for(const [y,w,h,d] of [[0.81,1.32,0.73,0.081],[1.51,1.19,0.36,0.039],
          [8.14,1.08,0.28,0.054],[8.41,1.26,0.55,0.072],[8.94,1.41,0.21,0.024]])
          f.box('trim',centre,y,w,h,d);
      }
      f.pilaster(sign*7.66,0.25,13.31,0.66);
    }
    for(let i=0;i<4;i++) f.box('trim',0,0.22+i*0.17,11.4-i*0.51,0.18,0.046+i*0.038);
    // Ember R5: a wider grounded marble step under the courtyard
    // portal flight, pilaster strips between the outer engaged
    // shafts and the corner pilasters, and corbels under the cornice.
    f.box(f.stone,0,0.02,12.7,0.2,0.07,1);
    for(const sign of sides) f.box(f.stone,sign*6.28,0.25,0.5,13.31,0.09);
    f.box('trim',0,9.14,11.81,0.58,0.054);
    f.box('detail',0,9.71,12.12,0.24,0.088);
    f.box('trim',0,9.93,12.52,0.27,0.026);
    shoulders(f,10.22,6.12,3.35);
    // Contrasting escutcheon backing, five shields and a raised crown.
    for(const [key,r,d] of [['detail',1.42,0.22],['trim',1.19,0.098]]) {
      f.ribbon(key,[[-r,11.37],[0,11.37-r*0.74],[r,11.37]],
        [[-r,11.37+r],[0,11.37+r],[r,11.37+r]],d);
    }
    f.box('detail',0,12.59,2.58,0.46,0.17);
    f.box('trim',0,12.64,2.44,0.29,0.04);
    for(let i=-2;i<=2;i++) f.box('trim',i*0.48,12.9,0.28,0.38-0.055*Math.abs(i),0.065);
    cornice(f,14.01);
  }},4:{span:4,draw:stacks}},stacks);
  function stacks(f) {
    bays(f,4.46,(x,step)=>{
      f.opening(x,2.04,1.17,1.64);
      f.opening(x,7.39,1.46,3.63,0.72);
    });
    band(f,0.3,0.35,0.08);
    band(f,5.48,0.24);
    cornice(f,14.01);
  }
}
