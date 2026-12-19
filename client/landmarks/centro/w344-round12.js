import { archCurve } from '../geometry.js';
import { roofSection } from './w344-round19.js';
import { shell, withRanges } from './w344-faces.js';
import { archivolts, band, bays, wheel } from './w344-round3.js';
import { bells, cornice, pavilion } from './w344-round4.js';
import { clock } from './w344-round5.js';
import { pediment } from './w344-round6.js';

const sides=[-1,1];
const masonry=['stone','trim','roof','detail'];
const ringPart=(p,ring)=>({...p,rings:[ring]});

function lights(f) {
  band(f,0.22,0.58);
  band(f,f.eave-0.64,0.36);
  bays(f,4.7,x=>{
    f.box('detail',x,f.eave-4.1,1.56,2.44,0.3);
    f.box('trim',x,f.eave-4.29,1.94,0.2,0.12,1);
    f.box('trim',x,f.eave-1.66,1.94,0.2,0.12,1);
    f.box('trim',x,f.eave-4.1,0.1,2.44,0.21,0);
  });
  // Ember s0-r57: granite division strips between the lights under
  // the eaves band, with corbels carrying that band at close range.
  bays(f,4.7,x=>{ if(x-2.15>-(f.half-0.4)) f.box('trim',x-2.15,0.3,0.36,f.eave-1.0,0.09,1); });
  if(f.detail>=2) bays(f,4.4,x=>f.box('trim',x,f.eave-1.05,0.32,0.36,0.09,0));
}

// The mapped museum is the former provisions warehouse. The roundhouse
// and train sheds belong to other OSM ways.
function museum(g,p) {
  const r=p.rings[0];
  const front=ringPart(p,[r[8],r[9],r[10],r[11],r[0],r[1]]);
  shell(g,front,6.12,0,[1,0],{2:{recess:.79,draw(f){
    band(f,0.19,0.64);
    band(f,4.89,0.37);
    cornice(f,5.72);
    for(const s of sides){
      for(let j=0;j<4;j++){
        const x=s*(6.61+j*3.97);
        f.opening(x,1.31,2.73,2.48);
        f.box('trim',x,2.62,2.76,.10,.39,1);
        f.box('trim',x,1.31,.10,2.48,.39,1);
        f.pilaster(x+s*1.86,.76,4.04,.32);
      }
      f.opening(s*1.53,.23,2.72,3.45);
      f.box('trim',s*1.53,2.87,2.72,.13,.38,1);
      f.pilaster(s*3.64,.28,4.65,.56);
    }
    // Ember s0-r58: dressed sills under the eight front lights,
    // wider base and capital slabs on their pilasters and on the
    // door pilasters, threshold steps at the public doors, and
    // corbels carrying the cornice at close range.
    for(const s of sides){
      for(let j=0;j<4;j++){
        const x=s*(6.61+j*3.97);
        f.box('trim',x,1.03,3.15,.22,.08,1);
        f.box('trim',x+s*1.86,.76,.5,.3,.07,1);
        f.box('trim',x+s*1.86,4.42,.5,.3,.07,1);
      }
      f.box('trim',s*1.53,.02,3.2,.22,.07,1);
      if(f.detail>=2) f.box('trim',s*1.53,.24,2.7,.14,.06,0);
      f.box('trim',s*3.64,.28,.82,.34,.07,1);
      f.box('trim',s*3.64,4.35,.82,.3,.07,1);
    }
    if(f.detail>=2) bays(f,2.4,x=>f.box('trim',x,5.3,.4,.34,.08,0));
    // The 1939 warehouse entrance sits centrally in its low industrial front.
    // The straight head and a deep, contrasting fascia mark the public doors.
    f.box('trim',0,3.78,8.52,.23,.06);
    f.box('roof',0,4.02,8.52,.74,.12);
    f.box('trim',0,4.76,8.52,.13,.06,1);
    for(let i=-2;i<=2;i++) f.box('trim',i*1.39,4.21,1.11,.32,.06,1);
  }}},f=>{
    lights(f);
    // Ember s0-r58 (museum secondary fronts only): a deeper sill
    // lip stepped below the lights sill and a plinth course.
    if(f.half>2){
      bays(f,4.7,x=>f.box('trim',x,f.eave-4.55,2.2,.2,.07,1));
      f.box('trim',0,.22,2*f.half,.4,.08,1);
    }
  });
  // A low parapet masks the fall of the roof from the public entrance.
  const rear=ringPart(p,r.slice(1,9));
  shell(g,rear,5.08,2.52,[0.8,0.6],{7:{}},f=>{
    band(f,4.35,0.48);
    bays(f,5,x=>{
      f.opening(x,0.26,2.76,2.95,0.56);
      // Ember s0-r58: a dressed sill under each rear warehouse light.
      f.box('trim',x,0.02,3.3,.2,.07,1);
    });
    // Ember s0-r58: corbels under the rear band on the long faces.
    if(f.detail>=2 && (f.edge===0 || f.edge===3))
      bays(f,2.6,x=>f.box('trim',x,3.95,.36,.32,.08,0));
  });
}

function mirrorWindow(f,y,w){
  f.opening(0,y,w,2.16,0.66);
  f.box('trim',0,y-0.26,w+0.9,0.32,0.065);
  f.box('detail',0,y-2.52,w,2.19,0.3);
  for(const s of sides) f.box('trim',s*(w/2+0.14),y-2.54,0.27,2.32,0.15,1);
  f.ribbon('trim',[[-w/2-0.32,y-2.53],[0,y-3.32],[w/2+0.32,y-2.53]],
    [[-w/2-0.32,y-2.26],[0,y-3.05],[w/2+0.32,y-2.26]],0.09);
}

function pedra(g,p){
  const front=f=>{
    band(f,5.75,0.47);
    band(f,13.85,0.48);
    for(const s of sides) f.pilaster(s*(f.half-0.55),0.29,13.5,0.72);
    archivolts(f,0.24,3.14,3.29,1.48,3);
    // Ember R4: threshold steps at the portal, jamb pilasters, a sill
    // under the blind mirrored panel and corbels under the top band
    // on the three exposed fronts of the unfinished sanctuary.
    f.box(f.stone,0,0.02,4.1,0.2,0.07,1);
    f.box(f.stone,0,0.19,3.4,0.14,0.05,1);
    for(const s of sides) f.pilaster(s*2.15,0.29,5.15,0.42);
    f.box(f.stone,0,7.08,3.05,0.18,0.07,1);
    if(f.detail>=2 && f.half>2) bays(f,1.7,x=>f.box(f.stone,x,13.3,0.36,0.32,0.07,0));
    mirrorWindow(f,9.87,2.61);
    pediment(f,13.05,4.94,0.69);
    // Ember s0 r80: dressed imposts and a keystone frame the portal
    // arch, a stone acroterion closes the pediment apex, two shoulder
    // blocks finish its raking cornice, a keystone crowns the mirrored
    // light and pedestal blocks ground the outer portal jamb orders.
    for(const s of sides) f.box(f.stone,s*2.13,3.30,0.44,0.24,0.10,1);
    f.box(f.stone,0,4.72,0.42,0.56,0.095,1);
    f.box(f.stone,0,13.68,0.36,0.34,0.09,1);
    f.box(f.stone,0,12.18,0.4,0.58,0.09,2);
    for(const s of sides){
      f.box(f.stone,s*2.35,13.07,0.42,0.34,0.09,2);
      f.box(f.stone,s*2.13,0.28,0.46,0.38,0.095,0);
    }
  };
  shell(g,p,14.58,0,[1,0],{5:{draw:front},2:{draw:front},8:{draw:front}},f=>{
    if(f.half>2.65){
      band(f,5.75,0.47);
      band(f,13.85,0.48);
      mirrorWindow(f,9.87,2.15);
      f.opening(0,0.31,2.56,3.34,1.23);
      // Ember R4: sill under the mirrored light, threshold steps at
      // the side door and corner pilasters closing the secondary fronts.
      f.box(f.stone,0,7.08,2.6,0.18,0.07,1);
      f.box(f.stone,0,0.03,3.2,0.2,0.07,1);
      f.box(f.stone,0,0.2,2.65,0.14,0.05,1);
      for(const s of sides) f.box(f.stone,s*(f.half-0.4),0.29,0.48,5.15,0.09,1);
      // Ember s0 r80: a dressed keystone over each secondary door.
      f.box(f.stone,0,4.52,0.38,0.54,0.09,0);
    }
  });
  // Unfinished flank towers stop at the cornice. The hexagonal centre
  // alone rises above them, with a six-sided tile cap.
  const ring=[0,5,6,11,12,15].map(i=>p.rings[0][i].map(v=>v*0.94));
  shell(g,ringPart(p,ring),3.12,0,[1,0],{},f=>{
    band(f,2.44,0.41);
    f.opening(0,0.46,1.74,0.98,0.61);
    // Ember R4: sill, plinth course and corbels dress the hexagonal
    // lantern stage above the unfinished flank towers.
    f.box(f.stone,0,0.18,2.15,0.18,0.07,1);
    band(f,0.12,0.3,0.07);
    if(f.detail>=2) bays(f,1.35,x=>f.box(f.stone,x,2.02,0.34,0.3,0.07,0));
  },{lift:14.42});
  for(const [i,[x,z]] of ring.entries()){
    const [a,b]=ring.at(i-1);
    g.triangle('roof',[a,17.54,b],[x,17.54,z],[0,21.04,0]);
  }
  // Ember s0 r80: six raised stone hip ribs follow the hexagonal tile cap.
  for(const [x,z] of ring) g.beam('trim',[x,17.57,z],[0,21.05,0],0.14,0.14);
  g.box('detail',0,20.91,0,0.17,1.09,0.17);
  g.box('detail',0,21.56,0,0.78,0.16,0.17);
}

function milagres(g,p){
  shell(g,p,15.2,4.92,[0,1],{10:{span:3,draw(f){
    band(f,6.48,0.53);
    band(f,14.12,0.59);
    for(let j=-2;j<=2;j++){
      const x=j*4.38;
      f.opening(x,0.25,j?2.77:3.74,3.65,j?1.38:1.04,true);
      // Ember R5: grounded threshold steps at every front door and
      // deeper sills under the upper register lights.
      f.box(f.stone,x,0.02,j?3.3:4.5,0.2,0.07,1);
      if(!j) f.box(f.stone,x,0.2,3.7,0.16,0.05,1);
      f.opening(x,8.24,1.78,3.13,0.72);
      f.box(f.stone,x,7.5,2.35,0.2,0.07,1);
      f.box('trim',x,7.77,2.55,0.33,0.066);
      f.box('trim',x,12.41,2.46,0.36,0.11,1);
    }
    for(const s of sides) for(const x of [2.28,6.58,10.36]) f.pilaster(s*x,6.95,7.15,0.52);
    // Ember R5: full-height strips between the ground bays and
    // corbels carrying the top band of the five-bay front.
    for(const s of sides){
      f.pilaster(s*2.19,0.3,13.7,0.44);
      if(f.half>11.4) f.pilaster(s*10.72,0.3,13.7,0.44);
    }
    if(f.detail>=2) bays(f,1.9,x=>f.box(f.stone,x,13.38,0.4,0.32,0.07,0));
    pediment(f,14.79,18.79,3.94);
    wheel(f,16.35,0.88,8);
    // Ember s0 r80: imposts and keystones frame all five portals and
    // upper lights, outer portal jamb orders and threshold pedestals
    // ground the arches, corbels carry the middle band, sill brackets
    // and cusp blocks dress the lights and rose, and a crowning
    // cornice, plinth blocks, metopes, pediment acroteria and a rose
    // keystone complete the five-bay front.
    for(let j=-2;j<=2;j++){
      const x=j*4.38, w=j?2.77:3.74, hw=w/2+0.11;
      f.box(f.stone,x,j?5.08:4.75,0.38,0.54,0.095,1);
      for(const s of sides) f.box(f.stone,x+s*hw,3.68,0.34,0.24,0.095,1);
      f.box(f.stone,x,11.80,0.36,0.52,0.09,1);
      for(const s of sides) f.box(f.stone,x+s*1.04,11.15,0.27,0.22,0.09,1);
      for(const s of sides) f.box(f.stone,x+s*(w/2+0.45),0.34,0.12,3.42,0.095,0);
      f.box(f.stone,x,7.24,0.56,0.23,0.08,0);
    }
    for(let i=0;i<10;i++) f.box(f.stone,-9+i*2,6.20,0.36,0.25,0.08,0);
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6;
      f.box(f.stone,Math.cos(a)*1.08,16.27+Math.sin(a)*1.08,0.17,0.17,0.08,0);
    }
    f.box(f.stone,0,14.70,2*f.half,0.14,0.07,2);
    for(const s of sides) for(const x of [2.19,6.57]) f.box(f.stone,s*x,0.26,1.0,0.42,0.09,2);
    f.box(f.stone,0,18.70,0.36,0.48,0.085,2);
    for(const s of sides) f.box(f.stone,s*9.39,14.66,0.38,0.44,0.085,2);
    f.box(f.stone,0,17.16,0.34,0.48,0.09,2);
    for(const x of [-7.5,0,7.5]) f.box(f.stone,x,14.36,0.9,0.22,0.085,2);
  }}},f=>{
    // Ember R5 (Milagres only; the shared lights stay untouched):
    // division strips on the nave walls and corbels under the top band.
    lights(f);
    bays(f,4.7,(x,step)=>{
      if(step>3) f.box(f.stone,x-step/2+0.26,0.5,0.4,9.6,0.09,1);
    });
    if(f.detail>=2 && f.half>2) bays(f,1.9,x=>f.box(f.stone,x,f.eave-1.35,0.38,0.32,0.07,0));
    // Ember s0 r80: a close-range mid-height string course ties the
    // nave and tower wall faces below the high lights.
    if(f.half>2.2) f.box(f.stone,0,f.eave-8.4,2*f.half,0.18,0.075,0);
  });
  for(const [x,z] of [[-13.31,15.37],[13.46,14.78]]){
    pavilion(g,p,x,z,7.93,14.68,26.86,31.04,masonry,f=>{
      band(f,1.11,0.54);
      // Ember R5: corner strips continue the belfry pilasters down
      // the tower shaft, with a deeper sill under the bell opening.
      if(f.half>1.6) for(const s of sides) f.box(f.stone,s*(f.half-0.32),1.72,0.36,4.55,0.09,1);
      f.box(f.stone,0,6.56,2.45,0.2,0.07,1);
      clock(f,3.64,1.42,'trim','detail');
      bells(f,5.71);
      cornice(f,11.67);
      // Ember s0 r80: a moulded shaft string course and plinth block
      // articulate every tower face.
      f.box(f.stone,0,2.14,2*f.half,0.20,0.075,2);
      f.box(f.stone,0,0.28,2*f.half,0.30,0.08,0);
    });
    for(const s of sides) for(const t of sides)
      g.cylinder('trim',x+s*3.48,26.73,z+t*3.48,0.41,2.36,8,0.12);
    g.box('detail',x,30.82,z,0.19,1.18,0.19);
    g.box('detail',x,31.55,z,0.84,0.18,0.19);
  }
}

// Tile fields alternate with shop doors. The stepped panels suggest the
// blue cartouches without attempting to reproduce the painted scenes.
function market(g,p){
  function tile(f,x,y,w,h){
    f.box('trim',x,y,w,h,0.28);
    f.box('trim',x,y+h,w*0.68,0.25,0.26);
    // Stepped surrounds and a lozenge inside each blue tile panel.
    const r=Math.min(w*.31,h*.27), centre=y+h*.5;
    f.ribbon('stone',[[x-r,centre],[x,centre-r],[x+r,centre]],
      [[x-r,centre],[x,centre+r],[x+r,centre]],.23,false,1);
    f.box('trim',x,centre-r*.37,r*.74,r*.74,.16,0);
    for(const s of sides) f.box('stone',x+s*w*0.44,y+0.12,0.09,h-0.24,0.19,1);
    f.box('stone',x,y+0.17,w*0.86,0.11,0.17,0);
    f.box('stone',x,y+h-0.27,w*0.86,0.11,0.17,0);
  }
  const shop=(f,x)=>{
    f.box('detail',x,0.25,2.38,3.54,0.25);
    for(const s of sides) f.box('stone',x+s*1.28,0.25,0.21,3.84,0.1);
    f.box('stone',x,3.82,2.95,0.32,0.08);
    f.box('stone',x,2.87,2.38,0.12,0.14,1);
    f.box('stone',x,0.25,0.083,3.55,0.16,0);
  };
  shell(g,p,6.35,0,[0.68,0.73],{2:{recess:.56,draw(f){
    for(const s of sides){
      for(let j=0;j<4;j++){
        shop(f,s*(8.44+j*5.01));
        tile(f,s*(5.96+j*5.01),0.84,2.07,2.74);
      }
      f.box('stone',s*4.44,0.2,0.71,7.83,0.093);
      f.box('roof',s*4.44,7.91,1.08,0.25,0.071);
      for(let j=0;j<4;j++) f.box('stone',s*(7.5+j*5.01),4.15,.39,.39,.027,1);
    }
    band(f,4.43,.34);
    for(const s of sides) for(let j=0;j<4;j++){
      const x=s*(8.44+j*5.01);
      f.box('detail',x,4.98,2.52,.88,.29);
      for(const d of sides) f.box('stone',x+d*.49,4.98,.12,.88,.12,1);
      // Ember s0-r57: dressed sills under the upper windows, pier
      // strips between the ground bays and threshold steps at the
      // shop doors on the Cassiano Branco front.
      f.box('stone',x,4.72,2.9,0.22,0.09,1);
      f.box('stone',s*(7.2+j*5.01),0.25,0.34,3.7,0.09,1);
      f.box('stone',x,0.04,2.7,0.2,0.06,1);
    }
    // Ember s0-r57: threshold steps, a dressed keystone and impost
    // blocks on the entrance archivolt, and corbels under the top
    // band at close range.
    f.box('stone',0,0.02,8.2,0.22,0.07,1);
    f.box('stone',0,0.18,7.6,0.16,0.06,1);
    f.box('stone',0,4.95,0.5,0.55,0.1,1);
    for(const s of sides) f.box('stone',s*(7.15/2+0.35),3.05,0.52,0.5,0.09,1);
    if(f.detail>=2) for(let i=-7;i<=7;i++) f.box('stone',i*2.8,7.62,0.36,0.36,0.09,0);
    // The central Cassiano Branco entrance is round-headed and set in a
    // panelled gable. Keep the grille behind its broad stone archivolt.
    const spring=3.43, span=7.15;
    const curve=archCurve(span,1.72,false,12).map(([x,y])=>[x,y+spring]);
    f.box('detail',0,.23,span,spring-.23,.36);
    for(let i=1;i<curve.length;i++){
      const [x,a]=curve[i-1], [u,b]=curve[i];
      f.box('detail',(x+u)/2,spring,u-x+.013,(a+b)/2-spring,.36);
    }
    f.ribbon('stone',curve,curve.map(([x,y])=>[x*1.065,spring+(y-spring)*1.13+.14]),.14);
    for(const s of sides) f.box('stone',s*(span/2+.116),.23,.232,spring-.23,.14);
    for(const x of [-2.4,-1.2,0,1.2,2.4]) f.box('stone',x,0.23,0.13,3.11,0.11);
    tile(f,0,5.33,7.61,2.16);
    for(const s of sides){
      tile(f,s*5.47,2.04,1.24,2.64);
      f.box('trim',s*5.47,6.98,1.08,.54,.11);
    }
    f.box('stone',0,8.02,9.44,0.37,0.067);
    f.ribbon('roof',[[-5.37,8.23],[0,10.38],[5.37,8.23]],
      [[-5.37,8.46],[0,10.61],[5.37,8.46]],0.09,true);
  }}},f=>{
    bays(f,5.55,(x,w)=>{
      shop(f,x-w*0.21);
      tile(f,x+w*0.25,0.83,1.85,2.76);
      f.box('detail',x,4.83,3.55,.92,.29);
      for(const s of sides) f.box('stone',x+s*.64,4.83,.13,.92,.13,1);
    });
    band(f,4.33,.25);
    band(f,5.91,.22);
    // Ember s0-r57: sills under the upper windows, a plinth course
    // and corbels under the top band at close range on the
    // secondary fronts.
    f.box('stone',0,0.18,2*f.half,0.4,0.09,1);
    bays(f,5.55,x=>f.box('stone',x,4.55,3.9,0.22,0.09,1));
    if(f.detail>=2) bays(f,5.6,x=>f.box('stone',x,5.5,0.32,0.36,0.09,0));
  },{openRoof:true});
  // Three trussed halls and lower perimeter shop roofs.
  roofSection(g,p,[2,3,0,1],6.35,[[0,6.35],[.14,7.58],[.14,8.36],
    [.26,10.48],[.38,8.36],[.5,11],[.62,8.36],[.74,10.48],
    [.86,8.36],[.86,7.58],[1,6.35]]);
}

function rodao(g,p){
  // Raised south doorway and recent low opening below it. A recessed
  // terrace inside four broad stone parapets keeps the summit open.
  shell(g,p,14.61,0,[1,0],{1:{draw(f){
    f.opening(0,0.21,1.8,2.8);
    archivolts(f,5.21,1.44,1.84,0.95,3,true);
    f.box('trim',0,7.02,1.42,0.089,0.12);
    f.box('trim',0,7.04,0.11,0.51,0.081);
    f.box('trim',0,7.26,0.47,0.1,0.077);
    f.opening(0,11.38,0.38,1.36);
    // Ember s0-r51: threshold steps at the raised south doorway,
    // jamb strips, sills under the lancet and the upper slit, and
    // corbels carrying the parapet cordon.
    f.box(f.stone,0,0.02,2.5,0.18,0.07,1);
    f.box(f.stone,0,0.16,2.0,0.14,0.055,1);
    f.box(f.stone,0,4.93,1.9,0.2,0.07,1);
    f.box(f.stone,0,11.1,0.85,0.18,0.07,1);
    for(const s of sides) f.box(f.stone,s*1.35,0.25,0.36,2.9,0.08,1);
    if(f.detail>=2) bays(f,1.6,x=>f.box(f.stone,x,13.85,0.4,0.35,0.08,0));
  }}},f=>{
    for(const y of [5.66,11.36]) f.opening(0,y,0.29,1.33);
    // Ember s0-r51: sills under the curtain slits, a plinth course,
    // a cordon below the parapet, and corbels under the cordon.
    f.box(f.stone,0,5.38,0.8,0.18,0.07,1);
    f.box(f.stone,0,11.08,0.8,0.18,0.07,1);
    f.box(f.stone,0,0.3,2*f.half,0.42,0.09,1);
    f.box(f.stone,0,14.12,2*f.half,0.3,0.09,1);
    if(f.detail>=2) bays(f,1.6,x=>f.box(f.stone,x,13.55,0.38,0.35,0.08,0));
    for(const s of sides) for(let j=0;j<15;j++){
      f.box('trim',s*(f.half-0.39),0.26+j*0.93,j%2?0.76:0.51,0.9,0.16,1);
      if(g.quality>1) f.box('stone',s*(f.half-0.93),0.26+j*0.93,0.34,0.89,0.31,0);
    }
  },{pointed:true});
  const outer=p.rings[0];
  const inner=outer.map(([x,z])=>[x*0.73,z*0.73]).reverse();
  shell(g,{...p,rings:[outer,inner]},1.45,0,[1,0],{},null,
    {lift:14.55,court:true,palette:['stone','stone','trim','detail']});
}

function synagogue(g,p){
  // The northwest street is 2.1 m above the v10 anchor. Keep the
  // threshold, door ornament and lintel together above this grade.
  const sill=2.21;
  shell(g,p,7.64,0,[0.76,-0.65],{0:{draw(f){
    band(f,0.27,0.49);
    // A broad granite rake gives the street gable a clear silhouette.
    const rake=[[-5.66,7.76],[0,10.31],[5.66,7.76]];
    f.ribbon('trim',rake.map(([x,y])=>[x,y-.26]),rake,.075,true);
    f.box('trim',0,7.43,4.86,.48,.12);
    for(const s of sides) f.box('trim',s*3.93,7.27,2.89,.23,.09);
    for(const s of sides){
      f.pilaster(s*5.34,.73,6.5,.56);
      // Ember R7 (Bet-Eliahu): granite capitals and bases dress the
      // street-front pilasters of the Belmonte synagogue.
      f.box(f.stone,s*5.34,6.85,0.85,0.3,0.07,1);
      f.box(f.stone,s*5.34,0.62,0.82,0.28,0.07,1);
      f.box('trim',s*3.93,2.6,1.88,.27,.055);
      f.box('detail',s*3.93,3.7,1.08,.12,.18,1);
      f.box('trim',s*3.93,2.94,.09,2.37,.155,0);
      f.box('trim',s*1.86,sill, .72,.4,.055,1);
      // Ember R7: a full-height granite strip links the door panels
      // and grounded steps descend from the raised street threshold.
      f.box(f.stone,s*1.86,sill+0.42,0.34,2.38,0.09,1);
      f.box(f.stone,s*0.83,sill-0.58,1.95,0.22,0.07,1);
      f.box(f.stone,s*0.83,sill-0.34,1.8,0.18,0.06,1);
      f.box('trim',s*1.86,sill+2.83,.68,.33,.06,1);
      f.box('roof',s*0.83,sill,1.61,3.16,0.22);
      f.box('trim',s*1.84,sill,0.35,3.58,0.13);
      f.opening(s*3.93,2.94,1.06,2.15,0.54);
      // Ember R7: a sill under the upper front light.
      f.box(f.stone,s*3.93,2.68,1.5,0.2,0.07,1);
      f.box('trim',s*0.83,sill+0.69,0.07,1.66,0.1,1);
      for(const d of sides) for(const j of [1,2,3]){
        const x=s*0.83+d*j*0.17;
        f.box('trim',x,sill+1.75-j*0.15,0.061,0.6+j*0.15,0.098,0);
        f.box('trim',(x+s*0.83)/2,sill+1.75-j*0.15,0.17*j,0.06,0.095,0);
      }
    }
    // Ember R7: corbels carry the gable eaves band of the street front.
    if(f.detail>=2) bays(f,1.4,x=>f.box(f.stone,x,6.98,0.36,0.3,0.08,0));
    f.box('trim',0,sill+3.16,4.43,0.42,0.08);
    for(const s of sides){
      const shape=[[-0.69,6.52-s*0.39],[0,6.52+s*0.78],[0.69,6.52-s*0.39],[-0.69,6.52-s*0.39]];
      f.ribbon('detail',shape,shape.map(([x,y])=>[x,y+0.13]),s>0?0.19:0.21);
    }
  }  }},f=>{
    band(f,.25,.65);
    band(f,7.12,.32);
    bays(f,3.58,(x,w)=>{
      f.opening(x,3.35,1.19,2.14,.65);
      f.box('trim',x,3.05,1.91,.23,.09,1);
      f.box('trim',x,4.94,1.18,.11,.14,0);
      // Ember R7: granite division strips between the side lancets and
      // a plinth course along the synagogue side walls.
      f.box(f.stone,x-w/2+0.26,0.85,0.36,5.9,0.09,1);
      if(f.detail>=2) for(const t of [-0.3,0.3]) f.box(f.stone,x+t,3.35,0.07,2.14,0.16,0);
    });
    band(f,0.92,0.28,0.09);
  },{openRoof:true});
  roofSection(g,p,[0,1,2,3],7.64,[[0,7.64],[.5,10.5],[1,7.64]]);
}

function viriato(g,p){
  const front=f=>{
    cornice(f,11.83);
    for(const x of [-4.18,0,4.18]){
      f.opening(x,1.27,3.11,7.8,1.58,true);
      f.box('trim',x,3.89,3.36,0.59,0.11);
      f.box('trim',x,8.96,3.28,0.18,0.16,1);
      f.box('trim',x,4.49,0.13,4.48,0.14,1);
      // Keystones crown the three tall arches.
      f.box('trim',x,9.9,0.36,0.75,0.08,0);
    }
    for(const s of sides) for(const x of [2.08,6.14]) f.pilaster(s*x,0.31,11.08,0.51);
    band(f,11.12,0.4);
    // Dentil course below the cornice and threshold steps at the
    // three doors. The front segment is only 14.4 m long, so the
    // outer pilasters already close its ends.
    bays(f,1.15,x=>f.box('trim',x,11.42,0.3,0.34,0.09,0));
    for(const x of [-4.18,0,4.18]) f.box('trim',x,1.02,3.5,0.24,0.08,1);
  };
  shell(g,p,12.37,2.63,[1,0],{0:{draw:front},3:{draw(f){
    band(f,4.79,0.49);
    cornice(f,11.81);
    for(let i=-2;i<=2;i++){
      f.opening(i*5.24,0.27,2.2,3.41,0.83);
      f.opening(i*5.24,6.2,2.12,3.17,1.07);
      f.box('trim',i*5.24,5.95,2.4,0.15,0.09,1);
      f.box('trim',i*5.24,0.12,2.45,0.15,0.09,1);
    }
    bays(f,1.15,x=>f.box('trim',x,11.42,0.3,0.34,0.09,0));
  }}},f=>{
    lights(f);
    // Side fronts gain a lit ground row and a mid string course.
    bays(f,4.7,x=>{
      f.box('detail',x,1.15,1.3,1.9,0.26,0);
      f.box('trim',x,0.92,1.6,0.15,0.09,1);
    });
    band(f,3.4,0.22);
  });
}

function seica(g,p){
  // The church runs east-west at the southern end of the survey.
  // Leave the cloister court open in the convent range to the north.
  const r=p.rings[0],cut=[r[14][0]+(r[15][0]-r[14][0])*(-7.15-r[14][1])/(r[15][1]-r[14][1]),-7.15];
  const court=[[-6,-15],[-6,-47],[20,-47],[20,-15]];
  shell(g,{...p,rings:[[r[0],r[1],cut,r[15]],court]},10.45,2.23,[0,1],{},f=>{
    if(f.half<6) return;
    lights(f);
    bays(f,5.08,x=>f.box('detail',x,1.33,1.33,2.25,0.26));
  },{court:true});
  shell(g,ringPart(p,[...r.slice(1,15),cut]),16.45,3.25,[1,0],{2:{draw(f){
    f.opening(0,1.77,3.39,3.26,0,true);
    pediment(f,5.73,5.29,0.82);
    band(f,7.56,0.44);
    f.opening(0,9.11,4.6,1.61,2.32);
    for(const s of sides){
      f.pilaster(s*3.46,0.31,15.14,0.87);
      f.box('trim',s*3.46,0.26,1.26,1.16,0.23);
      f.box('trim',s*3.46,14.7,1.1,0.43,0.26,1);
      f.box('trim',s*2.35,1.56,0.44,3.72,0.14);
      f.box('trim',s*2.35,5.28,0.68,0.32,0.14,1);
      f.box('trim',s*0.91,9.13,0.15,3.38,0.17,1);
    }
    cornice(f,15.82);
    pediment(f,16.29,7.81,2.26);
    // Ember s0-r57: threshold steps below the raised portal, a sill
    // and keystone at the upper light, pilaster bases at the door
    // order, and corbels under the front cornice at close range.
    f.box('trim',0,1.28,4.2,0.18,0.07,1);
    f.box('trim',0,1.5,3.8,0.16,0.06,1);
    f.box('trim',0,8.82,5.2,0.24,0.09,1);
    f.box('trim',0,11.0,0.45,0.55,0.09,1);
    for(const s of sides){
      f.box('trim',s*3.46,0.31,1.15,0.35,0.09,1);
      f.box('trim',s*2.35,1.56,0.62,0.3,0.08,1);
    }
    if(f.detail>=2) for(let i=-3;i<=3;i++)
      f.box('trim',i*1.0,15.28,0.32,0.36,0.09,0);
  }}},lights);
  for(const z of [-2.01,11.03]){
    const x=-10.07, half=3.16, spring=24.13;
    const corners=[[-1,-1],[-1,1],[1,1],[1,-1]];
    const ring=corners.map(([u,v])=>[x+u*half,z+v*half]);
    shell(g,{...p,rings:[ring],footing:undefined},spring-16.1,0,[1,0],{},f=>{
      band(f,1.21,0.46);
      bells(f,1.89);
      cornice(f,7.41);
      // Ember s0-r57: a sill course under the bell stage, corner
      // strips closing each tower face, and corbels under the
      // crowning cornice at close range.
      f.box('trim',0,1.67,2*f.half,0.2,0.09,1);
      for(const s of sides) f.box('trim',s*(f.half-0.35),1.55,0.4,5.2,0.09,1);
      if(f.detail>=2) for(const x of [-(f.half-0.45),0,f.half-0.45])
        f.box('trim',x,6.95,0.4,0.4,0.09,0);
    },{palette:masonry,lift:16.1});
    // The west front's twin stone caps have a swollen middle.
    const profile=[[spring,1],[24.51,.91],[25.35,.67],[25.79,.76],[26.24,.54],[26.86,.11]];
    const point=([height,radius],[u,v])=>[x+u*half*radius,p.y+height,z+v*half*radius];
    for(let i=1;i<profile.length;i++) for(let j=0;j<corners.length;j++){
      const a=corners[j],b=corners[(j+1)%corners.length];
      g.quad('trim',point(profile[i-1],a),point(profile[i-1],b),point(profile[i],b),point(profile[i],a));
    }
    g.box('detail',-10.07,26.68,z,0.18,1.32,0.18);
    g.box('detail',-10.07,27.5,z,0.86,0.18,0.18);
  }
}

const builds={
  'museu-nacional-ferroviario': museum,
  'santuario-do-senhor-jesus-da-pedra': pedra,
  'santuario-do-senhor-jesus-dos-milagres': milagres,
  'mercado-municipal-de-santarem': market,
  'castelo-de-rodao': rodao,
  'sinagoga-bet-eliahu': synagogue,
  'teatro-viriato': viriato,
  'mosteiro-de-santa-maria-de-seica': seica,
};

export const gapModels=Object.fromEntries(Object.entries(builds).map(([id,build])=>[
  id,withRanges((g,[p])=>{
    g.geographicElevation=true;
    build(g,{...p,vertexGround:[0.18-p.foundation]});
  }),
]));
