import { cross, triangle } from './geometry.js';
import { facades } from './wave4-architecture.js';
import { archedBay, bays, block, foundedStorey, storey } from './w343-recesses.js';
import { crown, finial, hip, sash, turned } from './w343-orders.js';
import { pediment } from './w343-sanctuaries.js';
import { roundel } from './w343-squares.js';
import { range } from './w343-ranges.js';

const steps=tier=>[12,8,4][tier];
const solid=()=>false;

function belt({panel,width},y,h=.48) {
  panel('granite',0,y,width,h,.238);
}

function pier({panel},u,y,h,w,tier) {
  panel('granite',u,y,w,h,.173);
  if (tier<2) for (const v of [y,y+h-.47]) panel('granite',u,v,w+.25,.47,.252);
}

// At middle distance keep a bright sill and a single dark aperture.
function windowBay(wall,u,y,w,h,tier) {
  if (tier===1) {
    wall.panel('dark',u,y,w,h,.055);
    wall.panel('granite',u,y-.21,w+.38,.22,.21);
  } else sash(wall,u,y,w,h,tier,false);
}

export function alfandega(g,{parts},{heightM:h},tier=0) {
  for (const [i,part] of parts.entries()) {
    const bottom=part.at[1],top=i?13.38:16.42;
    foundedStorey(g,part,'granite',bottom-.56,top,wall=>{
      const {edge,width,panel}=wall;
      if (width<3) return false;
      const front=!i && edge.z>28 && width>60;
      const street=Math.abs(edge.dx)>.93 && width>16;
      const n=front?13:Math.max(1,Math.round(width/(street?5.17:6.14)));
      bays(width,n,(u,pitch,index)=>{
        const gate=front && Math.abs(index-6)<=1;
        if (gate) {
          panel('dark',u,.14,3.54,8.35,.052);
          for (const s of [-1,1]) pier(wall,u+s*1.98,.14,8.62,.35,tier);
          panel('lioz',u,8.66,4.52,.38,.233);
          archedBay(g,wall,'lioz','dark',u,10.18,3.16,2.38,1.58,steps(tier),.29);
          if (tier<2) for (const v of [-.79,0,.79]) panel('lioz',u+v,10.18,.11,2.39,.14);
          return;
        }
        const w=Math.min(2.07,pitch*.45);
        const door=street && (front ? index%5>0 && index%5<4 : index%3===1);
        if (door) archedBay(g,wall,'granite','dark',u,bottom+.14,w*1.31,2.85,1.18,steps(tier),.22);
        else panel('dark',u,bottom+1.24,w,2.39,.055);
        for (const y of [top*.369,top*.688]) windowBay(wall,u,y,w,top*.188,i && !tier ? 1 : tier);
      });
      if (front) {
        pediment(g,edge,0,top,19.22,h-top,'lioz',.087);
        for (const u of [-8.52,8.52]) pier(wall,u,.1,15.31,.91,tier);
        panel('dark',0,10.97,14.93,.26,.264);
      }
      belt(wall,top-.94,.61);
      if (!front) belt(wall,top*.34-.24,.35);
      return true;
    },'tile');
  }
  hip(g,0,-.55,64.57,54.86,16.42,3.48);
  for (const sign of [-1,1]) {
    const x=sign>0?83.95:-82.75;
    hip(g,x,-.18,sign>0?65.96:61.5,34.87,13.38,3.13);
    hip(g,sign*76.84,sign>0?21.72:23.48,86.49,sign>0?5.87:5.27,13.38,1.91);
    for (const z of [-9.21,13.63]) hip(g,sign*42.09,z,17.13,z<0?16.11:7.17,13.38,1.81);
  }
}

// Low fractured outcrops interrupt the edges of the two OSM basins.
function outcrop(g,x,z,w,d,h,phase) {
  const ring=Array.from({length:7},(_,i)=>{
    const a=phase+i*Math.PI*2/7,r=.88+.12*Math.sin(5*a);
    return [w*r*Math.sin(a),d*r*Math.cos(a)];
  });
  const point=([u,v],k,y)=>[x+u*k,y,z+v*k];
  const top=[x+.14*w,h,z-.17*d];
  ring.forEach((p,i)=>{
    const q=ring[(i+1)%7],rim=v=>point(v,.72,h*(.58+.18*v[0]/w));
    const a=point(p,1,-.28),b=point(q,1,-.28);
    triangle(g,'dark',a,b,rim(q));
    triangle(g,'dark',a,rim(q),rim(p));
    triangle(g,'dark',rim(p),rim(q),top);
  });
}

export function mares(g,{parts:[,pavilion,...pools]},{heightM:h},tier=0) {
  storey(g,pavilion,'concrete',-.16,2.11,solid);
  storey(g,pavilion,'concrete',2.11,5.08,wall=>{
    const {edge,width,panel}=wall;
    if (width<1.53) return false;
    if (edge.dz<-.5 || width>9) {
      panel('dark',0,2.32,width,2.53,.042);
      panel('glass',0,3.65,width,.89,.075);
      bays(width,Math.ceil(width/4.83),(u,pitch)=>{
        panel('concrete',u-pitch/2+.19,2.32,.37,2.53,.226);
        if (tier<2) {
          panel('dark',u,3.61,.14,1.01,.167);
          panel('concrete',u,2.39,pitch*.66,.63,.142);
        }
      });
    } else panel('dark',0,3.85,width,.68,.069);
    return true;
  });
  storey(g,pavilion,'dark',5.08,h,solid);
  // Granite spine across the gap, then the natural seaward rim.
  const ledges=[[3,-6,6,3,1.53],[10,-5,5,5,2.11],[16,-6,6,6,1.67],
    [6,1,7,5,1.52],[13,3,6,6,1.78],[18,10,6,5,1.62],[23,15,5,5,1.4],
    [25,23,5,6,1.8],[20,27,5,4,1.52],[15,28,3,3,1.06],[12,34,2.4,4,1.28],
    [9,40,2.5,3,1.13],[-2,-16,3,2,1.05],[2,-19,2.7,3,1.26]];
  ledges.forEach(([x,z,w,d,h],i)=>{
    outcrop(g,x,z,w,d,h,i);
    if (tier<2) outcrop(g,x-w*.57,z+.4,w*.58,d*.62,h*.81,i+.45);
    if (!tier) outcrop(g,x+.42*w,z-d*.38,w*.42,d*.49,h*.91,i-.61);
  });
  for (const part of pools) {
    const level=Math.max(.24,part.at[1]+.13);
    storey(g,part,'concrete',-.14,level,solid,'glass');
    for (const edge of facades(part)) {
      if (edge.w<1.9 || edge.x>11 || edge.z<-15 && edge.x<4) continue;
      const width=edge.w-1.36;
      edge.box(g,'concrete',0,level,-.24,width,.35,.46);
      if (tier<2 && width>4) {
        edge.box(g,'concrete',0,level,-.71,width-.58,.15,.46);
        if (!tier) bays(width-.6,Math.ceil(width/3.62),u=>
          edge.box(g,'dark',u,level,-.24,.098,.37,.45));
      }
    }
  }
}

export function rendufe(g,{parts:[part]},{heightM:h},tier=0) {
  const fine=!tier && g.detail>0,top=11.68;
  // The church runs along the Latin cross. The long southern range
  // extends farther west but its end is not the church entrance.
  foundedStorey(g,part,'white',-.44,top,wall=>{
    const {edge,width,panel}=wall;
    if (width<2) return false;
    if (edge.z===11.46 && edge.w>20) {
      archedBay(g,wall,'granite','dark',0,.12,3.1,3.58,1.51,steps(tier),.44);
      crown(g,wall,0,5.88,5.23,1.45,fine);
      sash(wall,0,7.77,2.54,2.89,tier,fine);
      for (const s of [-1,1]) {
        for (const x of [4.96,9.73]) pier(wall,s*x,.11,11.06,.77,tier);
        for (const y of [1.71,7.05]) windowBay(wall,s*7.33,y,1.45,2.37,tier);
      }
    } else {
      bays(width,Math.max(1,Math.round(width/5.38)),(u,pitch)=>{
        if (edge.x>9 && edge.x<10 && edge.w>50) {
          archedBay(g,wall,'granite','dark',u,.15,pitch*.69,2.91,1.59,steps(tier),.28);
        } else windowBay(wall,u,1.37,Math.min(1.48,pitch*.55),2.47,tier);
        windowBay(wall,u,6.32,Math.min(1.64,pitch*.54),3.12,tier);
      });
    }
    belt(wall,10.73,.63);
    return true;
  },'tile');
  hip(g,15.64,43.58,12.41,65.82,top,3.02);
  hip(g,37.64,16.22,30.96,11.56,top,2.92);
  hip(g,18.64,-23.16,16.67,7.55,top,2.54);
  hip(g,-19.05,-19.33,17.38,11.36,top,2.81);
  hip(g,-1.47,-33.95,13.24,13.91,top,2.74);
  storey(g,block(-1.37,-7.65,11.06,38.17),'white',top,16.95,wall=>{
    if (wall.edge.dx>.9) {
      crown(g,wall,0,12.44,9.57,3.15,fine);
      archedBay(g,wall,'granite','dark',0,12.07,1.53,1.47,.84,steps(tier),.24);
    } else if (wall.width>20) bays(wall.width,5,u=>windowBay(wall,u,12.71,1.56,2.72,tier));
    belt(wall,16.21);
    return true;
  });
  hip(g,-1.37,-7.65,11.06,38.17,16.95,3.11);
  cross(g,'granite',-1.37,19.87,10.88,2.92);
  for (const x of [-9.42,6.63]) {
    storey(g,block(x,8.77,4.88,5.21),'white',top,22.64,wall=>{
      for (const s of [-1,1]) pier(wall,s*1.74,11.97,9.94,.39,tier);
      windowBay(wall,0,12.97,.91,1.83,tier);
      archedBay(g,wall,'granite','dark',0,16.97,1.96,3.05,1.02,steps(tier),.31);
      for (const y of [16.04,21.69]) belt(wall,y,.62);
      return true;
    });
    hip(g,x,8.77,4.88,5.21,22.64,2.12,.04);
    cross(g,'granite',x,h,8.77,1.41);
    if (tier<2) for (const a of [-1.94,1.94]) for (const b of [-2,2]) finial(g,x+a,22.64,8.77+b,1.69,fine);
  }
}

export function foz(g,{parts:[rampart,palace,church,guard]},{heightM:h},tier=0) {
  // The mapped gate occupies part of the rampart. Trace the return
  // around it so the curtain cannot fill the entrance recess.
  const [outside,court]=rampart.rings;
  const gate=guard.rings[0];
  const curtain=[...outside.slice(0,36),gate[8],gate[7]];
  foundedStorey(g,{rings:[curtain,court]},'granite',-1.1,6,solid);
  for (const edge of facades(rampart)) {
    if (edge.w<5) continue;
    edge.box(g,'granite',0,6,-.81,edge.w-2.6,.96,1.31);
    if (tier<2) edge.box(g,'granite',0,6.96,-.81,edge.w-2.54,.18,1.46);
  }
  for (const [x,z] of [[57,66],[67,-34],[16,-47],[-19,-17],[20,72]]) {
    const ring=Array.from({length:8},(_,i)=>[x+1.68*Math.cos(i*Math.PI/4),z-1.68*Math.sin(i*Math.PI/4)]);
    storey(g,{rings:[ring]},'granite',6,9.17,({panel})=>{
      panel('dark',0,7.23,.33,1.08,.055);
      return true;
    },'granite',()=>.08);
    turned(g,'granite',x,9.17,z,tier===2?[[0,1.68],[1.41,0]]:[[0,1.68],[.73,1.29],[1.23,.68],[1.41,0]],8);
  }
  storey(g,palace,'granite',-.3,9,wall=>{
    if (wall.width<2) return false;
    bays(wall.width,Math.max(1,Math.round(wall.width/4.15)),u=>{
      for (const y of [1.32,5.47]) windowBay(wall,u,y,1.34,2.1,tier);
    });
    belt(wall,8.34,.34);
    return true;
  },'tile');
  range(g,35.42,-4.91,7.42,19.12,9,2.65,-1.47);
  range(g,24.78,12.01,3.36,24.42,9,1.65,.13);
  range(g,27.35,40.46,6.16,22.94,9,2.43,-1.46);
  // Keep the surviving polygonal church open to the sky.
  const inner=church.rings[0].map(([x,z])=>[33.4+.68*(x-33.4),30.5+.68*(z-30.5)]).reverse();
  storey(g,{rings:[church.rings[0],inner]},'granite',-.34,h,wall=>{
    if (wall.edge.w<4.2) return false;
    archedBay(g,wall,'granite','dark',0,6.12,1.72,4.24,.86,steps(tier),.32);
    belt(wall,12.97,.56);
    return true;
  });
  storey(g,guard,'granite',-.25,.12,solid);
  // One plane behind the five short segments of the granite threshold.
  const entrance={rings:[[gate[0],...gate.slice(5)]]};
  storey(g,entrance,'granite',.12,9.45,wall=>{
    if (wall.edge.x<29 || wall.edge.w<6) return false;
    archedBay(g,wall,'granite','dark',0,.32,2.91,5.84,1.45,steps(tier),.4);
    for (const u of [-2.26,2.26]) pier(wall,u,.16,8.44,.55,tier);
    belt(wall,8.49,.65);
    pediment(g,wall.edge,0,9.45,5.44,1.63,'granite');
    return true;
  });
}

export function santaClara(g,{parts:[convent,chapel]},{heightM:h},tier=0) {
  foundedStorey(g,convent,'lioz',-.59,28,wall=>{
    const {edge,width}=wall;
    if (width<3) return false;
    const south=edge.dz<-.91 && edge.x>35;
    const centre=south && width<15;
    const n=centre?3:Math.max(1,Math.round(width/(south?4.7:5.86)));
    bays(width,n,(u,pitch,i)=>{
      const w=Math.min(1.81,pitch*.45);
      if (centre) archedBay(g,wall,'granite','dark',u,.24,w*1.35,3.01,1.21,steps(tier),.32);
      else wall.panel('dark',u,1.36,w,2.38,.05);
      for (const y of [6.43,11.86,17.29,22.72]) windowBay(wall,u,y,w,3.08,!south && !tier ? 1 : tier);
      if (south && i<n-1 && (centre || i%2===1)) pier(wall,u+pitch/2,5.08,21.83,.56,tier);
    });
    for (const y of [4.67,15.78,26.87]) belt(wall,y,.68);
    if (centre) pediment(g,edge,0,28,13.43,h-28,'granite',.16);
    return true;
  },'tile');
  range(g,39.62,14.34,11.86,78.64,28,4.19,.399);
  range(g,32.13,-26.13,10.48,35.27,28,2.81,-1.172);
  range(g,9.78,38.85,10.62,43.32,28,2.81,-1.172);

  // The Gothic west gable is blind below the rose. Entry is lateral.
  storey(g,chapel,'granite',-.44,18.16,wall=>{
    const {edge,width}=wall;
    if (width<2.8) return false;
    if (edge.z>16) {
      roundel(g,wall,0,12.76,3.14,tier,false,true);
      for (const s of [-1,1]) pier(wall,s*4.86,.13,17.41,1.27,tier);
      pediment(g,edge,0,18.16,12.14,5.38,'granite',.08);
    } else {
      if (edge.x<-40 && width>14) archedBay(g,wall,'lioz','dark',0,.17,3.57,3.71,2.83,steps(tier),.59,true);
      bays(width,Math.max(1,Math.round(width/5.62)),(u,pitch,i)=>{
        archedBay(g,wall,'granite','dark',u,9.39,1.28,4.44,1.17,steps(tier),.21,true);
        if (i) pier(wall,u-pitch/2,.12,16.98,.97,tier);
      });
    }
    belt(wall,17.32);
    return true;
  },'tile');
  range(g,-32.12,-4.05,11.74,42.84,18.16,5.12,.265);
  cross(g,'granite',-37.56,25.39,16.22,2.73);
}

export function avelas(g,{parts:[church]},{heightM:h},tier=0) {
  const ring=church.rings[0];
  const arc=(wall,y,jamb,u=0)=>{
    const w=wall.width-.26;
    archedBay(g,wall,'red','tile',u,y,w,jamb,Math.min(.43,w/2),steps(tier),.107);
  };
  storey(g,church,'red',-.29,3.65,wall=>{
    const {edge,width,panel}=wall;
    if (edge.z<-4) {
      arc(wall,.21,1.12);
      arc(wall,1.97,.91);
      if (tier<2) panel('tile',0,1.8,width,.13,.223);
      // Ember r10: tile cornice course over the blind arcades.
      if (tier<2) panel('tile',0,3.42,width,.2,.24);
    } else if (edge.z>14) {
      archedBay(g,wall,'granite','dark',0,.12,1.92,1.94,.97,steps(tier),.24);
      // Ember r10: granite threshold step and hood course over
      // the west portal.
      if (tier<2) {
        panel('granite',0,-.16,2.7,.24,.26);
        panel('granite',0,3.22,3.1,.2,.24);
      }
      // Ember s1 r71: granite jambs flanking the west portal and brick
      // corner pilaster strips on the west front.
      for (const s of [-1,1]) {
        panel('granite',s*1.28,-.1,.36,3.25,.25);
        panel('red',s*(width/2-.3),-.2,.5,3.55,.22);
      }
      if (!tier) {
        panel('granite',0,2.86,.28,.36,.265);
        for (const s of [-1,1]) {
          panel('granite',s*1.28,2.00,.52,.24,.25);
          panel('granite',s*1.28,-.06,.54,.30,.26);
          panel('granite',s*1.42,3.02,.26,.20,.25);
          panel('granite',s*(width/2-.3),3.12,.58,.28,.24);
          panel('granite',s*(width/2-.3),2.76,.58,.28,.24);
        }
      }
    } else if (width>2.7) {
      bays(width,Math.ceil(width/4.61),(u,pitch,i)=>{
        panel('dark',u,1.51,.49,1.38,.052);
        // Ember r10: granite sills and lintels on the side lights
        // and brick buttress strips on the bay divisions.
        if (tier<2) {
          panel('granite',u,1.25,1.15,.18,.24);
          panel('granite',u,2.92,1.15,.18,.23);
          if (u+pitch/2<width/2-.28) panel('red',u+pitch/2,-.2,.55,3.6,.22);
        } else {
          // Ember s1 r71: dressed sills on every far-tier side light
          // and alternate lintels.
          panel('granite',u,1.25,1.15,.18,.24);
          if (i%2===0) panel('granite',u,2.92,1.15,.18,.23);
        }
      });
    } else return false;
    // Ember s1 r71: tile eaves cornice on the non-apse walls and a
    // brick corbel table under it on the three longest walls.
    if (edge.z>=-4) {
      panel('tile',0,3.42,width,.2,.24);
      if (width>8) bays(width,tier===0?Math.floor(width/.95):tier===1?Math.floor(width/3):Math.floor(width/2.2),
        u=>panel('tile',u,3.12,.22,.26,.22));
    }
    // Ember r10: granite plinth course at the foot of the walls.
    panel('granite',0,-.29,width,.38,.24);
    return true;
  },'tile',()=>.09,.92);
  // Stagger the upper blind arcade over the crowns of the lower one.
  const apse=ring.slice(10,19);
  const mid=apse.slice(1).map(([x,z],i)=>[(x+apse[i][0])/2,(z+apse[i][1])/2]);
  storey(g,{rings:[mid]},'red',3.65,4.94,wall=>{
    const {panel,width}=wall;
    if (wall.edge.z>-6) return false;
    arc(wall,3.84,.37);
    // Ember r10: tile sill course under the upper blind arcade
    // and a lintel course over its crowns.
    panel('tile',0,3.7,width,.16,.24);
    if (tier<2) panel('tile',0,4.72,width,.18,.23);
    return true;
  },'tile',()=>.09);
  for (const [curve,y,peak] of [[ring.slice(0,9),3.65,[8.56,4.66,-4.14]],
    [mid,4.94,[.84,h,-5.97]],[ring.slice(18,27),3.65,[-6.85,4.66,-4.26]]]) {
    const points=curve.map(([x,z])=>[x,y,z]);
    for (let i=1;i<points.length;i++) triangle(g,'tile',points[i-1],points[i],peak);
    const foot=[peak[0],y,peak[2]];
    triangle(g,'tile',points[0],peak,foot);
    triangle(g,'tile',points.at(-1),foot,peak);
  }
  hip(g,1.71,5.17,9.11,17.94,3.65,1.73);
}
