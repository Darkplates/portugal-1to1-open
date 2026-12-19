import { cross, pitched, planStrip, prism, quad, triangle } from './geometry.js';
import { facades } from './wave4-architecture.js';
import { archedBay, bays, block, foundedStorey, storey } from './w343-recesses.js';
import { hip, turned } from './w343-orders.js';
import { roundel } from './w343-squares.js';

const steps=tier=>[12,8,4][tier];
const solid=()=>false;
const section=(body,indices)=>({rings:[indices.map(i=>body.rings[0][i])]});
const belt=(wall,y,h=.35,key='granite')=>wall.panel(key,0,y,wall.width,h,.24);

function arch(g,wall,tier,u,y,w,jamb,pointed=false,trim='granite') {
  archedBay(g,wall,trim,'dark',u,y,w,jamb,w*(pointed ? .71:.5),steps(tier),.23,pointed);
  if (tier<2) wall.panel(trim,u,y-.22,w+.65,.22,.21);
}

function parapet(g,part,base,rise,tier,peaked=false,edges=facades(part)) {
  for (const e of edges) {
    if (e.w<1.46) continue;
    bays(e.w-1.08,Math.ceil((e.w-1.08)/1.9),(u,pitch)=>{
      const w=pitch*.62,h=rise*(peaked ? .69:1);
      const ring=[[-1,-.58],[-1,-.04],[1,-.04],[1,-.58]].map(([s,d])=>e.at(u+s*w/2,d));
      prism(g,'granite',[ring],base,base+h);
      if (peaked) {
        const [x,z]=e.at(u,-.31);
        for (const [j,[a,b]] of ring.entries()) {
          const [c,d]=ring[(j+1)%4];
          triangle(g,'granite',[a,base+h,b],[c,base+h,d],[x,base+rise,z]);
        }
      }
      if (!tier && w>.65) e.box(g,'dark',u,base+.14,-.04,.105,h*.56,.052);
    });
  }
}

function balcony(wall,u,y,width,tier,key='granite') {
  const {panel}=wall;
  panel('dark',u,y,width,.83,.063);
  for (const i of [-1,0,1]) {
    const x=u+i*width*.36;
    panel(key,x,y,.28,.84,.18);
    if (!tier) panel(key,x,y+.52,.44,.32,.222);
  }
  panel(key,u,y+.82,width+.18,.29,.26);
  panel(key,u,y+1.1,width,.71,.22);
  if (tier<2) panel('dark',u,y+1.23,.14,.41,.26);
}

export function penedono(g,{body,towers},record,tier) {
  // The two western projections flank the pointed entrance. The upper
  // masonry follows each mapped tower rather than a regular polygon.
  const court=[[-7.3,1.3],[-3.4,-5.7],[.3,-7.2],[4,-3],[8,5.3],[2,7.3],[-3.3,4.7]];
  const curtain={rings:[body.rings[0],court]};
  foundedStorey(g,curtain,'granite',body.foot,10.64,wall=>{
    const {edge,width,panel}=wall;
    if (edge.x<-7.5 && edge.x>-8 && edge.z>3) {
      arch(g,wall,tier,0,.09,1.38,2.4,true,'lioz');
      panel('lioz',0,4.01,.71,.91,.24);
      panel('dark',0,7.27,.28,1.42,.16);
    } else if (width>3.1) {
      arch(g,wall,tier,0,6.43,.83,1.37,true);
      if (tier<2) panel('dark',0,3.8,.21,1.19,.15);
    } else if (width>1.17) {
      panel('dark',0,6.21,.26,1.62,.137);
      if (tier<2) panel('granite',0,5.99,.64,.22,.21);
    } else return false;
    belt(wall,9.79);
    return true;
  });
  for (const e of facades(body).filter(e=>e.w>4.8)) {
    // Limit this run to the free span between turrets.
    const a=e.at(-e.w/2+.38),b=e.at(e.w/2-.38);
    parapet(g,body,10.64,1.05,tier,true,facades({rings:[[a,b]]}).slice(0,1));
  }
  towers.forEach((tower,i)=>{
    const y=[12.56,12.76,13.43,13.43,13.86][i];
    storey(g,tower,'granite',10.64,y,wall=>{
      if (wall.width<1.22) return false;
      wall.panel('dark',0,11.02,.25,.79,.14);
      belt(wall,y-.56,.32);
      if (tier<2) bays(wall.width,Math.ceil(wall.width/.77),u=>wall.panel('granite',u,y-.91,.28,.36,.19));
      return true;
    });
    parapet(g,tower,y,1.14,tier,true);
  });
}

export function braga(g,{body},record,tier) {
  storey(g,body,'granite',body.foot,28.72,wall=>{
    const {edge,width,panel}=wall;
    if (width<3) return false;
    if (edge.z>4) {
      arch(g,wall,tier,0,4.15,1.75,2.34,true);
      panel('lioz',0,8.28,1.01,1.2,.22);
    }
    for (const y of [10.26,16.75]) panel('dark',0,y,.31,1.97,.132);
    for (const u of [-.64,.64]) arch(g,wall,tier,u,21.32,.82,1.89,true,'lioz');
    for (const s of [-1,1]) balcony(wall,s*(width/2-1.04),25.71,1.82,tier);
    for (const y of [.78,27.62]) belt(wall,y,.46);
    if (tier<2) for (const y of [8.04,14.54,20.62]) belt(wall,y,.18);
    return true;
  });
  parapet(g,body,28.72,1.28,tier);
}

// Fortified church of the Knights Hospitaller. The keep
// uses the separate 28 m survey and the nave steps above the aisles.
export function balio(g,{body,towers:[tower]},record,tier) {
  const ring=body.rings[0];
  prism(g,'granite',body.rings,body.foot,1.35);
  // Preserve the stepped jambs in the foundation. The door is inset
  // behind their innermost returns, under the rose.
  const west={rings:[ring.slice(10,110).concat([[-18.08,-4.19],[-18.08,2.01]])]};
  storey(g,west,'granite',1.35,7.94,wall=>{
    if (wall.edge.x===-18.08) {
      arch(g,wall,tier,0,1.59,2.77,3.1,true,'lioz');
      for (const s of [-1,1]) wall.panel('granite',s*1.98,1.59,.41,5.73,.255);
      return true;
    }
    if (wall.width<2.8) return false;
    bays(wall.width,Math.max(1,Math.floor(wall.width/4)),u=>arch(g,wall,tier,u,3.42,.84,2.34,true));
    belt(wall,7.16);
    return true;
  });
  hip(g,-5,-1.13,25.9,16.01,7.94,3.38);
  hip(g,13.04,-1.37,10.03,16.79,7.94,2.19);
  const nave=block(-4.81,-1.37,26.31,9.57);
  storey(g,nave,'granite',7.94,14.84,wall=>{
    if (wall.edge.x<-17) roundel(g,wall,0,11.39,2.65,tier,false,true);
    else bays(wall.width,Math.ceil(wall.width/5.38),u=>arch(g,wall,tier,u,10.93,1.08,1.86,true));
    belt(wall,14.12);
    return true;
  });
  pitched(g,'tile','granite',-4.81,14.84,-1.37,26.31,9.57,3.18,true);
  g.box('lioz',-17.71,17.81,-1.37,.31,1.69,.31);
  g.box('lioz',-17.71,18.86,-1.37,.31,.31,1.15);
  const apse=block(14.78,-1.55,12.87,8.57);
  storey(g,apse,'granite',7.94,11.11,wall=>{
    bays(wall.width,3,u=>arch(g,wall,tier,u,8.42,.91,1.18,true));
    return true;
  });
  hip(g,14.78,-1.55,12.87,8.57,11.11,2.84);
  storey(g,tower,'granite',7.94,26.71,wall=>{
    if (wall.width<2.7) return false;
    for (const y of [10.37,16.39,21]) wall.panel('dark',0,y,.29,1.66,.15);
    balcony(wall,0,23.91,2.38,tier);
    belt(wall,25.99);
    return true;
  });
  parapet(g,tower,26.71,1.29,tier);
}

// Cathedral forecourt. Both arms are open below their long gabled
// roofs. The raised entrance faces the angle between the two runs.
export function braganca(g,{body},record,tier) {
  const centre=section(body,[0,3,4,14,15,16,17,18,19,20,21,22,23,24,25,26,33]);
  storey(g,centre,'granite',body.foot,11.3,wall=>{
    const {edge,width,panel}=wall;
    if (width<3.2) return false;
    const entrance=edge.z>32 && width>25;
    const count=entrance?7:Math.ceil(width/5.33);
    bays(width,count,(u,pitch)=>{
      const w=pitch*.52;
      if (entrance && Math.abs(u)<pitch*1.1) {
        archedBay(g,wall,'white','dark',u,.06,w,3.01,w*.41,[12,8,4][tier],.31);
        panel('white',u,.06,.17,3.01,.22);
        if (tier<2) panel('granite',u,2.77,w,.22,.21);
      }
      panel('white',u,4.24,w+.61,4.94,.134);
      panel('dark',u,4.58,w,4.24,.185);
      if (tier<2) panel('white',u,4.53,.17,4.36,.222);
      // Ember r5: granite sills under the upper lights of the forecourt arms.
      if (tier<2) panel('granite',u,3.96,w+.84,.28,.22);
      // Ember s0-r58: granite hood lintels over the upper lights
      // of the entrance front (near tier), and the sill course
      // under the upper lights also at the far tier.
      if (!tier && entrance) panel('granite',u,9.22,w+.84,.26,.22);
      if (tier===2) panel('granite',u,3.96,w+.84,.28,.22);
    });
    if (tier<2) panel('granite',0,body.foot+.32,width,.62,.22);
    for (const y of [9.97,10.66]) belt(wall,y,.32,'white');
    return true;
  });
  // Raised central volume, steep gable and recessed window above the doors.
  const nave=block(-6.75,8.84,39.12,40.86);
  storey(g,nave,'granite',11.3,15.58,wall=>{
    bays(wall.width,Math.ceil(wall.width/6.1),u=>{
      wall.panel('dark',u,12.12,2.77,2.13,.14);
      if (tier<2) wall.panel('white',u,11.8,3.2,.3,.2);
      // Ember s0-r58: white lintels over the nave lights on the
      // front wall (near tier) and the sill course at far tier.
      if (!tier && wall.edge.z>20) wall.panel('white',u,14.29,3.2,.26,.2);
      if (tier===2) wall.panel('white',u,11.8,3.2,.3,.2);
    });
    belt(wall,14.89,.44,'white');
    return true;
  });
  pitched(g,'tile','granite',-6.75,15.58,8.84,39.12,40.86,7.17);
  const back=block(-4,-24.12,30,24.57);
  storey(g,back,'granite',11.3,15.46,wall=>{
    bays(wall.width,5,u=>wall.panel('dark',u,11.68,.73,3.13,.124));
    belt(wall,14.87,.29,'white');
    return true;
  });
  pitched(g,'tile','granite',-4,15.46,-24.12,30,24.57,6.43);
  // Faceted rear volume between the choir and the eastern arcade.
  const facets=[[11.23,-32],[11.23,-16.2],[15.81,-13.93],
    [20.44,-17.24],[20.44,-30.46],[16.18,-34.2]];
  storey(g,{rings:[facets]},'granite',11.3,17.4,wall=>{
    bays(wall.width,Math.ceil(wall.width/3.3),u=>{
      wall.panel('dark',u,12.08,.76,4.15,.048);
      if (tier<2) wall.panel('white',u,12.08,.12,4.15,.17);
      if (tier<2) wall.panel('white',u,11.78,1.2,.3,.19);
    });
    belt(wall,16.67,.43,'white');
    return true;
  });
  for (const [i,[x,z]] of facets.entries()) {
    const [a,b]=facets[(i+1)%facets.length];
    triangle(g,'tile',[x,17.4,z],[a,17.4,b],[15.93,20.44,-23]);
  }
  const front=section(body,[0,1,2,3]);
  storey(g,front,'granite',body.foot,24.32,wall=>{
    const {edge,panel}=wall;
    if (edge.z<29 || edge.w<9) return false;
    for (const [base,h,w] of [[-2.67,6.43,6.25],[5.06,11.3,5.16]]) {
      panel('white',0,base,w+1.93,h+.86,.106);
      panel('dark',0,base+.43,w,h,.163);
      for (const s of [-1,1]) panel('granite',s*(w/2+.24),base+.24,.22,h+.45,.194);
      bays(w,tier===2?3:6,u=>panel('white',u,base+.43,.14,h,.246));
    }
    for (const u of [-3.21,0,3.21]) {
      panel('dark',u,18.43,2.42,4.53,.07);
      panel('white',u,20.44,.24,2.58,.18);
      panel('granite',u,19.37,1.34,1.59,.195);
      panel('white',u,19.21,1.69,.28,.24);
    }
    for (const u of [-4.78,-1.61,1.61,4.78]) {
      panel('white',u,17.82,.48,5.51,.25);
      if (!tier) panel('granite',u,17.63,.69,.32,.26);
    }
    // Ember r5: portal threshold, string course below the upper
    // storey and a sill course under the three upper lights.
    panel('granite',0,-2.7,4.6,.34,.27);
    panel('granite',0,16.44,wall.width*.94,.3,.24);
    panel('white',0,17.92,Math.min(12.6,wall.width*.8),.34,.22);
    belt(wall,23.61,.39,'white');
    return true;
  });
  cross(g,'white',12.79,27,29.52,2.89);
  const arms=[section(body,[4,5,6,7,8,9,10,11,12,13,14]),section(body,[26,27,28,29,30,31,32,33])];
  for (const [i,arm] of arms.entries()) {
    prism(g,'white',arm.rings,3.58,4.07);
    for (const e of facades(arm)) if (e.w>32) {
      bays(e.w-2,Math.ceil(e.w/6.11),u=>{
        e.box(g,'granite',u,body.foot,-.83,1.13,3.59-body.foot,1.15);
        if (tier<2) e.box(g,'white',u,3.01,-.83,1.49,.57,1.48);
        if (!tier) e.box(g,'white',u,-.28,-.83,1.31,.51,1.31);
      });
    }
    if (i) pitched(g,'tile','white',-24.65,4.07,68.59,3.97,71.77,1.61);
    else pitched(g,'tile','white',39.45,4.07,-20.4,46.3,11.29,2.37,true);
  }
}

// The toll road runs along local X, centred roughly one metre north of
// the tower axis. Interpolate both irregular jambs at every arch station.
export function ucanha(g,{body},record,tier) {
  const ring=body.rings[0],mid=-.91,r=2.27,spring=3.14,floor=6.18;
  for (const [lo,hi] of [[-8,mid-r],[mid+r,8]]) {
    prism(g,'sandstone',[planStrip(ring,1,lo,hi)],body.foot,floor);
  }
  const ends=z=>{
    const xs=ring.flatMap(([x,a],i)=>{
      const [u,b]=ring[(i+1)%ring.length];
      return (a>z)===(b>z)?[]:[x+(u-x)*(z-a)/(b-a)];
    });
    return xs.sort((a,b)=>a-b);
  };
  const n=steps(tier)*2;
  const cuts=Array.from({length:n+1},(_,i)=>mid-r*Math.cos(i*Math.PI/n));
  for (const [,z] of ring) if (Math.abs(z-mid)<r) cuts.push(z);
  cuts.sort((a,b)=>a-b);
  const at=z=>{
    const [x,u]=ends(z),y=spring+Math.sqrt(Math.max(0,r*r-(z-mid)**2));
    return [[x,y,z],[u,y,z],[x,floor,z],[u,floor,z]];
  };
  for (let i=1;i<cuts.length;i++) {
    const [a,b,c,d]=at(cuts[i-1]),[e,f,h,k]=at(cuts[i]);
    quad(g,'sandstone',a,b,f,e);
    quad(g,'sandstone',a,e,h,c);
    quad(g,'sandstone',f,b,d,k);
    if (tier<2) for (const s of [-1,1]) {
      const strip=(p,dy,dx)=>[p[0]+s*dx,p[1]+dy,p[2]];
      const p=s===1?a:f,q=s===1?e:b;
      const v=[strip(p,.04,.05),strip(q,.04,.05),strip(q,.45,.05),strip(p,.45,.05)];
      quad(g,'dark',...v);
      quad(g,'dark',v[3],v[2],strip(q,.45,0),strip(p,.45,0));
    }
  }
  // A continuous upper elevation spans the three survey segments
  // on the bridge side. Keep the stepped outline in the arch course.
  prism(g,'sandstone',body.rings,floor,floor+.29);
  const upper={rings:[[[-5.23,-5.34],[-5.48,4.93],...ring.slice(4)]]};
  storey(g,upper,'sandstone',floor+.29,17.41,wall=>{
    const {width,panel}=wall;
    if (width<6) return false;
    balcony(wall,0,10.17,3.54,tier,'sandstone');
    arch(g,wall,tier,0,7.23,1.02,1.59,false,'sandstone');
    belt(wall,13.91,.37,'sandstone');
    panel('dark',0,14.61,width-.63,2.1,.078);
    bays(width-.66,[15,9,5][tier],u=>panel('sandstone',u,14.61,.14,2.1,.16));
    return true;
  });
  hip(g,0,0,10.42,9.76,17.41,2.59,.04);
}

export function douro(g,{body},record,tier) {
  storey(g,body,'granite',body.foot,1.05,solid);
  storey(g,body,'theatreRose',1.05,8.17,wall=>{
    const {edge,width,panel}=wall;
    if (width<3.36) return false;
    const river=edge.z>17,street=edge.z<-15;
    const count=Math.max(1,Math.floor(width/3.96));
    bays(width,count,(u,pitch,i)=>{
      const entry=(river||street)&&i===Math.floor(count/2);
      for (const y of [2.28,5.25]) {
        if (entry && y<3) {
          const w=2.54;
          archedBay(g,wall,'granite','dark',u,1.29,w,2.41,1.01,[12,8,4][tier],.31);
          panel('granite',u,1.29,.17,2.43,.2);
          panel('granite',u,3.59,w,.17,.22);
          // Ember r5: dressed threshold step at the warehouse doors.
          panel('granite',u,1.06,3.3,.3,.26);
          continue;
        }
        const w=1.55,h=2.08;
        panel('granite',u,y-.16,w+.44,h+.31,.119);
        panel('dark',u,y,w,h,.166);
        // Ember r5: sills under the upper lights, lintels over the
        // ground-floor openings (near tier only).
        if (tier<2 && y>3) panel('granite',u,4.94,w+.62,.27,.2);
        if (!tier && y<3) panel('granite',u,4.4,w+.62,.24,.2);
        if (!tier) {
          panel('granite',u,y,.105,h,.2);
          panel('granite',u,y+h*.68,w,.106,.208);
        }
      }
      if ((river||street) && i%3===1) {
        panel('granite',u,4.93,2.79,.27,.25);
        panel('dark',u,6.01,2.65,.13,.254);
        bays(2.58,tier===2?3:7,v=>panel('dark',u+v,5.17,.085,.89,.24));
      }
    });
    // Ember r5: granite corner quoins on the river and street fronts
    // and a dentil course under the eaves belt (near tier only).
    if (river||street) for (const s of [-1,1])
      panel('granite',s*(width/2-.42),1.3,.84,6.1,.19);
    if (!tier) bays(width-2,Math.max(1,Math.ceil((width-2)/4.5)),u=>
      panel('granite',u,7.26,.52,.38,.24));
    belt(wall,7.64);
    return true;
  });
  // Independent north and river ranges with the exhibition hall between.
  hip(g,-1.23,-10.65,44.84,10.14,8.17,2.31);
  hip(g,-4.47,11.86,39.12,11.44,8.17,2.47);
  hip(g,31.21,-10.18,10.67,8.77,8.17,1.63);
  const hall=block(-2.01,.06,42.85,10.89);
  storey(g,hall,'dark',8.17,10.21,wall=>{
    bays(wall.width,Math.ceil(wall.width/[2.28,3.56,6.31][tier]),u=>wall.panel('granite',u,8.41,.2,1.56,.166));
    wall.panel('granite',0,8.28,wall.width,.24,.2);
    return true;
  });
  // Recess the modern roof of the exhibition hall between the tiled
  // ranges. Cross frames mark the old warehouse bay rhythm.
  prism(g,'dark',hall.rings,10.21,10.32);
  for (const z of [-5.16,5.28]) g.box('granite',-2.01,10.32,z,42.85,.38,.45);
  bays(42.85,9,(u,pitch)=>{
    g.box('granite',u-2.01,10.32,.06,.39,.38,9.99);
    if (tier<2) for (const sign of [-1,1]) {
      g.box('granite',u-2.01+sign*pitch*.25,10.32,.06,.14,.17,9.99);
    }
  });
}

export function pombeiro(g,{body},record,tier) {
  const church=section(body,[0,1,2,16,17,18,19,20,21,22,23]);
  // Step the front in behind the surveyed jambs for the carved portal.
  const west=p=>({rings:[p.rings[0].slice(0,1).concat([[-7.61,-18.48],[-7.61,-9.01]],p.rings[0].slice(2))]});
  prism(g,'granite',body.rings,body.foot,.04);
  storey(g,west(body),'granite',.04,8.12,wall=>{
    const {edge,width,panel}=wall;
    if (edge.x===-7.61) {
      arch(g,wall,tier,0,.51,3.54,3.56,false,'lioz');
      for (const u of [-3.61,-2.62,2.62,3.61]) panel('lioz',u,.52,.45,6.83,.24);
      belt(wall,7.36,.41,'lioz');
      // Ember r7: granite threshold and capitals at the west portal.
      if (tier < 2) {
        panel('lioz', 0, .12, 4.6, .3, .27);
        for (const u of [-3.61, 3.61]) panel('lioz', u, 5.9, .7, .3, .26);
      }
      // Ember s0 r71: inner pilaster capitals and a label band over
      // the west portal (near tier), kept at the middle tier.
      if (!tier) {
        for (const u of [-2.62, 2.62]) panel('lioz', u, 5.9, .62, .3, .25);
        panel('lioz', 0, 7.0, 5.4, .24, .25);
      }
      if (tier === 1) panel('lioz', 0, 7.0, 5.4, .24, .24);
      if (tier === 2) panel('lioz', 0, .12, 4.6, .26, .22);
      return true;
    }
    if (width<3.2 || edge.x>-8 && edge.z<-2.9) return false;
    bays(width,Math.max(1,Math.floor(width/4.61)),(u,pitch,i)=>{
      arch(g,wall,tier,u,1.22,1.92,1.92);
      panel('dark',u,5.05,1.34,2.19,.135);
      if (tier<2) panel('lioz',u,4.84,1.76,.22,.21);
      // Ember r7: lintel over the upper window and a pilaster on
      // each bay division of the convent walls.
      if (tier < 2) {
        panel('lioz', u, 7.24, 1.7, .2, .22);
        panel('lioz', u + pitch / 2 - .2, 1.22, .4, 6.1, .2);
      }
      // Ember s0 r71: pilaster capitals on the long convent walls
      // (middle tier) and a simplified far-tier sill.
      if (tier === 1 && width > 30 && i % 2 === 0) panel('lioz', u + pitch / 2 - .2, 6.72, .58, .4, .22);
      if (tier === 2) panel('lioz', u, 4.84, 1.7, .2, .2);
    });
    // Ember r7: plinth course at the foot of the convent walls and
    // dentils under the belt course on the long elevations.
    panel('lioz', 0, .16, width, .48, .25);
    if (!tier && width > 10) bays(width, Math.max(1, Math.round(width / 2.9)), u => panel('lioz', u, 7.08, .3, .3, .22));
    if (tier === 1 && width > 38) bays(width, Math.max(1, Math.round(width / 5.4)), u => panel('lioz', u, 7.08, .3, .3, .22));
    if (tier === 2 && width > 38) bays(width, Math.max(1, Math.round(width / 5.4)), u => panel('lioz', u, 7.08, .3, .3, .2));
    belt(wall,7.52,.38,'lioz');
    return true;
  });
  hip(g,-33.95,.4,51.57,6.21,8.12,2.11);
  hip(g,-50,6.19,19.5,6.11,8.12,1.88);
  hip(g,-35.96,22.94,8.16,38.26,8.12,2.53);
  hip(g,1.36,1.41,54.89,8.23,8.12,2.41);
  hip(g,21.52,15.95,13.44,20.86,8.12,3.27);
  storey(g,west(church),'granite',8.12,12.76,wall=>{
    if (wall.edge.x===-7.61) {
      roundel(g,wall,0,10.43,2.05,tier,false,true);
      // Ember r7: sill under the west rose window.
      if (tier < 2) wall.panel('lioz', 0, 8.12, 3.4, .26, .25);
      if (tier === 2) wall.panel('lioz', 0, 8.12, 3.4, .22, .2);
      return true;
    }
    if (wall.width<3.4) return false;
    bays(wall.width,Math.max(1,Math.floor(wall.width/5.24)),u=>arch(g,wall,tier,u,8.92,1.27,2.11));
    // Ember r7: sills under the church lancets and dentils under
    // the upper belt course.
    if (tier < 2) bays(wall.width, Math.max(1, Math.floor(wall.width / 5.24)), u => wall.panel('lioz', u, 8.66, 1.75, .24, .24));
    if (!tier && wall.width > 10) bays(wall.width, Math.round(wall.width / 2.6), u => wall.panel('lioz', u, 11.72, .3, .3, .22));
    // Ember s0 r71: alternating lancet lintels at the middle tier and
    // far-tier sills on the church lancets.
    if (tier === 1) bays(wall.width, Math.max(1, Math.floor(wall.width / 5.24)), (u, pitch, i) => {
      if (i % 2 === 0) wall.panel('lioz', u, 11.11, 1.75, .22, .22);
    });
    if (tier === 2) bays(wall.width, Math.max(1, Math.floor(wall.width / 5.24)), u => wall.panel('lioz', u, 8.66, 1.7, .22, .2));
    belt(wall,12.14,.36,'lioz');
    return true;
  });
  const nave=block(12.12,-13.75,39.34,10.21);
  storey(g,nave,'granite',12.76,15.06,wall=>{
    if (wall.width>15) bays(wall.width,6,u=>wall.panel('dark',u,13.01,1.15,1.47,.15));
    // Ember r7: sills under the nave lights.
    if (tier < 2 && wall.width > 15) bays(wall.width, 6, u => wall.panel('lioz', u, 12.8, 1.55, .21, .24));
    // Ember s0 r71: far-tier sills and middle-tier lintels on the
    // nave lights.
    if (tier === 1 && wall.width > 15) bays(wall.width, 6, u => wall.panel('lioz', u, 14.31, 1.55, .2, .22));
    if (tier === 2 && wall.width > 15) bays(wall.width, 6, u => wall.panel('lioz', u, 12.8, 1.5, .2, .2));
    belt(wall,14.57,.23,'lioz');
    return true;
  });
  pitched(g,'tile','granite',12.12,15.06,-13.75,39.34,10.21,3.06,true);
  hip(g,40.86,-13.16,17.33,10.97,12.76,2.57);
  for (const z of [-21.85,-5.75]) {
    const tower=block(-4.84,z,5.4,5.36);
    storey(g,tower,'granite',12.76,20.68,wall=>{
      arch(g,wall,tier,0,15.16,2.24,2.71,false,'lioz');
      for (const y of [14.37,19.87]) belt(wall,y,.46,'lioz');
      for (const s of [-1,1]) wall.panel('lioz',s*1.94,13.15,.42,6.83,.24);
      // Ember r7: sill under the belfry arch and corner quoins on
      // the twin towers.
      if (tier < 2) {
        wall.panel('lioz', 0, 14.9, 2.8, .26, .26);
        for (const s of [-1, 1]) wall.panel('lioz', s * (wall.width / 2 - .24), 13.05, .48, 7.4, .23);
      }
      // Ember s0 r71: keystone over the belfry arch (near and middle
      // tiers), a middle-tier string course and far-tier simplified
      // sill, keystone and corner strips.
      if (tier < 2) wall.panel('lioz', 0, 17.5, .38, .62, .24);
      if (tier === 1) wall.panel('lioz', 0, 17.62, wall.width * .72, .32, .23);
      if (tier === 2) {
        wall.panel('lioz', 0, 14.9, 2.6, .24, .2);
        wall.panel('lioz', 0, 17.5, .34, .55, .2);
        for (const s of [-1, 1]) wall.panel('lioz', s * (wall.width / 2 - .24), 13.05, .42, 7.4, .2);
      }
      return true;
    });
    turned(g,'granite',-4.84,20.68,z,[[0,2.68],[.62,2.34],[3.17,.23],[3.34,0]],8);
    cross(g,'dark',-4.84,25,z,1.29);
  }
}

// The synagogue faces Rua de Guerra Junqueiro on the short west side.
// Two concentric triangular bands on the stone panel above the main arch.
function star(g,wall,y,r) {
  for (const s of [-1,1]) {
    const at=(i,k,d)=>wall.at(Math.sin(i*2*Math.PI/3)*r*k,y+s*r*k*Math.cos(i*2*Math.PI/3),d);
    for (let i=0;i<3;i++) {
      const a=s>0?i:i+1,b=a+s,d=s>0?.048:.063;
      quad(g,'blue',at(a,1,d),at(a,.79,d),at(b,.79,d),at(b,1,d));
      for (const k of [1,.79]) {
        const [u,v]=k===1?[a,b]:[b,a];
        quad(g,'blue',at(u,k,d),at(v,k,d),at(v,k,.29),at(u,k,.29));
      }
    }
  }
}

export function kadoorie(g,{body},record,tier) {
  storey(g,body,'white',body.foot,12.87,wall=>{
    const {edge,width,panel}=wall;
    if (width<2.8) return false;
    if (edge.x<-16 && edge.w>9) {
      const centre=-edge.z/edge.dz;
      arch(g,wall,tier,centre,.49,4.27,5.08,false,'granite');
      for (const s of [-1,1]) {
        panel('granite',centre+s*2.88,.5,.49,7.08,.23);
        panel('dark',centre+s*3.47,2.13,.48,5.58,.13);
      }
      for (const sign of [-1,1]) {
        panel('granite',centre+sign*2.48,.52,.24,7.76,.18);
        panel('granite',centre+sign*2.66,7.57,.82,.39,.25);
      }
      panel('granite',centre,7.96,5.83,.29,.26);
      panel('blue',centre,1.13,3.76,3.74,.11);
      panel('granite',centre,1.11,.16,3.78,.21);
      if (tier<2) panel('granite',centre,4.87,4.18,.19,.23);
      star(g,{at:(u,...args)=>wall.at(centre+u,...args)},9.96,1.55);
      // Ember r8: granite threshold step under the entrance arch,
      // sills under the flanking lights and dentils under the
      // front granite band.
      panel('granite',centre,.18,3.4,.3,.26);
      for (const s of [-1,1]) panel('granite',centre+s*3.47,1.9,.95,.25,.25);
      if (tier<2) bays(5.83,7,u=>panel('granite',centre+u,7.62,.3,.3,.23));
      // Ember s0 r73: granite keystone over the main arch and base
      // blocks under the flanking pilasters.
      panel('granite',centre,7.44,.62,.46,.26);
      for (const s of [-1,1]) panel('granite',centre+s*2.88,.18,.78,.5,.25);
    } else {
      bays(width,Math.max(1,Math.floor(width/4.15)),(u,pitch,i)=>{
        arch(g,wall,tier,u,4.03,1.61,4.82,false,'granite');
        if (tier<2) panel('blue',u,4.17,1.34,4.52,.092);
        if (!tier) for (const y of [5.4,7.33]) panel('white',u,y,1.41,.13,.16);
        panel('dark',u,1.17,1.23,1.34,.12);
        // Ember r8: granite pilasters on the bay divisions, a sill
        // under the lower light and a hood lintel over the arch.
        if (tier<2) panel('granite',u-pitch/2+.22,.6,.4,8.9,.2);
        panel('granite',u,.92,1.65,.24,.23);
        if (tier<2) panel('granite',u,9.72,1.95,.22,.24);
        // Ember s0 r73: granite capitals on the long side bay
        // pilasters (nearer tiers), base blocks and far-tier hood
        // lintels.
        if (edge.w>20 && !tier && [1,2,4,5].includes(i))
          panel('granite',u-pitch/2+.22,9.2,.68,.52,.24);
        if (edge.w>20 && tier===1 && [1,5].includes(i))
          panel('granite',u-pitch/2+.22,9.2,.68,.52,.24);
        if (edge.w>20 && tier===1 && i===1)
          panel('granite',u-pitch/2+.22,.25,.66,.45,.24);
        if (edge.w>20 && tier===2) panel('granite',u,9.72,1.95,.22,.24);
      });
      // Ember r8: dentils under the eaves belt on the side fronts.
      if (!tier) bays(width,Math.max(3,Math.floor(width/4.6)),
        u=>panel('granite',u,11.6,.3,.32,.23));
    }
    belt(wall,11.97,.47);
    belt(wall,.15,.29);
    return true;
  });
  for (const z of [-5.37,5.41]) {
    const flank=block(-14.51,z,4.7,3.07);
    storey(g,flank,'white',12.87,14.18,wall=>{
      if (wall.width<2) return false;
      wall.panel('blue',0,13.27,wall.width,.46,.075);
      if (tier<2) bays(wall.width,4,u=>wall.panel('white',u,13.27,.14,.46,.18));
      // Ember r8: granite sill course under the turret drum lights.
      wall.panel('granite',0,13.02,wall.width,.24,.22);
      return true;
    });
    prism(g,'granite',flank.rings,14.18,14.55);
    turned(g,'white',-14.51,14.55,z,[[0,1.39],[.24,1.39],[.72,1.16],
      [1.01,.71],[1.17,0]],steps(tier)*2);
  }
  turned(g,'granite',.78,12.87,0,[[0,5.65],[.63,5.65],[1.68,4.84],[2.67,2.81],[3.13,0]],steps(tier)*3);
}

export function lanhoso(g,{body},record,tier) {
  // Retain the courtyard hole and the two small projections of the west gate.
  foundedStorey(g,body,'granite',body.foot,3.54,wall=>{
    if (wall.edge.x<-9.61 && wall.edge.x>-9.75 && wall.edge.z>4 && wall.edge.z<5) {
      arch(g,wall,tier,0,-.31,1.08,2.32,true);
      return true;
    }
    if (wall.width<3 || wall.edge.z>7) return false;
    belt(wall,2.94);
    if (tier<2) bays(wall.width,Math.ceil(wall.width/4),u=>wall.panel('dark',u,1,.21,1.09,.154));
    return true;
  });
  // Keep the terminal keep and both gate towers clear of the lower run.
  const sides=facades(body).filter((e,j)=>j<8 || j>17);
  parapet(g,body,3.54,.92,tier,false,sides);
  const keep=block(-1.86,12.72,10.3,8.74);
  storey(g,keep,'granite',3.54,9.79,wall=>{
    if (wall.edge.z<9) arch(g,wall,tier,0,3.9,1.52,1.93,true);
    else wall.panel('dark',0,6.23,.31,1.67,.16);
    wall.panel('dark',0,8.69,wall.width,.28,.046);
    bays(wall.width,Math.ceil(wall.width/1.53),u=>{
      wall.panel('granite',u,8.36,.51,.77,.24);
      if (!tier) wall.panel('granite',u,8.18,.34,.19,.16);
    });
    for (const sign of [-1,1]) {
      wall.panel('granite',sign*(wall.width/2-.32),3.83,.61,4.73,.19);
    }
    belt(wall,9.13);
    return true;
  });
  parapet(g,keep,9.79,1.21,tier);
  hip(g,-1.86,12.72,7.34,6.92,9.79,1.71,.05);
  // Narrow 18 m flagstaff identified separately in the building parts.
  prism(g,'iron',block(2.84,16.33,.084,.084).rings,9.77,18);
  for (const z of [1.71,7.43]) {
    const turret=block(-11.81,z,3.39,2.59);
    storey(g,turret,'granite',3.54,5,wall=>{
      if (wall.edge.x>-13) return false;
      wall.panel('dark',0,3.86,.34,.72,.08);
      if (tier<2) belt(wall,4.61,.17);
      return true;
    });
    parapet(g,turret,5,.76,tier);
  }
}
