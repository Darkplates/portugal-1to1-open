import { cross } from './geometry.js';
import { archedBay, bays, block, foundedStorey, storey } from './w343-recesses.js';
import { balcony, crown, finial, hip, sash, turned } from './w343-orders.js';
import { drum, pediment } from './w343-sanctuaries.js';
import { roundel } from './w343-squares.js';
import { facades } from './wave4-architecture.js';

const steps = tier => [12,8,4][tier];

// Preserve the full survey on the plinth. On the wall above it a
// straight chord just inside the front joins split entrance facets.
function frontage(g,part,material,top,omit,decorate,cap='tile') {
  foundedStorey(g,part,material,-.56,.14,()=>false);
  const [outside,...courts]=part.rings;
  const ring=outside.filter((_,i)=>!omit.includes(i));
  storey(g,{rings:[ring,...courts]},material,.14,top,decorate,cap);
}

function band(wall,y) {
  wall.panel('granite',0,y,wall.width,.37,.254);
}

function flank(wall,top,tier,fine) {
  if (wall.width<2.1) return false;
  bays(wall.width,Math.ceil(wall.width/5.62),(u,pitch)=>{
    sash(wall,u,top-6.46,Math.min(pitch*.51,1.58),3.37,tier,fine);
    if (tier<2) wall.panel('granite',u-pitch/2+.24,.56,.45,top-1.82,.18);
  });
  band(wall,top-1.15);
  return true;
}

export function ildefonso(g,{parts:[part]},{heightM},tier=0) {
  const fine=!tier && g.detail>0;
  frontage(g,part,'granite',16.65,[13,14],wall=>{
    const {edge,width,panel}=wall;
    if (edge.z<16) return flank(wall,16.65,tier,fine);
    if (width<2) return false;
    panel('azulejo',0,.76,width,14.89,.025);
    for (const sign of [-1,1]) {
      const u=sign*(width/2-.23);
      panel('granite',u,.52,.45,15.48,.21);
      if (tier<2) for (const y of [.65,6.53,15.41]) panel('granite',u,y,.57,.45,.26);
    }
    if (edge.z>16.8) {
      archedBay(g,wall,'granite','dark',0,.37,2.85,3.54,1.48,steps(tier),.32);
      crown(g,wall,0,5.87,4.76,1.45,fine);
      sash(wall,0,8.48,2.24,4.19,tier,fine);
      if (tier<2) balcony(wall,0,8.37,3.01,fine);
      crown(g,wall,0,13.07,3.82,1.14,fine);
    } else {
      for (const y of [2.28,9.42]) sash(wall,0,y,1.13,2.58,tier,fine);
    }
    band(wall,15.82);
    return true;
  });
  hip(g,0,2.12,15.38,22.94,16.65,3.46);
  hip(g,-.29,-15.27,7.14,11.44,16.65,2.51);
  storey(g,block(0,15.27,6.61,2.89),'granite',16.65,20.18,wall=>{
    if (wall.edge.z<16) return false;
    archedBay(g,wall,'granite','dark',0,17.04,1.22,1.43,.61,steps(tier),.17);
    crown(g,wall,0,17.11,5.53,2.39,fine);
    return true;
  });
  cross(g,'granite',0,22.21,15.28,2.16);
  for (const x of [-5.64,5.64]) {
    storey(g,block(x,13.81,4.34,4.34),'granite',16.65,23.04,wall=>{
      archedBay(g,wall,'granite','dark',0,17.72,1.82,2.92,.91,steps(tier),.21);
      for (const y of [17.02,22.28]) band(wall,y);
      if (fine) for (let i=1;i<=5;i++) wall.panel('granite',0,17.72+i*.5,1.82,.11,.14);
      return true;
    });
    turned(g,'granite',x,23.04,13.81,[[0,2.11],[.31,2.11],[1.34,1.63],[2.65,.53],[2.91,0]],tier?10:20);
    cross(g,'granite',x,heightM,13.81,1.24);
    for (const a of [-1.71,1.71]) for (const b of [-1.71,1.71]) finial(g,x+a,23.04,13.81+b,1.75,fine);
  }
}

export function congregados(g,{parts:[part]},{heightM},tier=0) {
  const fine=!tier && g.detail>0;
  frontage(g,part,'granite',19.12,[6],wall=>{
    const {edge,panel}=wall;
    if (edge.z<18) return flank(wall,19.12,tier,fine);
    for (const u of [-5.6,0,5.6]) {
      panel('azulejo',u,8.19,4.78,9.71,.025);
      if (!u) archedBay(g,wall,'granite','dark',0,.38,3.37,3.65,1.71,steps(tier),.27);
      else sash(wall,u,1.78,1.87,3.58,tier,fine);
      crown(g,wall,u,6.03,u?3.13:4.71,u ? .79:1.13,fine);
      sash(wall,u,9.36,u?1.98:2.57,u?3.64:4.52,tier,fine);
      if (u) {
        crown(g,wall,u,13.48,3.15,.84,fine);
        // Ember s0 r59: stone Juliet balconies on the upper
        // side sashes of the azulejo front (near tier).
        if (!tier) balcony(wall,u,9.25,3.0,false);
      }
      else {
        pediment(g,edge,0,14.11,3.92,1.31,'granite',.02);
        if (tier<2) balcony(wall,0,9.32,3.6,fine);
      }
    }
    for (const u of [-8.11,-2.83,2.83,8.11]) {
      panel('granite',u,.49,.59,17.61,.21);
      if (tier<2) for (const y of [.61,7.41,17.38]) panel('granite',u,y,.79,.48,.26);
    }
    // Double the outer pilasters, leaving the central pair single.
    for (const sign of [-1,1]) {
      panel('granite',sign*7.48,8.17,.42,9.97,.23);
      panel('granite',sign*7.79,17.41,1.32,.52,.27);
      for (const side of [-1,1]) {
        panel('granite',sign*5.6+side*1.36,9.09,.19,4.12,.24);
      }
      panel('granite',sign*5.6,8.88,3.01,.26,.25);
      if (tier<2) panel('dark',sign*5.6,10.48,1.91,.16,.17);
    }
    for (const y of [7.89,18.29]) band(wall,y);
    // Ember r8: granite sills and lintels on the azulejo front
    // lights, a threshold at the central arch, plinth segments
    // flanking it and dentils under the top granite band.
    for (const s of [-1,1]) {
      panel('granite',s*5.6,1.52,2.35,.26,.25);
      panel('granite',s*5.6,9.1,2.45,.26,.25);
      if (tier<2) panel('granite',s*5.6,13.06,2.45,.22,.24);
      panel('granite',s*5.1,-.12,7.4,.5,.24);
    }
    panel('granite',0,9.1,3.05,.26,.25);
    panel('granite',0,.08,3.9,.3,.26);
    if (tier<2) bays(wall.width,Math.max(5,Math.floor(wall.width/1.4)),
      u=>panel('granite',u,17.92,.3,.32,.23));
    pediment(g,edge,0,19.12,16.59,5.21,'granite',.68);
    return true;
  });
  // Ember r8: granite sills and lintels under the flank sash
  // windows, a plinth course and dentils under the flank band.
  for (const edge of facades(part)) {
    if (Math.abs(edge.dz)<.9 || edge.w<8) continue;
    const recess=edge.w-.88, count=Math.ceil(recess/5.62), pitch=recess/count;
    const box=(key,u,y,w,h,relief)=>
      edge.box(g,key,u,y,relief-.28-(relief+.012)/2,w,h,relief+.012);
    for (let i=0;i<count;i++) {
      const u=(i+.5)*pitch-recess/2, w=Math.min(pitch*.51,1.58);
      box('granite',u,12.4,w+.5,.26,.25);
      if (tier<2) box('granite',u,16.1,w+.5,.22,.24);
      if (tier===2) box('granite',u-pitch/2+.24,.56,.45,17.3,.18);
      // Ember s0 r59: full-height granite pilasters with
      // capitals on the flank bay divisions (near tier).
      if (!tier) {
        box('granite',u-pitch/2+.24,.56,.45,17.3,.18);
        box('granite',u-pitch/2+.24,17.35,.62,.4,.24);
      }
    }
    box('granite',0,.18,recess,.45,.22);
    if (tier<2) bays(recess,Math.max(3,Math.floor(recess/2.3)),
      u=>box('granite',u,17.6,.3,.3,.23));
  }
  hip(g,0,3.85,17.39,28.13,19.12,4.29);
  hip(g,-.19,-16.29,9.62,12.05,19.12,2.43);
  // A shallow shrine stands on the cornice against the tympanum.
  storey(g,block(.16,17.81,3.57,1.69),'granite',19.12,22.94,wall=>{
    if (wall.edge.z<18) return false;
    archedBay(g,wall,'granite','dark',0,19.46,1.58,1.85,.82,steps(tier),.2);
    // Raised relief inside the central niche against the tiled field.
    wall.panel('granite',0,19.5,1.36,.31,.26);
    wall.panel('granite',0,19.81,.84,1.51,.21);
    wall.panel('granite',0,21.32,.54,.56,.18);
    for (const sign of [-1,1]) {
      wall.panel('granite',sign*1.19,19.46,.24,2.76,.24);
      if (fine) wall.panel('granite',sign*1.17,21.89,.34,.27,.26);
    }
    crown(g,wall,0,22.34,2.37,.19,fine);
    return true;
  });
  // A projecting stone cap and paired finials frame the shrine.
  storey(g,block(.16,17.81,3.74,1.62),'granite',22.94,23.36,()=>false);
  for (const sign of [-1,1]) {
    const x=.16+sign*2.39;
    turned(g,'granite',x,19.12,18.1,[[0,.54],[.52,.54],[1.14,.32],[1.51,0]],steps(tier));
  }
  cross(g,'granite',.16,heightM,17.9,1.91);
  for (const x of [-7.87,8.08]) finial(g,x,19.12,17.95,2.85,fine);
}

export function luzia(g,{parts:[part]},{heightM},tier=0) {
  const fine=!tier && g.detail>0;
  frontage(g,part,'granite',17.71,[14],wall=>{
    const {edge,panel,width,low}=wall;
    if (width<1.78) return false;
    if (edge.z>15 || Math.abs(edge.x)>14) {
      const front=edge.z>15;
      roundel(g,wall,0,11.53,front?4.16:3.74,tier,false,true);
      bays(front?18:14.42,3,(u,pitch)=>{
        archedBay(g,wall,'lioz','dark',u,.38,pitch*.57,3.69,1.68,steps(tier),.34);
        if (fine) for (const sign of [-1,1]) panel('lioz',u+sign*(pitch*.285+.61),.38,.26,3.72,.22);
        // Ember r10: granite threshold steps under the ground
        // arches and pilaster strips on their bay divisions.
        if (tier<2) {
          panel('granite',u,.12,pitch*.68,.22,.26);
          panel('granite',u-pitch/2+.2,.5,.45,15.9,.2);
          // Ember s0 r57: granite capital blocks on the
          // pilaster strips under the string course.
          panel('granite',u-pitch/2+.2,5.68,.62,.34,.26);
          // Ember s0 r57: lioz impost blocks at the arch
          // springs (near tier).
          if (!tier) for (const s of [-1,1])
            panel('lioz',u+s*(pitch*.285+.3),3.8,.34,.3,.24);
          // Ember s1 r71: lioz keystone blocks over the three
          // ground-floor arches.
          panel('lioz',u,5.48,.46,.52,.26);
        }
      });
      // Ember s0 r57: a granite dentil row under the string
      // course over the ground arches.
      bays(width,Math.max(3,Math.floor(width/[2,2.8,3.6][tier])),
        u=>panel('granite',u,5.68,.26,.26,.23));
      if (tier<2) bays(width,Math.floor(width/1.26),u=>panel('lioz',u,16.01,.36,.54,.23));
      // Ember r10: granite string course over the ground arches,
      // a sill under the rose window, corner quoins, a plinth
      // course at the foot and (near tier) granite dentils
      // under the lioz frieze.
      if (tier<2) {
        panel('granite',0,6.05,width,.3,.24);
        panel('lioz',0,7.08,front?5.4:4.9,.24,.26);
        for (const s of [-1,1]) panel('granite',s*(width/2-.22),.5,.44,16.0,.21);
      }
      if (!tier) bays(width,Math.floor(width/1.26),u=>panel('granite',u+.63,15.72,.24,.26,.23));
      panel('granite',0,.14,width,.2,.24);
      pediment(g,edge,0,17.71,13.55,3.82,'lioz');
      // Ember s1 r71: granite acroteria on the front pediment, and a
      // granite cornice ledge under it on the three main fronts.
      if (front) {
        const sides=tier===2?4:6;
        for (const [u,y,d] of [[-6.35,17.66,.45],[6.35,17.66,.45],[0,21.3,.8]]) {
          const [px,pz]=edge.at(u,-d);
          turned(g,'granite',px,y,pz,[[0,.34],[.32,.34],[.62,.22],[.95,0]],sides);
        }
      }
      // Ember s0-r72: granite corbels under the pediment cornice on the
      // main fronts and pedestal blocks closing the front acroteria.
      if (!tier) {
        bays(width, front ? 5 : 2, u => panel('granite', u, 17.18, .3, .3, .25));
        if (front) for (const u of [-6.35, 6.35, 0])
          panel('granite', u, u === 0 ? 20.92 : 17.38, .66, .26, .25);
      }
      if (tier === 1 && front) {
        bays(width, 3, u => panel('granite', u, 17.18, .3, .3, .25));
        for (const u of [-6.35, 6.35])
          panel('granite', u, 17.38, .66, .26, .25);
      }
    } else {
      archedBay(g,wall,'lioz','dark',0,9.43,1.04,3.94,.63,steps(tier),.16);
      // Ember r10: granite sill and lintel on the high lancet,
      // flanking pilasters and a plinth course at the foot.
      if (tier<2) {
        panel('granite',0,9.08,1.7,.22,.25);
        panel('granite',0,14.08,1.7,.22,.24);
        for (const s of [-1,1]) panel('granite',s*1.25,9.5,.4,4.6,.2);
        // Ember s0 r57: capital blocks on the lancet pilasters
        // and a granite centre mullion in the lancet (near tier).
        for (const s of [-1,1]) for (const y of [9.32,13.82])
          panel('granite',s*1.25,y,.56,.28,.24);
        if (!tier) panel('granite',0,9.43,.12,3.94,.18);
      } else panel('granite',0,9.08,1.7,.22,.25);
      panel('granite',0,low,width,.45,.24);
    }
    panel('lioz',0,16.59,width,.53,.27);
    if (edge.z>15 || Math.abs(edge.x)>14) panel('granite',0,17.12,width,.34,.26);
    return true;
  },'granite');
  const n=[48,32,20][tier];
  drum(g,0,-1.23,9.37,16,17.71,26.67,'granite',tier);
  turned(g,'lioz',0,26.67,-1.23,[[0,9.16],[.27,9.56],[.83,9.56],[.83,9.22]],n);
  // Ember s0 r57: lioz corbel ring under the dome cornice,
  // inside the existing turned course envelope.
  turned(g,'lioz',0,26.15,-1.23,[[0,9.18],[.16,9.5],[.32,9.5],[.46,9.18]],n);
  turned(g,'granite',0,27.5,-1.23,[[0,9.22],[2.54,8.95],[5.01,7.83],[6.88,6.21],
    [8.52,3.37],[8.93,2.08]],n);
  turned(g,'lioz',0,36.43,-1.23,[[0,2.08],[.39,2.22],[1.73,1.73],[2.23,1.86],[2.84,0]],n/2);
  cross(g,'granite',0,heightM,-1.23,1.9);
  for (const [x,z] of [[-11.14,12.06],[10.97,12.06],[-10.89,-4.12],[10.89,-4.12]]) {
    drum(g,x,z,2.81,8,17.71,23.42,'lioz',tier);
    turned(g,'granite',x,23.42,z,[[0,2.64],[.41,2.81],[1.71,2.49],[2.59,1.58],[3.32,0]],n/2);
    cross(g,'lioz',x,27.81,z,1.24);
  }
}

// The central portal and armorial panel are backed by the same wall
// as the surrounding balconies, even on the angled Monção frontage.
function palaceGate(g,wall,u,tier,fine) {
  const {panel}=wall;
  archedBay(g,wall,'granite','dark',u,.42,3.54,3.71,1.76,steps(tier),.29);
  for (const sign of [-1,1]) {
    panel('granite',u+sign*2.52,.38,.55,10.43,.2);
    if (tier<2) for (const y of [.53,5.77,10.37]) panel('granite',u+sign*2.52,y,.84,.42,.26);
  }
  sash(wall,u,6.42,2.51,3.48,tier,fine);
  if (tier<2) balcony(wall,u,6.35,4.27,fine);
  crown(g,wall,u,10.41,5.63,1.24,fine);
  panel('granite',u,11.02,1.48,1.36,.27);
  if (fine) for (const d of [-.42,0,.42]) panel('dark',u+d,11.37,.19,.53,.275);
}

export function episcopal(g,{parts:[part]},{heightM},tier=0) {
  const fine=!tier && g.detail>0;
  frontage(g,part,'white',19.8,[2],wall=>{
    const {edge,width,panel}=wall;
    if (width<2.1) return false;
    const main=edge.z>9;
    const court=edge.x>8 && edge.x<17 && edge.z<0 && edge.z>-25;
    if (tier===2 && court) return false;
    const frames=main?tier:Math.min(2,tier+1);
    bays(width,main?13:Math.ceil(width/4.64),(u,pitch,i)=>{
      if (main && Math.abs(i-6)<2) {
        if (i===6) {
          palaceGate(g,wall,u,tier,fine);
          sash(wall,u,13.21,2.92,3.64,tier,fine);
          crown(g,wall,u,17.1,5.83,1.04,fine);
        } else {
          for (const y of [2.28,7.68,13.41]) sash(wall,u,y,1.42,2.91,tier,fine);
        }
        return;
      }
      const w=Math.min(1.73,pitch*.54);
      if (tier<2) sash(wall,u,1.63,w,2.83,frames,fine && main);
      sash(wall,u,7.04,w,3.46,frames,fine && main);
      sash(wall,u,13.19,w,3.27,frames,fine && main);
      if (main && tier<2) {
        balcony(wall,u,7.01,2.28,fine);
        if (i%2) pediment(g,edge,u,16.78,2.67,.88,'granite',.025);
        else crown(g,wall,u,16.89,2.92,.74,fine);
      }
    });
    for (const y of [5.51,18.79]) band(wall,y);
    if (!tier && main) bays(width,48,u=>panel('granite',u,18.34,.37,.45,.2));
    return true;
  });
  hip(g,.63,2.93,58.18,12.41,19.8,heightM-19.8);
  hip(g,.96,-20.81,13.89,34.36,19.8,3.14);
  hip(g,23.05,-20.69,13.32,34.37,19.8,3.14);
  hip(g,11.97,-31.58,8.17,13.58,19.8,2.13);
}

export function brejoeira(g,{parts:[part]},{heightM},tier=0) {
  const fine=!tier && g.detail>0;
  storey(g,part,'white',-.32,12.99,wall=>{
    const {edge,width,panel}=wall;
    if (width<1.78) return false;
    const show=edge.x>10 || edge.z<-11;
    const frames=show?tier:Math.min(2,tier+1);
    if (show) palaceGate(g,wall,0,tier,fine);
    bays(width,show?11:Math.ceil(width/4.59),(u,pitch,i)=>{
      if (show && i===5) return;
      const w=Math.min(1.62,pitch*.52);
      sash(wall,u,1.23,w,2.93,frames,fine && show);
      sash(wall,u,6.65,w,3.34,frames,fine && show);
      // Ember r9: granite sill ledges under the ground sashes,
      // hood lintels over the upper sashes and pilaster strips
      // on the show-front bay divisions.
      if (tier<2) {
        panel('granite',u,.78,w+.75,.2,.265);
        panel('granite',u,10.02,w+.55,.2,.24);
        if (show && i!==2 && i!==8) panel('granite',u-pitch/2+.2,.26,.42,12.4,.22);
      }
      if (show && tier<2) {
        balcony(wall,u,6.61,2.29,fine);
        if (i%2) crown(g,wall,u,10.46,2.78,.74,fine);
        else pediment(g,edge,u,10.26,2.57,.82,'granite',.021);
      }
      if (show && (i===2 || i===8)) panel('granite',u-pitch/2,.26,.61,12.23,.22);
    });
    // Ember r9: granite plinth course, and dentils under the
    // belt band at the near tier.
    panel('granite',0,-.32,width,.55,.25);
    if (!tier) bays(width,Math.max(3,Math.floor(width/1.5)),
      u=>panel('granite',u,4.92,.3,.3,.23));
    band(wall,5.27);
    if (show) {
      // Ember s1 r71: granite eaves cornice, spaced dentil row under it
      // and corner strips on the two show fronts (Moncao and garden).
      panel('granite',0,12.52,width,.36,.255);
      bays(width,tier===0?15:tier===1?6:8,
        u=>panel('granite',u,12.02,.3,.36,.235));
      for (const s of [-1,1]) panel('granite',s*(width/2-.34),.26,.58,11.9,.24);
      pediment(g,edge,0,12.99,9.78,2.64,'granite');
    }
    return true;
  },'tile');
  hip(g,-16.24,-2.61,51.74,16.53,12.99,2.21);
  hip(g,2,23.42,16.21,35.42,12.99,2.21);
  // Ember r9: granite chimney stacks with caps on the two main
  // roof slopes, below the corner-tower peaks.
  for (const [x,z,base] of [[-28,1.5,13.4],[-16,1.5,13.6],[-4,1.5,13.4],[4.5,18,14.0]]) {
    g.box('granite',x,base,z,.92,1.5,.92);
    g.box('granite',x,base+1.5,z,1.18,.22,1.18);
  }
  // Ember s1 r71: two more granite chimney stacks on the opposite
  // main roof slope, below the existing ridge and tower peaks.
  for (const [x,z,base] of [[-22,-6.0,13.65],[-10,-6.0,13.65]]) {
    g.box('granite',x,base,z,.92,1.35,.92);
    g.box('granite',x,base+1.35,z,1.18,.22,1.18);
  }
  for (const [x,z] of [[-36.5,-5.51],[4.77,-5.51],[4.77,35.9]]) {
    storey(g,block(x,z,10.11,10.11),'white',12.99,16.52,wall=>{
      if (tier===2) return false;
      bays(wall.width,3,u=>{
        sash(wall,u,13.56,1.31,1.83,tier,fine);
        // Ember r9: granite sill and lintel on the tower sashes.
        if (tier<2) {
          wall.panel('granite',u,13.22,1.91,.2,.25);
          wall.panel('granite',u,15.42,1.86,.2,.24);
        }
      });
      band(wall,15.81);
      return true;
    });
    hip(g,x,z,10.11,10.11,16.52,heightM-16.52,.19);
    for (const a of [-4.56,4.56]) for (const b of [-4.56,4.56]) {
      turned(g,'granite',x+a,16.52,z+b,[[0,.38],[.32,.38],[.44,.22],[.84,.42],[1.27,.28],[1.56,0]],tier?6:12);
    }
  }
}

export function braga(g,{parts:[part]},{heightM},tier=0) {
  const [old,west]=part.rings;
  const fine=!tier && g.detail>0;
  // The garden and the Largo belong to different runs of the older
  // range. Preserve the open U and the independent western outline.
  foundedStorey(g,{rings:[old]},'granite',-.54,15.06,wall=>{
    const {edge,width,panel}=wall;
    if (width<2.36) return false;
    const garden=edge.z< -24 || edge.x< -37 || (edge.x< -9 && edge.w>40);
    const gallery=edge.x>7 && edge.x<14 && edge.w>32;
    bays(width,Math.ceil(width/(garden?6.24:4.71)),(u,pitch)=>{
      const w=Math.min(1.53,pitch*.48);
      if (garden) {
        for (const sign of [-1,1]) {
          if (tier===2) panel('dark',u+sign*.53,8.42,.74,2.97,.05);
          else archedBay(g,wall,'lioz','dark',u+sign*.53,8.42,.74,2.41,.84,steps(tier),.13,true);
        }
        panel('lioz',u,8.16,2.43,.26,.23);
        if (tier<2) panel('dark',u,2.79,.41,2.06,.07);
      } else {
        if (gallery && tier===2) panel('dark',u,.22,pitch*.74,5.51,.05);
        else if (gallery) archedBay(g,wall,'lioz','dark',u,.22,pitch*.74,4.37,1.51,steps(tier),.24);
        else sash(wall,u,2.28,w,2.36,Math.min(2,tier+1),false,'lioz');
        sash(wall,u,8.51,w,3.41,gallery?tier:Math.min(2,tier+1),fine && gallery,'lioz');
      }
    });
    panel('lioz',0,13.94,width,.51,.24);
    if (garden) bays(width,Math.floor(width/1.82),u=>edge.box(g,'granite',u,15.06,-.57,.88,1.29,.89));
    return true;
  },'tile');
  hip(g,1.19,-3.04,13.01,45.81,15.06,2.97);
  hip(g,27.94,19.25,28.73,6.23,15.06,1.59);
  hip(g,6.25,-25.1,34.58,8.31,15.06,2.34);
  storey(g,block(35.81,-28.11,11.46,11.46),'granite',15.06,20.44,wall=>{
    archedBay(g,wall,'lioz','dark',0,15.81,1.57,2.18,1.09,steps(tier),.18,true);
    return true;
  });
  for (const sign of [-1,1]) for (let i=-3;i<=3;i++) {
    g.box('granite',35.81+1.69*i,20.44,-28.11+sign*5.07,1.05,heightM-20.44,1.05);
    if (Math.abs(i)<3) g.box('granite',35.81+sign*5.07,20.44,-28.11+1.69*i,1.05,heightM-20.44,1.05);
  }
  storey(g,{rings:[west]},'lioz',-.54,16.26,wall=>{
    const {edge,width,panel}=wall;
    if (width<1.92) return false;
    const front=edge.z>55;
    bays(width,Math.ceil(width/4.83),(u,pitch)=>{
      const w=Math.min(1.59,pitch*.49);
      if (front && tier<2) archedBay(g,wall,'granite','dark',u,.32,w,3.86,.94,steps(tier),.19);
      else sash(wall,u,1.88,w,2.7,Math.min(2,tier+1),false);
      sash(wall,u,7.29,w,3.64,front?tier:Math.min(2,tier+1),fine && front);
      if (front && tier<2) balcony(wall,u,7.26,Math.min(2.42,pitch-.31),fine);
    });
    for (const y of [5.64,14.73]) band(wall,y);
    if (edge.z>60) panel('granite',0,13.84,width,.27,.25);
    return true;
  },'tile');
  hip(g,-14.59,52.92,50.43,7.53,16.26,2.4);
  hip(g,-2.74,37.41,8.38,21.21,16.26,2.21);
}
