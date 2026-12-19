import { hasReplayControls } from './historical-control.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { buildBuildings } from '../../client/buildings/build.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { RELIEF_BACK, RELIEF_SOLID } from '../../client/buildings/facade-relief.js';
import { unproject } from '../../shared/geo.js';
import { round26Cameras, surfaceScene, savedBuildings } from './round26-scene.mjs';

export const revealViews = ['lisboa-alfama-sao-miguel','faro-cidade-velha','ponta-delgada-portas'];

const subtract=(a,b)=>a.map((value,i)=>value-b[i]);
const dot=(a,b)=>a.reduce((sum,value,i)=>sum+value*b[i],0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];

export function firstWallHit(mesh, eye, direction) {
  let best=Infinity, vertex;
  for (let i=0;i<mesh.indices.length;i+=3) {
    const [ia,ib,ic]=mesh.indices.subarray(i,i+3);
    const point=v=>mesh.positions.subarray(v*3,v*3+3);
    const a=point(ia), u=subtract(point(ib),a), v=subtract(point(ic),a);
    const normal=cross(direction,v), det=dot(u,normal);
    if (det<=1e-8) continue;
    const t=subtract(eye,a), s=dot(t,normal)/det;
    if (s<0 || s>1) continue;
    const q=cross(t,u), w=dot(direction,q)/det;
    if (w<0 || s+w>1) continue;
    const distance=dot(v,q)/det;
    if (distance>.04 && distance<best) { best=distance; vertex=ia; }
  }
  return {distance:best,vertex};
}

function nearOpening(mesh, eye, candidates, tile) {
  for (const {point,distance} of candidates.sort((a,b)=>a.distance-b.distance).slice(0,12)) {
    const ray=subtract(point,eye).map(v=>v/distance);
    const hit=firstWallHit(mesh,eye,ray);
    const words=mesh.attrs.aAppearance.array;
    if (hit.vertex===undefined || !(words[hit.vertex*4]&RELIEF_BACK) || Math.abs(hit.distance-distance)>.02) continue;
    const next=point.map((v,i)=>v-ray[i]*Math.min(9,distance));
    const immediate=firstWallHit(mesh,next,ray);
    if (immediate.vertex!==hit.vertex) continue;
    const [lon,lat]=unproject(tile.zone,tile.originX+next[0],tile.originY-next[2]);
    return {distance:+distance.toFixed(2), replayDistance:+immediate.distance.toFixed(2),
      pose:{lon,lat,h:next[1],yaw:Math.atan2(-ray[0],-ray[2]),pitch:Math.asin(ray[1])} };
  }
}

export async function inspectWorker(camera, build=buildBuildings, distance=0, cameraPriority=build===buildBuildings) {
  const {owner,tiles,pose,e,n} = surfaceScene(camera);
  let detail, streamed, detailCenter;
  const key=`${owner.zone}/0/${owner.x}/${owner.y}`;
  const timing={};
  const request={quality:'high',level:0,time:camera.time,zone:owner.zone,x:owner.x,y:owner.y,key,distance,
    ...(cameraPriority && {facadeEye:[e,n]}),
    neighbours:tiles.filter(t=>t!==owner),pluginIds:[]};
  const {meshes}=await buildTilePayload(request,owner,{styleRuralBuildings,buildings:{buildBuildings(tile,options) {
    // This historical packet uses the original Round 31 L0 promotion.
    // The production distance-independent contract is covered by Round 52.
    const legacy={...options,nearWindowReveals:false,
      ...(distance>=512 && {detail:1,streamedFacadeRelief:false,detailCenter:undefined})};
    ({detail,streamedFacadeRelief:streamed,detailCenter}=legacy);
    return build(tile,legacy);
  }}},undefined,timing);
  const buildings=meshes.filter(mesh=>mesh.key.startsWith('bld.'));
  const facade=buildings.find(mesh=>mesh.key==='bld.facade');
  if (!facade) throw new Error(`No facade batch in ${key}`);
  const {positions,normals,indices}=facade;
  const word=facade.attrs.aAppearance.array;
  const sin=Math.sin(pose.yaw), cos=Math.cos(pose.yaw);
  const x=e-owner.originX,z=owner.originY-n;
  const candidates=[];
  let backs=0,solids=0,near=0,nearest=Infinity,nearestUncut=Infinity;
  for (let i=0;i<indices.length;i+=3) {
    const [a,b,c]=indices.subarray(i,i+3), code=word[a*4];
    if (code&RELIEF_SOLID) { solids++; continue; }
    if (code&RELIEF_BACK) backs++;
    const centre=k=>(positions[a*3+k]+positions[b*3+k]+positions[c*3+k])/3;
    const dx=centre(0)-x,dy=centre(1)-pose.h,dz=centre(2)-z;
    const forward=-sin*dx-cos*dz, right=cos*dx-sin*dz;
    if (forward<=0 || Math.abs(right)>forward*1.17 || Math.abs(dy)>forward*.75 ||
         dx*normals[a*3]+dz*normals[a*3+2]>=0) continue;
    const metres=Math.hypot(dx,dy,dz);
    if (code&RELIEF_BACK) {
      if (metres<15) near++;
      nearest=Math.min(nearest,metres);
      if (metres<24) candidates.push({point:[centre(0),centre(1),centre(2)],distance:metres});
    } else nearestUncut=Math.min(nearestUncut,metres);
  }
  const direct = nearOpening(facade,[x,pose.h,z],candidates,owner);
  return {name:camera.name,key,distance,detail,streamed:!!streamed,detailCenter:detailCenter??null,backs,solids,near,
    direct:direct??null,
    nearest:Number.isFinite(nearest)?+nearest.toFixed(2):null,
    nearestUncut:Number.isFinite(nearestUncut)?+nearestUncut.toFixed(2):null,
    vertices:buildings.reduce((sum,m)=>sum+m.positions.length/3,0),
    triangles:buildings.reduce((sum,m)=>sum+m.indices.length/3,0),
    draws:buildings.length};
}

if (import.meta.main && hasReplayControls('W340_ROUND30')) {
  const {W340_ROUND30}=process.env;
  const before=await savedBuildings(W340_ROUND30);
  const report=[];
  for (const name of revealViews) {
    const camera=round26Cameras.find(p=>p.name===name);
    const row={name,R30:await inspectWorker(camera,before),R31:await inspectWorker(camera),
      beyond:await inspectWorker(camera,buildBuildings,512)};
    report.push(row);
    console.log(JSON.stringify(row));
  }
  writeFileSync(new URL('./r31/worker.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
  const review = report.map(({name})=>round26Cameras.find(camera=>camera.name===name));
  const faro=report.find(row=>row.name==='faro-cidade-velha')?.R31.direct;
  if (faro) review.push({...faro.pose,name:'faro-cidade-velha-nine-metres',time:16});
  review.push(...round26Cameras.filter(camera=>['porto-cais-ribeira','braga-rua-souto'].includes(camera.name)));
  writeFileSync(new URL('./r31/poses.json',import.meta.url),JSON.stringify(review,null,2)+'\n');
}
