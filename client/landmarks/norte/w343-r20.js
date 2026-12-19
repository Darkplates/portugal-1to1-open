import { triangulateRings } from '../../ground/polygons.js';
import { pitched, quad, triangle } from './geometry.js';
import { facades } from './wave4-architecture.js';
import { archedBay, bays, block, storey } from './w343-recesses.js';
import { hip, sash, turned } from './w343-orders.js';
import { roundel } from './w343-squares.js';
import { wallFoot, withWallFoot } from './wall-ground.js';

const steps=tier=>[12,8,4][tier];
const band=({panel,width},y,h,key='granite')=>panel(key,0,y,width,h,.23);

function merlons(g,part,y,h,spacing,tier) {
  for (const e of facades(part)) {
    if (e.w<1.6) continue;
    bays(e.w-1.08,Math.ceil(e.w/spacing),(u,pitch)=>{
      e.box(g,'granite',u,y,-.35,pitch*.68,h,.61);
      if (!tier && pitch>.72) e.box(g,'dark',u,y+h*.24,-.05,.11,h*.52,.06);
    });
  }
}

// Palmeira. The deep south projection is the entrance. The two large
// round bays and the two small corner turrets have different rooflines.
export function donaChica(g,{body},record,tier) {
  storey(g,body,'carCream',body.foot,10.36,wall=>{
    const {edge,width,panel}=wall;
    if (width<1.51) {
      if (edge.w<1.04) return false;
      for (const y of [1.71,6.32]) {
        panel('dark',0,y,width*.68,2.18,.038);
        if (tier<2) panel('granite',0,y-.18,width,.18,.21);
      }
      band(wall,4.96,.37);
      band(wall,9.64,.42);
      return true;
    }
    const entry=edge.z>17;
    bays(width,entry?1:Math.max(1,Math.floor(width/3.05)),(u,pitch)=>{
      archedBay(g,wall,'granite','dark',u,entry ? .46:1.47,entry?2.54:1.12,
        entry?2.59:1.94,entry?1.27:.66,steps(tier),entry ? .37:.17);
      archedBay(g,wall,'granite','dark',u,5.96,Math.min(pitch-.39,1.58),
        2.03,1.08,steps(tier),.18,true);
      if (tier<2) {
        panel('granite',u,5.67,Math.min(2.11,pitch),.29,.25);
        panel('granite',u,5.96,.14,2.38,.13);
        if (!tier) panel('granite',u,7.77,Math.min(pitch-.39,1.58),.12,.135);
      }
    });
    band(wall,4.96,.37);
    band(wall,9.64,.42);
    return true;
  },'granite',e=>e.w<2.4 ? .14:.44,.72);
  pitched(g,'greenTile','carCream',-.5,10.36,-2.61,19.92,21.82,5.07,true);
  pitched(g,'greenTile','carCream',-2.23,10.36,9.14,10.88,9.56,3.98);
  pitched(g,'greenTile','carCream',2.41,10.36,15.37,4.64,6.21,2.23);
  for (const [x,z,r,h] of [[2.08,-13.21,3.91,8.52],[9.83,4.38,3.62,6.78],
    [-7.06,11.76,2.23,4.73],[8.93,12.11,1.92,5.49]]) {
    turned(g,'granite',x,10.36,z,[[0,r],[.47,r],[.71,r*.94]],[24,16,10][tier]);
    turned(g,'greenTile',x,11.07,z,[[0,r*.94],[.56,r*.75],[h-.71,0]],[24,16,10][tier]);
  }
  const tower=block(6.32,-7.65,6.58,7.52);
  storey(g,tower,'carCream',10.36,20.87,wall=>{
    for (const u of [-1.12,1.12]) {
      archedBay(g,wall,'granite','dark',u,16.22,1.37,2.02,1.13,steps(tier),.21,true);
      if (tier<2) wall.panel('granite',u,16.19,.13,2.56,.124);
    }
    for (const y of [15.62,19.88]) band(wall,y,.46);
    return true;
  },'granite');
  merlons(g,tower,20.87,1.13,1.67,tier);
}

// The sanctuary is stone throughout, including the vault covering.
// Its west tower forms the narthex below two stacked bell openings.
export function monteFarinha(g,{body},record,tier) {
  storey(g,body,'granite',body.foot,5.63,wall=>{
    const {edge,width,panel}=wall;
    if (width<1.4) return false;
    if (edge.x<-8 && width>2.45) {
      archedBay(g,wall,'lioz','dark',0,.47,1.96,2.07,1.01,steps(tier),.24);
      if (edge.x<-12) sash(wall,0,4,.75,.73,tier,false,'lioz');
      // Ember r11: granite threshold step under the west portal arch.
      if (tier<2) panel('granite',0,.14,2.8,.3,.26);
    } else {
      bays(width,Math.max(1,Math.floor(width/3)),u=>{
        sash(wall,u,2.23,.84,1.76,tier,!tier,'lioz');
        // Ember r11: granite sill ledge under and lintel over every
        // body sash window at the nearer tiers.
        if (tier<2) {
          panel('granite',u,1.9,1.3,.24,.25);
          panel('granite',u,4.12,1.3,.2,.24);
        }
      });
    }
    for (const s of [-1,1]) panel('lioz',s*(width/2-.14),.56,.28,4.4,.15);
    // Ember r11: granite plinth course at the foot of every wall
    // (nearer tiers only, keeping the far-tier draw count).
    if (tier<2) panel('granite',0,body.foot+.3,width,.5,.24);
    band(wall,4.98,.37,'lioz');
    return true;
  });
  pitched(g,'granite','granite',5.49,5.63,0,7.54,6.79,1.75,true);
  pitched(g,'granite','granite',10.77,5.63,-.16,3.15,3.99,1.17,true);
  const octagon={rings:[[[-7.18,-1.92],[-6.85,2],[-4.8,5.23],[-.56,5.35],
    [1.49,3.43],[2.04,-3.39],[-.81,-5.31],[-5.21,-4.94]]]};
  storey(g,octagon,'granite',5.63,7.69,wall=>{
    band(wall,7.07,.35,'lioz');
    if (tier<2) wall.panel('dark',0,6.09,.68,.59,.08);
    // Ember r11: granite sill under each small octagon light at the
    // nearer tiers.
    if (tier<2) wall.panel('granite',0,5.82,1.05,.2,.24);
    return true;
  });
  for (const e of facades(octagon)) {
    const base=u=>{const [x,z]=e.at(u);return [x,7.69,z];};
    triangle(g,'granite',base(-e.w/2),base(e.w/2),[-2.65,10.39,0]);
  }
  const tower=block(-10.59,.03,4.21,4.02);
  storey(g,tower,'granite',5.63,13.69,wall=>{
    for (const y of [6.24,9.88]) {
      archedBay(g,wall,'lioz','dark',0,y,1.68,1.81,.85,steps(tier),.22);
      if (tier<2) wall.panel('granite',0,y+.61,.79,.91,.155);
      // Ember r11: granite sill ledge under each bell arch and a hood
      // lintel over the upper arch, below the top lioz band.
      if (tier<2) wall.panel('granite',0,y-.3,2.2,.24,.25);
    }
    if (tier<2) for (const s of [-1,1])
      wall.panel('lioz',s*1.35,6.24,.3,5.9,.2);
    for (const y of [9.13,12.99]) band(wall,y,.39,'lioz');
    return true;
  });
  for (const e of facades(tower)) {
    const p=u=>{const [x,z]=e.at(u);return [x,13.69,z];};
    triangle(g,'granite',p(-e.w/2),p(e.w/2),[-10.59,15.88,.03]);
  }
  g.box('dark',-10.59,15.65,.03,.17,1.35,.17);
  g.box('dark',-10.59,16.53,.03,.18,.16,.86);
}

// The church closes the north side. The two convent wings stop at
// their mapped ends, leaving the full gap west of the cloister.
export function pacoSousa(g,{body},record,tier) {
  storey(g,body,'granite',body.foot,8.52,wall=>{
    const {edge,width,panel}=wall;
    if (width<2.1) return false;
    if (edge.x<-16 && edge.z<-14) {
      // The v10 grade at the west door is 2.69 m below the courtyard datum.
      const threshold=-2.73,jamb=4.16;
      archedBay(g,wall,'lioz','dark',0,threshold,3.54,jamb,1.98,steps(tier),.46);
      panel('lioz',0,5.22,8.48,.41,.26);
      if (tier<2) bays(8.16,12,u=>panel('lioz',u,4.87,.29,.35,.21));
      // Concentric archivolts with contrasting recessed joints.
      for (let j=0;j<3;j++) {
        const radius=2.31+j*.38;
        for (const s of [-1,1]) panel('lioz',s*(radius+.14),threshold,.28,jamb,.224);
        const point=(i,r,d)=>{
          const a=Math.PI*i/steps(tier);
          return wall.at(Math.cos(a)*r,threshold+jamb+(r+.21)*Math.sin(a),d);
        };
        for (let i=0;i<steps(tier);i++) {
          const a=point(i,radius,.06),b=point(i+1,radius,.06);
          const c=point(i+1,radius+.28,.06),d=point(i,radius+.28,.06);
          quad(g,'lioz',a,d,c,b);
          quad(g,'granite',a,b,point(i+1,radius,.29),point(i,radius,.29));
          quad(g,'granite',d,point(i,radius+.28,.29),point(i+1,radius+.28,.29),c);
        }
      }
      for (const s of [-1,1]) {
        panel('lioz',s*4.55,threshold,.74,10.83,.25);
        sash(wall,s*7.26,2.83,.82,2.39,tier,false,'lioz');
      }
      // Ember s0 r71: lioz capital blocks on the west pilasters
      // (near and far tiers).
      if (tier !== 1) for (const s of [-1,1]) panel('lioz', s*4.55, 7.62, 1.02, .46, .24);
    } else {
      const church=edge.z<-13;
      bays(width,Math.max(1,Math.floor(width/(church?5.1:3.72))),(u,pitch)=>{
        if (church) {
          archedBay(g,wall,'lioz','dark',u,4.14,.91,1.95,.57,steps(tier),.21);
          if (pitch>3.1) panel('granite',u-pitch/2+.39,.51,.73,7.16,.258);
          // Ember r8: granite sill under the church lancet and a
          // hood lintel over its arch at the nearer tiers.
          panel('granite',u,3.9,1.35,.26,.25);
          if (tier<2) panel('granite',u,6.78,1.45,.22,.24);
          // Ember s0 r71: lioz keystones over the main church
          // lancets (near and middle) and the far-tier silhouette.
          if (tier<2 && width>20) panel('lioz',u,5.69,.32,.52,.24);
          if (tier===2 && width>19) panel('lioz',u,5.69,.3,.48,.22);
          // Ember s0 r71: lioz capitals on the main lancet bay
          // pilasters (middle tier).
          if (tier===1 && width>18 && pitch>3.1)
            panel('lioz',u-pitch/2+.39,6.9,.96,.42,.24);
        } else {
          if (Math.abs(edge.x)<12 && Math.abs(edge.z)<14)
            archedBay(g,wall,'lioz','dark',u,.51,1.52,2.17,.82,steps(tier),.25);
          else sash(wall,u,1.13,1.07,2.04,tier,false,'lioz');
          sash(wall,u,5.04,1.27,2.09,tier,!tier,'lioz');
          // Ember r8: granite sill under every upper convent sash
          // window on the street fronts.
          panel('granite',u,4.81,1.7,.23,.25);
          // Ember s0 r71: granite hood lintels over the upper sash
          // windows of the longest street fronts (near/middle) and
          // the longest far range.
          if (!tier && width>30) panel('granite',u,7.17,1.55,.22,.24);
          if (tier===1 && width>18) panel('granite',u,7.17,1.55,.22,.24);
          if (tier===2 && width>40) panel('granite',u,7.17,1.55,.22,.22);
        }
      });
      // Ember r8: granite plinth course on the church and convent
      // fronts, corner quoins and a dentil course under the eaves
      // band at the nearer tiers.
      panel('granite',0,body.foot+.55,width,.45,.24);
      if (tier<2) for (const sign of [-1,1])
        panel('granite',sign*(width/2-.26),body.foot+.55,.52,7.27-body.foot,.24);
      if (!tier) bays(width,Math.max(3,Math.floor(width/4.6)),
        u=>panel('granite',u,7.44,.3,.34,.23));
    }
    band(wall,7.82,.41,'lioz');
    return true;
  });
  for (const [x,z,w,d] of [[-18.92,9.69,14.01,38.67],[14.12,9.28,13.87,39.92],[16.19,-13.37,9.62,5.25],
    [-2.32,21.18,19.22,16.09],[-4.97,29.88,29.1,2.62]]) hip(g,x,z,w,d,8.52,2.93);
  // Set the lower gable back behind the recessed rose window.
  pitched(g,'tile','granite',-1.82,8.52,-24.29,27.52,17.68,4.12,true);
  pitched(g,'tile','granite',21.81,8.52,-24.62,20.36,8.12,2.46,true);
  const nave=block(-2.01,-24.33,28.15,9.49);
  storey(g,nave,'granite',8.52,12.84,wall=>{
    if (wall.edge.x<-15) {
      roundel(g,wall,0,10.63,2.02,tier,false,true);
      // Ember r8: granite sill ledge under the west rose window.
      wall.panel('granite',0,8.45,4.8,.24,.24);
    } else bays(wall.width,Math.ceil(wall.width/4.86),u=>{
      archedBay(g,wall,'lioz','dark',u,10.55,.96,1.09,.56,steps(tier),.21);
      // Ember r8: granite sills under the nave lancets, hood
      // lintels over their arches at the nearer tiers.
      if (tier<2) wall.panel('granite',u,10.31,1.35,.24,.25);
      if (tier<2) wall.panel('granite',u,12.24,1.35,.2,.24);
    });
    band(wall,12.53,.22,'lioz');
    return true;
  });
  pitched(g,'tile','granite',-2.01,12.84,-24.33,28.15,9.49,2.59,true);
  const crossing=block(7.46,-24.44,9.11,9.67);
  storey(g,crossing,'granite',12.84,17.92,wall=>{
    for (const u of [-2.14,0,2.14]) {
      sash(wall,u,15.61,.67,1.67,tier,false,'lioz');
      // Ember r8: granite sills and lintels on the crossing lights.
      if (tier<2) wall.panel('granite',u,15.38,.98,.23,.25);
      if (!tier) wall.panel('granite',u,17.32,.98,.22,.24);
    }
    return true;
  });
  hip(g,7.46,-24.44,9.11,9.67,17.92,2.08,.12);
}

// The two inner rings are the hollow keep and the open ward.
// Grade the top of the curtain along the spur. A level extrusion
// would expose a two-storey plinth at the downhill end.
export function algoso(g,{body},record,tier) {
  const [outer,well,ward]=body.rings;
  const {points,indices}=triangulateRings(body.rings.map(r=>r.flat()));
  const top=([x,z])=>[x,10.5-Math.max(0,z+7.4)*.43,z];
  const foundation=(x,z)=>wallFoot(g,x,z,body.foot,top([x,z])[1]-.45);
  const base=([x,z])=>[x,foundation(x,z),z];
  for (let i=0;i<indices.length;i+=3) {
    const [a,b,c]=indices.slice(i,i+3).map(k=>points[k]);
    triangle(g,'granite',top(a),top(c),top(b));
    triangle(g,'schist',base(a),base(b),base(c));
  }
  for (const ring of body.rings) for (const [i,a] of ring.entries()) {
    const b=ring[(i+1)%ring.length],u=top(a),v=top(b);
    const seam=([x,y,z])=>[x,y-.45,z];
    if (ring===outer && i===outer.length-1) {
      // Northern entrance is cut back into the masonry behind the rim.
      const e=facades(body)[i],at=(t,y,d)=>{
        const [x,z]=e.at(t,-d);
        return [x,y===body.foot?foundation(x,z):y,z];
      };
      const side=e.w/2;
      for (const [left,right] of [[-side,-1.69],[1.69,side]]) {
        quad(g,'schist',at(left,body.foot,0),at(right,body.foot,0),at(right,10.05,0),at(left,10.05,0));
      }
      for (const [l,r,d,f] of [[-1.69,-1.69,0,.28],[-1.69,1.69,.28,.28],[1.69,1.69,.28,0]]) {
        quad(g,'schist',at(l,body.foot,d),at(r,body.foot,f),at(r,10.05,f),at(l,10.05,d));
      }
      quad(g,'granite',at(-1.69,10.05,0),at(1.69,10.05,0),at(1.69,10.05,.28),at(-1.69,10.05,.28));
      const panel=(key,u,y,w,h,r)=>e.box(g,key,u,y,r/2-.286,w,h,r+.012);
      archedBay(g,{panel,at},'granite','dark',0,6.64,1.98,1.98,.99,steps(tier),.32);
    } else quad(g,'schist',base(a),base(b),seam(v),seam(u));
    quad(g,'granite',seam(u),seam(v),v,u);
  }
  const keep={rings:[[outer[0],outer[1],outer[2],ward.at(-1),[5.43,-9.6],outer[27],outer[28]],well]};
  storey(g,keep,'granite',10.5,19.79,wall=>{
    const {edge,width,panel}=wall;
    if (width<2.12) return false;
    if (edge.z>-10 && width>4) {
      archedBay(g,wall,'schist','dark',0,11.29,1.58,2.14,.96,steps(tier),.29,true);
    } else panel('dark',0,12.58,.22,1.38,.074);
    bays(width,Math.ceil(width/3.67),u=>{
      panel('dark',u,16.23,.29,1.67,.076);
      if (tier<2) panel('schist',u,17.91,.73,.23,.21);
      if (!tier) for (const sign of [-1,1]) panel('schist',u+sign*.25,16.23,.17,1.67,.16);
    });
    band(wall,18.89,.43,'schist');
    return true;
  },'schist',()=>.78);
  merlons(g,keep,19.79,1.21,1.91,tier);
  // The surviving southern return sits on the lowest stretch of the
  // descending curtain. Its back edge stops short of the courtyard hole.
  const spur={rings:[[[-13.73,25.54],...outer.slice(9,15),[-6.23,25.54]]]};
  withWallFoot(g,-5.31,-.82,()=>storey(g,spur,'schist',-5.31,-.82,wall=>{
    if (wall.width<1.46) return false;
    wall.panel('dark',0,-2.95,.36,1.24,.061);
    if (tier<2) wall.panel('granite',0,-3.22,.91,.27,.25);
    band(wall,-1.4,.28);
    return true;
  },'granite',()=>.34));
  merlons(g,spur,-.82,.84,2.1, tier);
}
