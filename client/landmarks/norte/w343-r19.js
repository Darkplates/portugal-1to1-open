import { pitched, prism, quad, triangle } from './geometry.js';
import { facades } from './wave4-architecture.js';
import { archedBay, bays, block, storey } from './w343-recesses.js';
import { balcony, finial, hip, sash, turned } from './w343-orders.js';
import { pediment } from './w343-sanctuaries.js';
import { roundel } from './w343-squares.js';

const steps=tier=>[12,8,4][tier];
const solid=()=>false;
const belt=({panel,width},y,h,key='granite')=>panel(key,0,y,width,h,.232);
const radial=(x,z,r,n)=>[Array.from({length:n},(_,i)=>{
  const a=i*Math.PI*2/n;
  return [x+r*Math.sin(a),z+r*Math.cos(a)];
})];

// The municipal tower has two different shoulder heights and a short,
// near-cylindrical crown. Keep both service notches in the end walls.
export function lidador(g,{body,secondary:[wing,crown]},record,tier) {
  storey(g,body,'iron',body.foot,4.84,wall=>{
    if (wall.width<.56) return false;
    wall.panel('glass',0,.32,wall.width,3.58,.058);
    // Ember r10: iron entrance canopy fascia and posts over the
    // glazed end facets, kept inside the surveyed wall plane.
    if (tier<2 && Math.abs(wall.edge.z)>14) {
      wall.panel('iron',0,4.32,wall.width*.72,.16,.27);
      for (const s of [-1,1]) wall.panel('iron',s*wall.width*.3,.16,.12,4.16,.24);
    }
    // Ember s1-r70: framed double-door bays on the wide street facets
    // and a continuous iron transom band across the lobby glazing.
    if ((!tier || tier===2) && Math.abs(wall.edge.z)>14 && wall.width>2) {
      const u=Math.min(1.0,wall.width*.24);
      if (tier<2) for (const o of [-u,0,u]) wall.panel('iron',o,.16,.10,3.18,.19);
      else wall.panel('iron',0,.16,.11,3.18,.19);
      wall.panel('iron',0,2.55,wall.width*.62,.11,.19);
    }
    if (!tier) wall.panel('iron',0,3.73,wall.width*.86,.10,.17);
    // Ember s2 r74: iron base plinth beneath the lobby glazing on the
    // wide entrance facets (near and far tiers), with paired iron
    // corbel brackets under the entrance canopy (near tier).
    if (Math.abs(wall.edge.z)>14) {
      if (tier!==1) wall.panel('iron',0,.06,wall.width,.2,.26);
      if (!tier) {
        if (wall.width>2) for (const s of [-1,1])
          wall.panel('iron',s*wall.width*.16,3.94,.16,.38,.25);
        else wall.panel('iron',0,3.94,wall.width*.5,.38,.25);
      }
    }
    return true;
  });
  storey(g,body,'blue',4.84,77,wall=>{
    const {edge,width,panel}=wall;
    if (width<.4 || Math.abs(edge.z)>16.3) return false;
    const stride=[1,2,4][tier];
    // One mullion at each facet. Keep all 20 horizontal spandrels
    // through middle distance so the scale still reads across the square.
    for (let j=0;j<20;j+=tier===2?2:1) {
      panel('glass',0,5.13+j*3.58,width,tier===2?6.25:2.91,.068);
    }
    const divisions=Math.ceil(width/(1.56*stride));
    bays(width,divisions,(u,pitch)=>{
      panel('iron',u-pitch/2+.065,5.08,.125,71.62,.175);
    });
    if (!tier) for (let j=1;j<20;j++) belt(wall,4.97+j*3.58,.13,'iron');
    // Ember r10: sparser iron spandrel belts at the middle tier
    // and iron corner fins on every facet end.
    if (tier===1) for (let j=2;j<20;j+=6) belt(wall,4.97+j*3.58,.15,'iron');
    for (const s of [-1,1]) panel('iron',s*(width/2-.05),5.08,.18,71.62,.19);
    if (Math.abs(edge.z)>14) panel('white',0,5.09,.21,71.62,.189);
    // Ember s1-r70: iron glazing transoms across the lower floor bands,
    // adding a horizontal scale to the curtain wall at street range.
    const floors=tier===2 ? [0,2,4,6] : tier===1 ? [0] : [0,1,2];
    for (const j of floors) {
      if (tier===2 && width<=2.2) continue;
      const y=5.13+j*3.58;
      panel('iron',0,y+(tier===2?3.05:1.45),width,.085,.145);
    }
    return true;
  },'iron',e=>Math.abs(e.z)>14 ? .58:.18,.4);
  prism(g,'glass',wing.rings,77,81.57);
  prism(g,'white',wing.rings,81.57,82);
  let start=77;
  for (const y of [83.23,87.36]) {
    prism(g,'blue',crown.rings,start,y);
    prism(g,'white',crown.rings,y,y+.18);
    start=y+.18;
  }
  prism(g,'blue',crown.rings,start,91.46);
  prism(g,'iron',crown.rings,91.46,92);
  for (const edge of facades(crown)) if (edge.w>.4 && tier<2) {
    edge.box(g,'iron',0,82,-.052,.075,9.46,.079);
    // Ember r10: iron crown rails and mullions on every facet.
    if (!tier) {
      edge.box(g,'iron',0,84.6,-.05,edge.w*.82,.16,.08);
      edge.box(g,'iron',0,86.4,-.05,edge.w*.82,.16,.08);
      for (const s of [-1,1]) edge.box(g,'iron',s*edge.w*.25,82,-.05,.11,9.46,.08);
    }
  }
}

// Freixo. The surveyed palace ends at the junction with the later east
// addition. The Douro elevation drops a full storey below the court.
export function freixoPalace(g,{body},record,tier) {
  storey(g,body,'granite',body.foot,1.96,wall=>{
    if (wall.width<3) return false;
    if (wall.edge.z>10) bays(wall.width,Math.ceil(wall.width/4.99),u=>{
      archedBay(g,wall,'granite','dark',u,-3.94,1.69,2.38,.88,steps(tier),.28);
      // Ember r10: granite threshold step under each Douro arch.
      if (tier<2) wall.panel('granite',u,-4.22,2.9,.2,.26);
    });
    else {
      // Ember s1-r70: dressed basement lights in the granite podium of
      // the landward elevations, with a granite plinth course and sills.
      bays(wall.width,Math.max(1,Math.floor(wall.width/4.99)),u=>{
        if (!tier) {
          wall.panel('dark',u,.36,1.20,.80,.095);
          wall.panel('granite',u,.18,1.62,.18,.24);
          wall.panel('granite',u,1.16,1.62,.16,.22);
        } else if (tier===1) {
          wall.panel('dark',u,.36,1.20,.80,.095);
          if (wall.width>9) wall.panel('granite',u,.18,1.62,.18,.24);
        }
      });
      if (!tier) wall.panel('granite',0,.02,wall.width,.16,.235);
    }
    belt(wall,1.31,.45);
    return true;
  });
  storey(g,body,'white',1.96,10.22,wall=>{
    const {width,panel}=wall;
    if (width<2.64) return false;
    bays(width,Math.max(1,Math.floor(width/3.38)),(u,pitch)=>{
      sash(wall,u,2.59,1.39,2.39,tier,!tier);
      sash(wall,u,6.12,1.47,2.61,tier,!tier);
      // Ember r10: granite sill ledges under the ground-floor
      // sashes and stone balconies on the Douro-front upper sashes.
      if (tier<2) {
        panel('granite',u,2.18,2.0,.18,.26);
        if (wall.edge.z>10) balcony(wall,u,6.12,1.9,!tier);
      }
      if (tier<2) pediment(g,wall.edge,u,8.94,2.14,.55,'granite',.074);
      for (const s of [-1,1]) panel('granite',u+s*(pitch/2-.17),2.21,.31,7.26,.196);
      panel('granite',u,5.72,2.32,.27,.25);
      // Ember s1-r70: simplified granite sills and lintels at the far
      // tier keep the white storey window rhythm at distance.
      if (tier===2) {
        panel('granite',u,2.18,2.0,.18,.235);
        panel('granite',u,8.74,2.0,.18,.235);
      }
    });
    belt(wall,9.44,.55);
    // Ember r10: eaves cornice ledge over the granite belt and a
    // plinth course where the white storey meets the base.
    panel('granite',0,9.97,width,.22,.26);
    panel('granite',0,1.96,width,.32,.25);
    return true;
  });
  hip(g,-1.04,-.05,25.9,26.83,10.22,3.15,.22);
  // Ember r10: granite chimney stacks with caps on the main roof
  // slope, below the corner-pavilion finials.
  for (const x of [-6,4]) {
    g.box('granite',x,11.6,-.05,.92,1.5,.92);
    g.box('granite',x,13.1,-.05,1.18,.22,1.18);
  }
  // Ember s1-r70: two more granite chimney stacks with caps on the
  // main roof ridge, at the near tier.
  if (!tier) for (const z of [-2.25,2.25]) {
    g.box('granite',-1.04,12.55,z,.92,1.4,.92);
    g.box('granite',-1.04,13.95,z,1.18,.22,1.18);
  }
  for (const x of [-11.23,14.18]) for (const z of [-11.6,11.56]) {
    const tower=block(x,z,5.59,5.55);
    storey(g,tower,'white',10.22,13.43,wall=>{
      sash(wall,0,10.89,1.37,1.65,tier,false);
      // Ember r10: granite sill and lintel on the pavilion sash.
      if (tier<2) {
        wall.panel('granite',0,10.5,1.95,.16,.25);
        wall.panel('granite',0,12.58,1.9,.18,.23);
      }
      for (const s of [-1,1]) wall.panel('granite',s*1.95,10.46,.52,2.46,.204);
      belt(wall,12.86,.34);
      return true;
    });
    hip(g,x,z,5.59,5.55,13.43,1.92,.09);
    for (const i of [-1,1]) for (const j of [-1,1]) {
      finial(g,x+2.25*i,13.43,z+2.22*j,2.57,!tier);
    }
  }
}

function slateRoof(g,x,z,w,d,y,h) {
  const shape=(s,v)=>block(x,z,w*s,d*s).rings[0].map(([a,b])=>[a,y+v,b]);
  const low=shape(1,0),mid=shape(.78,h*.74),top=shape(.48,h);
  for (let i=0;i<4;i++) {
    const k=(i+1)%4;
    quad(g,'iron',low[i],low[k],mid[k],mid[i]);
    quad(g,'iron',mid[i],mid[k],top[k],top[i]);
  }
  quad(g,'iron',...top);
}

export function vidago(g,{body},record,tier) {
  storey(g,body,'white',body.foot,3.64,wall=>{
    if (wall.width<3.45) return false;
    bays(wall.width,Math.max(1,Math.floor(wall.width/4.04)),u=>
      archedBay(g,wall,'white','dark',u,.39,1.73,1.86,.81,steps(tier),.19));
    return true;
  });
  storey(g,body,'theatreRose',3.64,14.67,wall=>{
    const {edge,width,panel}=wall;
    if (width<3.18) return false;
    const front=edge.x>10 && edge.w>90;
    bays(width,Math.max(1,Math.floor(width/3.53)),(u,pitch,i)=>{
      const centre=front && Math.abs(u)<7.46;
      const dressed=front && (centre || i%4===0);
      for (const y of [4.23,7.66,11.02]) {
        const w=centre?1.83:1.26;
        sash(wall,u,y,w,2.24,tier,false,'white');
        if (tier<2 && dressed) {
          panel('iron',u,y+.65,2.07,.15,.25);
          panel('white',u,y-.18,2.23,.22,.254);
          if (!tier) bays(1.94,5,v=>panel('iron',u+v,y,.085,.69,.228));
        }
        // Ember r8: white sills under the undressed front sashes
        // and white lintels over the upper front sashes. The
        // whole-model budget in norte.test leaves headroom for
        // the front elevation only, so side and rear fronts keep
        // their existing dressing.
        if (tier<2 && front && !dressed && y>5) panel('white',u,y-.2,w+.5,.24,.25);
        if (!tier && front && y>5) panel('white',u,y+2.28,w+.5,.22,.24);
      }
      if (dressed) panel('white',u-pitch/2+.22,3.92,.39,10.34,.182);
    });
    for (const y of [6.97,13.85]) belt(wall,y,.46,'white');
    return true;
  });
  slateRoof(g,3.69,-24,13.02,30.95,14.67,2.61);
  slateRoof(g,2.48,21.92,16.01,30.89,14.67,2.61);
  slateRoof(g,-16.97,-1.54,18.72,13.64,14.67,2.24);
  for (const z of [-45.91,-1.03,43.53]) {
    const centre=z===-1.03,x=2.64,w=15.67,d=centre?14.98:12.25;
    storey(g,block(x,z,w,d),'theatreRose',14.67,17.1,wall=>{
      bays(wall.width,4,u=>sash(wall,u,15.03,1.11,1.38,tier,false,'white'));
      belt(wall,16.58,.31,'white');
      return true;
    });
    slateRoof(g,x,z,w,d,17.1,centre?3.9:3.33);
  }
  // Ember r8: white chimney stacks with iron caps standing on
  // the lower mansard plateaus, below the registered roof peaks.
  if (!tier) for (const [cx,cz,plateau,along] of [
    [3.69,-24,17.28,1],[2.48,21.92,17.28,1],[-16.97,-1.54,16.91,-1]]) {
    for (const off of along>0?[-4.2,0,4.2]:[-3.6,0,3.6]) {
      const px=along>0?cx:cx+off, pz=along>0?cz+off:cz;
      g.box('white',px,plateau-.3,pz,.95,1.55,1.15);
      g.box('iron',px,plateau+1.25,pz,1.2,.26,1.4);
    }
  }
}

// Four boulders grow inward from the actual corners. Use each corner's
// neighbouring edges as the two axes so the tilted faces cannot project
// beyond the oblique footprint. The roof intersects all four shoulders.
export function penedo(g,{body},record,tier) {
  const ring=body.rings[0];
  const core={rings:[ring.map(([x,z])=>[x*.685,z*.685])]};
  storey(g,core,'sandstone',body.foot,4.27,wall=>{
    const door=wall.edge.z>1;
    wall.panel('dark',0,door ? .19:2.33,door?1.09:.86,door?2.16:.91,.093);
    if (tier<2) wall.panel('granite',0,door?2.36:3.26,1.34,.21,.23);
    return true;
  });
  pitched(g,'tile','sandstone',0,4.27,0,6.26,4.78,1.91,true);
  for (const [j,p] of ring.entries()) {
    const a=ring[(j+1)%4],b=ring[(j+3)%4],h=[6.62,5.86,7.4,6.94][j];
    const n=[12,9,6][tier];
    const point=(u,v,y)=>{
      const component=k=>p[k]+(a[k]-p[k])*u+(b[k]-p[k])*v;
      return [component(0),y,component(1)];
    };
    const layer=(y,r,shift)=>Array.from({length:n},(_,i)=>{
      const t=2*Math.PI*i/n+.16*j,scale=r*(.94+.06*Math.sin(3*t+y));
      return point(.202+scale*Math.cos(t)+shift,.18+scale*.93*Math.sin(t),
        y+.18*Math.sin(t*2+j)*r);
    });
    const bands=[layer(body.foot,.173,0),layer(h*.29,.195,0),layer(h*.71,.173,.013),
      layer(h*.92,.129,.026)];
    const peak=point(.228,.186,h);
    bands[0][Math.round((Math.PI*1.25-.16*j)*n/(2*Math.PI))]=[p[0],body.foot,p[1]];
    for (let i=0;i<n;i++) {
      const k=(i+1)%n;
      for (let q=1;q<bands.length;q++) {
        const lo=bands[q-1],hi=bands[q];
        quad(g,'granite',lo[i],lo[k],hi[k],hi[i]);
      }
      triangle(g,'granite',bands[3][i],bands[3][k],peak);
    }
  }
}

export function montedor(g,{body},record,tier) {
  prism(g,'granite',body.rings,body.foot,1.34);
  const shaft={rings:[body.rings[0].map(([x,z])=>[x*.89,z*.89])]};
  storey(g,shaft,'granite',1.34,21.2,wall=>{
    const {panel,width}=wall;
    for (const y of [3.33,8.29,13.26,17.74]) {
      panel('white',0,y,1.14,1.86,.107);
      panel('glass',0,y+.19,.76,1.44,.165);
      if (!tier) panel('white',0,y+.85,.82,.096,.219);
    }
    for (const s of [-1,1]) panel('granite',s*(width/2-.22),1.56,.43,19.36,.21);
    belt(wall,20.44,.51);
    return true;
  });
  prism(g,'white',body.rings,21.2,21.68);
  for (const edge of facades(body)) {
    for (const y of tier===2?[22.73]:[22.17,22.73]) edge.box(g,'red',0,y,-.19,edge.w-.32,.11,.11);
    bays(edge.w-.32,tier===2?3:7,u=>edge.box(g,'red',u,21.68,-.19,.084,1.13,.084));
  }
  const n=steps(tier)*2;
  prism(g,'white',radial(0,0,1.94,n),21.68,22.96);
  prism(g,'red',radial(0,0,2.11,n),22.96,23.32);
  const light={rings:radial(0,0,1.82,n)};
  prism(g,'glass',light.rings,23.32,25.69);
  for (const edge of facades(light)) edge.box(g,'red',-edge.w/2,23.3,0,.109,2.43,.107);
  prism(g,'red',radial(0,0,2.13,n),25.69,25.93);
  turned(g,'red',0,25.93,0,[[0,2.13],[.93,1.36],[1.41,.27],[2.07,0]],n);
}

const letters={
  R:['110','101','110','101','101'], I:['111','010','010','010','111'],
  V:['101','101','101','101','010'], O:['111','101','101','101','111'],
  L:['100','100','100','100','111'],
};

export function rivoli(g,{body},record,tier) {
  const ring=body.rings[0];
  prism(g,'dark',body.rings,body.foot,1.31);
  // One plane behind the short segments facing Pra?a de Dom Jo?o I.
  const theatre={rings:[[...ring.slice(0,9),[38.09,5.73],[33.97,-11.33],...ring.slice(13)]]};
  storey(g,theatre,'white',1.31,18.42,wall=>{
    const {width,edge,panel}=wall;
    if (width<3.19) return false;
    if (edge.x>35 && width>15) {
      // Set the entrance screen behind a double fascia. The survey's
      // articulated first edge still bounds both lips of the canopy.
      panel('dark',0,1.55,width,4.45,.065);
      edge.box(g,'dark',0,5.69,.01,width,.21,.6);
      edge.box(g,'white',0,5.9,.02,width,.46,.65);
      for (const sign of [-1,1]) {
        panel('white',sign*(width/2-.16),6.36,.32,10.96,.26);
      }
      bays(width,7,(u,pitch,i)=>{
        panel('glass',u,1.72,pitch-.27,3.94,.104);
        if (tier<2) {
          panel('dark',u,1.72,.12,3.94,.18);
          panel('white',u,4.51,pitch-.27,.17,.22);
        }
        panel('white',u-pitch/2+.11,6.42,.22,6.89,.26);
        panel('glass',u,6.8,pitch-.59,6.47,.113);
        if (tier<2) for (const y of [8.78,10.81,12.85]) panel('dark',u,y,pitch-.51,.14,.192);
        // Ember s0-r51: white sill under the ground glass, capital
        // block on each entrance pier and lintel over the upper
        // foyer lights.
        if (tier<2) {
          panel('white',u,1.56,pitch-.27,.17,.22);
          panel('white',u-pitch/2+.11,5.3,.3,.55,.24);
          panel('white',u,13.29,pitch-.59,.22,.24);
        }
        // Ember s0 r61: dark vertical mullions dividing the upper
        // foyer glazing of the inner entrance bays (nearer tiers;
        // the end bays are already framed by the poster cases).
        if (tier<2 && i>0 && i<6) panel('dark',u,6.8,.12,6.47,.18);
      });
      belt(wall,13.73,.46,'dark');
      panel('dark',0,14.66,width,2.51,.114);
      for (const [i,c] of [...'RIVOLI'].entries()) {
        letters[c].forEach((row,j)=>[...row].forEach((pixel,k)=>{
          if (pixel==='1') panel('white',(i-2.5)*1.76+(k-1)*.39,16.49-j*.39,.395,.395,.215);
        }));
      }
      panel('red',-width/2+.63,6.38,1.24,7.25,.25);
      // Ember r5: poster cases at the ends of the entrance screen,
      // a red canopy fascia, an entrance threshold and sills under
      // the upper foyer lights.
      for (const s of [-1,1]) {
        panel('white',s*(width/2-1.05),1.66,1.72,3.96,.17);
        panel('glass',s*(width/2-1.05),1.82,1.42,3.64,.21);
      }
      panel('red',0,6.16,width,.22,.28);
      // Ember s0-r51: continuous sill under the entrance glass (far tier).
      if (tier===2) panel('white',0,1.56,width*.9,.17,.22);
      // Ember s0 r61 (far tier): continuous lintel strip over the
      // entrance foyer glazing.
      if (tier===2) panel('white',0,13.35,width*.9,.22,.22);
      panel('white',0,1.38,width*.62,.3,.34);
      if (tier<2) bays(width,7,(u,pitch)=>panel('white',u,6.42,pitch-.4,.28,.24));
    } else {
      if (width>18) {
        panel('dark',0,1.61,width,3.78,.036);
        for (const y of [6.11,10.14,14.16]) panel('dark',0,y,width,3.09,.043);
      }
      bays(width,Math.ceil(width/4.15),(u,pitch,i)=>{
        // At long range the pale piers break up the continuous shadow
        // strips. Avoid four layers of nearly coincident glass per bay.
        if (tier===2 && width>18) {
          panel('white',u-pitch/2+.26,1.61,.52,15.64,.25);
          return;
        }
        for (const y of [2.28,6.4,10.44,14.45]) {
          panel('glass',u,y,pitch*.68,2.52,.083);
          if (width>18) panel('white',u-pitch/2+.26,y-.29,.52,3.09,.25);
          if (!tier) panel('dark',u,y,.11,2.52,.171);
          // Ember s0-r51: white sills under the upper side lights
          // of the long walls.
          if (tier<2 && width>18 && y>9) panel('white',u,y-.24,pitch*.68,.18,.2);
          // Ember s0 r61: white lintels over the top-row side
          // lights of the long walls, on alternate bays (nearer
          // tiers).
          if (tier<2 && width>18 && y>13 && i>0 && i%2===0) panel('white',u,y+2.6,pitch*.68,.18,.2);
        }
        // Ember r5: pier capitals at the intermediate belt (near tier).
        if (!tier) panel('white',u-pitch/2+.26,5.18,.56,.52,.26);
      });
      for (const y of [5.47,13.64]) belt(wall,y,.27,'dark');
      // Ember s0-r51: continuous white sill strips on the long
      // walls in the far tier.
      if (tier===2 && width>18) for (const y of [5.95,13.98]) panel('white',0,y,width*.94,.22,.22);
      // Ember s0 r61 (far tier): continuous lintel strip over the
      // top-row lights of the long walls.
      if (tier===2 && width>18) panel('white',0,17.05,width*.94,.2,.22);
    }
    belt(wall,17.65,.43,'white');
    return true;
  },'dark');
  // Separate the fly tower from the long lower auditorium roof.
  for (const [x,w,top] of [[-21.31,16.1,20],[5.74,38,19.39]]) {
    const roof=block(x,-.27,w,18.96);
    storey(g,roof,'white',18.42,top-.24,wall=>{
      if (top<20) return false;
      wall.panel('dark',0,18.73,wall.width,.61,.09);
      wall.panel('white',0,18.44,wall.width,.29,.22);
      if (tier<2) bays(wall.width,6,u=>wall.panel('white',u,18.73,.27,.61,.23));
      return true;
    });
    prism(g,'dark',roof.rings,top-.24,top);
    // Ember s0-r51: white coping course around both roof plates.
    if (tier<2) {
      g.box('white',x,top-.24,-.27+9.23,w-.4,.24,.5);
      g.box('white',x,top-.24,-.27-9.23,w-.4,.24,.5);
      g.box('white',x-w/2+.25,top-.24,-.27,.5,.24,18.1);
      g.box('white',x+w/2-.25,top-.24,-.27,.5,.24,18.1);
    }
  }
}

// A deep stone parapet over paired brackets on each elevation.
function stoneBalcony(wall,tier,y) {
  const {panel}=wall;
  panel('dark',0,y,3.33,.81,.062);
  for (const u of [-1.34,0,1.34]) {
    panel('granite',u,y,.38,.91,.184);
    if (!tier) panel('granite',u,y+.43,.53,.42,.242);
  }
  panel('granite',0,y+.8,3.77,.34,.266);
  panel('granite',0,y+1.12,3.55,.91,.227);
  if (tier<2) for (const u of [-.87,.87]) panel('dark',u,y+1.26,.14,.56,.26);
}

function battlements(g,part,y,h,tier) {
  for (const e of facades(part)) {
    if (e.w<2) continue;
    bays(e.w-1.42,Math.ceil(e.w/2.01),(u,pitch)=>{
      e.box(g,'granite',u,y,-.37,pitch*.68,h,.69);
      if (!tier) e.box(g,'dark',u,y+.27,-.036,.14,h*.57,.063);
    });
  }
}

export function quintela(g,{body},record,tier) {
  storey(g,body,'granite',body.foot,18.79,wall=>{
    const {edge,width,panel}=wall;
    if (edge.z>4) archedBay(g,wall,'granite','dark',0,1.41,1.56,2.4,.95,steps(tier),.29,true);
    for (const y of [6.24,10.8]) panel('dark',0,y,.31,1.76,.133);
    for (const u of [-.57,.57]) archedBay(g,wall,'granite','dark',u,14.61,.71,1.51,.64,steps(tier),.18,true);
    stoneBalcony(wall,tier,12.62);
    belt(wall,17.92,.59);
    if (tier<2) bays(width,Math.ceil(width/.98),u=>panel('granite',u,17.39,.36,.56,.176));
    return true;
  });
  battlements(g,body,18.79,1.06,tier);
  hip(g,0,0,8.35,7.86,18.79,1.33,.12);
  for (const x of [-4.47,4.47]) for (const z of [-4.17,4.17]) {
    const guard=block(x,z,1.89,1.88);
    prism(g,'granite',guard.rings,18.79,20.33);
    hip(g,x,z,1.89,1.88,20.33,.67,.07);
  }
}

export function travanca(g,{body,secondary:[tower]},record,tier) {
  storey(g,body,'granite',body.foot,8.2,wall=>{
    const {edge,width}=wall;
    if (width<3.12) return false;
    const west=edge.x>-6 && edge.x<-5 && edge.z<-16;
    if (west) {
      archedBay(g,wall,'lioz','dark',0,.82,2.82,3.66,1.57,steps(tier),.41);
      for (const u of [-2.57,-1.99,1.99,2.57]) wall.panel('lioz',u,.82,.39,4.14,.24);
      for (const u of [-5.47,5.47]) sash(wall,u,3.33,.62,2.67,tier,false,'lioz');
    } else {
      const court=Math.abs(edge.x)<12 && edge.z>=-3.1 && edge.z<15;
      bays(width,Math.max(1,Math.floor(width/4.83)),u=>{
        if (court) archedBay(g,wall,'lioz','dark',u,.48,2.11,2.09,1.08,steps(tier),.22);
        else sash(wall,u,1.49,1.06,1.92,tier,false);
        sash(wall,u,5.12,1.14,1.87,tier,!tier,'lioz');
      });
    }
    belt(wall,7.56,.36);
    return true;
  });
  // Independent roofs keep the central courtyard clear.
  for (const [x,z,w,d,r] of [[-30.7,-9.87,50,9.49,2.1],[-13.16,6.41,12.18,22.72,2.67],
    [16.97,1.12,10.91,31.23,2.47],[3.62,-9.27,18.11,11.76,2.76],
    [8.52,22.17,59.56,11.49,2.46],[30.91,22.18,15.92,14.87,2.91],
    [5.89,-23.83,22.74,16.58,3.07],[21.21,-22.27,8.41,7.12,2.1]]) {
    hip(g,x,z,w,d,8.2,r);
  }
  const nave=block(6.11,-23.64,23.33,7.81);
  storey(g,nave,'granite',8.2,12.43,wall=>{
    if (wall.edge.x<0) roundel(g,wall,0,10.29,1.61,tier,false,true);
    else bays(wall.width,Math.ceil(wall.width/4.62),u=>
      archedBay(g,wall,'lioz','dark',u,9.03,.82,1.8,.47,steps(tier),.19));
    belt(wall,11.89,.33);
    return true;
  });
  pitched(g,'tile','granite',6.11,12.43,-23.64,23.33,7.81,2.76,true);
  g.box('lioz',-5.22,14.99,-23.64,.27,1.54,.27);
  g.box('lioz',-5.22,15.94,-23.64,.27,.27,1.05);
  // The tower is a second exterior ring of the same OSM relation.
  storey(g,tower,'granite',body.foot,18.75,wall=>{
    if (wall.edge.x<5) archedBay(g,wall,'lioz','dark',0,1.1,1.56,2.43,.93,steps(tier),.31,true);
    for (const y of [6.45,10.12]) wall.panel('dark',0,y,.31,1.58,.13);
    archedBay(g,wall,'granite','dark',0,13.63,1.45,2.19,.76,steps(tier),.24);
    belt(wall,17.86,.52);
    return true;
  });
  battlements(g,tower,18.75,1.25,tier);
}
