import { cross, quad, triangle } from './geometry.js';
import { archedBay, bays, block, storey } from './w343-recesses.js';
import { balcony, crown, finial, hip, sash, turned } from './w343-orders.js';
import { pediment } from './w343-sanctuaries.js';
import { bellStage, nave, order } from './w343-fronts.js';
import { facades } from './wave4-architecture.js';

const segments = tier => [12, 7, 4][tier];

// Clock dials and rose windows share the concentric stone reveal.
// The drum returns to the recess plane. Each radial meets its face.
export function roundel(g, wall, u, y, radius, tier, clock = false, tracery = false) {
  const count = [48, 24, 12][tier];
  const field = clock ? 'lioz' : 'dark', bars = clock ? 'dark' : 'lioz';
  function at(i,r,d) {
    const a = i * Math.PI*2/count;
    return wall.at(u+Math.cos(a)*radius*r,y+Math.sin(a)*radius*r,d);
  }
  for (let i=0;i<count;i++) {
    triangle(g,field,wall.at(u,y,.21),at(i,.84,.21),at(i+1,.84,.21));
    quad(g,'lioz',at(i,.84,.21),at(i,.94,.06),at(i+1,.94,.06),at(i+1,.84,.21));
    quad(g,'granite',at(i,.94,.06),at(i,1,.06),at(i+1,1,.06),at(i+1,.94,.06));
    quad(g,'granite',at(i,1,.06),at(i,1,.29),at(i+1,1,.29),at(i+1,1,.06));
  }
  const spoke = (i,start,end,half) => {
    const angle = 2*Math.PI*i/12;
    const c = Math.cos(angle), s = Math.sin(angle);
    const point = (r,w,d) => wall.at(u+radius*(r*c-w*s),y+radius*(r*s+w*c),d);
    const corners = [[start,-half],[end,-half],[end,half],[start,half]];
    const face = corners.map(([r,w])=>point(r,w,.13));
    quad(g,bars,...face);
    for (let j=0;j<4;j++) {
      const k=(j+1)%4;
      quad(g,bars,face[k],face[j],point(...corners[j],.22),point(...corners[k],.22));
    }
  };
  if (tier < 2) for (let i=0;i<12;i++) spoke(i,clock ? .68 : .1,.825,.026);
  if (tracery && tier<2) {
    // Cusps between the radial bars and a carved central ring.
    for (let i=0;i<count;i++) {
      const cusp = k=>.62+.16*Math.abs(Math.sin(k*12*Math.PI/count));
      for (const [a,b] of [[.28,.28],[cusp(i),cusp(i+1)]]) {
        quad(g,'lioz',at(i,a,.1),at(i,a+.052,.1),at(i+1,b+.052,.1),at(i+1,b,.1));
        quad(g,'lioz',at(i,a,.1),at(i+1,b,.1),at(i+1,b,.22),at(i,a,.22));
        quad(g,'lioz',at(i+1,b+.052,.1),at(i,a+.052,.1),at(i,a+.052,.22),at(i+1,b+.052,.22));
      }
    }
  }
  if (clock) {
    spoke(1,0,.59,.049);
    spoke(5,0,.44,.056);
  } else if (tier < 2) {
    for (let i=0;i<count;i++) {
      triangle(g,'lioz',wall.at(u,y,.11),at(i,.14,.11),at(i+1,.14,.11));
      quad(g,'lioz',at(i,.14,.11),at(i,.14,.22),at(i+1,.14,.22),at(i+1,.14,.11));
    }
  }
}

// Concentric pointed archivolts with alternating bevels above the jambs.
function gate(g, wall, u, width, spring, tier, shafts = false) {
  const n = [16,8,4][tier], rise = width*.84;
  archedBay(g,wall,'lioz','dark',u,.16,width,spring-.16,rise,n,.18,true);
  const point = (i,r,d) => {
    const cos = Math.cos(Math.PI*i/n);
    return wall.at(u+(width/2+r)*cos,spring+(rise+r)*Math.sqrt(1-Math.abs(cos)),d);
  };
  const bands = tier===2 ? 1 : 3;
  for (let j=0;j<bands;j++) {
    const r = .18+j*.21;
    const key = j%2 ? 'lioz' : 'granite';
    for (const sign of [-1,1]) {
      wall.panel(key,u+sign*(width/2+r+.105),.16,.21,spring-.16,shafts ? .07 : .24);
      if (!tier) wall.panel('lioz',u+sign*(width/2+r+.105),spring-.24,.21,.24,.271);
    }
    for (let i=0;i<n;i++) {
      for (const [a,b,da,db] of [[r,r+.105,.29,.04],[r+.105,r+.21,.04,.29]]) {
        quad(g,key,point(i,a,da),point(i,b,db),point(i+1,b,db),point(i+1,a,da));
      }
    }
  }
  if (!tier) {
    wall.panel('granite',u,.16,.09,spring-.16,.12);
    for (const y of [1.01,spring-.63]) wall.panel('granite',u,y,width,.11,.13);
  }
}

function gable(g, edge, u, width, base, rise) {
  pediment(g,edge,u,base,width,rise,'granite');
  const [x,z] = edge.at(u,-.76);
  cross(g,'lioz',x,base+rise+1.23,z,1.42);
}

// Three lobes over a single timber opening, with a deeper centre lobe.
function castilho(g,wall,tier) {
  wall.panel('dark',0,.22,4.14,3.54,.04);
  const n = [12,8,4][tier]; // Sample the lobe apex in every tier.
  for (const [u,w,rise] of [[-1.5,1.14,.91],[0,1.86,1.82],[1.5,1.14,.91]]) {
    const arc = (i,h,d) => wall.at(u+w/2*Math.cos(i*Math.PI/n),3.76+h+rise*Math.sin(i*Math.PI/n),d);
    for (let i=0;i<n;i++) {
      triangle(g,'dark',wall.at(u,3.76,.24),arc(i,0,.24),arc(i+1,0,.24));
      for (const [a,b,d] of [[0,.23,.05],[.23,.42,.13]]) {
        quad(g,'lioz',arc(i,a,d),arc(i,b,d),arc(i+1,b,d),arc(i+1,a,d));
        for (const h of [a,b]) quad(g,'lioz',arc(i,h,d),arc(i+1,h,d),arc(i+1,h,.29),arc(i,h,.29));
      }
    }
  }
  for (const sign of [-1,1]) {
    wall.panel('lioz',sign*2.28,.22,.42,4,.23);
    if (!tier) for (const y of [.91,2.77]) wall.panel('granite',sign*1.59,y,.91,.12,.17);
  }
  wall.panel('granite',0,.22,.11,3.54,.14);
}

export function vila(g,{parts:[part]},{heightM},tier=0) {
  const fine = !tier && g.detail>0;
  storey(g,part,'granite',-.55,17.2,wall=>{
    const {edge,panel} = wall;
    if (edge.z > 30) {
      // The projecting shaft has narrow lights and a barred landing.
      for (const y of [2.4,7.3,13.4]) {
        panel('dark',0,y,y===7.3?1.18:.45,1.87,.045);
        panel('granite',0,y-.22,1.57,.22,.21);
      }
      if (tier<2) balcony(wall,0,7.34,1.86,fine);
      for (const y of [.35,10.48,16.53]) panel('granite',0,y,wall.width,.35,.27);
      // Ember r7: lintels over the tower lights and corner strips
      // on the projecting shaft.
      if (!tier) {
        for (const y of [2.4,7.3,13.4]) panel('granite', 0, y + 1.87, 1.57, .2, .23);
        for (const sign of [-1, 1]) panel('granite', sign * (wall.width / 2 - .26), .3, .52, 16.1, .23);
      }
      // Ember s0 r71: dressed cornice blocks under the upper lights
      // and a hood over the west window (near tier).
      if (!tier) for (const y of [2.4,7.3,13.4]) panel('granite', 0, y - .22, 1.8, .16, .2);
      return true;
    }
    if (edge.z < 24.79 || edge.w < 9) {
      if (wall.width < 3) return false;
      bays(wall.width,Math.ceil(wall.width/7.2),(u,pitch)=>{
        panel('dark',u,11.38,.73,3.04,.04);
        if (tier<2) panel('granite',u-pitch/2+.39,.17,.76,15.92,.25);
        // Ember r7: sills and lintels for the nave lights and
        // capitals on the pilaster strips.
        if (tier < 2) {
          panel('granite', u, 11.14, 1.35, .24, .26);
          panel('granite', u, 14.42, 1.35, .22, .24);
        }
        if (!tier) panel('granite', u - pitch / 2 + .39, 6.24, 1.06, .3, .26);
        // Ember s0 r71 (far tier): a granite sill keeps the tall
        // nave lights framed at distance.
        if (tier === 2) panel('granite', u, 11.14, 1.35, .24, .24);
      });
      // Ember r7: granite plinth course along the nave walls.
      panel('granite', 0, -.32, wall.width, .52, .26);
      panel('granite',0,16.17,wall.width,.48,.26);
      return true;
    }
    castilho(g,wall,tier);
    // Ember r7: granite threshold at the west door, capitals on
    // the front pilasters and dentils under the gable eave.
    if (tier < 2) panel('granite', 0, -.28, 4.9, .34, .27);
    for (const sign of [-1,1]) if (tier < 2) panel('granite', sign * 3.86, 6.36, 1.12, .3, .26);
    if (!tier) bays(9.78, 9, u => panel('granite', u, 16.62, .3, .3, .23));
    for (const sign of [-1,1]) {
      panel('granite',sign*3.86,.19,.92,15.6,.25);
      panel('granite',sign*2.99,.19,.67,7.29,.21);
      const [x,z]=edge.at(sign*2.99,-.42);
      finial(g,x,7.48,z,2.38,fine);
      if (fine) for (let i=0;i<6;i++) panel('lioz',sign*2.99,1.16+i*1.14,.75,.18,.26);
      if (tier<2) for (const d of [2.49,2.77]) {
        const [a,b]=edge.at(sign*d,-.16);
        turned(g,'granite',a,.25,b,[[0,.15],[.39,.15],[.46,.126],[4.32,.126],[4.5,.15]],10);
      }
    }
    crown(g,wall,0,7.36,6.41,1.49,fine);
    for (const y of [6.36,6.91]) panel('granite',0,y,5.45,.31,.23);
    if (fine) bays(4.84,9,u=>panel('lioz',u,6.32,.24,.93,.265));
    sash(wall,0,10.36,2.4,4.48,tier,false,'granite');
    panel('granite',0,10.31,.15,4.62,.16);
    panel('granite',0,10,3.26,.34,.25);
    gable(g,edge,0,9.78,17.2,3.6);
    return true;
  },'tile');
  hip(g,0,1.59,21.36,39.46,17.2,3.65);
  hip(g,10.64,-12.78,11.86,16.75,17.2,2.47);
  storey(g,block(-8.13,27.23,5.91,5.91),'granite',17.2,30.42,wall=>{
    bays(wall.width,2,u=>{
      archedBay(g,wall,'granite','dark',u,24.27,1.78,2.64,.89,segments(tier),.21);
      // Ember r7: sill under each belfry arch.
      if (tier < 2) wall.panel('granite', u, 24.0, 2.35, .27, .26);
      // Bell profiles hang from their yokes inside the paired reveals.
      wall.panel('granite',u,26.49,1.78,.23,.22);
      const [x,z]=wall.edge.at(u,-.19);
      turned(g,'granite',x,25.09,z,[[0,.18],[.19,.18],[.34,.14],[1.27,.1],[1.46,.14]],segments(tier));
      for (const [dy,w] of [[0,1.13],[.23,.91],[.53,.71],[.88,.59]])
        wall.panel('granite',u,25.24+dy,w,.37,.17);
    });
    for (const y of [23.48,28.16,29.52]) wall.panel('granite',0,y,wall.width,.46,.27);
    // Ember r7: corner quoins on the tower shaft and a sill under
    // the clock dial.
    if (tier < 2) for (const sign of [-1, 1]) wall.panel('granite', sign * (wall.width / 2 - .26), 17.45, .52, 12.7, .24);
    if (wall.edge.z > 30 && tier < 2) wall.panel('granite', 0, 20.14, 2.3, .26, .26);
    if (wall.edge.z>30) roundel(g,wall,0,21.32,.88,tier,true);
    // Ember s0 r71: granite belt courses around the campanile below
    // the belfry stage, with a simplified far-tier course.
    if (tier < 2) for (const y of [20.62, 22.05]) wall.panel('granite', 0, y, wall.width, .32, .25);
    if (tier === 2) wall.panel('granite', 0, 20.62, wall.width, .3, .23);
    return true;
  });
  cross(g,'lioz',-8.13,heightM,27.23,1.61);
  for (const x of [-10.54,-5.72]) for (const z of [24.82,29.64]) finial(g,x,30.42,z,1.23,fine);
}

export function viana(g,{parts:[part]},{heightM},tier=0) {
  nave(g,part,'granite',13,tier,wall=>{
    const {edge,panel} = wall;
    if (edge.z < 24 || edge.w < 7) return false;
    gate(g,wall,0,2.83,3.03,tier);
    roundel(g,wall,0,9.22,2.16,tier);
    panel('lioz',0,6.52,5.78,.23,.22);
    gable(g,edge,0,7.07,13,3.33);
    return true;
  });
  hip(g,-1.34,2.56,14.18,38.93,13,3.51);
  hip(g,16,-2.16,17.31,9.12,13,2.25);
  hip(g,-16.32,-5.37,18.47,7.55,13,2.16);
  // Broad square shoulders, shallow paired openings and a continuous
  // parapet. The inner shoulders step back behind the central gable.
  for (const [x,z] of [[-7.77,21.69],[4.11,21.87]]) {
    storey(g,block(x,z,5.45,5.45),'granite',13,20.39,wall=>{
      bays(wall.width,2,u=>archedBay(g,wall,'granite','dark',u,16.56,1.41,1.43,.71,segments(tier),.18));
      wall.panel('granite',0,19.05,wall.width,.52,.27);
      if (tier<2) wall.panel('dark',0,13.83,.23,1.17,.06);
      return true;
    });
    for (const sign of [-1,1]) for (let i=-2;i<=2;i++) {
      const h = Math.abs(i)===2 ? heightM-20.39 : 1.32;
      g.box('granite',x+i*1.14,20.39,z+sign*2.28,.89,h,.89);
      if (Math.abs(i)<2) g.box('granite',x+sign*2.28,20.39,z+i*1.14,.89,h,.89);
    }
  }
}

export function barcelos(g,{parts:[part]},{heightM},tier=0) {
  nave(g,part,'granite',13.37,tier,wall=>{
    const {edge,panel} = wall;
    if (edge.z < 20) return false;
    const u = -2.91;
    gate(g,wall,u,3.16,3.27,tier,true);
    roundel(g,wall,u,9.53,2.37,tier,false,true);
    if (tier<2) for (const sign of [-1,1]) for (let i=0;i<4;i++) {
      const a = u+sign*(1.71+i*.21), [x,z] = edge.at(a,-.195);
      turned(g,'granite',x,.18,z,[[0,.106],[.28,.106],[.33,.092],[2.78,.092],[2.88,.11]],tier?6:10);
      panel('lioz',a,2.99,.21,.29,.26);
    }
    gable(g,edge,u,11.4,13.37,3.85);
    for (const side of [-1,1]) {
      panel('lioz',u+side*5.31,.12,.75,12.02,.23);
      panel('dark',u+side*3.98,7.32,.37,2.36,.06);
    }
    sash(wall,7.92,4.77,1.36,2.81,tier,!tier && g.detail,'lioz');
    return true;
  });
  hip(g,-4.88,.75,16.31,31.89,13.37,4.08);
  hip(g,10.93,-7.91,14.35,14.84,13.37,2.19);
  storey(g,block(6.07,18,4.69,4.69),'granite',13.37,20.02,wall=>{
    archedBay(g,wall,'granite','dark',0,15.11,2.05,2.48,1.03,segments(tier),.26);
    for (const y of [14.43,19.2]) wall.panel('lioz',0,y,wall.width,.39,.25);
    return true;
  });
  turned(g,'granite',6.07,20.02,18,[[0,2.32],[.36,2.32],[1.15,1.39],[heightM-20.02,0]],tier ? 8 : 16);
}

export function lamego(g,{parts:[part]},{heightM},tier=0) {
  const fine = !tier && g.detail>0;
  // The cathedral faces west, along local +X. The long southern edge
  // belongs to the cloister wing. Keep the two front survey runs intact.
  nave(g,part,'granite',15.1,tier,wall=>{
    const {edge,width,panel} = wall;
    const court = edge.x>11 && edge.x<28 && edge.z>12 && edge.z<27;
    if (court) {
      bays(width,4,(u,pitch)=>{
        archedBay(g,wall,'lioz','dark',u,.42,pitch*.78,3.8,1.34,segments(tier),.16);
        sash(wall,u,8.43,1.27,2.52,tier,fine,'lioz');
      });
      return true;
    }
    if (edge.x<39 || edge.w<16) return false;
    const south = edge.z>0;
    for (const z of south ? [3.65] : [-4.56,-12.77]) {
      const centre = z===-4.56, u=(z-edge.z)/edge.dz;
      gate(g,wall,u,centre ? 3.98 : 3.28,centre ? 3.79 : 3.22,tier);
      if (centre) {
        roundel(g,wall,u,10.94,2.03,tier);
        gable(g,edge,u,23.98,15.1,3.98);
      } else {
        for (const sign of [-1,1]) {
          panel('lioz',u+sign*3.04,.22,.52,12.99,.23);
          if (fine) panel('lioz',u+sign*3.04,7.63,.8,.44,.27);
        }
        archedBay(g,wall,'lioz','dark',u,9,1.92,2.37,1.36,segments(tier),.23,true);
      }
    }
    if (south) bays(22,5,a=>{
      const u = a-5.22;
      sash(wall,u,2.17,1.66,3.02,tier,fine,'lioz');
      sash(wall,u,8.39,1.59,2.63,tier,fine,'lioz');
    });
    return true;
  });
  hip(g,11.38,-4.76,53.42,21.24,15.1,4.52);
  hip(g,33.48,20.07,12.41,26,15.1,2.68);
  hip(g,14.74,30.05,24.53,6.12,15.1,1.84);
  hip(g,5.25,18.91,12.81,23.68,15.1,2.62);
  bellStage(g,35.04,-22.49,9.21,15.1,26.88,tier,true);
  for (const sign of [-1,1]) for (let i=-3;i<=3;i++) {
    g.box('granite',35.04+i*1.36,26.88,-22.49+sign*4.08,.82,heightM-26.88,.82);
    if (Math.abs(i)<3) g.box('granite',35.04+sign*4.08,26.88,-22.49+i*1.36,.82,1.12,.82);
  }
}

export function passos(g,{parts:[part]},{heightM},tier=0) {
  const fine = !tier && g.detail>0;
  // Centreline lies at a survey vertex. Both door leaves, central
  // balcony and crest meet there, with separate returns on either side.
  nave(g,part,'lioz',16.65,tier,wall=>{
    const {edge,width,panel} = wall;
    if (edge.z<32) return false;
    const sign = edge.x < -3.82 ? -1 : 1;
    const at = distance=>sign*(distance-edge.w/2);
    panel('dark',at(.88),.17,1.71,4.99,.05);
    panel('granite',at(1.93),.17,.39,5.4,.22);
    panel('granite',at(1.18),5.16,2.32,.42,.26);
    // Ember r9: granite plinth course and door threshold step.
    panel('granite',0,-.3,width,.5,.24);
    if (tier<2) panel('granite',at(.88),-.08,2.3,.3,.26);
    for (const d of [2.83,4.22,8.95]) {
      panel('granite',at(d),.32,.46,15.02,.18);
      if (tier<2) for (const y of [.68,6.01,14.62]) panel('granite',at(d),y,.72,.47,.23);
    }
    archedBay(g,wall,'granite','dark',at(1.27),7.51,1.77,3.88,.86,segments(tier),.22);
    archedBay(g,wall,'granite','dark',at(6.6),.21,1.96,3.13,.97,segments(tier),.23);
    roundel(g,wall,at(6.6),10.18,1.33,tier);
    if (tier<2) {
      crown(g,wall,at(1.27),12.69,2.38,1.05,fine);
      balcony(wall,at(1.42),7.41,2.54,fine);
      panel('granite',at(6.6),6.13,3.93,.36,.25);
      // Ember r9: sill under the ground arch, sill under the
      // rose, lintel over the upper arch and a string course
      // below the pilaster capitals.
      panel('granite',at(6.6),-.08,2.5,.26,.26);
      panel('granite',at(6.6),8.55,3.3,.22,.25);
      panel('granite',at(1.27),12.32,2.4,.22,.24);
      panel('granite',0,13.85,width,.3,.25);
      // Ember r9: slit lancets with granite frames in the two
      // plain bays flanking the ground arch.
      for (const d of [5.0,8.26]) {
        panel('dark',at(d),.55,.7,5.35,.05);
        for (const s of [-1,1]) panel('granite',at(d)+s*.42,.55,.16,5.35,.22);
        panel('granite',at(d),.3,1.3,.2,.25);
        panel('granite',at(d),5.95,1.3,.2,.24);
      }
      // Ember s0 r56: granite jambs flanking the rose and the
      // upper arch, a corbel strip under the balcony and a
      // dentil row under the front string course.
      for (const s of [-1,1]) {
        panel('granite',at(6.6)+s*1.55,8.85,.3,2.66,.24);
        panel('granite',at(1.27)+s*1.1,7.51,.24,3.88,.22);
      }
      panel('granite',at(1.42),7.15,3.0,.22,.25);
      bays(width,tier?6:11,u=>panel('granite',u,13.45,.3,.3,.23));
    }
    // Ember s0 r73: dressed granite keystone over the ground arch
    // on the two curved front bays (near and far tiers).
    if (!tier || tier===2) panel('granite',at(6.6),4.22,.62,.44,.26);
    return true;
  },edge=>edge.z>32 ? .018 : .44);
  // Ember s0 r56: granite sills and lintels framing the nave
  // side sashes (nearer tiers, spaced in the far tier), near-tier
  // jambs on those sashes and a dentil row under the side eave
  // band (sparser in the middle tier).
  for (const edge of facades(part)) {
    if (Math.abs(edge.dz)<.9 || edge.w<15) continue;
    const recess=edge.w-.88, count=Math.ceil(recess/6.4), pitch=recess/count;
    const box=(key,u,y,w,h,relief)=>
      edge.box(g,key,u,y,relief-.28-(relief+.012)/2,w,h,relief+.012);
    for (let i=0;i<count;i++) {
      const u=(i+.5)*pitch-recess/2, w=Math.min(1.7,pitch*.53);
      if (tier<2) {
        box('granite',u,10.12,w+.55,.26,.25);
        box('granite',u,14.32,w+.55,.24,.24);
      }
      if (!tier) for (const s of [-1,1]) box('granite',u+s*(w/2+.45),10.45,.18,3.64,.22);
      if (tier===2 && i%2===0) {
        box('granite',u,10.12,w+.55,.26,.25);
        box('granite',u,14.32,w+.55,.24,.24);
      }
      // Ember s0 r73: dressed granite bay pilasters, capitals and
      // window keystones across the nave side walls.
      if (!tier) box('granite',u-pitch/2+.24,.35,.44,14.4,.2);
      if (!tier && i%2===0) box('granite',u-pitch/2+.24,13.9,.68,.42,.24);
      if (tier===1 && i%2===0) box('granite',u-pitch/2+.24,.4,.48,14.5,.2);
      if (tier===2 && i%2===0) {
        box('granite',u-pitch/2+.24,.35,.44,14.4,.2);
        box('granite',u-pitch/2+.24,13.9,.68,.42,.24);
      }
      if ((!tier || tier===2) && i%2===0) box('granite',u,14.18,.56,.44,.25);
    }
    if (tier<2) bays(recess,tier?Math.floor(recess/4.8):Math.floor(recess/1.6),
      u=>box('granite',u,15.0,.3,.3,.21));
  }
  hip(g,-2.14,6.85,14.65,35.92,16.65,4.33);
  storey(g,block(-3.82,30.73,8.75,3.14),'lioz',16.65,20.54,wall=>{
    if (wall.edge.z<32) return false;
    crown(g,wall,0,16.96,7.76,2.95,fine);
    roundel(g,wall,0,18.27,.83,tier);
    // Ember r9: granite sill course under the pediment crown,
    // with dentils below it and slit lancets in the free corners.
    if (tier<2) {
      wall.panel('granite',0,16.72,wall.width,.24,.26);
      bays(wall.width,Math.floor(wall.width/1.05),
        u=>wall.panel('granite',u,16.32,.28,.3,.23));
      for (const s of [-1,1]) {
        wall.panel('dark',s*3.95,17.6,.6,1.8,.05);
        wall.panel('granite',s*3.95,17.35,1.0,.2,.25);
        wall.panel('granite',s*3.95,19.45,1.0,.2,.24);
      }
      // Ember s0 r56: granite pilaster strips flanking the
      // pediment roundel.
      for (const s of [-1,1]) wall.panel('granite',s*1.6,17.2,.35,2.6,.23);
    }
    return true;
  });
  cross(g,'granite',-3.82,22.17,31.43,1.81);
  for (const x of [-10.48,2.84]) {
    bellStage(g,x,29.52,5.52,16.65,26.31,tier);
    turned(g,'granite',x,26.31,29.52,[[0,2.74],[.43,2.74],[1.75,1.67],[2.43,1.81],
      [3.52,1.13],[6.79,.31],[7.28,0]],tier?8:16);
    for (const a of [-2.26,2.26]) for (const b of [-2.26,2.26]) finial(g,x+a,26.31,29.52+b,2.82,fine);
    cross(g,'lioz',x,heightM,29.52,1.64);
  }
}

export function cityHall(g,{parts:[part]},{heightM},tier=0) {
  const fine = !tier && g.detail>0;
  storey(g,part,'granite',-.9,26.8,wall=>{
    const {edge,width,panel} = wall;
    if (width<1.6) return false;
    const front = edge.z>22;
    const court = Math.abs(edge.x)<17 && edge.z>=-11.1 && edge.z<3;
    if (tier===2 && court) return false;
    const windowTier = !front && tier ? 2 : tier;
    const centre = front && edge.w<4;
    const n = centre ? 1 : Math.max(1,Math.round(width/(front?4.1:4.83)));
    bays(width,n,(u,pitch)=>{
      const w = Math.min(2.18,pitch*.6);
      if (front) {
        archedBay(g,wall,'lioz','dark',u,.23,Math.min(pitch-.54,3.34),5.48,1.59,segments(tier),.21);
        // Ember s2 r74: dressed lioz keystone over every front arch.
        panel('lioz',u,7.06,.54,.56,.26);
        if (!centre) order(g,wall,u,.23,pitch-.59,8.42,1,tier);
        // Ember r9: lioz threshold step under each front arch.
        if (tier<2) panel('lioz',u,-.05,Math.min(pitch-.54,3.34)+.5,.26,.26);
        // Ember s0 r60: lioz impost blocks at the front arch
        // springs and capital blocks on the front pilasters,
        // under the belt band (near tier).
        if (!tier) {
          for (const s of [-1,1]) panel('lioz',u+s*(Math.min(pitch-.54,3.34)/2+.25),3.85,.4,.45,.24);
          if (!centre) panel('lioz',u-pitch/2+.24,8.35,.5,.55,.24);
        }
      } else if (tier<2) {
        sash(wall,u,2.44,w,3.82,windowTier,fine,'lioz');
        // Ember r9: lioz sill ledge under and lintel over the
        // ground sashes, with pilasters on the bay divisions.
        panel('lioz',u,2.08,w+.65,.2,.26);
        panel('lioz',u,6.3,w+.6,.2,.24);
        if (!tier) panel('lioz',u-pitch/2+.24,.6,.42,24.6,.2);
      } else {
        // Ember s2 r74: far-tier ground-floor openings with lioz
        // sills on the non-front walls.
        panel('dark',u,2.44,w,3.82,.055);
        panel('lioz',u,2.08,w+.65,.2,.26);
      }
      sash(wall,u,10.45,w,5.24,windowTier,fine,'lioz');
      sash(wall,u,19.34,w,3.86,windowTier,fine,'lioz');
      // Ember r9: lioz lintel course over the top sashes.
      if (tier<2) panel('lioz',u,23.24,w+.6,.22,.24);
      // Ember s0 r60: lioz sill ledges under the two upper sash
      // rows and a lintel over the middle row, on every wall
      // (near tier; the middle tier keeps its Round 9 budget).
      if (!tier) {
        panel('lioz',u,10.09,w+.65,.2,.26);
        panel('lioz',u,15.73,w+.6,.2,.24);
        panel('lioz',u,18.98,w+.65,.2,.26);
      }
      if (front && tier<2) {
        if (pitch>3.1) {
          balcony(wall,u,10.34,w+.48,fine);
          // Ember s2 r74: lioz corbel under each front balcony.
          panel('lioz',u,9.76,.56,.3,.27);
        }
        if (fine) crown(g,wall,u,16,w+.37,.84,true);
      }
    });
    // Ember r9: lioz plinth course at the foot of the walls, and
    // dentils under the top band on the non-front walls.
    panel('lioz',0,-.9,width,.6,.25);
    for (const y of [8.91,17.4,25.39]) panel('lioz',0,y,width,.58,.26);
    if (fine && front) bays(width,n*4,u=>panel('lioz',u,24.86,.28,.53,.2));
    if (!front && !tier) bays(width,Math.max(3,Math.floor(width/2.0)),
      u=>panel('lioz',u,24.86,.28,.53,.2));
    return true;
  },'tile');
  // Rear range spans the ends of the two light wells. The central
  // shaft bears on the uninterrupted strip behind the main entrance.
  hip(g,0,-18.54,31.72,14.7,26.8,3.42);
  for (const sign of [-1,1]) hip(g,sign*15.65,12.69,18.37,18.83,26.8,3.74);
  storey(g,block(0,14.84,12.36,12.36),'granite',26.8,51.72,wall=>{
    const {panel,width} = wall;
    for (const sign of [-1,1]) {
      panel('lioz',sign*5.15,27.28,.94,23.06,.22);
      if (tier<2) panel('lioz',sign*4.48,27.28,.33,23.06,.18);
      // Ember s2 r74: dressed bases at the foot of the tower pilasters.
      panel('lioz',sign*5.15,26.95,.72,.5,.26);
    }
    bays(7.43,3,u=>{
      archedBay(g,wall,'lioz','dark',u,31.47,1.51,8.16,.83,segments(tier),.19);
      // Ember r9: lioz lintels over the belfry arches.
      if (tier<2) panel('lioz',u,40.5,2.0,.25,.24);
      // Ember s0 r60: lioz sill ledge under each belfry arch.
      if (tier<2) panel('lioz',u,31.11,2.0,.2,.24);
    });
    roundel(g,wall,0,46.21,3.62,tier,true);
    // Ember r9: lioz sill course under the clock dial.
    if (tier<2) panel('lioz',0,42.3,8.2,.3,.26);
    for (const y of [30.61,41.28,50.51]) panel('lioz',0,y,width,.64,.27);
    return true;
  });
  bellStage(g,0,14.84,9.55,51.72,59.15,tier,true);
  for (const x of [-5.47,5.47]) for (const z of [9.37,20.31]) finial(g,x,51.72,z,3.4,fine);
  turned(g,'granite',0,59.15,14.84,[[0,4.72],[.53,4.72],[1.81,3.61],[4.54,2.52],
    [5.66,1.23],[6.14,1.49],[7.3,.75],[7.3,0]],tier?12:24);
  finial(g,0,66.45,14.84,heightM-66.45,fine);
}
