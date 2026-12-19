import { writeFileSync } from 'node:fs';
import { unproject } from '../../shared/geo.js';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/sul/index.js';
import { SURVEY } from '../../client/landmarks/sul/survey-data.js';
import { layouts } from '../../client/landmarks/sul/wave8-survey.js';
import { plans } from '../../client/landmarks/sul/w345-plans.js';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { adapter, partsFor } from '../landmarks/elevations.mjs';
import { approachDistance, placement } from './approach-distance.mjs';

export const views = [
  ['teatro-das-figuras','main',0,.30,6.6],
  ['casino-de-troia','main',2,.49,5.1],
  ['colegio-do-espirito-santo','church',2,.50,5.9],
  ['casino-de-monte-gordo','main',8,.50,4.7],
  ['teatro-garcia-de-resende','main',4,.50,6.0],
  ['mercado-de-loule','main',null,.50,6.0],
  ['convento-do-espinheiro','main',14,.50,5.85],
  ['teatro-pax-julia','main',0,.50,6.4],
];

function target([id, role, edge, fraction, y]) {
  if (edge === null) return { x: 0, z: 16.4, y, nx: 0, nz: 1 };
  const { rings: [ring] } = (plans[id]?.parts ?? SURVEY[id]?.parts ?? layouts[id].parts)[role];
  const a=ring[edge], b=ring[(edge+1)%ring.length];
  const x=b[0]-a[0], z=b[1]-a[1], length=Math.hypot(x,z);
  const winding=Math.sign(ring.reduce((area,[u,v],i)=>{
    const next=ring[(i+1)%ring.length];
    return area+u*next[1]-v*next[0];
  },0));
  return {x:a[0]+x*fraction,z:a[1]+z*fraction,y,nx:winding*z/length,nz:-winding*x/length};
}

export function approach(world, view) {
  const [id] = view;
  const site = LANDMARKS.find(row => row.id === id);
  const frame = placement(site,world);
  const {x,z,y,nx,nz}=target(view);
  const [te,tn]=frame.world(x+.20*nx,z+.20*nz);
  const [ne,nn]=frame.world(x+nx,z+nz);
  const normal=Math.atan2(ne-te,nn-tn);
  const [tlon,tlat]=unproject(0,te,tn);
  const point={lon:tlon,lat:tlat,h:frame.base+y};
  const root=createLandmark(id,{THREE:adapter,settings:{quality:'high'}},0);
  try {
    const parts=partsFor(root,false);
    for(const eye of [1.65,2.4,3.8,5.6,7.2,9]) {
      for(const range of [34,30,38,25,20,45,54,64,69,75,82]) {
        for(const offset of [0,.16,-.16,.33,-.33,.5,-.5,.75,-.75,1,-1,1.22,-1.22]) {
          const bearing=normal+offset;
          const e=te+Math.sin(bearing)*range, n=tn+Math.cos(bearing)*range;
          const yaw=Math.atan2(e-te,tn-n);
          const clearance=approachDistance(parts,...frame.local(e,n));
          if(clearance<15 || clearance>40) continue;
          const ground=world.ground(0,e,n);
          if(ground.water) continue;
          const [lon,lat]=unproject(0,e,n), h=ground.h+eye;
          const pitch=Math.atan2(point.h-h,range);
          if(Math.abs(pitch)>.48) continue;
          const camera={name:id+'-r25',lon,lat,h,yaw,pitch,target:point,
            time:15,wait:60,mode:'fly',date:'2026-06-21'};
          if(!checkPose(world,camera).before.bad) return camera;
        }
      }
    }
  } finally { disposeLandmark(root); }
  throw Error('No clear 15 to 40 m approach at '+id);
}

if (import.meta.main) {
  const world=createWorld(tileReader('data/tiles-v10'));
  const poses=views.map(view=>approach(world,view));
  writeFileSync(process.argv[2],JSON.stringify(poses,null,2)+'\n',{flag:'wx'});
}
