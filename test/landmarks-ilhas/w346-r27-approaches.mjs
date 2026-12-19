import { writeFileSync } from 'node:fs';
import { project } from '../../shared/geo.js';
import { LANDMARKS } from '../../client/landmarks/ilhas/index.js';
import { approachEvidence,findCamera } from './w346-r23-approaches.mjs';
import { auditThree as THREE } from './w346-r24-audit.mjs';
import { outline } from './w346-r25-ground.mjs';
import { ids } from './w346-r27-ground.mjs';

const edges={
  'assembleia-legislativa-dos-acores':[1,2],
  'octant-ponta-delgada':[0,1,2],
  'teatro-angrense':[1],
  'igreja-de-sao-martinho-funchal':[11],
  'igreja-da-misericordia-da-ribeira-grande':[4],
  'torre-solmar':[2,5,8],
  'igreja-matriz-da-ribeira-grande':[6],
};
export const finishes=['basalt','white','accent','dark','trim','ruin'];

export function isFacade(id) {
  const {zone,lat,lon,rotationDeg}=LANDMARKS.find(entry=>entry.id===id);
  const [e,n]=project(zone,lon,lat), yaw=-rotationDeg*Math.PI/180;
  const cos=Math.cos(yaw), sin=Math.sin(yaw), ring=outline(id);
  return (x,z)=>{
    const east=x-e, north=z-n;
    const u=cos*east+sin*north,v=sin*east-cos*north;
    if(id===ids[0]) return u>-5 && u<17.5 && v>36 && v<39;
    return edges[id].some(i=>{
      const [a,b]=ring[i], [c,d]=ring[(i+1)%ring.length], dx=c-a, dz=d-b;
      const t=((u-a)*dx+(v-b)*dz)/(dx*dx+dz*dz);
      return t>.03 && t<.97 && Math.abs((u-a)*dz-(v-b)*dx)/Math.hypot(dx,dz)<1.17;
    });
  };
}

if (import.meta.main) {
  const file=process.argv[2];
  if (!file) throw Error('Provide an unused output path');
  const cameras=ids.map(id=>{
    const camera=findCamera(id,[16,20,25,32,38],isFacade(id),finishes,{three:THREE,faceLimit:1100});
    console.log(id,approachEvidence(camera,undefined,finishes,THREE));
    return camera;
  });
  writeFileSync(file,JSON.stringify(cameras,null,2)+'\n',{flag:'wx'});
}
