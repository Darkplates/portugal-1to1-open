import { rebaseFooting } from './fort-footings.js';
import { fortFootings } from './rampart-surveys.js';
import { hip } from './w346-public.js';
import { roof as cover } from './w346-coast.js';
import { edgeFrame } from './civic.js';
import { masonry, pane } from './frontages.js';
import { footprint, rectangle } from './mesh.js';
import { facadeProfiles } from './facade-profiles.js';

// Tower positions are the named point where surveyed, otherwise the
// existing local origin (Goncalo Velho) or box centre (Capelinhos and Albarnaz).
export const stations = {
  'farol-do-albarnaz': { sides: 16, radius: 2.45, doors: [3,5,7], roof: 'red', circular: true, wings: 'flores' },
  'farol-do-arnel': { sides: 8, radius: 2.45, doors: [27], flat: true, wings: 'arnel' },
  'farol-de-goncalo-velho': { sides: 4, radius: 2.36, doors: [6], roof: 'red', wings: 'castelo' },
  'farol-dos-capelinhos': { sides: 8, radius: 3.04, doors: [1], flat: true, ruin: true },
  'farol-da-ponta-do-pargo': { sides: 4, radius: 1.94, doors: [2,10], roof: 'tile', pargo: true },
};

// Use the original local survey for the service wings, with each hip
// bearing on its own slab. The lantern still uses the surveyed tower axis.
function keeperRoofs(batch,part,kind,y) {
  function range(axis,l,r,start,end,rise) {
    const f=batch.face({at:(x,h,t)=>axis.at(x,h,-t)});
    hip({face:()=>f},l,r,-end,-start,y,y+rise,'red');
  }
  const ring=part.rings[0];
  if(kind==='castelo') {
    const a=edgeFrame(ring,11,12);
    range(a,-11.89,11.91,.08,9.08,1.52);
    range(a,-4.18,5.04,9.08,11.18,.74);
    range(a,-7.59,7.86,11.18,15.66,1.06);
  } else if(kind==='flores') {
    const a=edgeFrame(ring,2,3);
    range(a,-5.62,5.4,.09,21.68,1.32);
    range(a,-5.48,5.22,25.85,46.94,1.32);
    range(a,-5.59,-.3,21.68,25.85,.78);
  } else {
    // The two deep notches in the Arnel plan separate the outbuildings.
    const a={at:(x,h,z)=>[x,h,z]};
    range(a,-4.86,-2.97,11.82,17.42,.66);
    range(a,-6.49,-2.43,2.1,8.85,1.03);
    range(a,2.54,7.01,2.28,8.9,1.03);
    range(a,2.49,6.37,-10.84,-2.64,1.12);
    range(a,-5.29,-1.97,-10.98,-3.08,1.12);
  }
}

function quarters(batch, g, part, design, eave, tier, footings) {
  const { flat, roof, ruin, doors } = design;
  const ring = part.rings[0];
  const { midZ, d } = rectangle(part);
  const ridge = part.z+midZ, rise = flat || design.wings ? 0 : 1.35;
  const head = eave-.38;
  const glass = ruin ? 'basalt' : 'glass';
  if(design.wings) {
    cover(batch,part.rings,()=>eave,'basalt');
    keeperRoofs(batch,part,design.wings,eave);
  } else if (design.pargo) cover(batch,part.rings,()=>eave,'white');
  else if (!ruin) footprint(g, part, null, flat ? 'basalt' : roof, 0, eave, rise, 1);
  else {
    // Preserve the central landing but open both roofless keeper wings.
    const courts=[];
    for(const sign of [-1,1]) {
      const l=sign<0?-14.99:4.09,r=sign<0?-4.09:15.28;
      const spans=tier===2?1:3;
      for(let j=0;j<spans;j++) {
        const a=l+(r-l)*j/spans+.17,b=l+(r-l)*(j+1)/spans-.17;
        const hole=[[a,-4.21],[b,-4.21],[b,4.78],[a,4.78]];
        courts.push(hole);
        cover(batch,[hole.slice().reverse()],()=>.24,'basalt');
        for(let i=0;i<4;i++) {
          const axis=edgeFrame(hole,i,i+1),f=batch.face(axis),w=axis.w/2;
          f.rect('white',-w,w,.24,eave-.27);
          f.rect('basalt',-w,w,eave-.27,eave);
        }
      }
    }
    cover(batch,[ring,...courts],()=>eave,'basalt');
  }
  for (let i=0; i<ring.length; i++) {
    const frame = edgeFrame(ring,i,i+1);
    const toe = (flat && !ruin) || (roof==='red' && !design.circular) ? -1.8 : -.4;
    const face = batch.face(rebaseFooting(frame,toe,design.pargo ? eave : head,footings?.[i]));
    const { rect, triangle } = face;
    const w = frame.w/2;
    // Match the ridge cut of the shared roof on stepped and oblique edges.
    if (rise && !design.pargo) {
      const z = ring[i][1], end = ring[(i+1)%ring.length][1];
      const top = v => eave+rise*(1-Math.abs(v-ridge)/(d/2));
      const cut = (ridge-z)/(end-z);
      const points = [[-w,top(z)]];
      if (cut>0 && cut<1) points.push([frame.w*cut-w,eave+rise]);
      points.push([w,top(end)]);
      for (let j=1; j<points.length; j++) {
        const [l,h] = points[j-1], [r,k] = points[j];
        if (k>eave) triangle('white',[l,eave],[r,eave],[r,k]);
        if (h>eave) triangle('white',[l,eave],[r,k],[l,h]);
      }
    }
    if (tier===2 || w<1.38) {
      rect('white',-w,w,toe,design.pargo ? eave-.22 : eave);
      if (design.pargo) rect('basalt',-w,w,eave-.22,eave);
      continue;
    }
    if (tier===1) {
      const bays = Math.max(1,Math.floor(frame.w/(design.wings?4.6:3.45)));
      rect('basalt',-w,w,toe,.25);
      rect('basalt',-w,w,head,eave);
      let start = -w;
      for (let j=0; j<bays; j++) {
        const x = frame.w*(j+.5)/bays-w;
        const door = doors.includes(i) && j===Math.floor(bays/2);
        const a = x-(door ? .9 : .67), b = 2*x-a, sill = door ? .25 : .93;
        rect('white',start,a,.25,head);
        rect('white',a,b,.25,sill);
        rect('basalt',a,b,sill,2.86);
        rect('white',a,b,2.86,head);
        start = b;
      }
      rect('white',start,w,.25,head);
      continue;
    }
    rect('basalt',-w,w,toe,.25);
    rect('basalt',-w,w,head,head+.13);
    rect('white',-w,w,head+.13,eave-.11);
    rect('basalt',-w,w,eave-.11,eave);
    const count = Math.max(1,Math.floor(frame.w/(design.wings?3.96:3.45)));
    for (let j=0; j<count; j++) {
      const l = frame.w*j/count-w, r = frame.w*(j+1)/count-w;
      const x = (l+r)/2, door = doors.includes(i) && j===Math.floor(count/2);
      const a = x-(door ? .76 : .53), b = 2*x-a;
      const sill = door ? .27 : 1.05, lintel = Math.min(head-.34,door ? 3.0 : 2.68);
      rect('white',l,a-.14,.25,head);
      rect('white',b+.14,r,.25,head);
      rect('white',a-.14,b+.14,.25,sill-.12);
      rect('basalt',a-.14,b+.14,Math.max(.25,sill-.12),sill);
      rect('basalt',a-.14,a,sill,lintel);
      rect('basalt',b,b+.14,sill,lintel);
      rect('basalt',a-.14,b+.14,lintel,lintel+.18);
      rect('white',a-.14,b+.14,lintel+.18,head);
      if (!door && w>7 && j%2 && !design.pargo) rect(glass,a,b,sill,lintel);
      else pane(face,a,b,sill,lintel,door ? .24 : .13,'basalt',!ruin,door);
    }
  }
}

function polygon(x,z,n,r) {
  return Array.from({length:n}, (_,i) => {
    const a = (2*i-1)*Math.PI/n;
    return [x+r*Math.sin(a),z+r*Math.cos(a)];
  });
}

function tower(batch, design, x, z, height, eave, tier, rotation=0) {
  const { radius, ruin, pargo, circular } = design;
  const sides = circular && tier ? 8 : design.sides;
  const world = batch.face({ at: (u,y,v) => [u,y,-v] });
  const point = ([u,v],h) => [u,h,v];
  // Front edge of the Madeira gallery must stop at z=11.70. Shorten only
  // its seaward return. The beacon axis remains on the OSM point.
  const outline = r => polygon(x,z,sides,sides===4 ? r*Math.SQRT2 : r)
    .map(([u,v]) => rotation
      ? [x+(u-x)*Math.cos(rotation)+(v-z)*Math.sin(rotation),
         z+(v-z)*Math.cos(rotation)-(u-x)*Math.sin(rotation)]
      : [u,pargo ? Math.min(v,z+.80*r/(radius+.24)) : v]);
  function band(material, lower, bottom, upper, top) {
    for (let i=0; i<lower.length; i++) {
      const j = (i+1)%lower.length;
      world.quad(material,point(lower[i],bottom),point(lower[j],bottom),
        point(upper[j],top),point(upper[i],top));
    }
  }
  function lid(material, ring, h) {
    for (let i=2; i<ring.length; i++) {
      world.triangle(material,point(ring[0],h),point(ring[i-1],h),point(ring[i],h));
    }
  }
  // Albarnaz has a 9.5 m cornice and a red lantern base below the
  // 12.5 m focal plane. Keep the existing 15 m overall envelope.
  const gallery = circular ? 9.5 : height*(ruin ? .84 : .77);
  const shaft = outline(radius), cornice = outline(radius+.24);
  for (let i=0; i<sides; i++) {
    const frame = edgeFrame(shaft,i,i+1), face = batch.face(frame);
    const { rect } = face, w = frame.w/2, bottom = eave-.08, top = gallery-.55;
    const quoin = circular ? 0 : sides===4 ? .2 : .1;
    if (tier===2 || (circular && i%(sides/4)!==0)) {
      rect('white',-w,w,bottom,top);
      continue;
    }
    rect('basalt',-w,-w+quoin,bottom,top);
    rect('basalt',w-quoin,w,bottom,top);
    const inner = w-quoin;
    if (i%2 && sides===8) rect('white',-inner,inner,bottom,top);
    else {
      const y = top-2.15;
      rect('white',-inner,-.41,bottom,top);
      rect('white',.41,inner,bottom,top);
      rect('white',-.41,.41,bottom,y-.14);
      rect('white',-.41,.41,y+1.23,top);
      rect('basalt',-.41,.41,y-.14,y);
      rect('basalt',-.41,.41,y+1.07,y+1.23);
      if (tier) rect('basalt',-.41,.41,y,y+1.07);
      else pane(face,-.41,.41,y,y+1.07,.15,'basalt',!ruin,false);
    }
  }
  band('basalt',shaft,gallery-.55,cornice,gallery-.24);
  band(pargo ? 'tile' : 'white',cornice,gallery-.24,cornice,gallery);
  lid('basalt',cornice,gallery);
  if (tier!==2) {
    // Closed rails and upright posts share their endpoints, including corners.
    const fence = outline(radius+.11);
    for (let i=0; i<sides; i++) {
      const frame = edgeFrame(fence,i,i+1), face = batch.face(frame);
      const w = frame.w/2, rail = gallery+.88;
      face.rect('basalt',-w,w,rail,rail+.075);
      if (!tier) face.rect('basalt',-w,w,rail-.41,rail-.36);
      const posts = tier ? 1 : Math.ceil(frame.w/1.1);
      for (let j=0; j<posts; j++) {
        const a = j*frame.w/posts-w;
        face.rect('basalt',a,a+.068,gallery,tier ? rail : rail-.41);
        if (!tier) face.rect('basalt',a,a+.068,rail-.36,rail);
      }
    }
  }
  const n = tier ? 8 : 12;
  const r = pargo ? .91 : radius*.52;
  const lantern = radius => polygon(x,z,n,radius)
    .map(([u,v])=>[u,pargo ? Math.min(v,11.68) : v]);
  const base = lantern(r), rim = lantern(r*1.12);
  const sill = circular ? 11.35 : gallery+.31, cap = height-(ruin ? .44 : 1.23);
  band(circular ? 'red' : 'basalt',base,gallery,base,sill);
  for (let i=0; i<n; i++) {
    const frame = edgeFrame(base,i,i+1), face = batch.face(frame), w = frame.w/2;
    const bar = tier===2 && !ruin ? 0 : .065;
    face.rect('basalt',-w,-w+bar,sill,cap);
    if (!ruin) face.rect('glass',-w+bar,w,sill,cap);
  }
  if(design.wings && !tier) {
    // The lantern glazing has a continuous transom and a second cap band.
    const rim=polygon(x,z,n,r+.045), y=(sill+cap)/2;
    band('basalt',base,y-.07,rim,y-.07);
    band('basalt',rim,y-.07,rim,y+.07);
    band('basalt',rim,y+.07,base,y+.07);
  }
  const paint = ruin ? 'basalt' : design.roof ?? 'red';
  band(paint,base,cap,rim,cap+.12);
  if (ruin) {
    // No live lens on the former Capelinhos light.
    band('white',rim,cap+.12,rim,height);
    lid('basalt',rim,height);
  } else {
    const shoulder = lantern(r*(pargo ? .96 : .85)), tip = lantern(.075);
    band(paint,rim,cap+.12,shoulder,cap+.58);
    band(paint,shoulder,cap+.58,tip,height-.22);
    band('basalt',tip,height-.22,tip,height);
    lid('basalt',tip,height);
  }
}

export function lightStation(g, { parts: [part, marker] }, entry, tier) {
  const design = stations[entry.id], { midX, midZ } = rectangle(part);
  const x = marker?.x ?? (design.ruin || design.circular ? midX : part.x);
  const z = marker?.z ?? (design.ruin || design.circular ? midZ : part.z);
  const eave = entry.heightM*(design.pargo || design.ruin || design.circular ? .29 : .31);
  const batch = masonry(g, design.ruin ? 'basalt' : 'glass');
  quarters(batch,g,part,design,eave,tier,fortFootings[entry.id]?.[0] ?? facadeProfiles[entry.id]);
  // The square shaft and balustrade share the alignment of the long wing.
  const rotation=design.wings==='castelo' ? edgeFrame(part.rings[0],11,12).yaw : 0;
  tower(batch,design,x,z,entry.heightM,eave,tier,rotation);
  batch.finish();
}
