import {circlePolygonPush} from '../engine/collision.js';
import {decorSurface,fitDecor} from '../decor/placement.js';
import {laneSurface} from './lane-surface.js';

// Live Decor has already fitted the furniture. Headless workers send the
// raw placements instead. Fit them to the same pavement before using them.
export function walkerFurniture(payload,live){
  if(live)return live;
  const raw=payload.plugins?.decor;
  if(!raw?.placements || !payload.meshes?.length)return raw;
  const meshes=payload.meshes.map(m=>({userData:{meshKey:m.key},
    geometry:{attributes:{position:{array:m.positions}},index:{array:m.indices}}}));
  return fitDecor(raw,decorSurface(meshes,raw.placements),
    (x,y,yaw,w,d,r=0)=>{
      const margin=Math.hypot(w,d)+r+1.4;
      return Math.min(x,y,payload.size-x,payload.size-y)>=margin;
    },meshes);
}

const cell=(e,n)=>Math.floor(e/8)*4194304+Math.floor(n/8);
const tileId=(zone,e,n)=>zone*2**36+Math.floor(e/512)*131072+Math.floor(n/512);
const pavement=new Set(['gnd.asphalt','gnd.calcada','gnd.sett','gnd.dirt']);
const radius=.19;

// Choose the shortest supported side step. The caller validates the same
// floor, walk area, occupied space and obstruction rules as the original pose.
export function pedestrianBypass(at, yaw, seed, canPlace, limit = 1.6) {
  const east = Math.cos(yaw), north = Math.sin(yaw), first = seed % 2 ? 1 : -1;
  for (const step of [.4, .55, .8, 1.2, 1.6]) {
    if (step > limit) break;
    for (const side of [first, -first]) {
      const e = at.e + east * step * side, n = at.n + north * step * side;
      const h = canPlace(e, n, at.h);
      if (Number.isFinite(h)) return { e, n, h };
    }
  }
}

// Index solid pedestrian-height furniture and building footprints once.
// Test the actual pose after queue adjustment, including shopping walkers
// and far instances that bypass the near spacing solver.
export class WalkerClearance {
  tiles=new Map();
  cells=new Map();
  surfaces=new Map();

  remove(key){
    const owner=this.tiles.get(key);
    if(!owner)return;
    for(const id of owner.ids){
      const keep=this.cells.get(id).filter(b=>b.owner!==owner);
      if(keep.length)this.cells.set(id,keep);
      else this.cells.delete(id);
    }
    this.tiles.delete(key);
    this.surfaces.delete(owner.id);
  }

  clear(){
    this.cells.clear();
    this.surfaces.clear();
    this.tiles.clear();
  }

  add(key,payload,decor){
    this.remove(key);
    if(payload.level!==0)return;
    const {originX,originY,zone}=payload;
    const owner={originX,originY,zone,ids:new Set()};
    this.tiles.set(key,owner);
    const add=(b,x,y,X,Y)=>{
      if(!Number.isFinite(x+y+X+Y))return;
      b.owner=owner;
      b.x0=x+originX-radius;b.x1=X+originX+radius;
      b.y0=y+originY-radius;b.y1=Y+originY+radius;
      for(let i=Math.floor(b.x0/8);i<=Math.floor(b.x1/8);i++){
        for(let j=Math.floor(b.y0/8);j<=Math.floor(b.y1/8);j++){
          const id=i*4194304+j;
          let list=this.cells.get(id);
          if(!list){list=[];this.cells.set(id,list)}
          list.push(b);owner.ids.add(id);
        }
      }
    };
    for(const shape of payload.colliders??[]){
      const p=shape.ring;
      let x=Infinity,y=Infinity,X=-Infinity,Y=-Infinity;
      for(let i=0;i<p.length;i+=2){
        x=Math.min(x,p[i]);X=Math.max(X,p[i]);
        y=Math.min(y,p[i+1]);Y=Math.max(Y,p[i+1]);
      }
      add({shape,base:shape.baseZ,top:shape.topZ},x,y,X,Y);
    }
    for(const batch of decor?.batches??[]){
      if(batch.season || !['box','cylinder'].includes(batch.model))continue;
      const m=batch.matrices;
      for(let i=0;i<m.length;i+=16){
        const w=Math.hypot(m[i],m[i+2]),l=Math.hypot(m[i+8],m[i+10]),h=m[i+5];
        if(!w||!l||h<.03)continue;
        const x=m[i+12],y=-m[i+14],z=m[i+13];
        const c=m[i]/w,s=-m[i+2]/w;
        const dx=(Math.abs(c)*w+Math.abs(s)*l)/2,dy=(Math.abs(s)*w+Math.abs(c)*l)/2;
        add({x:x+originX,y:y+originY,base:z-h/2,top:z+h/2,c,s,w:w/2,l:l/2},x-dx,y-dy,x+dx,y+dy);
      }
    }
    // Ground road ranges alone omit raised sidewalks. Keep the extra
    // sampling separate from driving, route selection and simulation.
    owner.id=tileId(zone,originX,originY);
    const meshes=payload.meshes?.filter(m=>pavement.has(m.key)&&m.indices?.length);
    if(meshes?.length)this.surfaces.set(owner.id,{originX,originY,meshes,terrain:payload.terrain,size:payload.size});
  }

  surface(zone,e,n){
    const id=tileId(zone,e,n),entry=this.surfaces.get(id);
    if(!entry?.meshes)return entry;
    const floor=laneSurface(entry,null,m=>[0,m.indices.length]);
    this.surfaces.set(id,floor);
    return floor;
  }

  blocked(zone,e,n,h,seated){
    const list=this.cells.get(cell(e,n));
    if(!list)return false;
    for(const b of list){
      if(b.owner.zone!==zone || e<b.x0||e>b.x1||n<b.y0||n>b.y1||
          h+.08>=b.top||h+1.8<=b.base)continue;
      if(b.shape){
        if(circlePolygonPush(e-b.owner.originX,n-b.owner.originY,radius,b.shape.ring,b.shape.holes))return true;
      }else if(!seated){
        const dx=e-b.x,dy=n-b.y;
        if(Math.abs(dx*b.c+dy*b.s)<b.w+radius && Math.abs(dx*b.s-dy*b.c)<b.l+radius)return true;
      }
    }
    return false;
  }
}

