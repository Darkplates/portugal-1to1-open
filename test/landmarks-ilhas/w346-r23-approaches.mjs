import { readFileSync, writeFileSync } from 'node:fs';
import { project, unproject } from '../../shared/geo.js';
import { createLandmark, LANDMARKS, disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { coursedSites } from '../../client/landmarks/ilhas/coursed-stone.js';
import { partsFor } from '../landmarks/elevations.mjs';
import { THREE } from './three-fixture.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { checkPose } from '../../tools/qa/pose-check.mjs';

let readTiles;
const read = (...coords) => (readTiles ??= tileReader('data/tiles-v10'))(...coords);
const world = createWorld(read);
const sub = (a,b) => a.map((v,i)=>v-b[i]);
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];

export function modelFor(entry,allowPlain,three=THREE) {
  const {id,zone,lat,lon,heightRef,rotationDeg}=entry;
  const [e,n]=project(zone,lon,lat);
  const groundZ=heightRef==='sea' ? 0 : world.ground(zone,e,n).h;
  const root=createLandmark(id,{THREE:three,settings:{quality:'high'},zone,e,n,groundZ},0);
  root.rotation.y=-(rotationDeg??0)*Math.PI/180;
  root.position.set(e,groundZ,-n);
  try {
    return partsFor(root,false).flatMap(({material,triangles})=>triangles?.map(points=>{
      const [a,b,c]=points.map(([x,y,z])=>[x,-z,y]);
      const u=sub(b,a),v=sub(c,a);
      const normal=cross(u,v),area=Math.hypot(...normal);
      const slot=material.split('.').at(-1);
      const plains=Array.isArray(allowPlain) ? allowPlain : ['basalt','white','ruin','trim','concrete'];
      const proof=coursedSites[id]?.[slot] ?? (allowPlain && plains.includes(slot) ? slot : undefined);
      return {a,u,v,area,normal:normal.map(w=>w/area),proof};
    })??[]);
  } finally { disposeLandmark(root); }
}

export function ray(first,second,faces,limit=1.003) {
  const direction=sub(second,first);
  let nearest=limit,found;
  for(const face of faces) {
    const {a,u,v}=face;
    const p=cross(direction,v), det=dot(u,p);
    if(Math.abs(det)<1e-8) continue;
    const s=sub(first,a), x=dot(s,p)/det;
    if(x < -.00001 || x > 1.00001) continue;
    const q=cross(s,u), y=dot(direction,q)/det;
    if(y < -.00001 || x+y > 1.00001) continue;
    const t=dot(v,q)/det;
    if(t>0 && t<nearest) {nearest=t;found=face;}
  }
  return {nearest,found};
}

const roadCache = new Map();
function roadDistance(zone,e,n) {
  const j=Math.floor(e/512), k=Math.floor(n/512);
  const id=[zone,j,k].join('/');
  if(!roadCache.has(id)) roadCache.set(id,read(zone,j,k)?.roads??[]);
  let result=Infinity;
  for(const {pts,layer} of roadCache.get(id)) {
    if(layer!==0) continue;
    const x=e-j*512,y=n-k*512;
    for(let i=2;i<pts.length;i+=2) {
      const ax=pts[i-2], ay=pts[i-1], dx=pts[i]-ax,dy=pts[i+1]-ay;
      const t=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy)));
      result=Math.min(result,Math.hypot(x-ax-t*dx,y-ay-t*dy));
    }
  }
  return result;
}

export function approachEvidence(camera,limit,allowPlain=false,three=THREE) {
  const entry=LANDMARKS.find(e=>e.id===camera.name), {zone, id, osmIds}=entry;
  const p=project(zone,camera.lon,camera.lat);
  const target=[...project(zone,camera.target.lon,camera.target.lat),camera.target.h];
  const eye=[...p,camera.h];
  const terrain=world.ground(zone,...p);
  const hit=ray(eye,target,modelFor(entry,allowPlain,three),limit);
  return {
    height: camera.h-terrain.h,
    distance: Math.hypot(...sub(eye,target)),
    road: roadDistance(zone,...p),
    clean: !checkPose(world,camera).before.bad && !terrain.water,
    proof: hit.found?.proof,
    wall: hit.found && Math.abs(hit.found.normal[2])<.43,
    targetClear: !world.blocked(zone,...eye,...sub(target,eye),{id,osmIds}),
    fraction: hit.nearest,
  };
}

export function findCamera(id,distances=[16,20,25,32,40,52,63,80],select=()=>true,
    allowPlain=false,{three=THREE,faceLimit=140}={}) {
  const entry=LANDMARKS.find(e=>e.id===id), {zone,osmIds}=entry;
  const model=modelFor(entry,allowPlain,three);
  const [e,n]=project(zone,entry.lon,entry.lat);
  const faces=model.filter(f=>f.proof && f.area>1 && Math.abs(f.normal[2])<.43)
    .sort((a,b)=>b.area-a.area);
  let best;
  for(const face of faces.slice(0,faceLimit)) {
    const {a,u,v,normal}=face;
    const [x,y,z]=a.map((v0,i)=>v0+(u[i]+v[i])/3);
    if(!select(x,y,z)) continue;
    if(id==='fortaleza-do-monte-brasil' && Math.hypot(x-e,y-n)>180) continue;
    if(z-world.ground(zone,x,y).h<.65) continue;
    const perpendicular=Math.atan2(normal[0],normal[1]);
    // Test both sides. A full single-sided ray is checked below.
    for(const angle of [perpendicular,perpendicular+Math.PI]) {
      for(const delta of [0,.28,-.28,.55,-.55,.8,-.8]) {
        for(const distance of distances) {
          const yaw=angle+delta, dx=distance*Math.sin(yaw),dy=distance*Math.cos(yaw);
          const cx=x+dx,cy=y+dy,g=world.ground(zone,cx,cy),h=g.h+1.65;
          const pitch=Math.atan2(z-h,distance);
          if(g.water || Math.abs(pitch)>.51) continue;
          const road=roadDistance(zone,cx,cy);
          const score=Math.min(road,50)*2.1+Math.abs(distance-24)*.27+Math.abs(pitch)*15+
            Math.abs(delta)*1.5-Math.log(1+face.area)*.8+(id==='fortaleza-do-monte-brasil'?Math.hypot(x-e,y-n)/90:0);
          if(best && best.score<=score) continue;
          const first=[cx,cy,h], second=[x,y,z];
          if (world.blocked(zone,cx,cy,h,-dx,-dy,z-h,{id,osmIds})) continue;
          const {found,nearest}=ray(first,second,model);
          if(!found?.proof || Math.abs(found.normal[2])>.43 || nearest<.993) continue;
          if(dot(found.normal,sub(first,second))<=0) continue;
          const [lon,lat]=unproject(zone,cx,cy),[targetLon,targetLat]=unproject(zone,x,y);
          const shot={name:id,lat,lon,h:+h.toFixed(5),yaw:Math.atan2(dx,dy),pitch,
            target:{lat:targetLat,lon:targetLon,h:z},time:15,date:'2026-06-21',wait:60,mode:'fly',weather:'clear_nortada'};
          if(!checkPose(world,shot).before.bad) best={shot,score};
        }
      }
    }
  }
  if(!best) throw Error('No masonry approach for '+id);
  return best.shot;
}

if(import.meta.main) {
  const [mode,path]=process.argv.slice(2);
  if(mode==='generate') {
    const poses=Object.keys(coursedSites).map(id=>{
      const camera=findCamera(id);
      console.log(id,approachEvidence(camera));
      return camera;
    });
    writeFileSync(path,JSON.stringify(poses,null,2)+'\n',{flag:'wx'});
  } else {
    for(const pose of JSON.parse(readFileSync(path,'utf8'))) console.log(pose.name,approachEvidence(pose));
  }
}
