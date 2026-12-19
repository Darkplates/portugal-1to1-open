import { writeFileSync } from 'node:fs';
import { project } from '../../shared/geo.js';
import { LANDMARKS } from '../../client/landmarks/ilhas/index.js';
import { approachEvidence,findCamera } from './w346-r23-approaches.mjs';
import { outline } from './w346-r25-ground.mjs';
import { ids,mudas } from './w346-r26-ground.mjs';

const edges={
  [mudas]:[0,1,2,3,4,8,9],
  'aerogare-civil-das-lajes':[16,20,28,30],
  'pestana-casino-park':[48,49,50,51,52,53,54,55],
  'savoy-palace':[0,1,2,3,4,69,70,71,82],
  'sociedade-amor-da-patria':[0],
  'terra-nostra-garden-hotel':[2],
  'museu-carlos-machado-santo-andre':[21,27],
  'museu-da-electricidade-casa-da-luz':[3,5,6,7],
};
export const finishes=['basalt','white','accent','dark'];

export function isFacade(id) {
  const {zone,lat,lon,rotationDeg}=LANDMARKS.find(entry=>entry.id===id);
  const [e,n]=project(zone,lon,lat), yaw=-rotationDeg*Math.PI/180;
  const cos=Math.cos(yaw), sin=Math.sin(yaw), ring=outline(id);
  return (x,z)=>{
    const east=x-e, north=z-n;
    const u=cos*east+sin*north,v=sin*east-cos*north;
    return edges[id].some(i=>{
      const [a,b]=ring[i], [c,d]=ring[(i+1)%ring.length], dx=c-a, dz=d-b;
      const t=((u-a)*dx+(v-b)*dz)/(dx*dx+dz*dz);
      return t>.02 && t<.98 && Math.abs((u-a)*dz-(v-b)*dx)/Math.hypot(dx,dz)<1.15;
    });
  };
}

if (import.meta.main) {
  const file=process.argv[2];
  if (!file) throw Error('Provide an unused output path');
  const cameras=ids.map(id=>{
    const camera=findCamera(id,[16,20,25,32,38],isFacade(id),finishes);
    console.log(id,approachEvidence(camera,undefined,finishes));
    return camera;
  });
  writeFileSync(file,JSON.stringify(cameras,null,2)+'\n',{flag:'wx'});
}
