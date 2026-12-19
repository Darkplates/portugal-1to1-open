import { pitched, prism, quad, triangle } from './geometry.js';
import { facades } from './wave4-architecture.js';
import { archedBay, bays, block, foundedStorey, storey } from './w343-recesses.js';
import { wallBase, wallFoot } from './wall-ground.js';
import { hip, sash, turned } from './w343-orders.js';

const steps=tier=>[12,8,4][tier];
const band=({panel,width},y,h,key='granite')=>panel(key,0,y,width,h,.23);
const mix=(a,b,t)=>a+(b-a)*t;
const circle=(x,z,r,n)=>Array.from({length:n},(_,i)=>
  [x+r*Math.sin(2*Math.PI*i/n),z+r*Math.cos(2*Math.PI*i/n)]);

// Numao has more than 24 m of fall. Use surveyed samples along each
// edge and leave both the enclosed hill and the church nave open.
function curtain(g,part,tier,church) {
  const edges=facades(part),centre=church?[-58,54]:[0,0];
  for (const [j,e] of edges.entries()) {
    const grades=[...part.grade[j],part.grade[(j+1)%edges.length][0]];
    const count=grades.length-1;
    const ground=t=>{
      const k=Math.min(count-1,Math.floor(t*count));
      return mix(grades[k],grades[k+1],t*count-k);
    };
    const gate=!church && [0,8,12,14].includes(j);
    const height=church?2.54:5.72;
    const cut=1.56/e.w;
    const stops=grades.map((_,k)=>k/count).filter(t=>!gate || Math.abs(t-.5)>cut);
    if (gate) {
      const n=steps(tier);
      for (let k=0;k<=n;k++) stops.push(.5+cut*(2*k/n-1));
      stops.sort((a,b)=>a-b);
    }
    const at=(t,h,inside=false)=>{
      let [x,z]=e.at(e.w*(t-.5));
      if (inside) {
        const f=church ? .078 : .032;
        x=mix(x,centre[0],f);
        z=mix(z,centre[1],f);
      }
      return [x,h,z];
    };
    const arch=t=>ground(.5)+2.42+1.57*Math.sqrt(Math.max(0,1-((t-.5)/cut)**2));
    for (let k=1;k<stops.length;k++) {
      const l=stops[k-1],r=stops[k];
      const opening=gate && Math.abs((l+r)/2-.5)<cut;
      const high=t=>ground(t)+height;
      const low=(t,inside)=>{
        if (opening) return arch(t);
        const [x,,z]=at(t,0,inside);
        return wallFoot(g,x,z,ground(t)-2.15,high(t)-.42);
      };
      if (!opening) for (const inside of [false,true]) {
        wallBase(g,at(l,low(l,inside),inside),at(r,low(r,inside),inside));
      }
      const skin=(key,a,b)=>{
        quad(g,key,at(l,a(l,false)),at(r,a(r,false)),at(r,b(r,false)),at(l,b(l,false)));
        quad(g,key,at(r,a(r,true),true),at(l,a(l,true),true),at(l,b(l,true),true),at(r,b(r,true),true));
      };
      const rim=t=>high(t)-.42;
      // Dark stone follows the soffit of each opening down the slope.
      if (opening) {
        const trim=t=>low(t)+.49;
        skin('schist',low,trim);
        skin('granite',trim,rim);
      } else skin('granite',low,rim);
      skin('schist',rim,high);
      quad(g,'schist',at(l,high(l)),at(r,high(r)),at(r,high(r),true),at(l,high(l),true));
      if (opening) {
        quad(g,'granite',at(l,low(l)),at(l,low(l),true),at(r,low(r),true),at(r,low(r)));
        for (const t of [l,r]) if (Math.abs(Math.abs(t-.5)-cut)<1e-6) {
          const y=ground(t)-2.15;
          const side=[at(t,y),at(t,y,true),at(t,low(t),true),at(t,low(t))];
          quad(g,'granite',...(t<.5?side:side.reverse()));
        }
      }
    }
  }
}

export function numao(g,{body,secondary:[church]},record,tier) {
  curtain(g,body,tier,false);
  curtain(g,church,tier,true);
  // Six surviving towers. Fit the masonry inward from the survey
  // line so even the projecting corners stay on the claimed parcel.
  const edges=facades(body);
  for (const [i,t,w,d,h] of [[21,.24,7.6,7.3,17],[18,.68,6.8,6,14.4],
    [14,.81,5.8,5.7,5.1],[11,.44,6.6,5.9,1.05],[8,.17,6.9,6.3,-5.7],[1,.54,6.1,5.7,2.4]]) {
    const e=edges[i],u=e.w*(t-.5);
    const part={rings:[[[u-w/2,-.12],[u+w/2,-.12],[u+w/2,-d],[u-w/2,-d]].map(p=>e.at(...p))]};
    const base=body.grade[i][Math.floor(t*body.grade[i].length)]-3.5;
    // Open tower heads retain the original skyline above a lower deck.
    const inset=part.rings[0].map(([x,z])=>{
      const [a,b]=e.at(u,-(d+.12)/2);
      return [mix(x,a,.36),mix(z,b,.36)];
    }).reverse();
    const deck=h-1.42;
    storey(g,{rings:[...part.rings,inset]},'granite',deck,h,()=>false,'schist');
    storey(g,part,'granite',base,deck,wall=>{
      for (const y of [h-3.13,h-6.13]) {
        wall.panel('dark',0,y,.31,1.36,.06);
        if (tier<2) wall.panel('schist',0,y+1.36,.83,.25,.17);
      }
      if (wall.edge.w>w-.05) {
        band(wall,h-3.63,.37,'schist');
        if (tier<2) for (const sign of [-1,1]) {
          wall.panel('schist',sign*(wall.width/2-.23),h-6.64,.42,4.91,.145);
        }
      }
      if (!tier) band(wall,h-1.99,.31,'schist');
      return true;
    },'schist');
  }
  const n=[32,20,12][tier];
  prism(g,'granite',[circle(0,0,3.51,n),circle(0,0,2.83,n).reverse()],-2,1.24);
  // A short surviving crenellated section on the upper curtain.
  const e=edges[19];
  bays(e.w-1,9,(u,p)=>e.box(g,'granite',u,10.81,-.81,p*.64,1.02,1.04));
}

function oval(g,wall,u,y,tier) {
  const n=2*steps(tier);
  const p=(j,r,d)=>wall.at(u+.72*r*Math.cos(j*2*Math.PI/n),y+.45*r*Math.sin(j*2*Math.PI/n),d);
  for (let j=0;j<n;j++) {
    triangle(g,'dark',wall.at(u,y,.19),p(j,.72,.19),p(j+1,.72,.19));
    quad(g,'granite',p(j,.72,.19),p(j,1,.072),p(j+1,1,.072),p(j+1,.72,.19));
    quad(g,'granite',p(j,1,.072),p(j,1,.29),p(j+1,1,.29),p(j+1,1,.072));
  }
}

export function biscainhos(g,{body},record,tier) {
  storey(g,body,'white',body.foot,11.86,wall=>{
    const {edge,width,panel}=wall;
    if (width<2.25) return false;
    const street=edge.x>18 || edge.z>15;
    const entry=edge.x>18 && edge.z>2;
    bays(width,Math.max(1,Math.round(width/4.15)),(u,pitch)=>{
      const door=entry && Math.abs(u)<1;
      if (door) {
        archedBay(g,wall,'granite','dark',u,.79,2.74,2.47,1.31,steps(tier),.32);
        // Ember r10: granite threshold step under the carriage arch.
        if (tier<2) panel('granite',u,.48,3.3,.22,.27);
        // Ember s0 r60: granite impost blocks at the carriage
        // arch springs (near tier).
        if (!tier) for (const s of [-1,1]) panel('granite',u+s*1.52,1.68,.34,.48,.26);
        // Ember s2 r74: granite keystone at the carriage arch crown
        // in every tier and a lower threshold step at nearer tiers.
        panel('granite',u,4.1,.58,.58,.26);
        if (tier<2) panel('granite',u,.26,3.8,.22,.26);
      }
      else sash(wall,u,1.71,1.19,1.91,tier,!tier);
      sash(wall,u,5.53,1.49,2.69,tier,!tier);
      if (street) {
        // Ember r10: granite pilaster strips on the street bay
        // divisions and hood lintels over the ground-floor sashes.
        panel('granite',u-pitch/2+.18,.5,.4,10.6,.2);
        if (!door && tier<2) panel('granite',u,3.68,2.0,.2,.24);
        // Ember s0 r57: deeper granite sill ledge under the
        // ground-floor sashes, a hood lintel over the upper
        // sashes and capital blocks on the pilaster strips.
        if (!door && tier<2) {
          panel('granite',u,1.34,2.05,.22,.27);
          panel('granite',u,8.3,2.3,.2,.26);
          panel('granite',u-pitch/2+.18,5.16,.56,.3,.25);
        }
        oval(g,wall,u,10.27,tier);
        panel('granite',u,5.18,2.36,.29,.26);
        panel('dark',u,6.22,2.25,.126,.25);
        if (tier<2) bays(2.15,7,v=>panel('dark',u+v,5.46,.079,.81,.223));
        // Interrupted segmental window caps.
        const n=steps(tier);
        const point=(k,r,d)=>wall.at(u+Math.cos(Math.PI*k/n)*r,8.48+Math.sin(Math.PI*k/n)*r*.77,d);
        for (let k=0;k<n;k++) {
          if (Math.abs(k+.5-n/2)<n*.11) continue;
          quad(g,'granite',point(k,.96,.06),point(k,1.23,.06),point(k+1,1.23,.06),point(k+1,.96,.06));
          quad(g,'granite',point(k,1.23,.06),point(k,1.23,.29),point(k+1,1.23,.29),point(k+1,1.23,.06));
        }
      } else {
        // Ember s0 r60: the long courtyard fronts get the same
        // granite dressings as the street fronts — hood lintel
        // over the upper sashes (nearer tiers), sill ledge under
        // the ground sashes and pilasters at near.
        if (tier<2 && width>18) panel('granite',u,8.3,2.3,.2,.26);
        if (!tier && width>18) {
          panel('granite',u,1.34,2.05,.22,.27);
          panel('granite',u-pitch/2+.18,.5,.4,10.6,.2);
        }
      }
    });
    for (const s of [-1,1]) panel('granite',s*(width/2-.23),.97,.46,10.11,.22);
    for (const y of [4.71,11.15]) band(wall,y,.42);
    // Ember r10: granite plinth course on the street fronts and a
    // dentil row under the first-floor string band.
    if (street) {
      panel('granite',0,.16,width,.5,.24);
      if (tier<2) bays(width,tier?Math.max(3,Math.floor(width/1.7)):Math.max(3,Math.floor(width/1.05)),
        v=>panel('granite',v,4.28,.24,.3,.23));
      // Ember s0 r57: granite dentil row under the top band on
      // the street fronts, spaced wider at the farther tiers.
      bays(width,Math.max(3,Math.floor(width/[1.1,1.7,2.8][tier])),
        v=>panel('granite',v,10.68,.26,.3,.24));
      // Ember s2 r74: projecting granite eaves cornice over the
      // street fronts (near and middle tiers) and on the widest
      // fronts at the far tier.
      if (tier<2 || width>=14) panel('granite',0,11.55,width,.31,.26);
      // Ember s2 r74: granite sills under the oval street lights
      // (middle tier).
      if (tier===1 && width>=10) bays(width,Math.max(1,Math.round(width/4.15)),
        v=>panel('granite',v,9.58,1.9,.24,.25));
    } else {
      // Ember s0 r60: granite plinth course on the courtyard
      // fronts and a dentil row under the top band there,
      // spaced wider at the farther tiers.
      panel('granite',0,.16,width,.5,.24);
      if (width>8) bays(width,Math.max(1,Math.floor(width/[4.6,6,9][tier])),
        v=>panel('granite',v,10.68,.26,.3,.24));
    }
    return true;
  });
  // Independent wings leave the full T-shaped court clear.
  for (const [x,z,w,d,h] of [[-13.48,-13.67,32.14,6.32,2.17],[-4.67,3.94,9.25,28.09,2.8],
    [10.72,-11.65,15.08,2.63,1.54],[16.77,2.44,3.58,24.51,1.81],
    [2.41,1.43,4.49,9.19,1.78],[12.68,1.27,4.08,8.92,1.51],
    [3.03,11.26,24.3,10.64,3.14],[16.76,10.78,3.42,9.45,1.37]]) hip(g,x,z,w,d,11.86,h);
  // Ember r10: granite chimney stacks with caps emerging from the
  // hip slopes, all below the registered 15 m top. Ember s0 r57
  // adds two more stacks on the long wing and the east wing ridges.
  for (const [x,z,base,h] of [[-20,-11.9,11.9,1.9],[3,13.3,12.8,1.6],[10.7,-10.9,11.9,1.5],[-4.67,10,13,1.3],[16.76,14,12.2,1.2]]) {
    g.box('granite',x,base,z,.92,h,.92);
    g.box('granite',x,base+h,z,1.18,.22,1.18);
  }
}

// The concrete tower and the adjacent two-storey block are separate
// OSM buildings. Keep the exposed slab edges on every angled facet.
export function henrique(g,{body},record,tier) {
  storey(g,body,'concrete',body.foot,3.98,wall=>{
    if (wall.width<1.38) return false;
    wall.panel('glass',0,.12,wall.width,3.28,.071);
    bays(wall.width,Math.ceil(wall.width/2.63),u=>wall.panel('iron',u,.12,.19,3.28,.155));
    // Ember r11: concrete entrance piers at the lobby bay divisions and
    // a projecting canopy fascia band below the first floor slab,
    // centred on the glazing of every wide facade.
    if (tier<2) bays(wall.width,Math.ceil(wall.width/2.63),
      (u,pitch)=>wall.panel('concrete',u-pitch/2+.14,.12,.28,3.28,.2));
    if (tier<2 && wall.width>5) wall.panel('concrete',0,3.05,wall.width*.62,.3,.205);
    // Ember s1-r70: framed iron entrance doors and transoms on the wide
    // lobby facades, with a dressed concrete threshold at the near tier.
    if (wall.width>4.5) {
      const u=Math.min(1.05,wall.width*.2);
      if (tier<2) for (const o of [-u,0,u]) wall.panel('iron',o,.14,.10,3.12,.185);
      else wall.panel('iron',0,.14,.11,3.12,.185);
      wall.panel('iron',0,2.48,wall.width*.58,.11,.185);
      if (!tier) wall.panel('concrete',0,.02,wall.width*.86,.12,.24);
    }
    return true;
  });
  storey(g,body,'concrete',3.98,50.78,wall=>{
    const {edge,width,panel}=wall;
    if (width<1.69 || (edge.z>9 && edge.x<0)) return false;
    const stride=tier===2?2:1;
    for (let j=0;j<16;j+=stride) {
      const y=4.23+j*2.925;
      panel('glass',0,y,width,stride*2.925-.81,.061);
      panel('dark',0,y+stride*2.925-.89,width,.22,.132);
      if (!tier) panel('concrete',0,y+stride*2.925-.61,width,.29,.232);
      // Ember r11: projecting concrete slab ledge under every fourth
      // glazed floor band, giving the tower its stacked slab-edge
      // rhythm at street level as well as from above.
      if (tier<2 && j%4===0) panel('concrete',0,y-.32,width,.24,.215);
    }
    const n=Math.max(1,Math.round(width/2.94));
    bays(width,n,(u,pitch)=>{
      panel('concrete',u-pitch/2+.11,4.19,.21,46.24,.19);
      if (tier<2) panel('iron',u,4.19,.083,46.24,.137);
      // Ember r11: wider iron shadow fin beside each concrete pier at
      // the near tier, deepening the vertical bay rhythm.
      if (!tier) panel('iron',u-pitch/2+.34,4.19,.12,46.24,.165);
    });
    // Ember s1-r70: iron transom bars across the lower glazed floor
    // bands, matching the framed lobby doors at street range.
    const floors=tier===2 ? [0,2,4,6] : tier===1 ? [0,1,2] : [0,1];
    for (const j of floors) {
      const y=4.23+j*2.925, h=stride*2.925-.81;
      panel('iron',0,y+h*.55,width,.085,.155);
    }
    return true;
  },'iron');
  storey(g,body,'iron',50.78,55.81,wall=>{
    if (wall.width<1.23) return false;
    wall.panel('glass',0,51.25,wall.width,3.56,.078);
    bays(wall.width,Math.ceil(wall.width/(tier===2?3:1.52)),u=>wall.panel('concrete',u,51.25,.134,3.56,.218));
    band(wall,54.89,.51,'concrete');
    // Ember r11: iron sill strip under the crown glazing and a row of
    // concrete dentil blocks under the crown band (near tier).
    if (tier<2) wall.panel('iron',0,50.98,wall.width,.18,.2);
    if (!tier) bays(wall.width,Math.max(3,Math.floor(wall.width/1.6)),
      u=>wall.panel('concrete',u,54.45,.3,.34,.21));
    // Ember s1-r70: far tier crown transom bar and sparse dentil
    // blocks under the crown band keep the upper storey legible.
    if (tier===2) {
      wall.panel('iron',0,52.86,wall.width,.10,.16);
      if (wall.width>3.2) wall.panel('concrete',0,54.45,.3,.34,.21);
    }
    return true;
  });
  prism(g,'iron',block(0,-1.7,10.36,11.31).rings,55.81,57);
  // Ember r11: iron ventilation stacks with concrete caps on the crown
  // roof beside the plant prism, all below the 57 m registered top.
  for (const [x,z] of [[5.8,-4.5],[-5.5,6],[6.5,2.5]]) {
    g.box('iron',x,55.3,z,.85,1.15,.85);
    g.box('concrete',x,56.45,z,1.1,.22,1.1);
  }
}

function turret(g,x,z,tier) {
  const ring=circle(x,z,1.08,8);
  storey(g,{rings:[ring]},'granite',4.72,7.24,wall=>{
    wall.panel('dark',0,5.67,.19,.78,.083);
    return true;
  },'granite',()=>.12,.46);
  // Stepped octagonal foot and domed cap above the low roofs.
  turned(g,'schist',x,4.72,z,[[0,1.26],[.32,1.26],[.61,.96]],8);
  turned(g,'schist',x,7.24,z,[[0,.97],[.07,1.22],[.19,1.22],[.28,1.05],
    [.57,.91],[.83,.56],[.91,.18],[1.16,0]],steps(tier));
}

export function forteCao(g,{body,secondary:[yard]},record,tier) {
  foundedStorey(g,body,'granite',body.foot,4.72,wall=>{
    // A continuous stone cordon follows the bowed seaward wall.
    if (wall.edge.x<12 || wall.width<9) {
      if (wall.width<1.6) return false;
      band(wall,3.83,.41,'schist');
      band(wall,.21,.76,'granite');
      if (!tier) bays(wall.width,Math.ceil(wall.width/2.5),u=>
        wall.panel('granite',u,3.31,.44,.52,.21));
      return true;
    }
    // The gate falls at the junction of the two east curtain segments.
    const u=wall.edge.z>0?wall.width/2-2.14:-wall.width/2+2.14;
    if (wall.edge.z>0) {
      archedBay(g,wall,'schist','dark',u,.49,2.13,1.94,1.08,steps(tier),.34);
      for (const sign of [-1,1]) wall.panel('schist',u+sign*1.63,.27,.39,3.52,.23);
      wall.panel('granite',u,3.72,3.91,.28,.26);
      if (tier<2) wall.panel('schist',u,.5,.13,1.98,.17);
    }
    band(wall,4.13,.34,'schist');
    return true;
  },'schist');
  for (const e of facades(body)) {
    if (e.x<-5 && Math.abs(e.z)<10) {
      e.box(g,'granite',0,4.72,-.34,e.w-.26,.43,.63);
    } else if (e.w>5) {
      bays(e.w-1.6,Math.ceil(e.w/3.79),(u,pitch)=>{
        e.box(g,'granite',u,4.72,-.47,pitch*.68,.95,.79);
        if (!tier) e.box(g,'schist',u,5.67,-.47,pitch*.68,.134,.79);
      });
    }
  }
  turret(g,12.69,-12.63,tier);
  turret(g,13.85,10.19,tier);
  // The mapped infill is a single rectangle. Split it along the
  // entrance axis into the two documented one-storey ranges.
  const [a,b,c,d]=yard.rings[0];
  const lerp=(p,q,t)=>p.map((v,k)=>mix(v,q[k],t));
  for (const t of [0,.71]) {
    const range={rings:[[lerp(a,d,t),lerp(b,c,t),lerp(b,c,t+.29),lerp(a,d,t+.29)]]};
    storey(g,range,'granite',body.foot,3.44,wall=>{
      if (wall.width<9 || Math.abs(wall.edge.z)>4) return false;
      bays(wall.width,5,(u,pitch,i)=>{
        if (i===2) wall.panel('dark',u,.25,1.28,2.51,.091);
        else sash(wall,u,1.29,.88,1.14,tier,!tier,'schist');
      });
      return true;
    });
    hip(g,4.83,t?4.13:-4.6,12.92,3.23,3.44,1.15);
  }
}

// West foyer to Avenida Dom Afonso Henriques, then the glazed
// upper volume and the taller stage house. No signage or logos.
export function jordao(g,{body},record,tier) {
  storey(g,body,'lioz',body.foot,11.63,wall=>{
    const {edge,width,panel}=wall;
    if (edge.x<-26) {
      panel('granite',0,-.52,20.06,4.4,.061);
      for (const u of [-4.33,0,4.33]) {
        panel('glass',u,-.46,3.78,3.49,.136);
        panel('glass',u,4.43,2.97,5.75,.081);
        for (const s of [-1,1]) panel('granite',u+s*1.61,4.26,.24,6.18,.214);
        if (tier<2) for (const v of [-.61,.61]) {
          panel('dark',u+v,4.43,.107,5.75,.154);
          panel('dark',u+v,-.46,.134,3.49,.182);
        }
        if (!tier) for (let j=1;j<5;j++) panel('dark',u,4.43+j*1.15,2.97,.115,.171);
      }
      for (const s of [-1,1]) panel('granite',s*9.68,-.46,.94,11.31,.21);
      panel('lioz',0,3.22,17.92,.52,.264);
      // Ember r5: projecting entrance canopy over the foyer glazing,
      // granite sills under the upper lights, a glazed central door
      // with threshold, and a dentil course below the cornice band.
      panel('lioz',0,2.82,17.92,.24,.27);
      panel('dark',0,2.64,17.2,.18,.26);
      panel('dark',0,-.36,2.2,2.86,.2);
      panel('lioz',0,-.36,.16,2.86,.25);
      panel('granite',0,-.54,3,.22,.27);
      for (const u of [-4.33,0,4.33]) panel('granite',u,4.14,3.3,.3,.24);
      if (tier<2) bays(17.9,15,u=>panel('lioz',u,10.6,.24,.37,.27));
      // Ember s0 r61: granite corbels carrying the entrance canopy
      // (centre corbel also at the middle tier), granite hood
      // lintels over the upper foyer lights and capital blocks on
      // the granite strips flanking them (near tier).
      if (!tier) for (const u of [-6,-3,3,6]) panel('granite',u,2.2,.3,.45,.26);
      if (tier<2) panel('granite',0,2.2,.3,.45,.26);
      if (!tier) for (const u of [-4.33,0,4.33]) {
        panel('granite',u,10.18,3.3,.24,.24);
        for (const s of [-1,1]) panel('granite',u+s*1.61,9.85,.5,.5,.26);
      }
      // Ember s0 r61 (far tier): continuous lintel and sill strips
      // framing the foyer glazing, with a sparse dentil row under
      // the cornice band.
      if (tier===2) {
        panel('granite',0,10.18,17.9,.24,.24);
        panel('granite',0,-.62,17.9,.22,.22);
        bays(17.9,7,u=>panel('lioz',u,10.6,.24,.37,.26));
      }
    } else {
      bays(width,Math.ceil(width/5.15),(u,pitch)=>{
        panel('granite',u-pitch/2+.24,.29,.48,10.72,.175);
        if (edge.x<15) {
          panel('glass',u,5.14,1.74,4.05,.072);
          if (tier<2) panel('dark',u,5.14,.11,4.05,.174);
          // Ember r5: sill course under the upper light.
          if (tier<2) panel('granite',u,4.82,pitch*.68,.26,.22);
        }
      });
    }
    band(wall,10.97,.41);
    return true;
  },'dark');
  // Project the pale central front above the lower side bays. The
  // concrete surround frames a recessed strip, without commercial lettering.
  const attic=block(-26.48,.16,1.42,15.8);
  storey(g,attic,'lioz',11.63,14.61,({edge,width,panel})=>{
    if (edge.x>-27) return false;
    panel('granite',0,12.12,width,1.67,.074);
    panel('granite',0,11.9,width,.26,.22);
    panel('dark',0,12.29,width-.74,1.28,.116);
    if (tier<2) bays(width-.74,7,u=>panel('lioz',u,12.29,.21,1.28,.21));
    panel('lioz',0,13.91,width,.39,.26);
    return true;
  });
  const upper=block(-8.04,.12,35.63,23.12);
  storey(g,upper,'dark',11.63,15.48,wall=>{
    wall.panel('glass',0,11.91,wall.width,3.14,.081);
    bays(wall.width,Math.ceil(wall.width/[1.38,1.96,3.82][tier]),u=>
      wall.panel('granite',u,11.91,.132,3.14,.186));
    return true;
  });
  // Recessed service roof between two higher flanks of the fly tower.
  const stage=block(16.63,.18,13.45,24.15);
  for (const z of [-10.49,10.85]) {
    prism(g,'granite',block(16.63,z,13.45,2.81).rings,16.33,17.64);
    prism(g,'dark',block(16.63,z,13.45,2.81).rings,17.64,18);
  }
  storey(g,stage,'granite',11.63,16.33,wall=>{
    band(wall,15.68,.33,'dark');
    wall.panel('lioz',0,11.78,wall.width,.26,.22);
    if (!tier) bays(wall.width,Math.ceil(wall.width/2.76),u=>wall.panel('lioz',u,12,.17,3.56,.111));
    return true;
  },'dark');
}

// Seide. The north elevation has six ground-floor openings split
// across three surveyed faces. Recess the rear stair inside the plan.
export function camilo(g,{body},record,tier) {
  const ring=body.rings[0];
  const walls={rings:[[ring[0],[-10.69,3.11],[-3.13,3.11],[-3.13,4.99],...ring.slice(2)]]};
  prism(g,'carRed',body.rings,body.foot,-.17);
  storey(g,walls,'carCream',-.17,6.98,wall=>{
    const {edge,width,panel}=wall;
    if (width<1.6) return false;
    const north=edge.z<-4.5;
    const count=Math.max(1,Math.round(width/3.09));
    bays(width,count,(u,pitch)=>{
      const x=edge.x+edge.dx*u;
      const door=north && ((x>5 && x<9) || (x<-4 && x>-7));
      const rear=edge.z>2.9 && edge.z<3.2;
      if (!rear) sash(wall,u,door ? .21:1.04,door?1.19:.98,door?2.36:1.34,tier,!tier,'carRed');
      const landing=rear && x>-7;
      sash(wall,u,landing?3.13:3.85,1.14,landing?2.68:1.96,tier,!tier,'carRed');
      if (tier===2) panel('carRed',u,5.81,1.58,.23,.186);
      // Ember r9: red sill ledges under the north lights, hood
      // lintels over the upper sashes, thresholds at the north
      // doors and pilaster strips on the north bay divisions.
      if (north && tier<2) {
        if (door) panel('carRed',u,-.05,2.0,.24,.26);
        else panel('carRed',u,.68,1.6,.2,.26);
        if (!landing) panel('carRed',u,3.42,1.76,.2,.26);
        panel('carRed',u,5.96,1.66,.2,.24);
        panel('carRed',u-pitch/2+.15,.1,.3,5.85,.21);
      }
      // Ember s0 r60: red sill ledge under and hood lintel over
      // the upper sashes of the remaining fronts (near tier),
      // and red jamb strips flanking the north doors (nearer
      // tiers).
      if (!north && !tier) {
        panel('carRed',u,landing?2.74:3.42,1.76,.2,.26);
        panel('carRed',u,5.96,1.66,.2,.24);
      }
      if (north && door && tier<2) for (const s of [-1,1])
        panel('carRed',u+s*.72,.21,.18,2.36,.22);
    });
    // Ember r9: red plinth course at the foot of every wall.
    panel('carRed',0,-.17,width,.42,.25);
    band(wall,6.25,.31,'carRed');
    return true;
  });
  const n=[14,10,7][tier];
  for (let i=0;i<n;i++) {
    g.box('carRed',-9.85+(i+.5)*4.81/n,-.17,4.03,4.81/n,3.29*(i+1)/n,1.83);
  }
  g.box('carRed',-4.09,-.17,4.03,1.9,3.29,1.83);
  hip(g,.08,.14,21.39,9.37,6.98,3.02,.68);
  // Ember r9: red chimney stacks with wider red caps emerging
  // from the south roof slope, below the registered ridge height.
  for (const x of [-6,5]) {
    g.box('carRed',x,7.95,2.15,.92,1.45,.92);
    g.box('carRed',x,9.4,2.15,1.18,.22,1.18);
  }
  for (const x of [-6.24,2.14,7.53]) {
    const dormer=block(x,-3.22,2.02,2.41);
    storey(g,dormer,'carCream',6.98,8.52,wall=>{
      if (wall.edge.z>-4) return false;
      wall.panel('dark',0,7.37,.91,.86,.074);
      // Ember r9: red sill under each dormer light, lintel over it.
      wall.panel('carRed',0,7.12,1.42,.2,.24);
      if (tier<2) {
        wall.panel('carRed',0,8.28,1.3,.18,.22);
        for (const s of [-1,1]) wall.panel('carRed',s*.49,7.37,.13,.86,.186);
      }
      return true;
    },'carRed',()=>.21);
    pitched(g,'tile','carCream',x,8.52,-3.22,2.02,2.41,.84);
  }
}
