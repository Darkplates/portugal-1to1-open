import { writeFileSync } from 'node:fs';
import { unproject } from '../../shared/geo.js';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/sul/index.js';
import { SURVEY } from '../../client/landmarks/sul/survey-data.js';
import { layouts } from '../../client/landmarks/sul/wave8-survey.js';
import { WAVE4_SURVEY } from '../../client/landmarks/sul/wave4-survey.js';
import { layouts as beja } from '../../client/landmarks/sul/wave7-survey.js';
import { facade } from '../../client/landmarks/sul/wave8-building.js';
import { plans } from '../../client/landmarks/sul/w345-plans.js';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { adapter, partsFor } from '../landmarks/elevations.mjs';
import { approachDistance, placement } from './approach-distance.mjs';

export const views = [
  ["convento-das-bernardas","main",4,0.6818181818181818,5.1],
  ["camara-municipal-de-evora","main",2,0.5,6.9],
  ["se-de-faro","tower","faro",0.5,6.7],
  ["igreja-da-misericordia-evora","main","front",0.5,4.7],
  ["se-de-portalegre","main",6,0.3897,4.2],
  ["convento-da-conceicao-beja","main",0,0.5,7.3],
  ["convento-da-graca-evora","main","graca",0.5,11.8],
  ["sao-francisco-evora","main",22,0.5,6.7],
];

function target([id, role, edge, fraction, y]) {
  const parts=plans[id]?.parts ?? SURVEY[id]?.parts ?? WAVE4_SURVEY[id]?.parts ?? beja[id]?.parts ?? layouts[id].parts;
  if(edge==='faro') return {x:.325,z:27.74,y,nx:0,nz:1};
  if(edge==='graca') return {x:-9.12,z:14.12,y,nx:0,nz:1};
  if(edge==='front'){
    const {x,z,yaw}=facade(parts[role]);
    return {x,z,y,nx:Math.sin(yaw),nz:Math.cos(yaw)};
  }
  const { rings: [ring] } = parts[role];
  const a=ring[edge], b=ring[(edge+1)%ring.length];
  const x=b[0]-a[0], z=b[1]-a[1], length=Math.hypot(x,z);
  const winding=Math.sign(ring.reduce((area,[u,v],i)=>{
    const next=ring[(i+1)%ring.length];
    return area+u*next[1]-v*next[0];
  },0));
  return {x:a[0]+x*fraction,z:a[1]+z*fraction,y,nx:winding*z/length,nz:-winding*x/length};
}

export function approach(world, view, { locate = target, suffix = '-r26', accept, min = 15, max = 40,
  eyes = [1.65,2.4,3.8,5.6,7.2,9], ranges = [34,30,38,25,20,45,54,64,69,75,82] } = {}) {
  const [id] = view;
  const site = LANDMARKS.find(row => row.id === id);
  const frame = placement(site,world);
  const {x,z,y,nx,nz}=locate(view);
  const [te,tn]=frame.world(x+.20*nx,z+.20*nz);
  const [ne,nn]=frame.world(x+nx,z+nz);
  const normal=Math.atan2(ne-te,nn-tn);
  const [tlon,tlat]=unproject(0,te,tn);
  const point={lon:tlon,lat:tlat,h:frame.base+y};
  const root=createLandmark(id,{THREE:adapter,settings:{quality:'high'}},0);
  try {
    const parts=partsFor(root,false);
    for(const eye of eyes) {
      for(const range of ranges) {
        for(const offset of [0,.16,-.16,.33,-.33,.5,-.5,.75,-.75,1,-1,1.22,-1.22]) {
          const bearing=normal+offset;
          const e=te+Math.sin(bearing)*range, n=tn+Math.cos(bearing)*range;
          const yaw=Math.atan2(e-te,tn-n);
          const clearance=approachDistance(parts,...frame.local(e,n));
          if(clearance<min || clearance>max) continue;
          const ground=world.ground(0,e,n);
          if(ground.water) continue;
          const [lon,lat]=unproject(0,e,n), h=ground.h+eye;
          const pitch=Math.atan2(point.h-h,range);
          if(Math.abs(pitch)>.48) continue;
          const camera={name:id+suffix,lon,lat,h,yaw,pitch,target:point,
            time:15,wait:60,mode:'fly',date:'2026-06-21'};
          if(!checkPose(world,camera).before.bad && (!accept || accept(camera,parts,frame,view))) return camera;
        }
      }
    }
  } finally { disposeLandmark(root); }
  throw Error('No clear '+min+' to '+max+' m approach at '+id);
}

if (import.meta.main) {
  const world=createWorld(tileReader('data/tiles-v10'));
  const poses=views.map(view=>approach(world,view));
  writeFileSync(process.argv[2],JSON.stringify(poses,null,2)+'\n',{flag:'wx'});
}
