import { archCurve } from '../geometry.js';
import { shell } from './w344-faces.js';
import { archivolts, band, bays } from './w344-round3.js';
import { cornice } from './w344-round4.js';
import { quad } from '../lisboa/geometry.js';

const sides=[-1,1];
const boxPlan=(x,z,w,d)=>[[-1,1],[1,1],[1,-1],[-1,-1]].map(([i,j])=>[x+i*w/2,z+j*d/2]);
const upper=(p,r)=>({...p,points:[r]});

export function trindade(g,[p],h){
  // Three recessed chords keep the complete portico within the drum.
  // The national sanctuary owns the geographic roof slab.
  function portico(f){
    const middle=f.edge===24;
    const count=middle?1:6, step=2*f.half/count;
    const width=middle?7.84:step-0.84, height=middle?9.32:7.95;
    f.box('glass',0,0.44,2*f.half,11.83,2.88);
    for(let i=0;i<count;i++){
      const x=(i-(count-1)/2)*step;
      f.box('dark',x,0.46,width,height,2.51);
      f.box('concrete',x,0.46,0.12,height,2.29,1);
      for(const s of sides){
        f.box('concrete',x+s*0.29,1.26,0.075,2.44,2.16,0);
        f.box('white',x+s*(width/2+0.14),0.45,0.27,11.81,2.32);
      }
      // Ember s1 r71: a grounded white threshold step and a keystone
      // close each of the twelve portal doors.
      f.box('white',x,0.02,width+0.34,0.16,0.07,1);
      f.box('white',x,height+0.46,0.42,0.50,0.08,0);
      // Ember s2 r80: a dressed white head cornice caps each portal door.
      f.box('white',x,height+0.96,width+0.50,0.18,0.085,1);
    }
    if(!middle){
      for(let j=0;j<10;j++){
        const w=f.half/5;
        f.box('concrete',(j-4.5)*w,8.94,w-0.11,2.81,2.41,1);
      }
      // Ember s2 r80: a dressed white corbel bracket carries each side
      // portico entablature at close range.
      for(const s of sides)
        f.box('white',s*f.half*0.5,11.80,0.34,0.38,0.085,0);
    }else{
      for(const s of sides) f.pilaster(s*4.99,0.31,12.06,1.29);
    }
    band(f,12.23,1.19,0.07);
    band(f,0.21,0.27,0.02);
  }
  shell(g,p,h-2,0,[1,0],{
    22:{span:2,recess:3.1,draw:portico},
    24:{span:3,recess:3.1,draw:portico},
    27:{span:3,recess:3.1,draw:portico},
  },f=>{
    band(f,0.55,0.44);
    band(f,14.91,0.58);
    // Ember s1 r71: a continuous dressed white parapet string course
    // runs below the roof band around the whole drum.
    f.box('white',0,15.56,2*f.half,0.22,0.08,1);
    if(f.edge%3===0 && f.half>4){
      f.opening(0,0.32,3.54,5.25);
      f.box('concrete',0,5.85,5.76,0.46,0.052);
      // Ember s1 r71: dressed white jambs and a keystone frame each
      // tall light of the rotunda.
      for(const s of sides) f.box('white',s*2.02,0.24,0.28,5.56,0.07,0);
      f.box('white',0,5.56,0.46,0.56,0.08,0);
      // Ember s2 r80: a projecting white hood crowns each tall light.
      f.box('white',0,6.34,4.62,0.22,0.085,1);
    }
    bays(f,2.84,x=>f.box('concrete',x,1.05,0.075,13.74,0.31,0));
  },{palette:['white','concrete','white','dark'],skirt:0.35,openRoof:g.geographicElevation});
  for(const s of sides){
    const x=p.x+s*4.9;
    g.box('concrete',x,h-2.37,0,2.15,2.37,118);
    g.ranges[1].box('white',x,h-0.27,0,2.38,0.26,118);
    for(let j=-5;j<=5;j++) g.ranges[0].box('white',x,h-2.16,j*10.4,2.29,1.81,0.25);
  }
}

// The shelter slab and timber soffit follow its surveyed trapezoid.
// The little chapel has a second, independent building ring.
export function aparicoes(g,[p,chapel],h){
  const ring=p.points[0];
  const slab=(y,top,key)=>{
    const row=t=>ring.map(([x,z])=>[x,t,z]);
    const a=row(y), b=row(top);
    quad(g,key,...[...a].reverse());
    quad(g,key,...b);
    for(let i=0;i<4;i++) quad(g,key,a[i],a.at(i-1),b.at(i-1),b[i]);
  };
  slab(-0.07,0.16,'concrete');
  slab(h-0.68,h,'white');
  g.box('tile',0,h-0.85,0,27.56,0.19,29.24);
  for(let i=-13;i<=13;i++) g.ranges[1].box('tile',i,h-0.99,0,0.18,0.17,29.17);
  for(let i=-6;i<=6;i++) g.ranges[0].box('concrete',0,h-1.08,i*2.22,27.55,0.13,0.08);
  for(const s of sides){
    const x=s*13.41;
    for(let j=0;j<=5;j++){
      const z=(j-2.5)*5.54;
      g.box('white',x,0.16,z,0.46,h-0.67,0.46);
      g.box('concrete',x,0.16,z,0.65,0.42,0.65);
      // Ember s1 r71: stepped concrete plinths and white abacus
      // capitals dress the twelve canopy columns.
      g.ranges[0].box('concrete',x,0.16,z,0.84,0.24,0.84);
      g.ranges[0].box('concrete',x,0.52,z,0.58,0.16,0.58);
      g.ranges[1].box('white',x,6.92,z,0.66,0.38,0.66);
      if(j<4){
        g.box('glass',x,0.21,z+2.77,0.12,6.99,5.54);
        g.ranges[1].box('white',x,0.16,z+2.77,0.16,7.02,0.09);
        // Ember s1 r71: a white transom crosses each glazed bay.
        g.ranges[1].box('white',x+s*.06,4.46,z+2.77,0.14,0.15,5.42);
      }
    }
  }
  g.box('glass',0,0.16,-13.85,26.86,7,0.14);
  for(let i=-5;i<=5;i++) g.box('white',i*2.44,0.16,-13.85,0.14,7.18,0.24);
  shell(g,{...chapel,y:0},3.51,1.29,[0,1],{2:{draw(f){
    // The small 1919 chapel has a rectangular central door and simple
    // stone corners. Retain the unobstructed approach under the canopy.
    f.opening(0,0.22,1.57,2.44,0,true);
    f.box('concrete',0,0.26,1.5,2.33,0.249);
    // Ember s1 r71: two white threshold steps ground the chapel door.
    f.box('white',0,0.02,2.45,0.18,0.075,1);
    f.box('white',0,0.20,1.95,0.16,0.06,1);
    for(let i=-2;i<=2;i++) f.box('white',i*0.25,0.36,0.035,2.12,0.232,1);
    f.box('concrete',0,2.77,2.09,0.27,0.064);
    f.box('white',0,3.32,2*f.half,0.13,0.092,1);
    for(const s of sides){
      f.pilaster(s*2.65,0.24,2.99,0.35);
      f.box('concrete',s*1.41,0.14,0.33,0.23,0.064);
    }
  }}},f=>{
    band(f,0.37,0.39);
    // Both eaves already sit below the roof in the survey. Add their
    // exposed tile lip without raising the roof slopes or the ridge.
    if(f.edge===1 || f.edge===3){
      f.box('tile',0,3.23,2*f.half,0.24,0.083,1);
    }
    if(f.edge===3){
      // East-side 1927 azulejo. Represent its blue-and-white field at
      // architectural scale without reproducing the devotional image.
      f.box('concrete',0,1.05,1.03,1.66,0.123);
      f.box('white',0,1.17,0.80,1.42,0.086,1);
      for (const x of [-0.29, 0.29]) f.box('glass',x,1.24,0.07,1.28,0.058);
      for (const y of [1.24, 2.45]) f.box('glass',0,y,0.65,0.07,0.058);
      f.box('glass',0,1.58,0.27,0.63,0.071);
    }
    if(f.edge!==0) for(const x of [-1.56,1.56]) f.opening(x,1.43,0.87,1.24,0.18);
  },{palette:['white','concrete','tile','glass'],lift:0.15});
  g.box('white',0.66,4.76,2.87,0.15,1.12,0.15);
  g.box('white',0.66,5.49,2.87,0.74,0.15,0.15);
  g.box('concrete',5.81,0.16,4.16,1.12,1.72,1.12);
  g.box('white',5.81,1.88,4.16,1.36,0.19,1.36);
}

export function tomarSynagogue(g,[p],h){
  shell(g,p,h-1.65,1.65,[0,1],{1:{draw(f){
    band(f,0.29,0.36);
    cornice(f,6.41);
    f.opening(-1.91,0.18,1.56,2.17,0.57,true);
    f.box('lioz',-1.91,0.05,2.35,0.17,0.046);
    // Ember R5: a wider grounded threshold step, a deeper sill under
    // the upper light, corner pilasters closing the whitewashed
    // front, a strip between door and window, and corbels below the
    // eaves cornice.
    f.box(f.stone,-1.91,0.0,2.95,0.16,0.07,1);
    f.box(f.stone,2.42,2.16,1.5,0.2,0.07,1);
    f.box(f.stone,0.85,0.28,0.38,5.62,0.09,1);
    if(f.half>2.2) for(const s of sides) f.pilaster(s*(f.half-0.36),0.28,5.9,0.42);
    if(f.detail>=2) bays(f,1.45,x=>f.box(f.stone,x,5.66,0.34,0.28,0.06,0));
    for(const s of sides){
      f.pilaster(-1.91+s*0.99,0.22,2.28,0.28);
      f.box('lioz',-1.91+s*0.42,1.18,0.12,0.28,0.17,0);
    }
    f.opening(2.42,2.46,0.82,1.17);
    for(let i=-2;i<=2;i++) f.box('dark',2.42+i*0.16,2.48,0.04,1.14,0.11,1);
    f.box('lioz',2.42,1.39,1.31,0.55,0.14);
    f.box('tile',0,6.72,f.half*2,0.17,0.041);
  }}},f=>{
    band(f,0.36,0.42);
    cornice(f,6.43);
    // Ember R5: sills under the rear lights, corner strips closing
    // the side faces, and corbels under the eaves band.
    if(f.edge===3) for(const x of [-1.47,1.47]){
      f.opening(x,1.94,1.17,1.77);
      f.box(f.stone,x,1.66,1.6,0.2,0.07,1);
    }
    if(f.half>2.6) for(const s of sides) f.box(f.stone,s*(f.half-0.3),0.28,0.4,5.7,0.08,1);
  });
}

export function moinho(g,[p],h){
  shell(g,p,h-2.25,2.25,[1,-0.33],{12:{draw(f){
    const step=f.half/5;
    for(let i=0;i<10;i++){
      const x=(i-4.5)*step;
      const door=i===7;
      f.opening(x,door?0.27:2.28,door?2.36:1.55,door?3.04:1.78,door?0.68:0,door);
      if(!door){
        for(const s of sides) f.box('wood',x+s*1.12,2.28,0.41,1.79,0.09,1);
        for(let j=0;j<6;j++) f.box('granite',x-0.64+j*0.25,2.32,0.064,1.68,0.14,0);
        f.box('wood',x,2.99,1.55,0.12,0.084);
        // Ember R7: granite sills under the river-side mill windows and
        // pier strips between their bays.
        f.box(f.stone,x,2.02,1.95,0.22,0.07,1);
        if(i<9) f.box(f.stone,x+step/2,0.45,0.38,4.3,0.09,1);
      } else {
        // Ember R7: threshold steps at the mill door.
        f.box(f.stone,x,0.04,2.75,0.2,0.06,1);
        f.box(f.stone,x,0.2,2.35,0.16,0.05,1);
      }
    }
    // Ember R7: corbels carry the mill eaves band on the river front.
    if(f.detail>=2) bays(f,1.7,x=>f.box(f.stone,x,4.62,0.4,0.3,0.08,0));
    band(f,4.98,0.25);
    band(f,0.29,0.34);
  }}},f=>{
    band(f,0.27,0.32);
    cornice(f,5.21);
    bays(f,4.08,(x,w)=>{
      f.opening(x,2.18,1.39,1.75);
      for(const s of sides) f.box('wood',x+s*0.49,2.26,0.11,1.59,0.13,1);
      // Ember R7: granite sills under the secondary mill lights.
      f.box(f.stone,x,1.92,1.78,0.22,0.07,1);
      f.box(f.stone,x-w/2+0.26,0.3,0.36,4.75,0.09,1);
    });
  },{palette:['white','granite','tile','wood']});
}

function lantern(g,x,z,y,h,r){
  const n=12+g.detail*2;
  g.cylinder('white',x,y,z,1.56*r,h*0.19,n);
  g.cylinder('red',x,y+h*0.18,z,1.6*r,h*0.06,n);
  g.cylinder('glass',x,y+h*0.23,z,r,h*0.48,n);
  g.cylinder('red',x,y+h*0.71,z,1.23*r,h*0.055,n);
  g.cylinder('red',x,y+h*0.765,z,1.23*r,h*0.16,n,0.44);
  g.cylinder('red',x,y+h*0.925,z,0.54*r,h*0.075,n,0.1);
  const at=(i,scale,rise)=>[x+Math.cos(i*2*Math.PI/n)*r*scale,y+h*0.24+rise,z+Math.sin(i*2*Math.PI/n)*r*scale];
  for(let i=0;i<n;i++){
    g.beam('red',at(i,1,0),at(i,1,h*0.48),0.11);
    g.beam('red',at(i,1.49,0),at(i,1.49,1.02),0.078);
    g.beam('red',at(i,1.49,1.02),at(i+1,1.49,1.02),0.09);
    g.ranges[1].beam('red',at(i,1.49,0.54),at(i+1,1.49,0.54),0.06);
    g.ranges[0].beam('red',at(i,1,0.85),at(i+1,1,0.85),0.052);
  }
}

function keepers(g,p,penedo){
  function rooms(f){
    band(f,0.24,0.58);
    cornice(f,f.eave-0.58);
    bays(f,3.98,(x,w)=>{
      const door=Math.abs(x)<0.1 && f.half>6;
      f.opening(x,door?0.25:1.28,door?1.62:1.21,door?2.91:1.7,0,door);
      if(!door) for(const s of sides) f.box('white',x+s*0.42,1.31,0.09,1.61,0.1,1);
      // Ember R6 (Penedo keeper house only): stone sills under the
      // barred lights, grounded threshold steps at the door, corner
      // pilasters and corbels below the eaves course.
      if(penedo && !door) f.box(f.stone,x,1.0,1.62,0.2,0.07,1);
      if(penedo && door){
        f.box(f.stone,x,0.03,2.15,0.2,0.07,1);
        f.box(f.stone,x,0.2,1.7,0.16,0.05,1);
      }
      // Ember R8 (Carvoeiro keeper house only): lioz sills under the
      // barred lights and grounded threshold steps at its door.
      if(!penedo && !door) f.box(f.stone,x,1.0,1.65,0.2,0.07,1);
      if(!penedo && door){
        f.box(f.stone,x,0.03,2.2,0.2,0.07,1);
        f.box(f.stone,x,0.2,1.75,0.16,0.05,1);
      }
    });
    if(penedo){
      if(f.half>2) for(const s of sides) f.pilaster(s*(f.half-0.34),0.25,f.eave-1.0,0.38);
      if(f.detail>=2) bays(f,1.6,x=>f.box(f.stone,x,f.eave-1.08,0.4,0.3,0.08,0));
    }
    if(!penedo){
      // Ember R8: corner strips and corbels below the Carvoeiro
      // keeper-house eaves course at close and middle range.
      if(f.half>2) for(const s of sides) f.box(f.stone,s*(f.half-0.34),0.25,0.42,f.eave-1.25,0.09,1);
      if(f.detail>=2) bays(f,1.6,x=>f.box(f.stone,x,f.eave-1.08,0.4,0.3,0.08,0));
    }
  }
  shell(g,p,penedo?4.21:5.2,penedo?1.59:0,[1,0],{},rooms,
    {palette:['white','lioz',penedo?'red':'white','glass']});
}

function shaft(f){
  for(const s of sides) f.pilaster(s*(f.half-0.24),0.25,f.eave-1.11,0.34);
  for(const t of [0.21,0.49,0.77]){
    const y=f.eave*t;
    f.opening(0,y,0.83,1.61,0.36);
    f.box('white',0,y+0.78,0.86,0.1,0.11,1);
  }
  band(f,f.eave-1.04,0.38,0.06);
  for(const x of [-1,0,1]) f.box('lioz',x,f.eave-1.66,0.26,0.62,0.08,1);
}

export function carvoeiro(g,[p,lamp],h){
  keepers(g,p,false);
  const x=lamp.x,z=lamp.z+2.15, peak=h+(g.geographicElevation?lamp.y:0);
  // Respect the original light centre on the north side of the T plan.
  const tower=upper(p,boxPlan(x,z,4.14,4.08));
  // Ember R8: lioz sills and lintels dress the three shaft lights of
  // the white square tower, with corbels under its gallery band.
  const carvoeiroShaft=f=>{
    shaft(f);
    for(const t of [0.21,0.49,0.77]){
      const y=f.eave*t;
      f.box(f.stone,0,y-0.28,1.3,0.2,0.07,1);
      f.box(f.stone,0,y+2.02,1.25,0.18,0.07,1);
    }
    if(f.detail>=2) bays(f,1.4,x=>f.box(f.stone,x,f.eave-1.48,0.36,0.3,0.08,0));
  };
  shell(g,tower,peak-4.35-5.06,0,[1,0],{},carvoeiroShaft,
    {lift:5.06,margin:0.31,palette:['white','lioz','lioz','glass']});
  lantern(g,x,z,peak-4.35,4.35,1.27);
}

export function penedo(g,[p,house],h){
  keepers(g,house,true);
  // Ember R6: deeper stone sills and lintels under and over the three
  // shaft lights, and corbels below the gallery band of the square
  // stone tower.
  const penedoShaft=f=>{
    shaft(f);
    for(const t of [0.21,0.49,0.77]){
      const y=f.eave*t;
      f.box(f.stone,0,y-0.28,1.3,0.2,0.07,1);
      f.box(f.stone,0,y+1.72,1.25,0.18,0.07,1);
    }
    if(f.detail>=2) bays(f,1.4,x=>f.box(f.stone,x,f.eave-1.48,0.36,0.3,0.08,0));
  };
  shell(g,p,h-4.8,0,[1,0],{1:{span:2,draw:penedoShaft},4:{span:2,draw:penedoShaft}},penedoShaft,
    {palette:['lioz','white','lioz','glass']});
  lantern(g,p.x,p.z,h-4.8,4.8,1.62);
}

// Wall caps use the inside normal of each individual surveyed segment.
export function coping(g,ring,y,key,trim){
  for(let i=0;i<ring.length;i++){
    const [x,z]=ring[i],[u,v]=ring[(i+1)%ring.length],w=Math.hypot(u-x,v-z);
    if(w<1.6) continue;
    const c=(u-x)/w,s=(v-z)/w;
    const pos=(t,d)=>[x+t*c+d*s,z+t*s-d*c];
    const [a,b]=pos(w/2,0.32);
    g.box(key,a,y-0.04,b,w-1.01,0.91,0.55,-Math.atan2(s,c));
    const n=Math.ceil(w/2);
    for(let j=0;j<n;j++){
      const len=(w-1.01)/n,[e,f]=pos(0.505+(j+0.5)*len,0.32);
      g.ranges[1].box(trim,e,y+0.86,f,len-0.018,0.19,0.61,-Math.atan2(s,c));
    }
  }
}

export function figueira(g,[p],h){
  function dressedArch(f,width,y,spring,rise){
    const segments=8;
    const curve=d=>archCurve(width+2*d,rise+d,false,segments)
      .map(([x,v])=>[x,y+spring+v]);
    const intrados=curve(0);
    f.box('dark',0,y,width,spring,.50);
    f.ribbon('dark',intrados.map(([x])=>[x,y+spring]),intrados,.50);
    f.ribbon('sandstone',intrados,curve(.24),.11);
    for(const s of sides) f.box('sandstone',s*(width/2+.12),y,.24,spring,.11);
  }
  shell(g,p,3.25,0,[1,0],{0:{recess:1.04,draw(f){
    // The sea fort's stone gateway leads to the chapel court. The
    // limestone arch and the squared piers frame its deep passage.
    dressedArch(f,2.52,.2,1.61,.92);
    for(const s of sides){
      f.pilaster(s*1.95,0.22,2.72,0.49);
      f.box('sandstone',s*1.46,1.71,.32,.24,.082);
    }
    f.box('sandstone',0,2.83,4.76,.21,.069);
    // Ember S0 R56 (Santa Catarina gateway): threshold steps at
    // the deep passage, a plinth course along the front and corbel
    // capitals under the gate band at close range.
    f.box('sandstone',0,0.02,4.4,0.18,0.07,1);
    f.box('sandstone',0,0.17,3.5,0.16,0.06,1);
    f.box('sandstone',0,0.3,2*f.half,0.42,0.08,1);
    if(f.detail>=2) bays(f,1.7,x=>{
      if(Math.abs(x)>1.4) f.box('sandstone',x,2.42,0.42,0.3,0.07,0);
    });
  }}},f=>{
    band(f,2.66,0.26);
    bays(f,4.6,x=>f.box('dark',x,1.66,0.47,0.76,0.29,1));
    // Ember S0 R56 (Santa Catarina walls): sills under the slits,
    // a plinth course at the foot and corbels under the wall band.
    bays(f,4.6,x=>f.box('sandstone',x,1.42,0.95,0.18,0.07,1));
    f.box('sandstone',0,0.3,2*f.half,0.42,0.08,1);
    if(f.detail>=2 && f.half>2.5) bays(f,4.6,x=>f.box('sandstone',x,2.24,0.4,0.32,0.09,0));
  },{palette:['sandstone','sandstone','sandstone','dark']});
  coping(g,p.points[0],3.25,'sandstone','white');
  const chapel=upper(p,boxPlan(4.54,8.52,6.45,10.02));
  shell(g,chapel,3.46,1.46,[0,1],{0:{draw(f){
    dressedArch(f,1.53,.19,1.83,.78);
    for(const s of sides) f.pilaster(s*2.36,0.22,2.92,0.39);
    band(f,3.06,0.18);
    f.box('sandstone',0,3.3,4.81,.16,.04);
    // Ember S0 R56 (Santa Catarina chapel): threshold steps at
    // the chapel door, a plinth course and corbel capitals on the
    // pilasters under the chapel band.
    f.box('sandstone',0,0.02,3.4,0.18,0.07,1);
    f.box('sandstone',0,0.17,2.7,0.16,0.06,1);
    f.box('sandstone',0,0.3,2*f.half,0.42,0.08,1);
    if(f.detail>=2) for(const s of sides) f.box('sandstone',s*2.36,2.68,0.52,0.3,0.07,0);
  }}},f=>{
    bays(f,3.81,x=>{
      f.opening(x,1.42,0.71,1.01,0.38);
      // Ember S0 R56 (Santa Catarina chapel sides): a sill under
      // each chapel light.
      f.box('sandstone',x,1.18,1.25,0.18,0.07,1);
    });
    f.box('sandstone',0,0.3,2*f.half,0.42,0.08,1);
  },{lift:3.24,palette:['white','sandstone','red','dark']});
  const x=p.x+2.5,z=p.z+4;
  const leg=(i,t)=>[x+Math.cos(i*Math.PI/2)*(2-1.35*t),3.25+8*t,z+Math.sin(i*Math.PI/2)*(2-1.35*t)];
  for(let i=0;i<4;i++){
    g.beam('red',leg(i,0),leg(i,1),0.33,0.33);
    for(let j=0;j<4;j++){
      g.beam('red',leg(i,j/4),leg(i+1,(j+1)/4),0.13);
      g.ranges[1].beam('red',leg(i+1,j/4),leg(i,(j+1)/4),0.13);
      g.ranges[0].beam('red',leg(i,j/4),leg(i+1,j/4),0.11);
    }
  }
  g.box('red',x,10.93,z,3.3,0.37,3.3);
  for(const s of sides){
    for(const t of sides) g.box('red',x+s*1.54,11.3,z+t*1.54,0.09,0.96,0.09);
    g.box('red',x,11.76,z+s*1.54,3.15,.06,.08);
    g.box('red',x+s*1.54,11.76,z,.08,.06,3.15);
    g.box('red',x,12.21,z+s*1.54,3.15,0.08,0.08);
    g.box('red',x+s*1.54,12.21,z,0.08,0.08,3.15);
  }
  g.cylinder('dark',x,11.3,z,0.86,1.75,16);
  g.cylinder('red',x,13.05,z,1.13,h-13.05,16,0.14);
  // The wrought platform shows a small grilled belt beneath the cap.
  for(let i=0;i<8;i++){
    const theta=i*Math.PI/4;
    g.ranges[0].box('red',x+Math.cos(theta)*.89,11.43,z+Math.sin(theta)*.89,.072,1.62,.072);
  }
}
