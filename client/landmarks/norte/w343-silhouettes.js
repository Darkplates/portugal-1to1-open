import { cross, quad, triangle } from './geometry.js';
import { facades } from './wave4-architecture.js';
import { archedBay, bays, block, storey } from './w343-recesses.js';
import { balcony, crown, finial, hip, sash, turned } from './w343-orders.js';
import { bellStage, nave, order } from './w343-fronts.js';
import { pediment } from './w343-sanctuaries.js';

const steps = tier => [12,8,4][tier];

// The porch and its stair are a separate survey ring. Its uprights
// run from the apron into the tile slab, clear of the main door.
export function pedra(g,{parts:[chapel,porch]},{heightM},tier=0) {
  const fine = !tier && g.detail>0;
  storey(g,chapel,'granite',-.62,.76,()=>false);
  storey(g,chapel,'white',.76,4.96,wall=>{
    const {edge,width,panel} = wall;
    if (width<1.6) return false;
    if (width>3) {
      panel('granite',0,4.64,width,.12,.27);
      if (fine) bays(width,6,u=>panel('granite',u,4.22,.19,.18,.18));
    }
    if (edge.z>4 || edge.x < -4) {
      archedBay(g,wall,'granite','dark',0,.95,1.32,1.71,.66,steps(tier),.16);
      if (fine) panel('granite',0,.95,.084,1.71,.12);
    } else {
      sash(wall,0,2.1,Math.min(.86,width*.43),1.31,tier,fine);
    }
    for (const y of [1.01,4.4]) panel('granite',0,y,width,.24,.23);
    if (tier<2) for (const sign of [-1,1]) panel('granite',sign*(width/2-.09),1.26,.18,3.14,.16);
    return true;
  },'tile');
  const ring = chapel.rings[0].filter((_,i)=>i<2 || i>4);
  for (const [i,[x,z]] of ring.entries()) {
    const [a,b]=ring[(i+1)%ring.length];
    triangle(g,'tile',[x,4.96,z],[a,4.96,b],[0,6.97,0]);
  }
  hip(g,5.91,-1.06,3.27,4.86,4.96,.97);
  cross(g,'granite',0,heightM,0,1.16);
  storey(g,porch,'granite',-.46,.18,()=>false);
  const front=facades(porch)[0];
  for (let i=0;i<4;i++) {
    const depth=3.12-i*.37;
    front.box(g,'granite',0,.18+i*.16,-3.28+depth/2,3.68,.16,depth);
  }
  storey(g,porch,'white',3.65,3.94,()=>false,'tile');
  for (const u of [-1.52,1.52]) {
    const [x,z]=front.at(u,-1.47);
    turned(g,'granite',x,.18,z,[[0,.23],[.81,.23],[.91,.158],[3.17,.158],[3.27,.23],[3.47,.23]],steps(tier));
  }
  // Carry both pitches of the porch back to the hexagon, with the
  // pediment set into the front of the tiled gable.
  pediment(g,front,0,3.94,3.86,.79,'white');
  const at=(u,y,d)=>{
    const [x,z]=front.at(u,-d);
    return [x,y,z];
  };
  for (const sign of [-1,1]) {
    const eave=sign*2.03;
    const face=[at(eave,3.94,.18),at(eave,3.94,3.24),at(0,4.81,3.24),at(0,4.81,.18)];
    if (sign<0) face.reverse();
    quad(g,'tile',...face);
    if (tier<2) front.box(g,'granite',sign*1.52,3.42,-1.47,.61,.23,.61);
  }
  triangle(g,'white',at(-2.03,3.94,3.24),at(0,4.81,3.24),at(2.03,3.94,3.24));
  front.box(g,'granite',0,3.71,-.18,4.14,.19,.36);
}

export function miranda(g,{parts:[part]},{heightM},tier=0) {
  const fine=!tier && g.detail>0;
  nave(g,part,'granite',19.72,tier,wall=>{
    const {edge,panel} = wall;
    if (edge.z<19 || edge.w<17) return false;
    archedBay(g,wall,'lioz','dark',0,.14,3.38,4.44,1.71,steps(tier),.28);
    order(g,wall,0,.24,5.72,6.89,1,tier);
    pediment(g,edge,0,7.14,6.56,1.77,'lioz',.025);
    sash(wall,0,10.45,2.73,4.59,tier,fine,'lioz');
    for (const side of [-1,1]) {
      panel('lioz',side*4.05,.17,.63,18.19,.2);
      panel('dark',side*6.41,9.73,.54,3.31,.04);
      if (tier<2) for (const y of [.7,7.12,16.9]) panel('lioz',side*6.36,y,4.17,.38,.26);
    }
    pediment(g,edge,0,19.72,8.36,2.56,'granite');
    const [x,z]=edge.at(0,-.8);
    cross(g,'lioz',x,23.71,z,1.62);
    return true;
  });
  hip(g,8.48,.33,16.83,34.69,19.72,3.26);
  hip(g,3.94,-20.4,9.4,6.6,19.72,1.87);
  hip(g,21.98,.02,10.45,9.37,19.72,2.24);
  hip(g,-18.48,.83,8.38,34.08,19.72,2.06);
  hip(g,-7.16,1.21,13.16,21.14,19.72,2.46);
  for (const [x,z] of [[3.06,16.04],[14.58,15.77]]) {
    bellStage(g,x,z,6.22,19.72,28.96,tier,true);
    turned(g,'granite',x,28.96,z,[[0,3.07],[.4,3.07],[1.24,2.33],[2.12,0]],tier?10:20);
    for (const a of [-2.64,2.64]) for (const b of [-2.64,2.64]) finial(g,x+a,28.96,z+b,2.12,fine);
    cross(g,'lioz',x,heightM,z,1.09);
  }
}

// Half an oval per survey run. The inner and outer rims turn back
// into the rendered plane along the entire curve.
function ovalHalf(g,wall,at,sign,tier) {
  const n=steps(tier)*2;
  const point=(i,r,d)=>{
    const a=Math.PI*(i/n-.5);
    return wall.at(at(.025+(1.92+r)*Math.cos(a)),9.14+(2.38+r)*Math.sin(a),d);
  };
  for (let i=0;i<n;i++) {
    const [a,b]=sign>0?[i,i+1]:[i+1,i];
    triangle(g,'dark',wall.at(at(.025),9.14,.22),point(a,0,.22),point(b,0,.22));
    quad(g,'granite',point(a,0,.045),point(a,.31,.045),point(b,.31,.045),point(b,0,.045));
    for (const r of [0,.31]) quad(g,'granite',point(a,r,.045),point(b,r,.045),point(b,r,.29),point(a,r,.29));
  }
}

export function marinha(g,{parts:[part]},{heightM},tier=0) {
  const fine=!tier && g.detail>0;
  nave(g,part,'white',13.69,tier,wall=>{
    const {edge,panel}=wall;
    if (edge.x<33) return false;
    const sign=edge.z>4 ? -1 : 1;
    const at=d=>sign*(d-edge.w/2);
    panel('dark',at(.88),.17,1.71,4.28,.05);
    panel('granite',at(1.96),.17,.45,4.55,.24);
    panel('granite',at(1.29),4.47,2.53,.39,.27);
    for (const d of [4.57,5.68]) panel('granite',at(d),.21,.48,12.12,.21);
    ovalHalf(g,wall,at,sign,tier);
    if (tier<2) panel('granite',at(.98),9.04,1.91,.15,.13);
    if (sign>0) {
      archedBay(g,wall,'granite','white',-edge.w/2,4.92,4.56,.25,1.17,steps(tier),.23);
      pediment(g,edge,-edge.w/2,13.69,11.86,2.94,'granite');
    }
    return true;
  },edge=>edge.x>33 ? .02 : .44);
  hip(g,11.98,2.72,41.48,10.72,13.69,2.89);
  // Turn the cornice around the two polygonal shoulders in the survey.
  // Leave the central front and its separate lateral belfry legible.
  const ring=part.rings[0];
  for (const start of [0,10]) {
    const shoulder={rings:[ring.slice(start,start?16:7)]};
    storey(g,shoulder,'white',13.69,14.61,wall=>{
      if (wall.width<1) return false;
      wall.panel('granite',0,14.03,wall.width,.31,.23);
      return true;
    },'granite',()=>.18);
    const z=start?-3.92:11.12;
    for (const [i,[x,v]] of shoulder.rings[0].entries()) {
      const [a,b]=shoulder.rings[0][(i+1)%shoulder.rings[0].length];
      triangle(g,'tile',[x,14.61,v],[a,14.61,b],[29.04,15.77,z]);
    }
  }
  hip(g,-12.39,3.23,5.59,9.07,13.69,1.36);
  hip(g,-.24,-5.62,16.28,4.77,13.69,1.38);
  for (const z of [-1.17,8.53]) finial(g,31.99,13.69,z,2.57,fine);
  cross(g,'granite',32.83,18.25,3.68,1.85);
  // One later campanile on the right return. The polygonal shoulders
  // flanking the west door stop at the eaves.
  bellStage(g,4.62,-5.38,5.19,13.69,21.86,tier,false,'white');
  turned(g,'granite',4.62,21.86,-5.38,[[0,2.55],[.33,2.55],[1.09,1.4],[1.41,0]],8);
  cross(g,'granite',4.62,heightM,-5.38,.88);
}

export function carmo(g,{parts:[church,convent,house]},{heightM},tier=0) {
  const fine=!tier && g.detail>0;
  storey(g,church,'granite',-.52,16.76,wall=>{
    const {edge,width,panel}=wall;
    if (edge.x>6.8) {
      // Keep the existing narrative texture on the broad street plane.
      panel('azulejo',0,1.04,width-.23,14.61,.12);
      for (const y of [.64,15.65]) panel('granite',0,y,width,.39,.26);
      // Ember r7: granite pilasters dividing the azulejo street wall.
      if (tier < 2) bays(width, Math.max(2, Math.round(width / 3.4)), u => panel('granite', u, 1.03, .42, 14.62, .27));
      // Ember s0 r53: granite string course across the tile field
      // and a dentil row under the top granite band.
      panel('granite',0,8.2,width-.23,.35,.24);
      if (tier < 2) bays(width, tier ? 2 : 7, u => panel('granite', u, 15.28, .3, .3, .23));
      // Ember s0 r70: granite dado rail at the tile field foot and a
      // spaced dentil row at the far tier.
      if (tier < 2) panel('granite', 0, .86, width - .23, .18, .22);
      else bays(width, Math.max(2, Math.round(width / 4.2)),
        u => panel('granite', u, 15.28, .3, .3, .23));
    } else if (edge.z>15) {
      const sign=edge.x<0 ? -1 : 1;
      const at=d=>sign*(d-edge.w/2);
      panel('dark',at(.94),.21,1.82,5.23,.04);
      // Ember r7: granite threshold at the Carmo door.
      if (tier < 2) panel('granite', at(.94), -.08, 2.3, .3, .27);
      panel('granite',at(2.08),.17,.43,5.49,.22);
      panel('granite',at(1.38),5.46,2.72,.39,.26);
      // Paired upper niches flank the central windows on the Carmo side.
      archedBay(g,wall,'granite','dark',at(4.36),8.35,1.39,3.01,.69,steps(tier),.19);
      panel('granite',at(4.36),8.14,1.99,.29,.26);
      panel('granite',at(4.36),8.43,.76,1.96,.21);
      panel('granite',at(4.36),10.39,.51,.57,.19);
      crown(g,wall,at(4.36),12.38,2.37,1.24,fine);
      for (const d of [3.02,5.75]) {
        panel('granite',at(d),.25,.46,15.47,.18);
        if (tier<2) for (const y of [.44,6.54,14.85]) panel('granite',at(d),y,.75,.49,.25);
        // Ember r7: capital block on each front pilaster.
        if (tier < 2) panel('granite', at(d), 12.9, .78, .3, .26);
      }
      // Ember r7: sill under the lower Carmo arch.
      if (tier < 2) panel('granite', at(4.36), 2.48, 1.95, .26, .26);
      archedBay(g,wall,'granite','dark',at(4.36),2.72,1.34,2.37,.68,steps(tier),.15);
      sash(wall,at(1.43),8.06,2.12,4.52,tier,fine);
      crown(g,wall,at(1.43),12.97,2.72,1.31,fine);
      if (tier<2) balcony(wall,at(1.52),7.92,2.58,fine);
      panel('granite',0,15.86,width,.51,.26);
      // Ember r7: dentils under the Carmo front cornice band.
      if (!tier) bays(width, Math.max(3, Math.round(width / 1.7)), u => panel('granite', u, 15.42, .3, .3, .23));
      // Ember s0 r53: a deeper sill ledge under the front sash,
      // the same dentil row at the middle tier and a granite
      // plinth course at the foot of the front.
      if (tier < 2) panel('granite', at(1.43), 7.8, 2.7, .24, .26);
      if (tier === 1) bays(width, 4, u => panel('granite', u, 15.42, .3, .3, .23));
      panel('granite', 0, -.3, width, .45, .26);
      // Ember s0 r70: granite centre post and transom on the Carmo
      // door leaves (near tier), centre post at the middle tier and a
      // frieze strip with dentils across the far front.
      if (!tier) {
        panel('granite', at(.94), .21, .11, 5.02, .22);
        panel('granite', at(.94), 2.92, 1.78, .16, .22);
      } else if (tier === 1) panel('granite', at(.94), .21, .11, 5.02, .22);
      else {
        panel('granite', 0, 15.02, width, .24, .24);
        bays(width, 4, u => panel('granite', u, 15.28, .3, .3, .23));
      }
    } else return false;
    return true;
  },'tile',edge=>edge.z>15 ? .09 : .44);
  hip(g,.79,-1.62,11.86,30.23,16.76,3.23);
  // Ember s0 r53: granite chimney stack with a stone cap on the
  // church roof ridge.
  g.box('granite',.79,18.9,6,1.1,1.3,1.1);
  g.box('granite',.79,20.2,6,1.45,.22,1.45);
  storey(g,block(-.24,14.29,10.32,2.41),'granite',16.76,20.36,wall=>{
    if (wall.edge.z<15) return false;
    crown(g,wall,0,17.13,8.94,2.54,fine);
    archedBay(g,wall,'granite','dark',0,17.14,1.16,1.21,.58,steps(tier),.14);
    return true;
  });
  // A low curved crest links the end pinnacles to the central cross.
  const n=steps(tier);
  const profile=(i,z)=>{
    const t=i/n;
    return [-5.4+t*10.32,20.36+.84*Math.sin(Math.PI*t)**2,z];
  };
  for (let i=0;i<n;i++) {
    const a=profile(i,15.48),b=profile(i+1,15.48);
    const c=profile(i+1,13.18),d=profile(i,13.18);
    const foot=([x,,z])=>[x,20.36,z];
    quad(g,'granite',a,b,c,d);
    if (i) {
      triangle(g,'granite',foot(a),b,a);
      triangle(g,'granite',foot(d),d,c);
    }
    if (i<n-1) {
      triangle(g,'granite',foot(a),foot(b),b);
      triangle(g,'granite',foot(d),c,foot(c));
    }
  }
  cross(g,'granite',-.24,22.09,14.31,1.82);
  for (const x of [-6.15,5.91]) finial(g,x,16.76,14.51,3.03,fine);

  // The mapped convent also includes the house. Cut back to the
  // shared wall before building the three separate elevations.
  const west={rings:[convent.rings[0].slice(2,17)]};
  storey(g,west,'granite',-.64,14.71,wall=>{
    const {edge,panel,width}=wall;
    if (edge.z<17 || width<3) return false;
    const count=edge.w>10?2:1;
    bays(width,count,(u,pitch)=>{
      const centre=count===1 ? u : u+.63;
      archedBay(g,wall,'granite','dark',centre,.22,2.39,3.37,1.19,steps(tier),.28);
      sash(wall,centre,7.63,1.95,3.64,tier,fine);
      panel('granite',centre-pitch*.39,.3,.44,13.21,.2);
      crown(g,wall,centre,11.47,2.86,1.13,fine);
      panel('granite',centre,7.27,2.71,.36,.26);
      if (tier<2) panel('dark',centre,6.19,1.78,.54,.06);
      // Ember r7: granite threshold at each convent ground arch
      // and a pilaster on the bay division.
      if (tier < 2) {
        panel('granite', centre, -.04, 3.05, .26, .27);
        panel('granite', u + pitch / 2 - .2, .3, .4, 13.21, .22);
        // Ember s0 r53: capital blocks on both convent pilaster
        // strips (near tier).
        if (!tier) panel('granite', centre - pitch * .39, 13.05, .6, .35, .26);
        if (!tier) panel('granite', u + pitch / 2 - .2, 13.05, .6, .35, .26);
      }
      // Ember s0 r53: granite impost blocks at the ground-arch
      // springs (near tier).
      if (!tier) for (const s of [-1, 1])
        panel('granite', centre + s * 1.35, 3.45, .35, .28, .24);
      // Ember s0 r70: granite transom bar in each upper sash.
      if (tier < 2) panel('granite', centre, 8.42, 1.95, .14, .20);
    });
    // Ember s0 r70: a granite string course across the convent fronts
    // and spaced dentils on the widest front at the far tier.
    if (tier < 2 && width > 8) panel('granite', 0, 12.15, width, .26, .24);
    if (tier === 2) {
      panel('granite', 0, 12.15, width, .26, .24);
      if (width > 8) bays(width, 6, u => panel('granite', u, 13.62, .3, .3, .23));
    }
    // Ember r7: dentils under the convent cornice band and a
    // granite plinth course at its foot.
    if (!tier) bays(width, Math.max(3, Math.round(width / 1.8)), u => panel('granite', u, 13.62, .3, .3, .23));
    // Ember s0 r53: the same dentil row at the middle tier.
    if (tier === 1) bays(width, 2, u => panel('granite', u, 13.62, .3, .3, .23));
    panel('granite', 0, -.38, width, .5, .26);
    for (const y of [5.66,12.97,14.03]) panel('granite',0,y,width,.37,.26);
    if (count===2) pediment(g,edge,2.59,14.71,10.84,3.66,'granite');
    return true;
  },'tile');
  hip(g,-16.22,.22,7.34,32.88,14.71,3.24);
  // Ember s0 r53: granite chimney stack with a stone cap on the
  // convent roof ridge.
  g.box('granite',-16.22,17.0,8,1.0,1.2,1.0);
  g.box('granite',-16.22,18.2,8,1.35,.2,1.35);
  hip(g,-18.34,-13.22,15.72,7.03,14.71,2.21);
  bellStage(g,-23.13,15.19,5.18,14.71,22.31,tier,false,'granite');
  turned(g,'azulejo',-23.13,22.31,15.19,[[0,2.53],[.44,2.53],[1.84,2.01],[3.07,.6],[3.44,0]],tier?12:24);
  cross(g,'granite',-23.13,heightM,15.19,1.45);

  storey(g,house,'granite',-1.42,11.81,wall=>{
    if (wall.edge.z<16) return false;
    for (const y of [4.67,8.1]) {
      wall.panel('granite',0,y,wall.width,.24,.25);
      wall.panel('dark',0,y+1.01,wall.width,.11,.21);
      if (tier<2) bays(wall.width,5,u=>wall.panel('dark',u,y+.22,.06,.79,.19));
      // Ember r7: granite sill under each dark band of the house.
      if (tier < 2) wall.panel('granite', 0, y + .82, wall.width, .19, .24);
    }
    // Ember r7: granite plinth course at the foot of the house.
    wall.panel('granite', 0, -1.15, wall.width, .5, .26);
    for (const y of [.21,4.94,8.37]) wall.panel('dark',0,y,.82,y<1?3.18:2.04,.05);
    // Ember r7: granite sills under the house lights and corner
    // quoins on its front.
    if (tier < 2) {
      for (const y of [4.72, 8.15]) wall.panel('granite', 0, y, 1.24, .22, .24);
      for (const sign of [-1, 1]) wall.panel('granite', sign * (wall.width / 2 - .26), -.1, .52, 11.5, .24);
      // Ember s0 r53: capital blocks on the house corner quoins
      // (near tier) and a dentil row under its top granite band.
      if (!tier) for (const sign of [-1, 1]) wall.panel('granite', sign * (wall.width / 2 - .26), 10.25, .52, .35, .26);
      bays(wall.width, tier ? 2 : 4, u => wall.panel('granite', u, 10.35, .28, .26, .23));
    }
    for (const y of [3.64,7.07,10.69]) wall.panel('granite',0,y,wall.width,.22,.21);
    // Ember s0 r70: granite hood over the house door band.
    if (tier === 0 || (tier === 1 && wall.width > 1.4))
      wall.panel('granite', 0, 3.42, 1.12, .2, .24);
    if (tier === 2) for (const y of [3.42, 4.72, 8.15])
      wall.panel('granite', 0, y, 1.2, .22, .24);
    return true;
  },'tile',()=>.09);
  hip(g,-8.93,11.98,2.33,9.19,11.81,1.04);
}

export function carrancas(g,{parts:[part]},{heightM},tier=0) {
  const fine=!tier && g.detail>0;
  // Low museum galleries around the court. Only the street range
  // carries the full three-storey elevation.
  storey(g,part,'white',-.42,5.41,wall=>{
    const {edge,width,panel}=wall;
    if (width<2.32) return false;
    const front=edge.z>37;
    bays(width,front?6:Math.ceil(width/4.83),(u,pitch,i)=>{
      const entry=front && (edge.x<0 ? i===5 : i===0);
      if (entry) archedBay(g,wall,'granite','dark',u,.14,2.61,2.93,1.26,steps(tier),.21);
      else sash(wall,u,1.13,Math.min(1.43,pitch*.54),2.71,front?tier:Math.min(2,tier+1),fine && front);
      // Ember r7: pilasters on the bay divisions and thresholds at
      // the street entries of the low galleries.
      if (tier < 2 && (front || !tier)) panel('granite', u + pitch / 2 - .17, 1.13, .34, 3.72, .22);
      if (entry && tier < 2) panel('granite', u, -.02, 3.15, .26, .27);
      // Ember s0 r70: granite keystone block over each street entry.
      if (entry) panel('granite', u, 3.02, .42, .46, .24);
    });
    // Ember r7: plinth course and dentils under the eave band.
    if (tier < 2) panel('granite', 0, -.18, width, .5, .26);
    if (!tier) bays(width, Math.max(2, Math.round(width / 4.6)), u => panel('granite', u, 4.28, .3, .3, .23));
    panel('granite',0,4.67,width,.42,.25);
    return true;
  },'tile');
  const r=part.rings[0];
  const range={rings:[[[-23.14,18.16],r[12],r[13],r[14],r[0],[22.71,18.16]]]};
  storey(g,range,'white',5.41,15.47,wall=>{
    const {edge,width,panel}=wall;
    const front=edge.z>37;
    bays(width,front?6:Math.round(width/4.23),(u,pitch,i)=>{
      const central=front && (edge.x<0?i>=4:i<=1);
      sash(wall,u,6.14,1.76,3.57,tier,fine);
      sash(wall,u,11.67,1.52,2.19,tier,fine);
      if (front && tier<2) {
        balcony(wall,u,6.16,2.46,fine && central);
        if (central) pediment(g,edge,u,9.94,2.66,.72,'granite',.02);
      }
      if (central) panel('granite',u+Math.sign(edge.x)*pitch*.41,5.69,.32,8.76,.18);
      // Ember r7: pilasters between the bays of the street fronts.
      if (tier < 2 && (front || !tier)) panel('granite', u + pitch / 2 - .18, 5.69, .36, 8.76, .2);
      // Ember s0 r70: granite corbels under each front balcony
      // (one at the near tier, pairs at the middle tier), a hood
      // ledge over the far top sashes and capitals on the middle
      // tier pilasters.
      if (front) {
        if (tier === 0) panel('granite', u, 5.62, .3, .52, .26);
        else if (tier === 1) {
          for (const sign of [-1, 1])
            panel('granite', u + sign * pitch * .28, 5.62, .28, .5, .25);
          if (i) panel('granite', u - pitch / 2 + .18, 13.98, .62, .34, .24);
        } else panel('granite', u, 14.08, 2.1, .24, .24);
      }
    });
    // Ember r7: corner quoins, a plinth course and dentils under
    // the cornice band of the street range.
    if (tier < 2 && width > 8) for (const sign of [-1, 1]) panel('granite', sign * (width / 2 - .24), 5.6, .48, 9.85, .24);
    if (tier < 2) panel('granite', 0, 5.52, width, .42, .26);
    if (!tier && front) bays(width, Math.max(3, Math.round(width / 2.8)), u => panel('granite', u, 14.24, .3, .3, .23));
    // Ember s0 r70: a granite string course and white frieze band at
    // the near street fronts, plus spaced dentils and a palm string
    // at the middle and far tiers.
    if (front) {
      if (tier === 0) {
        panel('granite', 0, 12.95, width, .28, .24);
        panel('granite', 0, 15.12, width, .2, .2);
      } else if (tier === 1) bays(width, Math.max(3, Math.round(width / 1.5)),
        u => panel('granite', u, 14.24, .3, .3, .23));
      else bays(width, Math.max(3, Math.round(width / 1.5)),
        u => panel('granite', u, 14.24, .3, .3, .23));
    }
    for (const y of [10.94,14.66]) panel('granite',0,y,width,.39,.25);
    return true;
  },'tile');
  hip(g,-.18,28.28,45.21,19.94,15.47,heightM-15.47);
  for (const x of [-17.96,18.28]) hip(g,x,-7.85,7.33,50.89,5.41,1.89);
  hip(g,.23,-35.96,26.34,11.28,5.41,2.34);
}

export function lapela(g,{parts:[part]},{heightM},tier=0) {
  const fine=!tier && g.detail>0;
  storey(g,part,'granite',-.49,32.91,wall=>{
    const {edge,width,panel}=wall;
    // The local positive X wall faces north in this placement.
    if (edge.x>5) {
      archedBay(g,wall,'granite','dark',0,6,1.86,2.32,1.31,steps(tier),.28,true);
      panel('granite',0,5.73,2.89,.28,.27);
      panel('granite',0,10.17,1.12,1.37,.23);
      if (fine) {
        for (const y of [6.63,7.91]) panel('granite',0,y,1.86,.13,.14);
        for (const u of [-.29,0,.29]) panel('dark',u,10.89,.12,.19,.25);
      }
    }
    const split=edge.z < -5;
    for (const y of [11.97,19.23,26.53]) {
      const u=split ? Math.sign(edge.x)*(edge.w/2-.23) : 0;
      panel('dark',u,y,split ? .31 : .46,1.89,.055);
      if (tier<2) for (const h of [y-.19,y+1.89]) panel('granite',u,h,split ? .44 : 1.04,.19,.17);
    }
    for (const y of [.38,30.93,32.13]) panel('granite',0,y,width,.39,.25);
    if (tier<2) bays(width,split?4:8,u=>{
      panel('granite',u,30.49,.41,.44,.21);
      if (fine) panel('granite',u,30.21,.27,.29,.15);
    });
    return true;
  },'granite',edge=>edge.z < -5 ? .03 : .44);
  // Return each row into shared corner merlons only once.
  for (const sign of [-1,1]) for (let i=-3;i<=3;i++) {
    const h=heightM-32.91-(Math.abs(i)===3?0:.26);
    for (const [x,z] of [[i*1.65,sign*4.86],...(Math.abs(i)<3?[[sign*4.95,i*1.62]]:[])]) {
      g.box('granite',x,32.91,z,1.18,tier ? h : h-.23,1.12);
      if (!tier) g.box('granite',x,32.91+h-.23,z,1.31,.23,1.26);
    }
  }
}
