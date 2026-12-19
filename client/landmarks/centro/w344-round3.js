import { archCurve } from '../geometry.js';
import { quad, triangle } from '../lisboa/geometry.js';
import { shell } from './w344-faces.js';

export function band(f, y, height, setback=0.1) {
  f.box(f.stone,0,y,2*f.half,height,setback);
}

export function bays(f, pitch, draw) {
  const count = Math.max(1,Math.floor(2*f.half/pitch));
  const step = 2*f.half/count;
  for (let i=0;i<count;i++) draw((i-(count-1)/2)*step,step);
}

export function balcony(f,x,y,width) {
  f.box(f.stone,x,y,width,0.22,0.038);
  f.box(f.dark,x,y+1.01,width,0.075,0.057);
  const count = Math.ceil(width/1.35);
  for (let i=0;i<=count;i++) {
    const u=x+(i/count-0.5)*(width-0.12);
    f.box(f.dark,u,y+0.22,0.077,0.79,0.069);
    if (i===count || !f.detail) continue;
    f.box(f.stone,u+width/count/2,y-0.25,0.24,0.26,0.092,1);
    for (let j=1;j<5;j++) f.box(f.dark,u+j*(width-0.12)/count/5,y+0.22,0.033,0.79,0.084,0);
  }
}

// Five through arches. The soffit, front and rear spandrels share the
// same curve. No opaque plinth occupies the former mill's water channels.
function tideMill(g) {
  const pitch=5.68, pier=0.83, z0=-7.19, z1=7.19;
  const edge=(x,y,z)=>[x,y,z];
  for (let i=0;i<=5;i++) {
    const x=(i-2.5)*pitch;
    g.box('granite',x,-0.55,0,pier,3.7,z1-z0);
    if (g.detail) g.box('granite',x,1.22,0,pier+0.22,0.22,14.48);
    if (i===5) break;
    const curve=archCurve(pitch-pier,1.21,false,8+4*g.detail)
      .map(([u,v])=>[x+pitch/2+u,1.44+v]);
    for (let j=1;j<curve.length;j++) {
      const [a,y]=curve[j-1], [b,h]=curve[j];
      quad(g,'granite',edge(a,y,z0),edge(b,h,z0),edge(b,h,z1),edge(a,y,z1));
      for (const z of [z0,z1]) {
        const corners=[[a,y,z],[b,h,z],[b,3.15,z],[a,3.15,z]];
        quad(g,'granite',...(z===z0 ? corners.reverse() : corners));
      }
    }
  }
}

export function capitania(g,[p],h) {
  tideMill(g);
  function range(f) {
    bays(f,3.45,(x,w)=>{
      f.opening(x,1.05,1.36,1.87,0.26);
      f.opening(x,4.46,1.37,1.88);
      f.opening(x,7.24,1.05,1.32);
      // Ember R8: granite sills under all three window rows and pier
      // strips dividing the canal-front bays.
      f.box(f.stone,x,0.8,1.85,0.2,0.08,1);
      f.box(f.stone,x,4.21,1.85,0.2,0.08,1);
      f.box(f.stone,x,7.0,1.55,0.2,0.08,1);
      f.box(f.stone,x-w/2+0.24,0.3,0.38,8.6,0.09,1);
    });
    band(f,3.38,0.19);
    band(f,9.04,0.19);
    // Ember R8: corbels carry the top band at close range.
    if(f.detail>=2 && f.half>2) bays(f,1.9,x=>f.box(f.stone,x,8.68,0.42,0.34,0.09,0));
  }
  shell(g,p,9.55,h-12.7,[1,0],{3:{draw(f){
    range(f);
    for (const sign of [-1,1]) f.pilaster(sign*13.67,0.23,8.78,0.65);
    balcony(f,0,4.18,23.08);
    for (let i=-3;i<=3;i++) f.box(f.stone,i*3.58,8.79,0.32,0.25,0.067,1);
    // Ember R8: a dressed ledge under the raised ground-floor centre
    // light of the river front and a keystone over its top light.
    f.box(f.stone,0,0.82,2.1,0.22,0.09,1);
    if(f.detail>=2) f.box(f.stone,0,8.68,0.34,0.5,0.08,0);
  }}},range,{palette:['white','granite','tile','dark'],lift:3.15,soffit:true});
}

// Each half of a circular light is a strip on the wall. The stone rim
// and tracery use the same local coordinates as the glazing behind them.
export function wheel(f,y,r,spokes) {
  const half=(radius,sign)=>archCurve(2*radius,radius,false,12+4*f.detail)
    .map(([u,v])=>[u,y+sign*v]);
  f.ribbon(f.dark,half(r,-1),half(r,1),0.29);
  f.ribbon(f.stone,half(r,1),half(r+0.19,1),0.13);
  f.ribbon(f.stone,half(r+0.19,-1),half(r,-1),0.13);
  for (let i=0;i<spokes;i++) {
    const angle=i*Math.PI*2/spokes, c=Math.cos(angle), s=Math.sin(angle);
    const ray=v=>[0.11,r].map(u=>[c*u-s*v,y+s*u+c*v]);
    f.ribbon(f.stone,ray(-0.055),ray(0.055),0.17,false,1);
  }
  f.ribbon(f.stone,half(0.25,-1),half(0.25,1),0.09,false,1);
}

export function archivolts(f,y,width,spring,rise,count,pointed=false) {
  const curve = d=>archCurve(width+2*d,rise+d,pointed,10+4*f.detail)
    .map(([x,v])=>[x,y+spring+v]);
  f.box(f.dark,0,y,width,spring,0.32);
  f.ribbon(f.dark,curve(0).map(([x])=>[x,y+spring]),curve(0),0.32);
  for (let i=0;i<count;i++) {
    const depth=0.27-i*0.05, range=i===0 ? 2 : i<3 ? 1 : 0;
    f.ribbon(f.stone,curve(i*0.22),curve(i*0.22+0.21),depth,false,range);
    for (const sign of [-1,1]) {
      const x=sign*(width/2+i*0.22+0.105);
      f.box(f.stone,x,y,0.21,spring,depth,range);
      f.box(f.stone,x,y+spring-0.19,0.22,0.2,depth-0.04,range);
      f.box(f.stone,x,y,0.22,0.23,depth-0.035,range);
    }
  }
  f.box(f.dark,0,y,0.07,spring,0.28,1);
  for (const t of [0.2,0.75]) f.box(f.dark,0,y+t*spring,width,0.087,0.24,0);
}

export function buttress(f,x,height) {
  for (let i=0;i<3;i++) {
    const y=0.2+height*i/3, w=1.2-i*0.22;
    f.box(f.stone,x,y,w,height/3,0.058+i*0.046);
    f.box(f.stone,x,y+height/3-0.14,w+0.09,0.14,0.031+i*0.046,1);
  }
}

export function claraVelha(g,p) {
  shell(g,p,13.68,p.h-13.68,[0,1],{
    0:{span:2,draw(f){
      archivolts(f,0.34,3.2,3.15,1.97,4,true);
      wheel(f,10.38,2.01,12);
      for (const sign of [-1,1]) {
        buttress(f,sign*6.59,12.54);
        f.opening(sign*4.29,6.12,0.82,3.15,0.89);
      }
      band(f,13.06,0.27);
    }},
  }, f=>{
    if (f.half<1.6) return;
    bays(f,6.9,(x,step)=>{
      f.opening(x,6.51,1.07,3.82,1.13);
      if (step>4) buttress(f,x-step/2+0.74,11.86);
    });
    band(f,12.78,0.23);
  },{pointed:true});
}

export function alporao(g,[p],h) {
  shell(g,p,h-3.2,3.2,[0,1],{
    2:{draw(f){
      archivolts(f,0.31,1.72,2.39,0.86,5);
      const hood=[[-2.51,4.01],[0,6.23],[2.51,4.01]];
      f.ribbon(f.stone,hood,hood.map(([x,y])=>[x,y+0.28]),0.065);
      wheel(f,8.26,1.29,8);
      for (const sign of [-1,1]) buttress(f,sign*4.32,9.82);
    }},
  },f=>{
    bays(f,6.52,(x,step)=>{
      f.opening(x,6.07,0.72,2.07,0.36);
      if (step>4.5) buttress(f,x-step/2+0.78,9.52);
    });
    band(f,10.08,0.21);
  },{palette:['sandstone','lioz','tile','dark']});
}

export function guarda(g,[p],height) {
  // The legacy keep stops 10 cm below its rounded registry reference.
  const h=height-0.1;
  function curtain(f, gate=false) {
    if (gate) archivolts(f,0.93,1.36,1.86,0.95,3,true);
    const n=Math.max(2,Math.round(2*f.half/1.64));
    const pitch=2*f.half/n;
    for (let i=0;i<n;i++) {
      const x=(i-(n-1)/2)*pitch;
      f.box(f.wall,x,h-1.11,pitch*0.55,1.11,0.074);
      f.box(f.stone,x,h-0.13,pitch*0.59,0.13,0.045,1);
      if (i%2===0) {
        f.opening(x,7.13,0.24,1.36);
        // Ember s0 r52: dressed sandstone sills under the curtain
        // arrow slits that pierce the granite keep face.
        f.box(f.stone,x,6.88,0.72,0.2,0.07,1);
      }
    }
    band(f,h-1.65,0.31);
    // Ember s0 r52: a permanent granite plinth course at the foot of
    // the keep, a mid-height string course dividing the shaft, corner
    // strips closing each face and corbels carrying the top band.
    band(f,0.5,0.36);
    f.box(f.stone,0,3.4,2*f.half,0.24,0.08,1);
    for (const sign of [-1,1])
      f.box(f.stone,sign*(f.half-0.32),0.3,0.38,h-2.3,0.09,1);
    if (f.detail>=2) bays(f,1.9,x=>f.box(f.stone,x,h-2.12,0.44,0.34,0.08,0));
    if (gate) {
      // Ember s0 r52: threshold steps below the pointed gate arch, a
      // keystone over its crown and jamb strips flanking the passage.
      f.box(f.stone,0,0.28,2.7,0.24,0.07,1);
      f.box(f.stone,0,0.54,2.05,0.18,0.05,1);
      f.box(f.stone,0,3.82,0.36,0.55,0.07,1);
      for (const sign of [-1,1])
        f.box(f.stone,sign*1.22,0.93,0.3,2.5,0.08,1);
    }
    for (const sign of [-1,1]) {
      for (let i=0;i<16;i++) {
        const width=i%2 ? 0.41 : 0.62;
        f.box(f.wall,sign*(f.half-width/2),0.31+i*0.72,width,0.696,0.13,0);
      }
    }
  }
  shell(g,p,h-1.08,0,[1,0],{4:{draw:f=>curtain(f,true)}},
    f=>curtain(f),{palette:['granite','sandstone','granite','dark'],skirt:0.35});
}

export function caramulo(g,[p],h) {
  const [main,court,annex]=p.points;
  const palette=['white','granite','tile','dark'];
  function gallery(f) {
    bays(f,4.14,x=>f.opening(x,4.92,1.25,1.93));
    band(f,0.96,0.23);
    band(f,9.21,0.27);
  }
  function cloister(f) {
    bays(f,2.38,(x,step)=>{
      f.opening(x,0.41,step-0.72,2.34,(step-0.72)/2);
      f.opening(x,5.28,1.07,1.56);
    });
    band(f,3.98,0.29);
  }
  shell(g,{...p,points:[main,court]},h-3.12,3.12,[0,1],{
    3:{span:2,draw(f){
      for (const x of [-6.6,0,6.6]) {
        f.opening(x,0.36,x ? 1.75 : 2.35,2.66,x ? 0.88 : 1.18,true);
        f.opening(x,5.4,1.65,2.16);
      }
      for (const x of [-9.47,-3.39,3.39,9.47]) f.pilaster(x,0.23,8.91,0.55);
      band(f,4.43,0.32);
      band(f,9.14,0.36);
      balcony(f,0,4.83,4.99);
    }},
  },gallery,{palette,court:cloister});
  shell(g,{...p,points:[annex]},h-3.12,3.12,[0,1],{
    2:{draw(f){
      gallery(f);
      for (const x of [-5.64,0,5.64]) f.opening(x,0.37,2.02,2.53,1.01,true);
    }},
  },gallery,{palette});
}

// Towers rise from within the surveyed parent. The four hips share the
// wall corners, so neither the cap nor its fascia extends past the lot.
function turret(g,p,ring,lift,top,height,palette,draw) {
  shell(g,{...p,points:[ring]},top-lift,0,[1,0],{},draw,{palette,lift,skirt:0.35});
  const base=g.geographicElevation ? p.y : 0;
  const apex=[ring.reduce((s,v)=>s+v[0],0)/4,base+height,ring.reduce((s,v)=>s+v[1],0)/4];
  for (let i=0;i<4;i++) {
    const [x,z]=ring[i], [u,v]=ring[(i+1)%4];
    triangle(g,palette[2],[x,base+top,z],[u,base+top,v],apex);
  }
}

export function ceramica(g,[p],h) {
  const palette=['granite','lioz','tile','dark'];
  const upper=f=>{
    bays(f,4.1,x=>{
      f.opening(x,5.04,1.31,1.86,0.29);
      // Ember R7: lioz sills under the upper sash row of the villa.
      f.box(f.stone,x,4.78,1.72,0.22,0.07,1);
    });
    // Ember R7: corbels carry the upper eaves band at close range.
    if(f.detail>=2) bays(f,1.85,x=>f.box(f.stone,x,7.3,0.4,0.3,0.08,0));
    band(f,7.67,0.24);
  };
  shell(g,p,8.2,2.92,[1,0],{
    1:{draw(f){
      upper(f);
      for (const sign of [-1,1]) {
        const x=sign*5.18;
        f.opening(x,0.46,1.83,2.27,0.92,true);
        // Ember R7: grounded threshold steps at the two canopied
        // entrances and a sill under the central garden light.
        f.box(f.stone,x,0.18,2.35,0.2,0.06,1);
        f.box(f.stone,x,0.36,2.05,0.16,0.05,1);
        for (const dx of [-1.57,1.57]) f.pilaster(x+dx,0.31,3.56,0.32);
        balcony(f,x,3.87,3.83);
        f.box('tile',x,4.1,3.98,0.16,0.027);
      }
      f.opening(0,1.49,1.34,1.71);
      f.box(f.stone,0,1.23,1.74,0.22,0.07,1);
    }},
  },f=>{
    upper(f);
    bays(f,4.1,(x,w)=>{
      f.opening(x,1.28,1.31,1.92);
      // Ember R7: sills under the ground-floor lights, granite pier
      // strips between the bays and a plinth course on the side faces.
      f.box(f.stone,x,1.02,1.72,0.22,0.07,1);
      f.box(f.stone,x-w/2+0.27,0.32,0.36,7.2,0.09,1);
    });
    band(f,0.32,0.3,0.09);
    band(f,3.79,0.23);
  },{palette,margin:0.68});
  turret(g,p,[[-8.75,-1.25],[-8.75,4.25],[-3.25,4.25],[-3.25,-1.25]],
    6.2,h-2.33,h,palette,f=>{
      for (const x of [-0.88,0.88]) {
        f.opening(x,4.24,0.81,1.13,0.39);
        // Ember R7: sills under the turret lights and corner strips
        // on the garden tower of the villa.
        f.box(f.stone,x,3.98,1.18,0.2,0.07,1);
      }
      for (const s of [-1,1]) f.box(f.stone,s*(f.half-0.28),0.3,0.34,5.6,0.09,1);
      band(f,6.02,0.18);
    });
}

export function valega(g,[p],h) {
  const palette=['white','white','tile','dark'];
  const ring=p.points[0];
  // Split off the bell tower at the surveyed western return. The old
  // square crossed the notch between the tower and the nave.
  const a=ring[10], b=ring[11];
  const split=[ring[8][0],a[1]+(b[1]-a[1])*(ring[8][0]-a[0])/(b[0]-a[0])];
  const nave=[...ring.slice(0,8),split,...ring.slice(11)];
  shell(g,{...p,points:[nave]},10.5,3.8,[0,1],{
    8:{span:3,draw(f){
      f.box('polychrome',0,0.69,14.91,9.52,0.34);
      f.opening(0,0.39,2.92,2.98,1.51,true);
      for (const sign of [-1,1]) {
        f.pilaster(sign*7.03,0.22,10.05,0.61);
        f.opening(sign*4.29,6.6,1.19,2.18,0.51);
        // Ember S0 R56 (Valega front): a deeper ceramic sill under
        // each tall side light of the polychrome front.
        f.box('white',sign*4.29,6.28,1.75,0.18,0.06,1);
        // The tall pictorial panels have pale ceramic frames and the
        // lower panels sit between the portal and the stone pilasters.
        for (const x of [2.26, 6.50]) {
          f.box('white',sign*x,0.83,0.15,8.85,0.218,1);
        }
        for (const y of [0.83,5.49,9.53]) {
          f.box('white',sign*4.38,y,4.24,0.15,0.218,1);
        }
        f.box('white',sign*2.18,0.31,0.48,2.75,0.057);
      }
      wheel(f,7.71,0.99,8);
      band(f,10.02,0.25);
      band(f,10.27,0.16,0.061);
      const verge=[[-7.24,10.27],[0,13.89],[7.24,10.27]];
      f.ribbon('white',verge.map(([x,y])=>[x,y-0.25]),verge,0.09);
      // Ember S0 R56 (Valega front): grounded threshold steps at
      // the portal, a sill under the wheel light and corbels
      // carrying the upper band between the pilasters.
      f.box('white',0,0.02,4.6,0.18,0.07,1);
      f.box('white',0,0.17,3.7,0.16,0.06,1);
      f.box('white',0,6.45,3.1,0.2,0.08,1);
      if(f.detail>=2) for(const x of [-6,-4,-2,0,2,4,6])
        f.box('white',x,9.55,0.42,0.34,0.09,0);
    }},
  },f=>{
    bays(f,5.13,x=>{
      f.opening(x,6.57,0.93,1.85,0.56);
      // Ember S0 R56 (Valega sides): a deeper sill under each upper
      // light of the whitewashed nave walls.
      f.box('white',x,6.27,1.55,0.18,0.07,1);
    });
    // Ember S0 R56 (Valega sides): a plinth course at the foot and
    // corbels under the eaves at close range. The west face crosses
    // the tower return at the surveyed 17.62 m station, so its
    // plinth is split at that joint.
    if(f.edge===7){
      f.box('white',-2.55,0.3,17.1,0.42,0.08,1);
      f.box('white',9.02,0.3,4.17,0.42,0.08,1);
    }else f.box('white',0,0.3,2*f.half,0.42,0.08,1);
    if(f.detail>=2 && f.half>3) bays(f,2.2,x=>f.box('white',x,9.85,0.42,0.34,0.09,0));
  },{palette,skirt:0.35});
  turret(g,p,[ring[8],ring[9],ring[10],split],0,h-3.1,h,palette,f=>{
    f.box('polychrome',0,0.73,2*f.half,14.7,0.34);
    for (const y of [5.82,10.08,15.46,20.18]) band(f,y,0.25);
    f.opening(0,16.33,1.64,1.98,0.9);
    f.box('white',0,17.13,0.55,0.63,0.19,1);
    f.box('white',0,17.04,0.81,0.12,0.16,1);
    // Ember S0 R56 (Valega tower): a deeper sill under the bell
    // opening and a plinth course at the tower foot on every face.
    f.box('white',0,15.98,2.3,0.2,0.07,1);
    f.box('white',0,0.3,2*f.half,0.42,0.08,1);
    if (f.edge===2) {
      // Keep the clock and its granite-toned frame below the belfry,
      // against the painted tower stage seen from the cemetery.
      const dial = (r, side) => archCurve(2*r,r,false,8)
        .map(([u,v])=>[u,13.43+side*v]);
      f.ribbon('dark',dial(0.94,-1),dial(0.94,1),0.17);
      f.ribbon('white',dial(0.78,-1),dial(0.78,1),0.14);
      f.ribbon('dark',[[-0.031,13.28],[0.031,13.28]],
        [[-0.031,13.93],[0.031,13.93]],0.10);
      f.ribbon('dark',[[0,13.40],[0.39,13.40]],[[0,13.46],[0.39,13.46]],0.10);
      // Ember S0 R56 (Valega tower): a ceramic ledge under the dial.
      f.box('white',0,12.2,2.4,0.18,0.07,1);
    }
  });
}
