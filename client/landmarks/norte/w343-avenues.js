import { cross, pitched, quad } from './geometry.js';
import { archedBay, bays, block, storey } from './w343-recesses.js';
import { balcony, crown, finial, hip, sash, turned } from './w343-orders.js';
import { bellStage, nave, order } from './w343-fronts.js';
import { pediment } from './w343-sanctuaries.js';
import { facades } from './wave4-architecture.js';

const steps = tier => [12,6,4][tier];

// At each surveyed joint the two leaves have independent masonry
// returns. Distances are measured outwards from the shared vertex.
function leaf(wall, sign, width, height, trim, fine) {
  const at = distance => sign*(distance-wall.edge.w/2);
  wall.panel('dark',at(width/2+.03),.17,width,height,.05);
  wall.panel(trim,at(width+.24),.17,.42,height,.21);
  wall.panel(trim,at(width/2+.33),height+.17,width+.59,.35,.26);
  if (fine) {
    for (const y of [.57,height*.5,height-.36]) wall.panel(trim,at(width/2+.03),y,width,.12,.13);
    wall.panel(trim,at(width-.15),.17,.095,height,.13);
  }
  return at;
}

export function matosinhos(g,{parts:[part]},{heightM},tier=0) {
  const fine = !tier && g.detail>0;
  nave(g,part,'white',16.32,tier,wall=>{
    const {edge,panel} = wall;
    if (edge.x < -30 && edge.w>6) {
      sash(wall,0,.25,2.52,4.24,tier,fine);
      crown(g,wall,0,4.86,3.8,1.25,fine);
      sash(wall,0,8.48,1.97,3.57,tier,fine);
      for (const sign of [-1,1]) panel('granite',sign*2.52,.23,.55,14.74,.22);
      // Ember r8: granite sills under both west lights and a
      // lintel over the upper light.
      panel('granite',0,-.02,3.1,.26,.26);
      panel('granite',0,8.22,2.5,.26,.26);
      if (tier<2) panel('granite',0,12.12,2.5,.24,.24);
      // Ember s0 r56: dressed door jambs and pilaster capitals on
      // the west front, with a dentil row under the eave band
      // (far tier keeps only the capitals).
      if (tier<2) for (const s of [-1,1]) panel('granite',s*1.48,.25,.3,4.24,.24);
      for (const s of [-1,1]) panel('granite',s*2.52,14.15,.95,.42,.26);
      if (!tier) for (const s of [-1,1]) panel('granite',s*2.52,.23,.75,.6,.25);
      if (tier<2) bays(edge.w-.88,tier?5:12,u=>panel('granite',u,15.62,.3,.3,.23));
      // Ember s0 r73: dressed granite keystone over the upper west
      // light and paired corbels carrying its sill (near tier only).
      if (!tier) {
        panel('granite',0,12.32,.62,.46,.25);
        for (const s of [-1,1]) panel('granite',s*.92,7.62,.46,.58,.24);
      }
      // Ember s2 r74: granite threshold block under the west door
      // and a projecting cornice ledge below the broken fronton
      // (near tier only).
      if (!tier) {
        panel('granite',0,-.31,3.3,.56,.26);
        panel('granite',0,15.9,edge.w-.88,.38,.25);
      }
      return true;
    }
    if (edge.x > -26.5 || edge.x < -27 || edge.w < 6) return false;
    const sign = edge.z<0 ? -1 : 1;
    const at = leaf(wall,sign,1.92,5.51,'granite',fine);
    panel('granite',at(2.07),6.02,4.06,.36,.25);
    for (const d of [4.57,5.81]) {
      panel('granite',at(d),.16,.52,14.97,.2);
      if (tier<2) for (const y of [.52,6.45,14.34]) panel('granite',at(d),y,.89,.51,.26);
    }
    sash(wall,at(1.82),8.24,2.34,4.45,tier,fine);
    crown(g,wall,at(1.82),13,3.31,1.02,fine);
    if (!tier) balcony(wall,at(1.91),8.14,3.37,fine);
    // Ember r8: granite sill under the leaf sash, lintel over it,
    // threshold at the leaf door and dentils under the door band.
    panel('granite',at(1.82),7.98,2.9,.26,.26);
    if (tier<2) panel('granite',at(1.82),12.72,2.9,.24,.24);
    panel('granite',at(.99),-.32,2.6,.3,.26);
    if (tier<2) bays(4.06,7,u=>panel('granite',at(.99)+u,5.68,.3,.3,.23));
    // Ember s0 r56: dressed jambs flanking each leaf door and
    // base blocks on the leaf pilasters.
    if (tier<2) {
      for (const s of [-1,1]) panel('granite',at(.99)+s*1.18,.16,.3,5.3,.24);
      for (const d of [4.57,5.81]) panel('granite',at(d),.18,.7,.5,.25);
    }
    // Ember s0 r73: dressed granite keystone in the leaf door head
    // (near tier only).
    if (!tier) panel('granite',at(.99),5.68,.58,.5,.27);
    return true;
  },edge=>edge.x < -26.5 && edge.x > -27 ? .018 : .44);
  // Ember r8: granite sills and lintels under the nave side
  // windows, with the far tier gaining the pilasters, plinth and
  // string course the nearer tiers already carry.
  for (const edge of facades(part)) {
    if (Math.abs(edge.dx)<.9 || edge.w<15) continue;
    const recess=edge.w-.88, count=Math.ceil(recess/6.4), pitch=recess/count;
    const box=(key,u,y,w,h,relief)=>
      edge.box(g,key,u,y,relief-.28-(relief+.012)/2,w,h,relief+.012);
    for (let i=0;i<count;i++) {
      const u=(i+.5)*pitch-recess/2, w=Math.min(1.7,pitch*.53);
      box('granite',u,9.86,w+.55,.26,.25);
      if (tier<2) box('granite',u,13.82,w+.55,.24,.24);
      if (tier===2) box('granite',u-pitch/2+.24,.38,.48,14.64,.18);
      // Ember s0 r56: dressed jambs flanking every nave side
      // window (nearer tiers), capital blocks on the bay pilasters
      // (near tier) and spaced lintels in the far tier.
      if (tier<2) for (const s of [-1,1]) box('granite',u+s*(w/2+.45),10.12,.18,3.45,.22);
      if (!tier) box('granite',u-pitch/2+.24,14.55,.72,.4,.24);
      if (tier===2 && i%2===0) box('granite',u,13.82,w+.55,.24,.24);
      // Ember s0 r73: granite bay pilasters with base blocks and a
      // dressed keystone over every side window (near tier), sparse
      // middle-tier pilasters and far-tier cornice blocks.
      if (!tier) {
        box('granite',u-pitch/2+.24,.5,.46,14.05,.2);
        box('granite',u-pitch/2+.24,.12,.76,.48,.24);
        box('granite',u,14.14,.56,.42,.25);
      }
      if (tier===1 && (i===0 || i===2)) box('granite',u-pitch/2+.24,.38,.48,14.64,.18);
      if (tier===2) box('granite',u,14.72,.34,.3,.22);
      // Ember s2 r74: granite apron panels under the side-window
      // sills (near tier only).
      if (!tier) box('granite',u,9.36,w+.2,.5,.24);
    }
    // Ember s2 r74: dressed granite string course at mid-height on
    // the long nave sides (near tier only).
    if (!tier) box('granite',0,5.34,recess,.24,.24);
    if (!tier) bays(recess,8,u=>box('granite',u,14.82,.3,.3,.23));
    if (tier===2) {
      box('granite',0,.08,recess,.5,.2);
      box('granite',0,15.13,recess,.4,.24);
    } else {
      bays(recess,Math.floor(recess/2.3),
        u=>box('granite',u,14.82,.3,.3,.23));
    }
  }
  hip(g,-7,0,37.93,20.36,16.32,3.64);
  hip(g,14.05,0,10.72,32.4,16.32,3.28);
  hip(g,25,-.6,10.43,10.44,16.32,2.72);
  for (const [x,z] of [[-26.86,-10.51],[-26.76,10.96]]) {
    bellStage(g,x,z,6.52,16.32,24.34,tier,false,'white');
    turned(g,'granite',x,24.34,z,[[0,3.22],[.42,3.22],[1.84,2.51],[2.65,1.04],[3.36,0]],tier?10:24);
    cross(g,'granite',x,heightM,z,1.52);
    for (const a of [-2.77,2.77]) for (const b of [-2.77,2.77]) finial(g,x+a,24.34,z+b,2.2,fine);
  }
  // The two halves of the broken fronton rise to a central cross.
  for (const sign of [-1,1]) {
    const z = -.54+sign*3.59;
    storey(g,block(-25.08,z,2.64,5.62),'white',16.32,17.42,()=>false);
    const profile = x=>[-2.81,2.81,2.81,-2.81].map((d,i)=>[x,i<2?17.42:i===2?17.76:20.02,z+sign*d]);
    const a=profile(-26.4), b=profile(-23.76);
    const [front,back]=sign>0?[a,b]:[b,a];
    quad(g,'granite',...front);
    quad(g,'granite',...back.slice().reverse());
    for (let i=0;i<4;i++) {
      const j=(i+1)%4;
      quad(g,'granite',front[j],front[i],back[i],back[j]);
    }
  }
  g.box('granite',-25,16.32,-.54,1.26,3.52,1.54);
  cross(g,'granite',-25,21.64,-.54,1.92);
}

export function miguel(g,{parts:[part]},{heightM},tier=0) {
  const fine = !tier && g.detail>0;
  // Retain the two short returns between the nave and the lower chancel.
  const r=part.rings[0];
  const body={rings:[r.slice(1,7)]}, choir={rings:[[r[0],r[1],r[6],r[7]]]};
  storey(g,choir,'granite',-.35,3.94,({edge,width,panel})=>{
    if (edge.dx>.9) return false;
    panel('dark',0,2.05,.26,1.12,.05);
    panel('granite',0,3.51,width,.22,.26);
    // Ember r9: granite plinth course and a sill under the slit.
    panel('granite',0,-.35,width,.5,.26);
    if (tier<2) bays(width,7,u=>panel('granite',u,3.27,.23,.24,.21));
    if (!tier) panel('granite',0,1.82,.62,.2,.24);
    return true;
  });
  storey(g,body,'granite',-.35,4.52,wall=>{
    const {edge,width,panel} = wall;
    if (width<2) return false;
    if (edge.z < -5) return false;
    if (edge.x>4 && width>11) {
      archedBay(g,wall,'granite','dark',1.72,.05,1.38,1.52,.69,steps(tier),.24);
      if (fine) panel('granite',1.72,.05,.077,1.55,.14);
      // Ember r9: granite sill under the east arch.
      if (tier<2) panel('granite',1.72,-.12,2.0,.24,.26);
      // Ember s0 r56: granite lintel over the east arch.
      panel('granite',1.72,2.2,2.2,.22,.24);
    }
    if (edge.z>10) {
      // Plain stone tympanum above the rectangular timber door.
      archedBay(g,wall,'granite','granite',0,.08,1.92,1.94,.96,steps(tier),.29);
      panel('dark',0,.08,1.68,1.94,.12);
      panel('granite',0,2.01,2.26,.19,.24);
      if (fine) for (const y of [.42,1.59]) panel('granite',0,y,1.55,.085,.17);
      panel('dark',0,3.53,.28,.59,.05);
      // Ember r9: portal threshold and pilasters, a sill under
      // the west slit light and a string course below the gable.
      if (tier<2) {
        panel('granite',0,-.32,2.7,.3,.27);
        for (const s of [-1,1]) panel('granite',s*1.35,.08,.3,1.95,.24);
        panel('granite',0,3.32,.66,.2,.24);
      }
      if (!tier) panel('granite',0,4.18,width,.2,.25);
      // Ember s0 r56: full-height granite corner strips on the
      // west front (nearer tiers), capital blocks on the portal
      // pilasters (near tier) and the portal threshold in the far
      // tier. The recorded ceilings leave room for only these
      // large panels, so each is sized to read at street distance.
      if (tier<2) for (const s of [-1,1])
        panel('granite',s*(width/2-.28),.08,.55,4.05,.24);
      if (!tier) for (const s of [-1,1]) panel('granite',s*1.35,1.85,.55,.3,.25);
      if (tier===2) panel('granite',0,-.32,2.7,.3,.27);
      // Ember s0 r56: granite centre post on the timber door
      // leaves (near tier).
      if (!tier) panel('granite',0,.08,.16,1.94,.2);
    } else {
      bays(width,width>11 ? 2 : 1,(u,pitch,i)=>{
        panel('dark',u,2.67,.24,.89,.054);
        // Ember s0 r56: granite centre mullion in the first side
        // slit light of each nave wall (near tier).
        if (!tier && i===0) panel('granite',u,2.67,.16,.89,.18);
        // Ember r9: granite lintel over each side slit light.
        if (tier<2) {
          panel('granite',u,2.49,.62,.18,.22);
          panel('granite',u,3.58,.62,.18,.22);
        }
      });
    }
    if (Math.abs(edge.dz)>.95) {
      panel('granite',0,4.05,width,.23,.27);
      if (tier<2) bays(width,Math.floor(width/(fine?.81:1.55)),u=>{
        panel('granite',u,3.71,.31,.34,.23);
        if (fine) panel('granite',u,3.56,.21,.15,.16);
      });
      // Ember r9: granite buttress strips on the nave sides.
      if (!tier) bays(width,Math.max(2,Math.floor(width/3.4)),
        u=>panel('granite',u,-.3,.42,4.0,.24));
    }
    // Ember r9: granite plinth course at the foot of the body walls.
    panel('granite',0,-.35,width,.5,.26);
    return true;
  });
  pitched(g,'tile','granite',0,4.52,2.66,9.06,16.22,heightM-4.52);
  pitched(g,'tile','granite',0,3.94,-8.63,7.06,6.24,1.51);
}

export function grilos(g,{parts:[part]},{heightM},tier=0) {
  const fine = !tier && g.detail>0;
  nave(g,part,'granite',19.66,tier,wall=>{
    const {edge,panel} = wall;
    if (edge.z<21 || edge.w<9) return false;
    const sign = edge.x<0 ? -1 : 1;
    const at = leaf(wall,sign,1.76,5.65,'lioz',fine);
    sash(wall,at(7.73),.25,2.44,4.35,tier,fine,'lioz');
    pediment(g,edge,at(7.73),4.8,3.6,1.24,'lioz',.025);
    for (const d of [2.77,3.49,9.68]) {
      const u=at(d), [x,z]=edge.at(u,-.24);
      panel('lioz',u,.16,.63,1.23,.25);
      turned(g,'lioz',x,1.32,z,[[0,.23],[.32,.23],[.43,.18],[6.02,.16],[6.43,.23]],steps(tier));
      panel('lioz',u,7.66,.61,.43,.27);
    }
    panel('lioz',0,8.04,wall.width,.69,.26);
    order(g,wall,at(6.11),9.16,6.82,8.43,2,tier);
    archedBay(g,wall,'lioz','dark',at(4.41),10.57,1.68,3.27,.85,steps(tier),.21);
    sash(wall,at(7.82),10.74,1.86,3.62,tier,fine,'lioz');
    panel('dark',at(.91),10.16,1.74,4.8,.05);
    panel('lioz',at(1.01),15.01,1.96,.28,.24);
    if (tier<2) crown(g,wall,at(1.23),15.67,2.28,1.24,fine);
    if (sign>0) pediment(g,edge,-edge.w/2,19.66,13.52,4.41,'granite');
    return true;
  },edge=>edge.z>21 && edge.w>9 ? .018 : .44);
  hip(g,-.1,2.47,20.58,35.86,19.66,4.11);
  hip(g,-1.7,-20.71,9.23,10.42,19.66,2.12);
  for (const x of [-9.9,9.79]) {
    bellStage(g,x,18.1,5.91,19.66,27.28,tier);
    turned(g,'granite',x,27.28,18.1,[[0,2.91],[.37,2.91],[1.18,1.57],[1.93,1.97],
      [2.61,1.61],[3.48,0]],tier?10:24);
    cross(g,'lioz',x,heightM,18.1,1.52);
  }
}

export function bonfim(g,{parts:[part]},{heightM},tier=0) {
  const fine = !tier && g.detail>0;
  nave(g,part,'white',16.26,tier,wall=>{
    const {edge,panel} = wall;
    if (edge.z<22) return false;
    const sign = edge.x<0 ? -1 : 1;
    const at = leaf(wall,sign,1.66,4.87,'granite',fine);
    const centre = sign<0 ? 8.52 : 11.6;
    for (const d of [2.67,4.74,centre-2.67,centre+2.67]) {
      panel('granite',at(d),.16,.52,14.87,.21);
      if (tier<2) for (const y of [.15,5.87,14.57]) panel('granite',at(d),y,.81,.39,.27);
    }
    panel('granite',0,6.45,wall.width,.44,.27);
    archedBay(g,wall,'granite','dark',at(centre),8.24,2.28,3.54,1.16,steps(tier),.23);
    sash(wall,at(centre),1.79,1.53,2.33,tier,fine);
    sash(wall,at(1.29),8.13,1.77,4.42,tier,fine);
    if (!tier) balcony(wall,at(1.48),8.13,2.49,fine);
    if (sign>0) pediment(g,edge,-edge.w/2+1.6,16.26,12.58,3.81,'granite');
    return true;
  },edge=>edge.z>22 ? .018 : .44);
  hip(g,.26,-.92,15.4,37.75,16.26,3.38);
  hip(g,-.69,-22.82,13.43,6.47,16.26,1.75);
  cross(g,'granite',-2.12,21.32,21.4,1.53);
  for (const x of [-12.24,7.88]) {
    bellStage(g,x,18.86,6.04,16.26,23.79,tier,false,'white');
    turned(g,'granite',x,23.79,18.86,[[0,2.94],[.43,2.94],[1.23,1.73],[1.82,1.8],
      [3.91,.37],[4.12,0]],8);
    cross(g,'granite',x,heightM,18.86,1.24);
    for (const a of [-2.57,2.57]) for (const b of [-2.57,2.57]) finial(g,x+a,23.79,18.86+b,1.78,fine);
  }
}

export function reitoria(g,{parts:[part]},{heightM},tier=0) {
  const fine = !tier && g.detail>0;
  storey(g,part,'granite',-.47,18.44,wall=>{
    const {edge,width,panel} = wall;
    const portico=edge.z>45;
    const outside=Math.abs(edge.x)>28 || Math.abs(edge.z)>40;
    if (width<1.9 || (!outside && tier===2)) return false;
    const frames = tier && !portico ? 2 : tier;
    const count = Math.max(1,Math.round(width/4.55));
    const pitch = width/count;
    const longFront = outside && width > 50 && !portico;
    bays(width,count,(u,bayPitch,i)=>{
      const w=Math.min(bayPitch*.54,1.76);
      if (portico) {
        archedBay(g,wall,'lioz','dark',u,.21,2.19,3.44,1.11,steps(tier),.16);
        order(g,wall,u,5.55,2.62,11.38,1,tier);
        if (!tier) balcony(wall,u,6.22,2.12,fine);
        // Ember r7: granite sill under each portico arch.
        if (tier < 2) panel('lioz', u, -.02, 2.85, .24, .27);
        // Ember s0 r73: dressed lioz keystones and impost blocks
        // framing each portico arch at the street approach.
        if (!tier) {
          panel('lioz', u, 4.72, .56, .5, .26);
          for (const s of [-1, 1]) panel('lioz', u + s * 1.35, 3.64, .44, .44, .25);
        }
      } else if (tier<2) sash(wall,u,1.23,w,2.79,frames,fine && outside,'lioz');
      sash(wall,u,6.44,w,3.81,frames,fine && outside,'lioz');
      sash(wall,u,12.49,w,2.81,frames,fine && outside,'lioz');
      // Ember r7: deep lintel course over the upper sash windows
      // of the outer fronts.
      if (!tier && !portico) panel('lioz', u, 15.32, w + .62, .22, .26);
      if (fine && edge.z>43) panel('lioz',u,10.64,w+.57,.26,.24);
      // Ember s1 r72: the long granite street elevations keep the
      // window-head and sill lines at middle and far distance and
      // carry small window hoods on the near tier.
      if (longFront) {
        if (!tier && i % 3 === 1) panel('lioz', u, 10.62, w + .62, .22, .24);
        if (tier === 2 && i % 3 === 1) {
          panel('lioz', u, 15.32, w + .62, .22, .26);
          panel('lioz', u, 6.27, w + .5, .2, .24);
        }
      }
    });
    // Ember s1 r72: a giant lioz pilaster order with capitals on the
    // long street walls (the 59 m and 84 m elevations). Spacing widens
    // at the middle and far tiers.
    if (longFront) {
      for (let i = 1; i < count; i++) {
        if (tier === 1 && i % 2 !== 0) continue;
        if (tier === 2 && (i % 3 !== 1)) continue;
        const pu = -width / 2 + i * pitch;
        if (!tier) {
          panel('lioz', pu, .35, .42, 14.6, .25);
          panel('lioz', pu, 14.95, .72, .34, .26);
        } else {
          panel('lioz', pu, .35, .48, 14.6, .24);
          panel('lioz', pu, 14.95, .78, .34, .26);
        }
      }
    }
    // Ember r7: plinth course at the foot of the walls, corner
    // quoins on the outer fronts and dentils under the eaves band.
    panel('lioz', 0, -.3, width, .5, .26);
    if (!tier && outside) for (const sign of [-1, 1]) panel('lioz', sign * (width / 2 - .26), .35, .52, 17.7, .24);
    if (!tier) bays(width, Math.max(3, Math.round(width / 1.7)), u => panel('lioz', u, 16.52, .3, .3, .23));
    else if (tier === 1 && outside) bays(width, Math.max(2, Math.round(width / 8)), u => panel('lioz', u, 16.52, .3, .3, .23));
    for (const y of [5.26,16.99]) panel('lioz',0,y,width,.44,.26);
    if (portico && edge.x>0 && edge.x<4) {
      pediment(g,edge,-edge.w/2,18.44,14.17,heightM-18.44,'lioz');
    }
    return true;
  },'tile');
  // Both courtyard polygons stay open, including the shallow returns.
  hip(g,.05,32.13,58.74,21.82,18.44,3.24);
  hip(g,0,-36.49,59.15,13.45,18.44,2.06);
  for (const x of [-23.82,23.82]) hip(g,x,-3.78,11.25,49.19,18.44,2.59);
  hip(g,0,3.65,35.88,11.03,18.44,2.47);
}

export function theatro(g,{parts:[part]},{heightM},tier=0) {
  const fine = !tier && g.detail>0;
  storey(g,part,'theatreRose',-.44,18.51,wall=>{
    const {edge,width,panel} = wall;
    if (width<2.71) return false;
    // Avenida da Liberdade follows the slanted negative-X run.
    if (edge.x < -25 && edge.w>30) {
      bays(21.3,5,u=>{
        archedBay(g,wall,'granite','dark',u,.18,2.91,3.43,1.44,steps(tier),.26);
        archedBay(g,wall,'granite','dark',u,6.64,2.49,3.24,1.24,steps(tier),.21);
        sash(wall,u,13.11,1.93,2.66,tier,fine);
        if (fine) for (const y of [.19,6.64]) panel('granite',u,y,.12,3.39,.16);
        // Ember r6: granite sill under each ground-floor arch.
        if (tier<2) panel('granite',u,-.08,3.3,.26,.27);
        // Ember s0 r53: granite sill under each first-floor arch,
        // a hood lintel over each ground arch and a deeper sill
        // ledge under each upper sash.
        if (tier<2) {
          panel('granite',u,6.41,3.05,.26,.26);
          panel('granite',u,4.62,3.35,.22,.24);
          panel('granite',u,12.86,2.6,.24,.26);
        }
        // Ember s0 r71: granite corbels carrying the long balcony
        // and capital blocks at the springing of the arch piers.
        panel('granite',u,5.92,.48,.24,.27);
      });
      for (const u of [-10.65,-6.39,-2.13,2.13,6.39,10.65])
        panel('granite',u,3.34,.52,.26,.27);
      if (tier<2) {
        // Ember r6: entrance threshold and poster cases on the piers
        // between the central and flanking ground-floor arches.
        panel('granite',0,-.38,3.6,.3,.27);
        for (const sign of [-1,1]) {
          const u=sign*2.13;
          panel('dark',u,1.0,.85,2.05,.2);
          panel('granite',u,3.05,1.0,.14,.26);
          panel('granite',u,.84,1.0,.16,.26);
        }
        // Ember s0 r53: granite centre post and transom on the
        // central entrance leaves.
        panel('granite',0,.18,.14,2.91,.2);
        panel('granite',0,2.9,2.7,.14,.2);
      }
      if (tier<2) balcony(wall,0,6.45,21.34,fine);
      for (const sign of [-1,1]) {
        for (const d of [10.81,14.98]) panel('granite',sign*d,.34,.64,16.79,.21);
        for (const y of [1.01,7.24,13.04]) sash(wall,sign*12.89,y,1.86,2.87,tier,fine);
      }
      pediment(g,edge,0,18.51,13.32,heightM-18.51,'granite');
      // Ember r6: dentil course under the pediment eave.
      if (tier<2) bays(21.3,tier?8:15,u=>panel('granite',u,17.78,.34,.3,.24));
      // Ember s0 r53: dentil course under the top band across
      // the whole Avenida front.
      if (tier<2) bays(21.3,tier?6:11,u=>panel('granite',u,16.92,.3,.3,.23));
    } else {
      bays(width,Math.ceil(width/5.38),(u,pitch,i)=>{
        const w=Math.min(pitch*.48,1.76);
        if (tier<2) sash(wall,u,1.39,w,2.83,tier,fine);
        sash(wall,u,7.43,w,3.41,tier,fine);
        sash(wall,u,13.43,w,2.58,tier,fine);
        // Ember r6: granite pilaster strip on each side bay division.
        if (tier<2) panel('granite',u-pitch/2+.25,1.05,.46,15.9,.22);
        // Ember s0 r53: deeper sill ledge under the ground sash
        // and a hood lintel over the top sash.
        if (tier<2) {
          panel('granite',u,1.14,w+.55,.24,.26);
          panel('granite',u,16.14,w+.5,.22,.24);
        }
        // Ember s0 r53: capital block on each pilaster strip
        // (near tier).
        if (!tier) panel('granite',u-pitch/2+.25,16.55,.66,.4,.26);
        // Ember s0 r71 (far tier): alternating granite sills keep
        // the side windows legible at distance.
        if (tier===2 && i%2===0) panel('granite',u,1.14,w+.55,.22,.24);
      });
      // Ember s0 r53: granite plinth course at the foot of the
      // side walls, and a near-tier dentil row under the top band.
      panel('granite',0,-.3,width,.5,.26);
      if (!tier) bays(width,Math.max(3,Math.round(width/4)),u=>panel('granite',u,16.92,.3,.3,.23));
    }
    for (const y of [5.53,11.91,17.26]) panel('granite',0,y,width,.44,.27);
    return true;
  },'tile');
  hip(g,.85,-.48,45.21,34.49,18.51,4.19);
  // Ember r6: granite roof vent stacks with stone caps on the ridge.
  for (const x of [-10,12]) {
    g.box('granite',x,21.85,-.48,1.1,.87,1.1);
    g.box('granite',x,22.72,-.48,1.45,.2,1.45);
  }
  // Ember s0 r53: a third ridge vent stack between them.
  g.box('granite',1,21.85,-.48,1.1,.87,1.1);
  g.box('granite',1,22.72,-.48,1.45,.2,1.45);
}
