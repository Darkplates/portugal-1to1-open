import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { project, unproject } from '../../shared/geo.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/norte/index.js';
import { WALL_GRADES } from '../../client/landmarks/norte/w343-wall-grades.js';
import { adapter, partsFor } from '../landmarks/elevations.mjs';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';

const { values } = parseArgs({ options: {
  tiles: { type: 'string', default: 'data/tiles-v11' },
  out: { type: 'string' },
} });
if (!values.out) throw new Error('Supply --out for the approach camera file');
const read = tileReader(values.tiles);
const world = createWorld(read);
const previous = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/polish-w343-r27.json', import.meta.url), 'utf8'));
const difference = (a,b) => [a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];

function hits([a,b,c], origin, ray) {
  const u = difference(b,a), v = difference(c,a), p = cross(ray,v);
  const determinant = dot(u,p);
  if (Math.abs(determinant) < 1e-8) return false;
  const t = difference(origin,a), baryU = dot(t,p)/determinant;
  if (baryU < 0 || baryU > 1) return false;
  const q = cross(t,u), baryV = dot(ray,q)/determinant;
  if (baryV < 0 || baryU+baryV > 1) return false;
  const fraction = dot(v,q)/determinant;
  return fraction > 1e-6 && fraction < .995;
}

function camera(id, target, eye) {
  const [e,n,h]=eye;
  const dx=target[0]-e, dy=target[1]-n, distance=Math.hypot(dx,dy);
  if (distance<15 || distance>40) return undefined;
  const [lon,lat]=unproject(0,e,n), [targetLon,targetLat]=unproject(0,target[0],target[1]);
  const pitch=Math.atan2(target[2]-h,distance);
  if (Math.abs(pitch)>.34) return undefined;
  return {
    name:'r28-'+id, mode:'fly', lat, lon, h, yaw:Math.atan2(-dx,dy), pitch,
    time:15, date:'2026-06-21', wait:90, weather:'clear_nortada',
    target:{lat:targetLat,lon:targetLon,h:target[2]},
  };
}

function approach(site) {
  const { id }=site, [e,n]=project(0,site.lon,site.lat);
  const groundZ=world.ground(0,e,n).h;
  const model=createLandmark(id,{THREE:adapter,groundZ,settings:{quality:'high'}});
  let triangles;
  try {
    model.position.y=groundZ;
    model.rotation.y=-site.rotationDeg*Math.PI/180;
    triangles=partsFor(model).flatMap(part=>part.triangles);
  } finally { disposeLandmark(model); }
  const old=previous.find(p=>p.name==='r27-'+id);
  if (old) {
    const [a,b]=project(0,old.target.lon,old.target.lat), [x,y]=project(0,old.lon,old.lat);
    const shot=camera(id,[a,b,old.target.h],[x,y,old.h]);
    if (shot && !checkPose(world,shot).before.bad) return shot;
  }
  const walls=[];
  for (const [a,b,c] of triangles) {
    const normal=cross(difference(b,a),difference(c,a));
    const span=Math.hypot(normal[0],normal[2]);
    if (span<2 || Math.abs(normal[1])>.55*span) continue;
    const middle=a.map((v,i)=>(v+b[i]+c[i])/3);
    const terrain=world.ground(0,e+middle[0],n-middle[2]).h;
    const rise=middle[1]-terrain;
    if (rise<.6 || rise>7) continue;
    walls.push({ middle, normal:[normal[0]/span,normal[2]/span], rank:span/(1+Math.hypot(middle[0],middle[2])/75) });
  }
  walls.sort((a,b)=>b.rank-a.rank);
  for (const { middle:[x,h,z], normal:[p,q] } of walls.slice(0,1600)) {
    for (const sign of [1,-1]) for (const turn of [0,.28,-.28,.6,-.6]) {
      const u=sign*(p*Math.cos(turn)-q*Math.sin(turn)), v=sign*(q*Math.cos(turn)+p*Math.sin(turn));
      for (const distance of [25,31,18,37]) {
        const eyeX=x+u*distance, eyeZ=z+v*distance;
        const ground=world.ground(0,e+eyeX,n-eyeZ);
        if (ground.water) continue;
        // Stop just outside the face so the target is on the approach side
        // of both the dedicated mesh and its generic collision footprint.
        const point=[x+u*.36,h,z+v*.36], eye=[eyeX,ground.h+1.72,eyeZ];
        const shot=camera(id,[e+point[0],n-point[2],point[1]],[e+eye[0],n-eye[2],eye[1]]);
        if (!shot || checkPose(world,shot).before.bad) continue;
        const ray=difference(point,eye);
        if (triangles.some(triangle=>hits(triangle,eye,ray))) continue;
        return shot;
      }
    }
  }
}

const shots=[];
for (const site of LANDMARKS) {
  if (!WALL_GRADES[site.id]) continue;
  const shot=approach(site);
  if (!shot) throw new Error('No approach found for '+site.id);
  shots.push(shot);
}
writeFileSync(values.out,JSON.stringify(shots,null,2)+'\n',{flag:'wx'});
