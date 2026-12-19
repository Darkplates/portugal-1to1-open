import { readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeTile } from '../../shared/tilecodec.js';
import { sampleTerrain } from '../../client/engine/collision.js';
import { hash32 } from '../../shared/hash.js';

// Surveyed outer edges, ordered with the working deck on the left.
const quays = [
  [952717306,-63029,-192193,-62118,-192896],
  [286184918,-47783,168493,-47504,168717],
  [286184916,-46115,169658,-46545,169326],
  [437795195,-90676,-107220,-89611,-106987],
  [119083734,-64795,-127676,-64178,-128060],
  [952700849,-65457,-127255,-64876,-127432],
  [952717300,-65962,-190666,-65968,-190474],
  [952717300,-66434,-190922,-66446,-190614],
];

function inside([x,y], ring) {
  let hit = false;
  for (let i=0,j=ring.length-1; i<ring.length; j=i++) {
    const [a,b]=ring[i], [c,d]=ring[j];
    if ((b>y)!==(d>y) && x<(c-a)*(y-b)/(d-b)+a) hit=!hit;
  }
  return hit;
}

function local([x,y], a, u, v) {
  return [x+u*Math.cos(a)-v*Math.sin(a), y+u*Math.sin(a)+v*Math.cos(a)];
}

function box(p,a,w,d) {
  return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>local(p,a,u*w/2,v*d/2));
}

const side = ([a,b],[c,d],[x,y]) => (c-a)*(y-b)-(d-b)*(x-a);
function crosses(r,s) {
  return r.some((a,i)=>{
    const b=r[(i+1)%r.length];
    return s.some((c,j)=>{
      const d=s[(j+1)%s.length];
      return side(a,b,c)*side(a,b,d)<0 && side(c,d,a)*side(c,d,b)<0;
    });
  });
}
function overlap(r,s) {
  return inside(r[0],s)||inside(s[0],r)||crosses(r,s);
}
export function fits(rect, rings) {
  return rect.every(p=>inside(p,rings[0])) && !crosses(rect,rings[0]) &&
    rings.slice(1).every(hole=>!overlap(rect,hole));
}

const cache = new Map();
function ground(zone,[x,y]) {
  const path='data/tiles-v10/'+zone+'/0/'+Math.floor(x/512)+'/'+Math.floor(y/512)+'.bin.gz';
  if (!cache.has(path)) cache.set(path,existsSync(path)?decodeTile(gunzipSync(readFileSync(path))):null);
  const t=cache.get(path);
  if (!t) return {water:true,h:0};
  x-=t.originX; y-=t.originY;
  const cell=t.landcover.cls[Math.floor(y/4)*128+Math.floor(x/4)];
  return {water:cell===1||cell===2,h:sampleTerrain(t.terrain,512,x,y)};
}

export function layout({name,z,all}) {
  cache.clear();
  const objects=[], occupied=[];
  const buildings=all.filter(f=>f.t==='b').map(f=>{
    const r=f.rings[0], xs=r.map(p=>p[0]), ys=r.map(p=>p[1]);
    return {r,x:Math.min(...xs),X:Math.max(...xs),y:Math.min(...ys),Y:Math.max(...ys)};
  });
  function place(kind,p,a,w,d,rings,seed) {
    const rect=box(p,a,w,d), [x,y]=p, radius=Math.hypot(w,d)/2;
    if (rings && !fits(rect,rings)) return false;
    if (occupied.some(r=>overlap(rect,r))) return false;
    if (buildings.some(b=>b.x<x+radius&&b.X>x-radius&&b.y<y+radius&&b.Y>y-radius&&overlap(rect,b.r))) return false;
    const wet=kind==='ship'||kind==='tanker';
    const samples=[p,...rect];
    for(let i=0;i<4;i++){
      const [u,v]=rect[i], [s,t]=rect[(i+1)%4];
      const count=Math.ceil(Math.hypot(u-s,v-t)/8);
      for(let j=1;j<count;j++) samples.push([u+(s-u)*j/count,v+(t-v)*j/count]);
    }
    const heights=samples.map(q=>ground(z,q));
    if(heights.some(g=>g.water!==wet||!Number.isFinite(g.h)))return false;
    let h=heights[0].h;
    if(!wet && (h<1 || heights.some(g=>Math.abs(g.h-h)>(kind==='stack'?2:5)))) return false;
    // Fit a support plane through all three wheel contacts.
    const slope=[];
    const scale={jet:1,wide:1.53,prop:.74}[kind];
    const elevation=(u,v)=>ground(z,local(p,a,u,v)).h;
    if(scale){
      const left=elevation(-3*scale,-2*scale),right=elevation(3*scale,-2*scale);
      const rear=(left+right)/2, nose=elevation(0,13*scale);
      const dx=(right-left)/(6*scale), dz=(rear-nose)/(15*scale);
      if(Math.hypot(dx,dz)>.065)return false;
      h=rear-2*scale*dz;
      slope.push(+dx.toFixed(5)||0,+dz.toFixed(5)||0);
    }
    if(kind==="crane"){
      const feet=[-9,9].flatMap(u=>[-12,12].map(v=>elevation(u,v)));
      h=Math.max(...feet);
      if(h-Math.min(...feet)>3.5)return false;
    }
    if(kind==="stack"){
      const base=heights.map(g=>g.h);
      h=Math.max(...base);
      if(h-Math.min(...base)>2.5)return false;
    }
    occupied.push(rect);
    objects.push([kind,+x.toFixed(2),+y.toFixed(2),+a.toFixed(5),wet?0:+h.toFixed(2),hash32(seed)%4,...slope]);
    return true;
  }
  const terminals=all.filter(f=>f.tags.aeroway==='terminal'&&f.rings).flatMap(f=>f.rings[0]);
  const stands=all.filter(f=>f.tags.aeroway==='parking_position'&&f.t==='p');
  const major=/lisbon|porto-airport|faro/.test(name);
  let planes=0, wide=0;
  for(const apron of all.filter(f=>f.tags.aeroway==='apron'&&f.rings)){
    const ring=apron.rings[0];
    const candidates=stands.filter(f=>inside([f.x,f.y],ring));
    if(!candidates.length && !stands.length){
      for(let i=0;i<ring.length;i++){
        const [x,y]=ring[i], [u,v]=ring[(i+1)%ring.length], a=Math.atan2(v-y,u-x);
        for(let s=20;s<Math.hypot(u-x,v-y)-18;s+=42){
          const [e,n]=local([x,y],a,s,22);
          candidates.push({x:e,y:n,id:hash32(apron.id,i,s)});
        }
      }
    }
    for(const {x,y,id} of candidates){
      if(planes>=(major?28:name.includes('madeira')?10:5))break;
      const p=[x,y], dist=([u,v])=>Math.hypot(x-u,y-v);
      const [u,v]=(terminals.length?terminals:ring).reduce((a,b)=>dist(a)<dist(b)?a:b);
      const heading=Math.atan2(x-u,v-y);
      const types=major?(wide<2&&!name.includes('faro')?['wide','jet']:['jet']):
        (/madeira|ponta|porto-santo|terceira/.test(name)&&planes%3!==2?['jet','prop']:['prop']);
      for(const kind of types){
        const size={wide:59,jet:39,prop:29}[kind];
        let spot,a;
        for(const turn of [0,0.22,-0.22,0.44,-0.44]){
          a=heading+turn;
          spot=[0,8,16,24,32,-8,-16,-24].map(t=>local(p,a,0,-t)).find(q=>place(kind,q,a,size,size,apron.rings,id));
          if(spot)break;
        }
        if(!spot)continue;
        if(kind==='wide')wide++;
        if(planes++%3===0)place('van',local(spot,a,size/2+3,8),a,3,6,apron.rings,id);
        break;
      }
    }
  }
  for(const [id,x,y,u,v] of quays){
    const area=all.find(f=>f.id===id&&f.rings);
    if(!area || (name==='oil')!==(id===952717300))continue;
    const a=Math.atan2(v-y,u-x), len=Math.hypot(u-x,v-y);
    const at=(s,t)=>local([x,y],a,s,t);
    const oil=name==='oil';
    for(let s=len>900?220:len/2;s<len-80;s+=440){
      for(const offset of [26,35,46,60,78]){
        if(place(oil?'tanker':'ship',at(s,-offset),a,oil?174:208,32,null,id+s))break;
      }
    }
    if(oil)continue;
    const positions=[];
    function crane(s){
      if(s<15||s>len-15||positions.some(q=>Math.abs(q-s)<32))return;
      for(const t of [19,25,32,40]){
        if(place('crane',at(s,t),a,22,28,area.rings,id+Math.round(s))){
          positions.push(s);break;
        }
      }
    }
    for(const f of all.filter(f=>f.t==='p'&&f.tags.man_made==='crane')){
      const [s,t]=local([0,0],-a,f.x-x,f.y-y);
      if(Math.abs(t)<45)crane(s);
    }
    for(let s=48;s<len;s+=105)if(!positions.some(q=>Math.abs(q-s)<85))crane(s);
    for(let t=65;t<235;t+=24)for(let s=22;s<len;s+=44)
      place('stack',at(s,t),a,38,14,area.rings,hash32(id,s,t));
  }
  return {name,z,objects};
}




