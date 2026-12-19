import { cross } from './geometry.js';
import { facades } from './wave4-architecture.js';
import { archedBay, bays, block, foundedStorey, storey } from './w343-recesses.js';
import { crown, finial, hip, sash, turned } from './w343-orders.js';
import { pediment } from './w343-sanctuaries.js';
import { roundel } from './w343-squares.js';

const steps = tier => [12,8,4][tier];

// The mapped outline is the maximum extent including the parapet.
// Recess the shaft to give the projecting courses their own shadow.
export function keepFront(g,{parts:[part,curtain,guard]},{heightM:h,id},tier=0) {
  const chaves=id==='torre-de-menagem-chaves', lamego=!!curtain;
  const fine=!tier && g.detail>0, deck=h-1.42;
  const count=lamego?5:7;
  foundedStorey(g,part,'granite',-.62,deck,wall=>{
    const {edge,width,panel}=wall;
    const front=edge.z>3.9, west=edge.x>5 && !chaves;
    const centre=edge.z < -6 && chaves ? -Math.sign(edge.x)*1.02 : 0;
    if (front) {
      const door=lamego?5.84:chaves?1.26:.08;
      archedBay(g,wall,'granite','dark',0,door,1.56,2.24,.94,steps(tier),.32,true);
      if (fine) {
        for (const y of [.37,1.79]) panel('granite',0,door+y,1.54,.09,.12);
        panel('dark',0,door,.055,2.28,.14);
      }
    }
    if (west) {
      for (const y of [3.1,8.25,13.4]) for (const u of [-2.84,0,2.84]) {
        sash(wall,u,y,1.12,1.91,tier,false);
        if (fine) for (const dx of [-.26,0,.26]) panel('granite',u+dx,y,.055,1.91,.115);
      }
    } else if (front && !lamego) {
      archedBay(g,wall,'granite','dark',0,deck-6.72,1.25,1.47,.85,steps(tier),.26,true);
      panel('granite',0,deck-6.93,2.08,.22,.24);
      if (chaves) sash(wall,0,10.76,.36,1.72,tier,false);
    } else {
      sash(wall,centre,deck-6.38,lamego?1.16:.34,1.65,tier,false);
      if (!front) sash(wall,centre,7.11,.26,1.42,tier,false);
    }
    if (tier<2) {
      // Alternating dressed corner stones; keep the long central panels bare.
      for (let i=0;i<Math.floor((deck-2.6)/.78);i++) {
        const w=i%2?.48:.76;
        if (!fine && i%2) continue;
        for (const sign of [-1,1]) panel('granite',sign*(width-w)/2,i*.78,w,.75,i%2?.085:.13);
      }
    }
    panel('granite',0,deck-.69,width,.47,.25);
    if (!lamego) {
      bays(width,Math.round(width/1.26),(u,pitch)=>{
        if (chaves && Math.abs(u)<width/2-2.45) return;
        panel('granite',u,deck-1.84,.48,1.19,.18);
        if (tier<2) panel('granite',u,deck-1.31,.64,.64,.255);
        if (fine) panel('granite',u,deck-2.03,.31,.32,.11);
      });
      if (chaves) for (const s of [-1,1]) panel('granite',s*(width/2-1.16),deck-.98,2.32,.37,.27);
    }
    return true;
  });
  for (const edge of facades(part)) {
    if (edge.w<2) continue;
    const n=edge.w<7 && chaves?3:count;
    bays(edge.w-.22,n,(u,pitch,i)=>{
      const w=pitch*.62, corner=chaves && (i===0 || i===n-1);
      edge.box(g,'granite',u,deck,-.46,w,1.42,corner?.86:.67);
      if (tier<2) edge.box(g,'granite',u,h-.23,-.46,w+.13,.23,.83);
    });
  }
  if (!lamego) return;
  // Retain the narrow ring, leaving the alcazaba yard open.
  foundedStorey(g,curtain,'granite',-1.1,6.33,()=>false);
  foundedStorey(g,guard,'granite',-.3,5.2,wall=>{
    if (wall.edge.x<17) archedBay(g,wall,'granite','dark',0,.1,1.16,1.86,.58,steps(tier),.17);
    else sash(wall,0,2.1,.69,1.22,tier,fine);
    return true;
  },'tile');
  hip(g,18.34,13.72,3.21,2.47,5.2,1.4);
}

function bell(g,x,z,base,top,w,tier,fine,clock=false) {
  storey(g,block(x,z,w,w),'granite',base,top,wall=>{
    const {panel,width}=wall;
    archedBay(g,wall,'granite','dark',0,Math.max(base+.33,top-4.61),1.72,Math.min(2.41,top-base-2.14),.94,steps(tier),.23);
    for (const y of [Math.max(base+.2,top-5.06),top-.86]) panel('granite',0,y,width,.41,.253);
    if (clock && Math.abs(wall.edge.dx)>.9) roundel(g,wall,0,base+1.6,1.03,tier,true);
    if (tier<2) {
      panel('granite',0,top-2.28,1.65,.21,.17);
      panel('granite',0,top-3.45,.64,1.19,.16);
      panel('granite',0,top-3.63,1.06,.22,.2);
      if (fine) for (const s of [-1,1]) panel('granite',s*(width/2-.16),base+.29,.31,top-base-.59,.19);
    }
    return true;
  });
  for (const a of [-1,1]) for (const b of [-1,1]) finial(g,x+a*(w/2-.43),top,z+b*(w/2-.43),1.37,fine);
}

function pier({panel},u,top,fine) {
  panel('granite',u,.06,.47,top-.35,.15);
  for (const y of [.14,top-.88]) panel('granite',u,y,.72,.48,.21);
  if (fine) for (const y of [.73,top-1.06]) panel('granite',u,y,.66,.13,.245);
}

// The Almas tower occupies its own return on Santa Catarina. The two
// tiled churches have different naves, gables and belfry positions.
export function almas(g,{parts:[part]},{heightM:h},tier=0) {
  const fine=!tier && g.detail>0, top=11.36;
  storey(g,part,'granite',-.52,.46,()=>false);
  const ring=part.rings[0].slice(0,9);
  storey(g,{rings:[ring]},'azulejo',.46,top,wall=>{
    const {edge,width,panel}=wall;
    if (width<2) return false;
    panel('granite',0,10.64,width,.39,.22);
    if (edge.z>11 && edge.x>0) {
      panel('dark',0,.66,2.13,3.54,.052);
      for (const s of [-1,1]) {
        pier(wall,s*1.35,4.52,fine);
        if (tier<2) panel('granite',s*3.13,.77,.15,9.73,.14);
      }
      panel('granite',0,4.16,3.65,.43,.22);
      crown(g,wall,0,4.65,3.76,1.05,fine);
      archedBay(g,wall,'granite','dark',0,6.31,1.86,2.03,.96,steps(tier),.24);
      if (fine) for (const u of [-.42,0,.42]) panel('granite',u,6.31,.062,2.03,.13);
      pediment(g,edge,0,top,7.66,2.67,'granite',.05);
      // Ember r11: granite threshold step under the portal door, a sill
      // ledge under the window arch, capitals on the portal piers, a
      // plinth course at the foot of the azulejo front and dentils
      // under the top granite band (near tier).
      panel('granite',0,.42,width,.4,.24);
      if (tier<2) {
        panel('granite',0,.4,3.1,.26,.26);
        panel('granite',0,6.0,2.5,.24,.25);
        for (const s of [-1,1]) panel('granite',s*1.35,4.15,.72,.3,.24);
      }
      if (!tier) bays(width,Math.max(5,Math.floor(width/1.6)),
        u=>panel('granite',u,10.28,.3,.3,.23));
    } else if (edge.z>11) {
      sash(wall,0,6.65,.74,1.76,tier,fine);
      archedBay(g,wall,'granite','dark',0,.72,1.17,1.96,.6,steps(tier),.19);
      // Ember r11: sill and lintel on the return sash window and a
      // granite threshold step under its arched door.
      panel('granite',0,.42,width,.4,.24);
      if (tier<2) {
        panel('granite',0,6.32,1.3,.22,.24);
        panel('granite',0,8.55,1.25,.2,.23);
        panel('granite',0,.48,1.9,.24,.25);
      }
    } else if (width>7) {
      bays(width,Math.round(width/4.18),(u,pitch)=>{
        sash(wall,u,7.25,1.05,2.13,tier,fine);
        if (tier<2) {
          for (const y of [1.32,6.4]) panel('granite',u,y,pitch-.26,.1,.11);
          for (const s of [-1,1]) panel('granite',u+s*(pitch/2-.18),1.37,.09,5.08,.12);
          // Ember r11: sill ledge under and lintel over every long-wall
          // sash, with a capital block on each bay-division strip.
          panel('granite',u,6.92,1.55,.24,.25);
          panel('granite',u,9.5,1.5,.2,.24);
        }
        if (!tier) for (const s of [-1,1]) panel('granite',u+s*(pitch/2-.18),6.15,.34,.28,.22);
      });
      // Ember r11: granite plinth course along the long azulejo walls.
      panel('granite',0,.42,width,.4,.24);
      // Ember s0-r72: granite corner pilasters, a continuous string
      // course and eave brackets on the long azulejo walls; the
      // bracket spacing widens at the farther tiers.
      if (tier < 2) for (const s of [-1,1])
        panel('granite',s*(width/2-.22),.46,.38,10.05,.21);
      panel('granite',0,5.05,width,.22,.23);
      bays(width,Math.max(1,Math.floor(width/[4.4,5.4,6.2][tier])),
        u=>panel('granite',u,10.24,.28,.34,.24));
      if (tier === 2) for (const s of [-1,1])
        panel('granite',s*(width/2-.22),.46,.38,10.05,.21);
    }
    return true;
  },'tile');
  hip(g,.57,-.98,7.73,25.44,top,2.48,.89);
  // Ember r11: stone chimney stacks with caps on the tall nave roof
  // ridge, below the bell-tower spire and cross at 20 m.
  for (const [z,base,h] of [[6,12.6,1.9],[-8,12.6,1.7]]) {
    g.box('granite',.57,base,z,.92,h,.92);
    g.box('granite',.57,base+h,z,1.18,.22,1.18);
  }
  cross(g,'granite',.53,15.28,11.19,1.52);
  bell(g,-5.75,9.48,top,16.76,4.49,tier,fine);
  turned(g,'granite',-5.75,16.76,9.48,[[0,2.14],[.35,2.14],[1.37,1.66],[2.13,.48],[2.42,0]],tier?8:16);
  cross(g,'granite',-5.75,h,9.48,1.16);
}

export function nicolau(g,{parts:[part]},{heightM:h},tier=0) {
  const fine=!tier && g.detail>0, top=12.34;
  storey(g,part,'granite',-.55,.29,()=>false);
  const ring=part.rings[0].filter((_,i)=>i!==1);
  storey(g,{rings:[ring]},'granite',.29,top,wall=>{
    const {edge,width,panel}=wall;
    if (width<2) return false;
    if (edge.z>7) {
      panel('azulejo',0,.67,width,11.09,.025);
      for (const u of [-6.19,-2.53,6.19]) pier(wall,u,top,fine);
      for (const y of [2.83,8.35]) {
        sash(wall,-4.36,y,.89,1.76,tier,fine);
        // Ember r9: granite sills under the azulejo-front lights.
        // Ember s2 r74: the far tier keeps the sills too.
        if (tier<2) panel('granite',-4.36,y-.33,1.45,.2,.25);
        else panel('granite',-4.36,y-.33,1.45,.2,.25);
      }
      // Ember r9: lintel over the upper azulejo-front light.
      if (tier<2) panel('granite',-4.36,10.15,1.4,.2,.24);
      const u=1.83;
      panel('dark',u,.52,2.41,3.83,.061);
      // Ember r9: granite threshold step under the central door.
      if (tier<2) panel('granite',u,.28,3.1,.3,.26);
      else panel('granite',u,.28,3.1,.3,.26);
      for (const s of [-1,1]) {
        pier(wall,u+s*1.64,4.71,fine);
        if (tier<2) pier(wall,u+s*2.35,4.71,fine);
        sash(wall,u+s*2.78,7.67,.88,2.31,tier,fine);
        // Ember r9: granite sills and lintels on the flanking lights.
        if (tier<2) {
          panel('granite',u+s*2.78,7.34,1.45,.2,.25);
          panel('granite',u+s*2.78,10.02,1.4,.2,.24);
        } else panel('granite',u+s*2.78,7.34,1.45,.2,.25);
      }
      panel('granite',u,4.36,5.78,.41,.26);
      pediment(g,edge,u,4.77,5.72,1.37,'granite',.084);
      panel('granite',u,5.26,1.13,1.29,.264);
      sash(wall,u,7.16,1.73,3.08,tier,fine);
      // Ember r9: granite sill under and lintel over the centre light.
      if (tier<2) {
        panel('granite',u,6.83,2.3,.2,.25);
        panel('granite',u,10.28,2.2,.2,.24);
      } else panel('granite',u,6.83,2.3,.2,.25);
      // Ember s2 r74: dressed granite base blocks on the three front
      // piers and a string course below the dentil row (far tier).
      if (tier===2) for (const pu of [-6.19,-2.53,6.19])
        panel('granite',pu,.29,.72,.5,.25);
      crown(g,wall,u,10.56,2.64,.71,fine);
      // Ember s2 r74: a granite string course below the dentil row
      // across the azulejo front in every tier.
      panel('granite',0,10.98,width,.2,.25);
    } else if (width>4) {
      const count=Math.ceil(width/5.38);
      bays(width,count,u=>{
        sash(wall,u,7.21,1.26,2.85,tier,fine);
        // Ember r9: granite sills and lintels on the side lights.
        if (tier<2) {
          panel('granite',u,6.88,1.9,.2,.25);
          panel('granite',u,10.1,1.9,.2,.24);
        }
      });
      // Ember s2 r74: continuous granite string course on the side
      // elevations, with a dressed pilaster on the first bay
      // division at the far tier.
      if (tier<2) panel('granite',0,6.58,width,.2,.25);
      else {
        panel('granite',0,6.58,width,.2,.25);
        panel('granite',-width/2+width/count,.29,.42,top-.8,.2);
      }
    }
    // Ember r9: granite plinth course at the foot of the walls,
    // with dentils under the top band at the near tier.
    panel('granite',0,.29,width,.5,.25);
    if (!tier) bays(width,Math.max(3,Math.floor(width/2.4)),
      u=>panel('granite',u,11.18,.3,.28,.23));
    panel('granite',0,11.54,width,.42,.224);
    return true;
  },'tile');
  hip(g,.77,-4.24,10.56,23.11,top,2.05);
  hip(g,.34,-21.84,8.05,11.02,top,1.71);
  storey(g,block(1.47,6.53,9.68,2.51),'granite',top,14.89,wall=>{
    if (wall.edge.z<7) return false;
    crown(g,wall,0,12.77,8.54,1.49,fine);
    // Ember r9: granite sill course under the gable crown.
    if (tier<2) wall.panel('granite',0,12.5,wall.width,.26,.25);
    return true;
  });
  cross(g,'granite',1.47,16.57,6.53,1.68);
  bell(g,-4.97,5.48,top,h-1.37,4.41,tier,fine);
}

export function basilica(g,{parts:[part]},{heightM:h},tier=0) {
  const fine=!tier && g.detail>0, top=18.41;
  // The full-width northern end faces Avenida Central.
  storey(g,part,'granite',-.59,top,wall=>{
    const {edge,width,panel}=wall;
    if (width<2) return false;
    if (edge.z < -16) {
      for (const s of [-1,1]) {
        for (const x of [3.27,6.58,11.54]) pier(wall,s*x,top,fine);
        const u=s*9.08;
        archedBay(g,wall,'granite','dark',u,.17,2.44,3.21,1.03,steps(tier),.29);
        sash(wall,u,7.66,1.87,3.56,tier,fine);
        crown(g,wall,u,11.61,3.31,1.24,fine);
        const n=s*4.94;
        archedBay(g,wall,'granite','dark',n,5.96,1.68,3.16,.83,steps(tier),.22);
        panel('granite',n,5.55,2.46,.44,.25);
        panel('lioz',n,5.96,.79,2.42,.19);
        panel('lioz',n,8.35,.49,.59,.21);
        if (tier<2) crown(g,wall,n,10.24,2.45,.96,fine);
      }
      archedBay(g,wall,'granite','dark',0,.18,3.8,4.15,1.12,steps(tier),.44);
      crown(g,wall,0,5.78,5.87,1.56,fine);
      archedBay(g,wall,'granite','dark',0,8.35,2.85,4.34,1.47,steps(tier),.33);
      if (fine) for (const x of [-.8,0,.8]) panel('granite',x,8.35,.11,4.34,.16);
      crown(g,wall,0,14.88,5.96,1.48,fine);
      // Ember r11: granite thresholds under the three entrance arches,
      // sills and lintels on the flanking sash windows, a plinth course
      // under every opening and a dentil row under the top band.
      panel('granite',0,-.38,width,.42,.24);
      if (tier<2) {
        panel('granite',0,-.08,4.4,.25,.26);
        for (const s of [-1,1]) {
          panel('granite',s*9.08,-.08,3.0,.25,.26);
          panel('granite',s*9.08,7.33,2.4,.26,.25);
          panel('granite',s*9.08,11.3,2.4,.24,.24);
        }
        // Ember s1 r71: granite jambs and impost blocks on the main
        // portal.
        for (const s of [-1,1]) {
          panel('granite',s*2.6,.15,.38,4.1,.25);
          panel('granite',s*2.15,4.0,.44,.32,.25);
        }
      } else {
        // Ember s1 r71: far-tier thresholds under the three main
        // arches and sills under the flanking upper sashes.
        panel('granite',0,-.08,4.4,.25,.26);
        for (const s of [-1,1]) {
          panel('granite',s*9.08,-.08,3.0,.25,.26);
          panel('granite',s*9.08,7.33,2.4,.26,.25);
        }
      }
      // Ember s1 r71: granite sill under the upper central arch
      // (near tier).
      if (!tier) panel('granite',0,8.02,3.35,.24,.24);
      // Ember s1 r71: stacked granite corner quoins on the main front
      // (near/middle) and full-height corner strips at the far tier.
      if (!tier) for (const s of [-1,1]) for (let j=0;j<5;j++)
        panel('granite',s*(width/2-.3),.2+j*3.3,j%2?.42:.58,1.05,.24);
      else if (tier===1) for (const s of [-1,1]) for (let j=0;j<2;j++)
        panel('granite',s*(width/2-.3),.3+j*7.2,j%2?.42:.58,.85,.24);
      else for (const s of [-1,1])
        panel('granite',s*(width/2-.26),.14,.44,17,.22);
      if (!tier) bays(width,Math.max(8,Math.floor(width/2.6)),
        u=>panel('granite',u,17.2,.3,.3,.23));
      else if (tier===1) bays(width,5,u=>panel('granite',u,17.2,.3,.3,.23));
      else bays(width,5,u=>panel('granite',u,17.2,.3,.3,.23));
    } else if (width>4.5) {
      panel('lioz',0,.49,width,17.22,.025);
      bays(width,Math.round(width/5.21),(u,pitch)=>{
        sash(wall,u,10.57,1.48,4.12,tier,fine);
        if (tier<2) pier(wall,u-pitch/2+.39,top,fine);
        // Ember r11: low lancet lights with granite sills in the blank
        // lower wall, sill ledges and lintels on the upper sashes, and
        // a capital block on each bay-division pier (near tier).
        if (tier<2) {
          panel('dark',u,2.2,.55,1.5,.06);
          panel('granite',u,1.95,1.0,.22,.24);
          panel('granite',u,10.24,pitch*.73,.26,.25);
          panel('granite',u,14.85,pitch*.73,.24,.24);
        }
        // Ember s1 r71: far-tier granite sills under the side sashes.
        else panel('granite',u,10.24,pitch*.73,.26,.25);
        if (!tier) panel('granite',u-pitch/2+.39,16.9,.75,.3,.24);
      });
      // Ember r11: plinth course at the foot of the side walls, stacked
      // corner quoins and dentils under the top band (near tier).
      panel('granite',0,-.38,width,.42,.24);
      if (!tier) {
        for (const s of [-1,1]) for (let j=0;j<4;j++)
          panel('granite',s*(width/2-.3),.3+j*2.7,j%2?.42:.58,.85,.24);
        bays(width,Math.max(8,Math.floor(width/2.6)),
          u=>panel('granite',u,17.2,.3,.3,.23));
      } else if (tier===1) {
        // Ember s1 r71: middle-tier paired quoins and spaced dentils.
        for (const s of [-1,1]) for (let j=0;j<2;j++)
          panel('granite',s*(width/2-.3),.3+j*7.2,j%2?.42:.58,.85,.24);
        bays(width,3,u=>panel('granite',u,17.2,.3,.3,.23));
      } else {
        // Ember s1 r71: far-tier single quoins and sparse dentils.
        for (const s of [-1,1])
          panel('granite',s*(width/2-.3),.3,.58,.85,.24);
        bays(width,3,u=>panel('granite',u,17.2,.3,.3,.23));
      }
    }
    panel('granite',0,17.58,width,.46,.255);
    return true;
  },'tile');
  hip(g,0,-.98,17.99,20.23,top,3.07);
  hip(g,.18,15.29,11.58,11.96,top,2.47);
  // Ember r11: granite chimney stacks with caps on the main and south
  // roof ridges, all below the bell-tower crosses at 31 m.
  for (const [x,z,base,h] of [[0,4.5,20.6,1.9],[0,-6.5,20.6,1.7],[.18,15.29,19.9,1.6]]) {
    g.box('granite',x,base,z,.92,h,.92);
    g.box('granite',x,base+h,z,1.18,.22,1.18);
  }
  storey(g,block(-.08,-13.75,13.69,5.18),'granite',top,22.64,wall=>{
    if (wall.edge.z>-16) return false;
    crown(g,wall,0,18.96,12.15,3.08,fine);
    roundel(g,wall,0,20.24,.98,tier);
    // Ember r11: sill ledge under the gable roundel and a string
    // course closing the upper front at the nearer tiers.
    if (tier<2) {
      wall.panel('granite',0,19.08,2.6,.24,.24);
      wall.panel('granite',0,22.15,wall.width,.3,.24);
    }
    return true;
  });
  cross(g,'granite',0,25.38,-14,2.74);
  for (const x of [-9.74,9.57]) {
    bell(g,x,-13.74,top,26.67,5.15,tier,fine,true);
    turned(g,'granite',x,26.67,-13.74,[[0,2.52],[.38,2.52],[1.43,2.05],[2.24,1.16],[2.72,.52],[3.16,0]],tier?10:20);
    cross(g,'granite',x,h,-13.74,1.46);
  }
}
