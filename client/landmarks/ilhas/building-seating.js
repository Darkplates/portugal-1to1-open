import { insideRing } from './mesh.js';
import { terrainSampler } from '../../ground/terrain.js';

// A piecewise planar terrain attains its extrema at grid vertices,
// footprint corners or intersections of the boundary and triangle edges.
// Work in tile coordinates, including the SE–NW diagonal of each cell.
export function terrainRange(rings, step, sample) {
  let min=Infinity, max=-Infinity;
  function visit(x,y) {
    const z=sample(x,y);
    if (!Number.isFinite(z)) return;
    min=Math.min(min,z);
    max=Math.max(max,z);
  }
  for (const ring of rings) for (let i=0;i<ring.length;i++) {
    const [x,y]=ring[i], [u,v]=ring[(i+1)%ring.length];
    visit(x,y);
    for (const [a,b] of [[x,u],[y,v],[x+y,u+v]]) {
      for (let j=Math.floor(Math.min(a,b)/step)+1;j*step<Math.max(a,b);j++) {
        const t=(j*step-a)/(b-a);
        visit(x+(u-x)*t,y+(v-y)*t);
      }
    }
  }
  const [outer,...holes]=rings;
  const xs=outer.map(p=>p[0]), ys=outer.map(p=>p[1]);
  const right=Math.max(...xs), top=Math.max(...ys);
  for (let x=Math.ceil(Math.min(...xs)/step)*step;x<right;x+=step)
    for (let y=Math.ceil(Math.min(...ys)/step)*step;y<top;y+=step)
      if (insideRing(x,y,outer) && !holes.some(r=>insideRing(x,y,r))) visit(x,y);
  return min<=max ? {min,max} : null;
}

// Rigid shift shared by all levels. Extend only the hidden foundation
// edge downhill. Keep the root anchor, storey heights and LOD origin.
export function seatBuilding(root,payload,world) {
  const models=root.children.filter(model=>model.userData.foundation);
  if (!models.length || !(payload.size>0 && payload.terrain.n>=2)) return;
  const {rings,eave}=models[0].userData.foundation;
  const c=Math.cos(root.rotation.y), s=Math.sin(root.rotation.y);
  const local=rings.map(r=>r.map(([x,z])=>[
    root.position.x+c*x+s*z,-root.position.z+s*x-c*z
  ]));
  const sample=terrainSampler(payload), size=payload.size;
  const range=terrainRange(local,size/(payload.terrain.n-1),(x,y)=>
    x>=0 && y>=0 && x<=size && y<=size ? sample(x,y) :
      world?.sampleGround?.(payload.originX+x,payload.originY+y));
  if (!range) return;
  for (const model of models) {
    const base=model.userData.foundation;
    model.position.y=Math.max(base.offset,range.max+.25-eave-root.position.y);
    const bottom=Math.min(base.bottom,range.min-.35-root.position.y-model.position.y);
    const previous=base.current ?? base.bottom;
    if (bottom===previous) continue;
    for (const mesh of model.children) {
      const attr=mesh.geometry.attributes.position;
      let changed=false;
      for (let j=1;j<attr.array.length;j+=3) if (attr.array[j]===Math.fround(previous)) {
        attr.array[j]=bottom;
        changed=true;
      }
      if (changed) {
        attr.needsUpdate=true;
        mesh.geometry.boundingBox=null;
        mesh.geometry.boundingSphere=null;
      }
    }
    base.current=bottom;
  }
}
