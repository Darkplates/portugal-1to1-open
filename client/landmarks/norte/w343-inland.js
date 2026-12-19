import { cross, prism, quad, ringRoof, triangle } from './geometry.js';
import { facades } from './wave4-architecture.js';
import { archedBay, bays, block, storey } from './w343-recesses.js';
import { hip, turned } from './w343-orders.js';
import { roundel } from './w343-squares.js';

const steps=tier=>[12,8,4][tier];
function opening(g,wall,tier,u,y,w,h,trim='granite',pointed=false) {
  archedBay(g,wall,trim,'dark',u,y,w,h,w*.51,steps(tier),.25,pointed);
  if (tier<2) wall.panel(trim,u,y-.22,w+.74,.23,.234);
  if (!tier && y>5) wall.panel(trim,u,y,.12,h+.18,.187);
}

function belfry(g,x,z,size,base,top,tier,trim) {
  const pair=size>6;
  storey(g,block(x,z,size,size),'granite',base,top,wall=>{
    const {width,panel}=wall;
    for (const sign of pair?[-1,1]:[0]) {
      const u=sign*1.14;
      opening(g,wall,tier,u,top-5.8,pair?1.57:2,3.54,trim,pair);
      panel(trim,u,top-2.51,.19,1.08,.157);
      panel(trim,u,top-3.42,.84,.94,.171);
      panel(trim,u,top-3.63,1.11,.22,.187);
    }
    for (const y of [base+.36,top-6.64,top-.69]) panel(trim,0,y,width,.42,.26);
    for (const s of [-1,1]) panel(trim,s*(width/2-.23),base+.38,.45,top-base-.96,.24);
    if (pair) {
      opening(g,wall,tier,0,base+2.35,1.38,4.28,trim,true);
      if (tier<2) panel(trim,0,base+8.08,width,.39,.24);
    }
    // Ember s0 r53 (São Bento belfry only): near-tier dentil
    // row under the belfry top band.
    if (!tier && size<6) bays(width,3,u=>panel(trim,u,top-1.02,.26,.26,.22));
    // Ember s0 r56 (paired belfries only): near-tier dentil row
    // under the belfry top band, matching the São Bento treatment.
    if (!tier && size>6) bays(width,3,u=>panel(trim,u,top-1.02,.26,.26,.22));
    return true;
  });
  const cap=block(x,z,size+.32,size+.32);
  prism(g,trim,cap.rings,top,top+.44);
  for (const a of [-1,1]) for (const b of [-1,1]) {
    const r=size/2-.41;
    turned(g,trim,x+a*r,top+.44,z+b*r,[[0,.41],[.86,.34],[pair?3.7:1.55,0]],steps(tier));
  }
}

// West front of the pilgrimage church, three portals below a single bell tower.
export function bento(g,{body},{heightM:h},tier=0) {
  storey(g,body,'granite',body.foot,11.38,wall=>{
    const {edge,width,panel}=wall;
    if (width<3) return false;
    if (edge.x<-19) {
      for (const i of [-1,0,1]) {
        opening(g,wall,tier,i*3.79,3.18,2.38,2.51,'white');
        opening(g,wall,tier,i*3.79,7.88,1.31,1.63,'white');
        // Ember r6: granite threshold step under each west portal.
        if (tier<2) panel('granite',i*3.79,2.88,2.9,.3,.27);
      }
      // Three upper bays share a deep sill line above the entrance.
      panel('white',0,7.19,width,.35,.23);
      panel('granite',0,6.83,width,.36,.27);
      for (const u of [-3.79,0,3.79]) {
        panel('white',u,7.71,2.38,.21,.24);
        panel('dark',u,8.52,2.37,.11,.25);
        bays(2.28,tier===2?3:7,v=>panel('dark',u+v,7.91,.083,.62,.22));
        if (tier<2) panel('white',u,5.57,2.31,.14,.18);
      }
      for (const u of [-5.7,-1.89,1.89,5.7]) panel('white',u,3.21,.47,7.76,.21);
      // Ember s0 r53: white capital blocks on the west pilaster
      // strips, granite impost blocks at the portal springs and a
      // dentil row under the west top band.
      for (const u of [-5.7,-1.89,1.89,5.7]) panel('white',u,10.15,.68,.35,.24);
      if (!tier) for (const i of [-1,0,1]) for (const s of [-1,1])
        panel('granite',i*3.79+s*1.35,5.5,.5,.3,.26);
      if (tier<2) bays(width,7,u=>panel('white',u,10.28,.3,.3,.23));
    } else {
      bays(width,Math.max(1,Math.floor(width/4.3)),(u,pitch)=>{
        opening(g,wall,tier,u,5.87,1.4,2.42,'white');
        // Ember r6: granite buttress strip on each side bay division.
        if (tier<2) panel('granite',u-pitch/2+.28,body.foot,.55,10.9-body.foot,.26);
        // Ember s0 r53: white lintel over each side opening and a
        // granite capital on each buttress strip (nearer tiers).
        panel('white',u,9.08,2.1,.22,.24);
        if (tier<2) panel('granite',u-pitch/2+.28,10.15,.7,.4,.26);
      });
      // Ember s0 r53: near-tier dentil row under the side top band.
      if (!tier) bays(width,Math.max(2,Math.round(width/7)),u=>panel('white',u,10.28,.3,.3,.23));
      // Ember r6: granite plinth course along the side and east walls.
      panel('granite',0,body.foot,width,.55,.26);
      if (tier<2) panel('white',0,4.77,width,.31,.16);
    }
    panel('white',0,10.66,width,.48,.25);
    return true;
  });
  // Separate the nave, transverse range and faceted sanctuary.
  const r=body.rings[0];
  ringRoof(g,[r[1],r[2],r[3],r[4],r[5]],1,0,11.38,3.24);
  ringRoof(g,[r[0],r[1],r[5],r[6],r[7],r[8],r[15],r[16],r[17]],0,7.9,11.38,3.68);
  ringRoof(g,r.slice(8,16),1,.25,11.38,2.37);
  belfry(g,-16.68,0,5.43,11.38,21.36,tier,'white');
  // Ember r6: slit lights with granite sills on the bell tower shaft,
  // seated through the recessed shaft wall.
  if (tier<2) {
    g.box('dark',-19.255,12.5,0,.3,1.6,.55);
    g.box('granite',-19.28,12.28,0,.5,.22,1.0);
    g.box('dark',-16.68,12.5,2.565,.55,1.6,.34);
    g.box('granite',-16.68,12.28,2.62,1.0,.22,.5);
  }
  // Ember s0 r53: matching slit lights with granite sills on
  // the east and north shaft faces (near tier).
  if (!tier) {
    g.box('dark',-14.12,12.5,0,.3,1.6,.55);
    g.box('granite',-14.02,12.28,0,.5,.22,1.0);
    g.box('dark',-16.68,12.5,-2.62,.55,1.6,.34);
    g.box('granite',-16.68,12.28,-2.62,1.0,.22,.5);
  }
  turned(g,'granite',-16.68,21.8,0,[[0,2.58],[.67,2.3],[1.77,.92],[2.12,.87],[3.1,.19],[3.17,0]],steps(tier)*2);
  cross(g,'dark',-16.68,h,0,1.31);
}

// The transverse front and lower aisles follow the irregular cross plan.
export function torcato(g,{body},{heightM:h},tier=0) {
  storey(g,body,'granite',body.foot,12.58,wall=>{
    const {edge,width,panel}=wall;
    if (width<3.6) return false;
    if (edge.z>29) {
      for (const x of [-12.97,-6,0.2,6,12.97]) {
        const u=(x-edge.x)/edge.dx;
        if (Math.abs(u)>width/2) continue;
        const main=Math.abs(x)<1;
        opening(g,wall,tier,u,.24,main?3.5:2.33,main?5.4:3.72,'lioz',true);
        opening(g,wall,tier,u,8.16,1.52,2.1,'lioz',true);
        // Ember r9: lioz threshold steps at the portals and
        // lintels over the upper front openings.
        if (tier<2) {
          panel('lioz',u,.02,(main?3.5:2.33)+.9,.24,.26);
          panel('lioz',u,10.3,2.2,.22,.24);
        }
        // Ember s0 r56: lioz impost blocks at the portal springs.
        if (tier<2) for (const s of [-1,1])
          panel('lioz',u+s*(main?2.0:1.35),main?5.2:3.55,.45,.3,.25);
        // Ember s0 r73: dressed lioz keystones over every portal.
        const apex = .24 + (main?5.4:3.72) + (main?3.5:2.33)*.51;
        panel('lioz',u,apex-.12,main?.64:.5,main?.5:.42,.26);
      }
      // Ember r9: lioz pilaster strips between the front portals.
      // Ember s0 r56: capital blocks on those pilasters (nearer
      // tiers) and a dentil row under the front top band, spaced
      // sparse in the far tier.
      for (const x of [-9.5,-2.9,3.1,9.5]) {
        const u=(x-edge.x)/edge.dx;
        if (Math.abs(u)>=width/2) continue;
        if (tier<2) {
          panel('lioz',u,.21,.5,11.4,.24);
          panel('lioz',u,10.95,.75,.4,.25);
        }
        // Ember s0 r73: lioz base blocks under the front pilasters
        // on every tier, with capitals at the far tier.
        panel('lioz',u,.21,.78,.52,.25);
        if (tier===2) panel('lioz',u,10.95,.7,.38,.25);
      }
      // Ember s0 r73: lioz quoin strips closing both front corners.
      if (tier<2) for (const s of [-1,1]) panel('lioz',s*(width/2-.3),.21,.52,11.3,.23);
      if (tier<2) bays(width,tier?6:11,u=>panel('lioz',u,11.15,.3,.3,.23));
      if (tier===2) bays(width,5,u=>panel('lioz',u,11.15,.3,.3,.23));
    } else {
      bays(width,Math.max(1,Math.floor(width/4.64)),(u,pitch,i)=>{
        opening(g,wall,tier,u,4.2,1.87,4.37,'lioz',true);
        if (tier<2) panel('lioz',u-pitch/2+.24,.21,.46,11.38,.26);
        // Ember s0 r73: lioz bay pilasters on the rear and side
        // walls at the far tier, with capitals on alternate bays.
        if (tier===2) {
          panel('lioz',u-pitch/2+.24,.21,.5,11.38,.25);
          if (i%2===0) panel('lioz',u-pitch/2+.24,10.95,.72,.4,.25);
        }
        // Ember s0 r56: lioz lintel over each side opening and a
        // capital on each bay pilaster (nearer tiers, lintels
        // spaced in the far tier), with a centre mullion in each
        // side light (near tier).
        if (tier<2) {
          panel('lioz',u,8.85,2.4,.22,.24);
          panel('lioz',u-pitch/2+.24,10.95,.7,.4,.25);
        }
        if (!tier) panel('lioz',u,4.2,.14,4.37,.18);
        if (tier===2 && i%2===0) panel('lioz',u,8.85,2.4,.22,.24);
      });
    }
    for (const y of [2.77,11.7]) if (edge.z<29 || y>10) panel('lioz',0,y,width,.46,.24);
    // Ember r9: lioz plinth course on the side and rear walls.
    if (edge.z<29) panel('lioz',0,.3,width,.5,.26);
    return true;
  });
  hip(g,.23,-19.94,27.35,16.91,12.58,4.6);
  hip(g,.43,-5.51,37.83,11.03,12.58,4.87);
  hip(g,-.45,10.36,22.17,20.06,12.58,3.8);
  const nave=block(0,3.4,16.8,51.57);
  storey(g,nave,'granite',12.58,20.88,wall=>{
    const {edge,width,panel}=wall;
    if (edge.z>29) {
      roundel(g,wall,0,15.41,1.31,tier,false,true);
      bays(width,9,u=>{
        opening(g,wall,tier,u,17.57,.91,1.48,'lioz');
        // Ember r9: lioz lintels over the upper front lights.
        if (tier<2) panel('lioz',u,19.1,1.5,.2,.24);
      });
      for (const u of [-3.34,3.34]) {
        opening(g,wall,tier,u,13.43,1.23,2.52,'lioz',true);
        // Ember r9: lintel over the inner front lancet.
        if (tier<2) panel('lioz',u,15.99,1.8,.2,.24);
      }
      for (const u of [-6.4,6.4]) {
        opening(g,wall,tier,u,13.3,1.62,4.32,'lioz',true);
        // Ember r9: lintel over the outer front lancet.
        if (tier<2) panel('lioz',u,17.66,2.2,.2,.24);
      }
      // Ember r9: lioz sill course under the west rose.
      if (tier<2) panel('lioz',0,13.82,3.4,.22,.25);
      // Ember s0 r56: lioz rose jambs (all tiers) and pilaster
      // strips between the inner and outer front lancets.
      for (const s of [-1,1]) panel('lioz',s*1.6,14.35,.35,2.4,.24);
      if (tier<2) for (const s of [-1,1]) panel('lioz',s*4.9,13.43,.4,4.32,.23);
      // Ember s0 r73: lioz keystones over the paired inner nave
      // lancets and a crest block above the rose.
      for (const s of [-1,1]) panel('lioz',s*3.34,16.3,.56,.46,.26);
      panel('lioz',0,16.82,.76,.5,.26);
    } else bays(width,Math.ceil(width/5.33),(u,pitch,i)=>{
      opening(g,wall,tier,u,16.33,1.53,2.31,'lioz',true);
      // Ember r9: lioz pilasters on the upper nave bay divisions.
      if (tier<2) panel('lioz',u-pitch/2+.24,12.7,.42,7.6,.22);
      // Ember s0 r56: lioz lintel over each upper side light and
      // an impost block on each bay pilaster at sill level
      // (nearer tiers, lintels spaced in the far tier).
      if (tier<2) panel('lioz',u,18.9,2.1,.22,.24);
      if (!tier) panel('lioz',u-pitch/2+.24,15.9,.65,.35,.24);
      if (tier===2 && i%2===0) panel('lioz',u,18.9,2.1,.22,.24);
    });
    // Ember r9: dentils under the upper nave band.
    if (tier<2) bays(width,Math.max(3,Math.floor(width/1.35)),
      u=>panel('lioz',u,19.78,.3,.3,.23));
    // Ember s0 r56: sparse far-tier dentils under the same band.
    if (tier===2) bays(width,Math.max(2,Math.floor(width/3)),
      u=>panel('lioz',u,19.78,.3,.3,.23));
    panel('lioz',0,20.18,width,.38,.26);
    return true;
  });
  ringRoof(g,nave.rings[0],0,0,20.88,6.2);
  cross(g,'dark',0,28.52,28.72,1.61);
  for (const x of [-13.12,12.8]) {
    const z=25.32;
    belfry(g,x,z,7.14,12.58,32.46,tier,'lioz');
    turned(g,'granite',x,32.9,z,[[0,3.48],[1.28,3.28],[2.65,2.85],[14.65,.43],[15.46,.27],[15.57,0]],8);
    cross(g,'dark',x,h,z,1.72);
  }
}

// Pentagonal merlons above the keep. Each one follows its own wall.
function battlements(g,part,top,keep,tier) {
  for (const edge of facades(part)) {
    if (edge.w<2.1) continue;
    bays(edge.w-1.42,Math.ceil((edge.w-1.42)/2.14),(u,pitch)=>{
      const w=pitch*.61;
      const base=[[-1,-.72],[-1,-.02],[1,-.02],[1,-.72]].map(([s,d])=>edge.at(u+s*w/2,d));
      prism(g,'granite',[base],top,top+(keep ? .97:.84));
      if (keep) {
        const profile=d=>[-1,0,1].map(s=>{
          const [x,z]=edge.at(u+s*w/2,d);
          return [x,top+(s ? .97:1.45),z];
        });
        const [a,b,c]=profile(-.02),[p,q,r]=profile(-.72);
        triangle(g,'granite',a,c,b);
        triangle(g,'granite',p,q,r);
        quad(g,'granite',a,b,q,p);
        quad(g,'granite',b,c,r,q);
      }
    });
  }
}

export function montalegre(g,{body,towers},record,tier=0) {
  // The mapped outer ring includes the projecting towers. Close the
  // wall behind them and leave the central courtyard open to terrain.
  const curtain={rings:[[1,2,3,4,5,6,9,10,11,14,15,16,19,20,21,22,23,24,25,26,27]
    .map(i=>body.rings[0][i]),[[-15,-6],[-9,-15],[-4,-13],[9,-13],[12,-9],
    [14,3],[12,12],[8,16],[0,16],[-8,10],[-14,4]]]};
  storey(g,curtain,'granite',body.foot,8.48,wall=>{
    const {edge,width,panel}=wall;
    if (width<3 || edge.x>-14 && edge.x<13 && edge.z>-13 && edge.z<13) return false;
    if (edge.x>16 && edge.z>5) opening(g,wall,tier,0,.24,2.83,3.54,'granite',true);
    else if (tier<2) panel('dark',0,4.35,.27,1.53,.145);
    panel('granite',0,7.61,width,.48,.26);
    return true;
  });
  battlements(g,{rings:[curtain.rings[0]]},8.48,false,tier);
  towers.forEach((tower,i)=>{
    const top=[25.55,13.8,13.8,20.5][i];
    // Step the walkway down behind the surveyed tower rim.
    const corners=tower.rings[0];
    const centre=[0,1].map(k=>corners.reduce((sum,p)=>sum+p[k],0)/corners.length);
    const inner=corners.map(p=>p.map((v,k)=>centre[k]+(v-centre[k])*.67)).reverse();
    storey(g,{rings:[corners,inner]},'granite',top-.71,top,()=>false);
    storey(g,tower,'granite',body.foot,top-.71,wall=>{
      const {edge,width,panel}=wall;
      if (width<2) return false;
      if (i===2 && edge.z>17) {
        // Circular dial with a stone bezel on the clock tower.
        const n=steps(tier)*3;
        const at=(i,r,d)=>wall.at(Math.cos(2*Math.PI*i/n)*r,10.33+Math.sin(2*Math.PI*i/n)*r,d);
        for (let j=0;j<n;j++) {
          triangle(g,'white',wall.at(0,10.33,.16),at(j,1.19,.16),at(j+1,1.19,.16));
          quad(g,'granite',at(j,1.19,.16),at(j,1.43,.05),at(j+1,1.43,.05),at(j+1,1.19,.16));
          quad(g,'granite',at(j,1.43,.05),at(j,1.43,.29),at(j+1,1.43,.29),at(j+1,1.43,.05));
        }
        panel('dark',0,10.26,.14,.95,.18);
        panel('dark',.33,10.26,.72,.15,.19);
      } else {
        for (let y=4.15;y<top-3;y+=5.82) panel('dark',0,y,.31,1.67,.17);
      }
      if (!i && width>5) {
        for (const s of [-1,1]) opening(g,wall,tier,2.37*s,17.1,1.06,1.89,'granite',true);
        bays(width,Math.ceil(width/1.49),u=>{
          panel('dark',u,23.18,.67,.91,.06);
          if (tier<2) panel('granite',u+.43,22.64,.42,1.68,.243);
          if (!tier) panel('granite',u+.43,22.39,.31,.3,.198);
        });
      }
      if (i===3 && width>6) {
        opening(g,wall,tier,-1.81,14.14,1.47,2.16,'granite',true);
        panel('granite',-1.81,13.71,2.48,.41,.24);
      }
      panel('granite',0,top-1.38,width,.47,.26);
      return true;
    });
    battlements(g,tower,top,!i,tier);
  });
}

// The long slot in the survey is the access ramp. No roof crosses it.
export function coa(g,{body},{heightM:h},tier=0) {
  // Cut the visitor descent into the terrace. The opposite long sides
  // admit light to the foyer through glazing below the skyline.
  const slot=[[8,-3],[8,-10],[39,-17],[39,-3]];
  const deck=h-1.77;
  storey(g,{rings:[...body.rings,slot]},'schist',deck,h,()=>false);
  prism(g,'dark',[slot.slice().reverse()],deck,deck+.11);
  for (const i of [1,3]) {
    const [x,z]=slot[i],[u,v]=slot[(i+1)%4];
    const at=(t,y)=>[x+t*(u-x),y,z+t*(v-z)+(i===1?.06:-.06)];
    bays(.7,tier===2?3:8,(a,w,i)=>{
      const l=.5+a-w*.45,r=.5+a+w*.45;
      quad(g,'glass',at(l,deck+.11),at(r,deck+.11),at(r,h-.29),at(l,h-.29));
      // Ember s0-r51: dark mullions on the slot glazing (near tier).
      if (!tier && i%2===0) { const [mx,,mz]=at(a+.5,0); g.box('dark',mx,deck+.11,mz,.16,h-deck-.4,.16); }
    });
  }
  for (let i=0;i<8;i++) {
    g.box('schist',8.5+i,deck+.11,-6.49,1,1.66*(1-i/8),6.95);
  }
  storey(g,body,'schist',body.foot,deck,wall=>{
    const {edge,width,panel}=wall;
    if (width<6) return false;
    const valley=edge.x>40;
    const entry=edge.x>30 && edge.x<40;
    if (entry) {
      panel('dark',0,.17,width*.92,4.62,.06);
      bays(width*.82,5,(u,pitch,i)=>{
        panel('glass',u,.29,pitch-.17,4.32,.1);
        // Ember s0-r51: schist fins between the entrance lights.
        if (tier<2 && i) panel('schist',u-pitch/2,.29,.22,4.32,.2);
      });
      if (tier<2) panel('schist',0,4.86,width*.82,.3,.24);
      if (!tier) panel('schist',0,-.05,width*.5,.24,.26);
    } else if (valley) {
      for (const [u,y,w,d] of [[-19,2.21,14,1.18],[-3,1.43,6,2.06],[15,3.77,22,1.36]]) {
        panel('dark',u,y,w,d,.065);
        if (tier<2) bays(w,Math.ceil(w/3.2),(a,p)=>panel('glass',u+a,y+.13,p-.14,d-.26,.1));
        // Ember s0-r51: segmented schist sills under the valley
        // lights (nearer tiers) and lintels above them (near tier).
        if (tier<2) bays(w+.3,Math.ceil((w+.3)/5),(a,p)=>panel('schist',u+a,y-.24,p-.15,.2,.22));
        if (!tier) bays(w+.3,Math.ceil((w+.3)/5),(a,p)=>panel('schist',u+a,y+d+.06,p-.15,.2,.22));
      }
      if (!tier) for (const u of [-9,2]) panel('schist',u,.8,.5,5.6,.18);
    } else if (edge.z<0) {
      for (const [u,w] of [[-46,18],[-26,8],[-11,13],[15,6]]) {
        panel('dark',u,4.46,w,1.07,.08);
        // Ember s0-r51: segmented schist sills and lintels for
        // the south slit lights.
        if (tier<2) bays(w+.4,Math.ceil((w+.4)/7),(a,p)=>panel('schist',u+a,4.24,p-.15,.2,.22));
        if (!tier) bays(w+.4,Math.ceil((w+.4)/7),(a,p)=>panel('schist',u+a,5.6,p-.15,.2,.22));
      }
    }
    // Shallow formwork bands over mineral-coloured concrete.
    if (tier<2) {
      bays(width,Math.ceil(width/(tier?11:5)),(u,p,i)=>{
        const y=5.61+(i%3)*.23;
        panel('schist',u,y,p-.08,.49,.11+.06*(i%3));
        if (!tier) panel('schist',u,.28,p-.07,.82,.08+.04*(i%4));
      });
    }
    panel('schist',0,6.64,width,.39,.25);
    // Ember s0-r51: schist dentils under the top band on the
    // valley and south fronts (near tier), and a continuous
    // schist plinth course at the foot of the long walls.
    if (!tier && (valley || edge.z<0)) bays(width,Math.ceil(width/10.5),u=>panel('schist',u,6.2,.34,.34,.2));
    if (width>20) panel('schist',0,.02,width,.26,.26);
    return true;
  },'schist',()=>.82);
}
