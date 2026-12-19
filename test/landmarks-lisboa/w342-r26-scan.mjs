import { readFileSync } from 'node:fs';
import { project } from '../../shared/geo.js';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/lisboa/index.js';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { adapter, partsFor } from '../landmarks/elevations.mjs';
import { terrainFrame, SURVEYS } from './w342-r25-audit.mjs';

class DataTexture {
  constructor(data, width, height) {
    this.image = { data, width, height };
  }
  dispose() {}
}
class CanvasTexture extends DataTexture {}
const THREE = { ...adapter, DataTexture, CanvasTexture };

// Canvas-backed roof and ceramic maps count as textured. The scanner
// needs the material assignment only and does not render their raster.
function canvasStubs(run) {
  const previous=globalThis.OffscreenCanvas;
  const noop=()=>{};
  const ctx=new Proxy({},{
    get(target,key) {
      if(key==='createLinearGradient' || key==='createRadialGradient') return ()=>({addColorStop:noop});
      return target[key]??noop;
    },
  });
  globalThis.OffscreenCanvas=class { getContext() { return ctx; } };
  try { return run(); }
  finally {
    if(previous===undefined) delete globalThis.OffscreenCanvas;
    else globalThis.OffscreenCanvas=previous;
  }
}
const sub = (a,b) => a.map((v,i)=>v-b[i]);
const dot = (a,b) => a.reduce((sum,v,i)=>sum+v*b[i],0);
const cross = ([x,y,z],[u,v,w]) => [y*w-z*v,z*u-x*w,x*v-y*u];

export function meshes(world,id) {
  const record=LANDMARKS.find(row=>row.id===id);
  const frame=terrainFrame(world,record), {c,s,e,n,base}=frame;
  const model=canvasStubs(()=>createLandmark(id,{THREE,groundZ:base,e,n,geographicElevation:true,settings:{quality:'high'}}));
  const local=(u,h,v)=>[u*c-v*s,h,-u*s-v*c];
  return { frame,model,local,triangles:partsFor(model.levels?.[0]?.object??model,false)
    .flatMap(({triangles,material})=>triangles.map(triangle=>({ triangle, material }))) };
}

export function cast(scene,camera,offsetX=0,offsetY=0) {
  const {frame,local,triangles}=scene, {e,n,base}=frame;
  const [E,N]=project(0,camera.lon,camera.lat);
  const start=local(E-e,camera.h-base,N-n);
  const y=camera.yaw+offsetX,p=camera.pitch+offsetY;
  const dir=local(-Math.sin(y)*Math.cos(p),Math.sin(p),Math.cos(y)*Math.cos(p));
  let front=null,back=null;
  for (const {triangle:[a,b,c],material} of triangles) {
    const ab=sub(b,a),ac=sub(c,a),h=cross(dir,ac),det=dot(ab,h);
    if (Math.abs(det)<1e-8) continue;
    const s=sub(start,a),u=dot(s,h)/det,q=cross(s,ab),v=dot(dir,q)/det,t=dot(ac,q)/det;
    if (u<0 || v<0 || u+v>1 || t<=.001) continue;
    const hit={t,material,point:start.map((v,i)=>v+t*dir[i])};
    if(det>0 && (!front || front.t>t)) front=hit;
    if(det<0 && (!back || back.t>t)) back=hit;
  }
  return {front,back};
}

export function forts(world) {
  const poses=JSON.parse(readFileSync('tools/qa/cameras/polish-w342-r24.json','utf8'));
  return ['forte-de-sao-juliao-da-barra','forte-de-santo-antonio-da-barra'].map(id=>{
    const camera=poses.find(p=>p.name===id);
    const scene=meshes(world,id);
    try {
      const rays=[0,-.17,.17].flatMap(x=>[0,-.12,.12].map(y=>cast(scene,camera,x,y)));
      const [x,y]=project(0,camera.lon,camera.lat);
      return {id,ground:world.ground(0,x,y).h,pose:checkPose(world,camera).before,rays};
    } finally { disposeLandmark(scene.model); }
  });
}

function cost(root) {
  const materials=new Set();
  let triangles=0,draws=0,untextured=0;
  root.traverse(mesh=>{
    if (!mesh.isMesh) return;
    const g=mesh.geometry;
    const count=(g.index?.count??g.attributes.position.count)/3*(mesh.isInstancedMesh?mesh.count:1);
    triangles+=count;
    draws++;
    materials.add(mesh.material.name);
    if(!mesh.material.map) untextured+=count;
  });
  return {triangles,draws,materials:materials.size,untextured};
}

export function scan() {
  return LANDMARKS.map(row=>{
    const root=canvasStubs(()=>createLandmark(row.id,{THREE,geographicElevation:true,settings:{quality:'high'}}));
    const area=row.footprint.width*row.footprint.depth;
    try {
      const levels=(root.levels??[{object:root}]).map(({object})=>cost(object));
      const first=levels[0];
      return {id:row.id,area,density:first.triangles/area,ratio:first.untextured/first.triangles,
        parts:SURVEYS.get(row.id)?.map(p=>p.role),levels};
    } finally { disposeLandmark(root); }
  }).sort((a,b)=>a.density-b.density || a.levels[0].materials-b.levels[0].materials ||
    b.ratio-a.ratio || a.id.localeCompare(b.id,'en'));
}

if (import.meta.main) {
  if(process.argv.includes('--forts')) console.log(JSON.stringify(forts(createWorld(tileReader('data/tiles-v10')))));
  else console.log(JSON.stringify(scan()));
}
