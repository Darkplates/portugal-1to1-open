import { writeFileSync } from 'node:fs';
import { project } from '../../shared/geo.js';
import { plans } from '../../client/landmarks/sul/w345-plans.js';
import { approach } from './w345-r26-cameras.mjs';
import { treeWorld, framing } from './w345-r28-framing.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';

export const views=[
  ['teatro-bernardim-ribeiro',3,.50,6.45],
  ['camara-municipal-de-silves',3,.69,4.80],
  ['igreja-matriz-de-albufeira',7,.48,10.05],
  ['matriz-de-reguengos-de-monsaraz',10,.50,13.4],
  ['palacio-fialho',6,.50,8.0],
  ['santuario-do-senhor-jesus-da-piedade',5,.50,8.9],
  ['palacio-de-dom-manuel',7,.50,7.4],
  ['estacao-ferroviaria-de-evora',9,.50,4.9],
];

export function facade([id,edge,fraction,y]) {
  const ring=plans[id].parts.main.rings[0];
  const a=ring[edge],b=ring[(edge+1)%ring.length];
  const dx=b[0]-a[0],dz=b[1]-a[1],width=Math.hypot(dx,dz);
  const winding=Math.sign(ring.reduce((area,[x,z],i)=>{
    const [u,v]=ring[(i+1)%ring.length];
    return area+x*v-z*u;
  },0));
  return {x:a[0]+dx*fraction,z:a[1]+dz*fraction,y,nx:winding*dz/width,nz:-winding*dx/width,width};
}

export function clearStreet(world,camera,frame,view) {
  const {x,z,y,nx,nz,width}=facade(view);
  const [e,n]=project(0,camera.lon,camera.lat);
  const offset=Math.min(width*.13,2.4);
  const target={id:view[0],osmIds:plans[view[0]].entry.osmIds};
  for (const u of [-offset,0,offset]) for (const h of [-1.4,0,1.4]) {
    const [east,north]=frame.world(x+.26*nx+u*nz,z+.26*nz-u*nx);
    if(world.blocked(0,e,n,camera.h,east-e,north-n,frame.base+y+h-camera.h,target)) return false;
  }
  return true;
}

if(import.meta.main) {
  const reader=tileReader('data/tiles-v10'), world=createWorld(reader), trees=treeWorld(reader);
  const poses=views.map(view=>approach(world,view,{
    locate:facade,suffix:'-r28',min:30,max:80,eyes:[1.65,2.4,3.8,5.6,7.2,9,12,16,20],ranges:[31,33,35,38,44,51,60,71,81,92],
    accept:(camera,parts,frame)=>{
      if(!clearStreet(world,camera,frame,view)) return false;
      const shot=framing(camera,parts,frame,trees);
      return shot.fits && !shot.treeOccluded;
    },
  }));
  writeFileSync(process.argv[2],JSON.stringify(poses,null,2)+'\n',{flag:'wx'});
}
