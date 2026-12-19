import { PT, ZONE } from '../../shared/enums.js';
import { inPolygon, sampleTerrain } from '../engine/collision.js';
import { arch, beam, box, lathe, point, prism } from './geometry.js';
import { clamp, frame } from './site.js';

const WHITE = 0xfffcf4, GOLD = 0xffc33e, IRON = 0x352e30, GLASS = 0x193544;
const paint = [
  [0x1664ba, 0xd42337], [0xba2045, 0x008980], [0x007e65, 0xd73c22],
  [0x43328e, 0xe05517], [0xd13b25, 0x165ca1],
];

export const azores = zone => zone === ZONE.AZORES_C || zone === ZONE.AZORES_E || zone === ZONE.AZORES_W;

function clean(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/_/g,' ').trim();
}

export function identifiesImperio(source) {
  const tags = source.tags ?? {};
  if (!(source.name || tags.name || tags.historic || tags.amenity)) return false;
  const name = clean(source.name || tags.name);
  const marker = /^(?:imperio|imperio do (?:divino )?espirito santo)$/;
  if (marker.test(clean(tags.historic)) || marker.test(clean(tags.amenity))) return true;
  if (tags.shop || tags.highway || tags.public_transport || tags.amenity &&
      !['place_of_worship','community_centre'].includes(tags.amenity)) return false;
  return /\bimperio\b/.test(name) &&
    !/\b(?:cafe|bar|restaurante|hotel|rua|largo)\s+(?:do )?imperio\b|\(imperio\b/.test(name);
}

// Point-only replacements registered in the island landmark kit, plus nodes
// inside its building outlines. The source IDs remain stable across tile seams.
const ownedNodes = new Set([2385379036,2386873535,2386883562,2386895937,2386903190,
  2386906049,2386906366,2386910980,2386917146,2386919700,2386923327,2386926255,6819973385,3679435884]);

export function imperioNode(p) {
  return !ownedNodes.has(p.id) && (p.kind === PT.POI_OTHER || p.kind === PT.MEMORIAL ||
    p.tags?.historic || p.tags?.amenity) && identifiesImperio(p);
}

function clear(tile, roads, x, y, radius) {
  if (x < radius || y < radius || x + radius > tile.size || y + radius > tile.size) return false;
  const near = (a,b,dx,dy,r) => {
    const t = clamp(((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy || 1),0,1);
    return Math.hypot(a+dx*t-x,b+dy*t-y) < r;
  };
  for (const b of tile.buildings ?? []) {
    const ring = b.ring;
    if (!ring?.length) continue;
    if (inPolygon(ring,b.holes ?? [],x,y)) return false;
    for (let i=0,j=ring.length-2; i<ring.length; j=i,i+=2)
      if (near(ring[i],ring[i+1],ring[j]-ring[i],ring[j+1]-ring[i+1],radius)) return false;
  }
  for (const r of roads.query(x-radius-6,y-radius-6,x+radius+6,y+radius+6))
    if (near(r.ax,r.ay,r.dx,r.dy,radius+r.width/2)) return false;
  return true;
}

// The facade frame uses horizontal tangent, altitude and outward normal.
function panel(batch,f,x,z,w,h,v,color) {
  const p = (a,b) => point(f,x+a*w/2,z+b*h,v);
  batch.face(color,[p(-1,0),p(1,0),p(1,1),p(-1,1)]);
}

function crown(batch,f,z,s,low) {
  lathe(batch,f,[[.54*s,z-.12*s],[.61*s,z+.12*s],[.52*s,z+.24*s],[0,z+.24*s]],8,GOLD);
  lathe(batch,f,[[.46*s,z+.20*s],[.52*s,z+.46*s],[0,z+.77*s]],8,0xb81f3b);
  for (const axis of [f,frame(f.x,f.y,f.nx,f.ny)]) {
    for (const side of [-1,1]) {
      const curve = [[.48,.15],[.66,.48],[.54,.72],[0,.88]];
      for (let i=1;i<curve.length;i++) {
        const [a,b]=curve[i-1], [c,d]=curve[i];
        // Two-sided tapered ribbons meet at the same vertices on each hoop.
        const at=(x,y,k)=>point(axis,side*(x+k*.105)*s,z+(y-k*.08)*s,0);
        const strip=[at(a,b,0),at(c,d,0),at(c,d,1),at(a,b,1)];
        batch.face(GOLD,strip);
        batch.face(GOLD,strip.reverse());
      }
    }
    if (low) break;
  }
  box(batch,f,-.068*s,.068*s,z+.83*s,z+1.35*s,-.07*s,.07*s,GOLD);
  box(batch,f,-.21*s,.21*s,z+1.08*s,z+1.2*s,-.08*s,.08*s,GOLD);
}

function dove(batch,f,z,s,color) {
  const at = (u,h,v) => point(f,u*s,z+h*s,v);
  batch.face(color,Array.from({length:14},(_,i)=>at(Math.cos(i*Math.PI/7),Math.sin(i*Math.PI/7),.24)));
  for (const sign of [-1,1]) {
    const wing = [[0,-.14],[.47,-.02],[.84,.46],[.18,.24]].map(([u,h])=>at(sign*u,h,.26));
    batch.face(WHITE,sign>0 ? wing : wing.reverse());
  }
  batch.face(WHITE,[at(-.31,-.62,.27),at(.31,-.62,.27),at(0,.15,.27)]);
  batch.face(WHITE,[at(-.17,.03,.28),at(.17,.03,.28),at(.10,.51,.28),at(-.10,.51,.28)]);
  batch.face(GOLD,[at(.08,.30,.29),at(.36,.34,.29),at(.08,.46,.29)]);
}

function opening(batch,f,x,base,span,height,main,accent,door) {
  const r=span*.5, trim=span*.12, spring=base+height-r;
  const fill=door ? 0x453128 : GLASS;
  panel(batch,f,x,base,span,spring-base,.105,fill);
  const steps=6;
  const top=Array.from({length:steps+1},(_,i)=>point(f,x+r*Math.cos(i*Math.PI/steps),
    spring+r*Math.sin(i*Math.PI/steps),.105));
  batch.face(fill,top);
  arch(batch,f,x,spring,r,trim,.04,.205,main,steps);
  for(const sign of [-1,1]) {
    const u=x+sign*(r+trim/2);
    panel(batch,f,u,base,trim,spring-base,.204,main);
    panel(batch,f,u,spring-.12,trim*1.6,.15,.22,accent);
    if(door) panel(batch,f,x+sign*r*.48,base+.14,span*.38,spring-base-.26,.14,main);
  }
  panel(batch,f,x,spring-.04,span,.08,.15,GOLD);
  panel(batch,f,x,base,span*.068,height,.16,WHITE);
  if(!door) {
    panel(batch,f,x,base+(spring-base)*.50,span,.07,.155,WHITE);
    box(batch,f,x-r-trim*1.6,x+r+trim*1.6,base-.12,base,.04,.27,accent);
  }
}

export function imperio(batch,b,f,level,seed) {
  const [main,accent]=paint[(seed>>>0)%paint.length];
  const w=f.width, g=b.groundZ, half=w/2;
  const h=clamp(b.height-(b.roofHeight||0),1.6,b.height);
  const e=g+h, base=Math.min(g,b.baseZ)-.28;
  const rise=Math.max(b.height-h+.06,clamp(w*.28,1.05,2.4));
  const top=e+rise, trim=Math.min(w*.065,.46);
  box(batch,f,-half,half,base,e,-.06,.06,WHITE);
  const edge=[[-.5,0],[-.46,.33],[-.31,.33],[-.19,.74],[-.09,1],
    [.09,1],[.19,.74],[.31,.33],[.46,.33],[.5,0]].map(([a,b])=>[a*w,e+b*rise]);
  prism(batch,f,edge.slice().reverse(),-.23,.16,WHITE,true);
  for(let i=1;i<edge.length;i++) beam(batch,f,...edge[i-1],...edge[i],Math.min(.18,w*.038),-.25,.22,accent);
  box(batch,f,-half,half,e-.18,e+.05,-.21,.25,main);
  for(const sign of [-1,1]){
    const x=sign*(half-trim/2);
    box(batch,f,x-trim/2,x+trim/2,base,e-.17,0,.19,main);
    if(!level){
      panel(batch,f,x,g+.36,trim*.42,h-.78,.215,accent);
      box(batch,f,x-trim*.72,x+trim*.72,e-.42,e-.18,.02,.26,GOLD);
    }
  }
  crown(batch,f,top,clamp(w*.155,.45,1.02),level);
  if(level)return;
  dove(batch,f,e+rise*.47,Math.min(w*.126,rise*.39),main);
  panel(batch,f,0,e-.235,w,.065,.26,GOLD);
  panel(batch,f,0,base,w,g+.37-base,.088,accent);
  const door=Math.min(w*.256,1.65,h*.54), height=Math.min(h-.55,4.35);
  if(h-height>1.85){
    const y=g+height+(h-height)*.46;
    panel(batch,f,0,y-.48,w*.52,.96,.095,main);
    panel(batch,f,0,y-.36,w*.47,.72,.115,WHITE);
    for(const sign of [-1,0,1]){
      const x=sign*w*.144;
      batch.face(sign?accent:GOLD,[[x-.23,y],[x,y-.27],[x+.23,y],[x,y+.27]].map(([u,h])=>point(f,u,h,.14)));
    }
  }
  opening(batch,f,0,g,door,height,accent,main,true);
  if(w>=3.1)for(const sign of [-1,1]){
    const sill=Math.min(.74,height*.30);
    opening(batch,f,sign*w*.291,g+sill,Math.min(w*.156,1.13,height*.37),height-sill,main,accent,false);
  }
  panel(batch,f,0,g-.16,door*1.42,.20,.43,IRON);
  batch.face(IRON,[point(f,-door*.71,g+.04,.43),point(f,door*.71,g+.04,.43),
    point(f,door*.71,g+.04,0),point(f,-door*.71,g+.04,0)]);
}

export function pointImperio(batch,tile,p,roads,seed) {
  if(![p.x,p.y,p.z].every(Number.isFinite) || !clear(tile,roads,p.x,p.y,2.4))return;
  const a=p.dir>=0 ? p.dir*Math.PI/180 : 0;
  const f=frame(p.x,p.y,-Math.cos(a),Math.sin(a));
  for(const u of [-1.5,1.5])for(const v of [-1.5,1.5]){
    const [x,,z]=point(f,u,0,v);
    if(tile.terrain && Math.abs(sampleTerrain(tile.terrain,tile.size,x,-z)-p.z)>.5)return;
  }
  box(batch,f,-1.55,1.55,p.z-.6,p.z+2.9,-1.5,1.5,WHITE);
  prism(batch,f,[[-1.55,p.z+2.9],[1.55,p.z+2.9],[0,p.z+3.78]],-1.54,1.5,0xab4430);
  imperio(batch,{groundZ:p.z,baseZ:p.z-.32,height:3.78,roofHeight:.88},
    {...f,x:p.x+1.5*f.nx,y:p.y+1.5*f.ny,width:3.1},0,seed);
}

function yard(batch,tile,f,roads,ground,trim) {
  // Two low cheek walls flank a clear entrance. Never fence the road or
  // span a drop between the DEM and the chapel foundation.
  const ends=[];
  for(const sign of [-1,1]){
    const u=sign*Math.min(f.width*.42,4);
    if(Math.abs(u)<1.32)return;
    const [x,,z]=point(f,u,0,1.38);
    if(!clear(tile,roads,x,-z,1.23))return;
    const far=point(f,u,0,2.55);
    const h=tile.terrain ? sampleTerrain(tile.terrain,tile.size,far[0],-far[2]) : ground;
    if(Math.abs(h-ground)>.55)return;
    ends.push({u,h});
  }
  for(const {u,h} of ends){
    const top=(h+ground)*.5+.81;
    box(batch,f,u-.21,u+.21,Math.min(h,ground)-.29,top,.18,2.55,WHITE);
    box(batch,f,u-.24,u+.24,top,top+.15,.15,2.58,trim);
    box(batch,f,u-.30,u+.30,h-.26,top+.38,2.36,2.96,WHITE);
    box(batch,f,u-.33,u+.33,top+.38,top+.53,2.33,2.99,trim);
  }
}

// Only small chapel outlines enter this branch. Existing parish church and
// landmark models are independent of these local facade dimensions.
export function smallChapel(batch,tile,b,f,p,roads,level) {
  const w=f.width, g=b.groundZ, half=w/2, bottom=Math.min(g,b.baseZ)-.32;
  const h=clamp(b.height-(b.roofHeight||0),1.6,b.height);
  const e=g+h, peak=e+Math.max(b.height-h+.06,clamp(w*.19,.8,2.5));
  const stone=p.island?0x343135:p.barra, edge=clamp(w*.064,.20,.56);
  box(batch,f,-half,half,bottom,e,-.04,.05,WHITE);
  prism(batch,f,[[-half,e],[half,e],[0,peak]],-.31,.14,WHITE);
  for(const sign of [-1,1]){
    const x=sign*(half-edge/2);
    beam(batch,f,sign*half,e,0,peak,.17,-.35,.20,stone);
    box(batch,f,x-edge/2,x+edge/2,bottom,e,-.16,.16,stone);
    if(!level && p.island)for(let i=0;i<9;i+=2){
      const step=h/9;
      box(batch,f,x-edge*.84,x+edge*.84,g+i*step,g+(i+.76)*step,-.21,.20,0x514b49);
    }
  }
  // Twin piers straddle the apex. A full-width saddle joins them to the gable.
  const r=clamp(w*.081,.29,.60), spread=r*1.48;
  const spring=peak+r;
  box(batch,f,-spread-.07,spread+.07,peak-.46,peak+.04,-.33,.23,stone);
  for(const side of [-1,1]){
    const x=side*(r+spread)/2;
    box(batch,f,x-(spread-r)/2,x+(spread-r)/2,peak,spring,-.27,.20,WHITE);
  }
  arch(batch,f,0,spring,r,spread-r,-.27,.20,stone,level?4:7);
  const top=spring+spread;
  box(batch,f,-.095,.095,top-.07,top+.71,-.10,.10,IRON);
  box(batch,f,-.29,.29,top+.36,top+.49,-.11,.11,IRON);
  if(level)return;
  box(batch,f,-r,r,spring+.28*r,spring+.51*r,-.12,.10,IRON);
  lathe(batch,f,[[0,spring-r*.66],[.64*r,spring-r*.66],[.33*r,spring],[0,spring+r*.44]],7,0xc38939);
  const door=Math.min(w*.33,1.82,h*.53);
  const height=Math.min(2.88,h*.72);
  panel(batch,f,0,bottom,w,g+h*.16-bottom,.08,stone);
  opening(batch,f,0,g,door,height,stone,p.island?0x726760:WHITE,true);
  if(h>5.5) {
    box(batch,f,-door*.77,door*.77,g+height+.14,g+height+.35,.01,.32,stone);
    for(const side of [-1,1]) {
      const x=side*door*.68;
      box(batch,f,x-.09,x+.09,g,g+height+.14,.02,.22,stone);
    }
  }
  box(batch,f,-door*.71,door*.71,g-.21,g+.045,0,.39,0x71665d);
  const eye=Math.min(.48,(peak-g-height-.5)*.24);
  if(eye>.14){
    for(const [scale,v,color] of [[1,.22,stone],[.64,.24,GLASS]])
      batch.face(color,Array.from({length:12},(_,i)=>point(f,eye*scale*Math.cos(i*Math.PI/6),
        (peak+g+height)/2+eye*scale*Math.sin(i*Math.PI/6),v)));
  }
  if(p.alentejo)yard(batch,tile,f,roads,g,stone);
}
