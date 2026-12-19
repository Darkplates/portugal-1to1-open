import { writeFileSync } from 'node:fs';
import { project } from '../../shared/geo.js';
import { LANDMARKS } from '../../client/landmarks/ilhas/index.js';
import { approachEvidence, findCamera } from './w346-r23-approaches.mjs';
import { ids, outline } from './w346-r25-ground.mjs';

const approachEdges = {
  'igreja-do-porto-da-cruz':[0],
  'museu-cr7':[9,10,11],
  'igreja-de-sao-jose-ponta-delgada':[1],
  'museu-da-baleia':[16,17],
  'teatro-micaelense':[1],
  'palacio-da-fonte-bela':[0],
  'museu-de-angra-do-heroismo':[12,19],
  'farol-da-ponta-do-pargo':[1,2,10,11,12],
};

function isApproach(id) {
  const {zone,lat,lon,rotationDeg}=LANDMARKS.find(entry=>entry.id===id);
  const [e,n]=project(zone,lon,lat), yaw=-rotationDeg*Math.PI/180;
  const cos=Math.cos(yaw), sin=Math.sin(yaw), ring=outline(id);
  return (x,z)=>{
    const east=x-e, north=z-n;
    const u=cos*east+sin*north, v=sin*east-cos*north;
    return approachEdges[id].some(i=>{
      const [a,b]=ring[i], [c,d]=ring[(i+1)%ring.length], dx=c-a, dz=d-b;
      const t=((u-a)*dx+(v-b)*dz)/(dx*dx+dz*dz);
      return t>.06 && t<.94 && Math.abs((u-a)*dz-(v-b)*dx)/Math.hypot(dx,dz)<1.1;
    });
  };
}

if (import.meta.main) {
  const file=process.argv[2];
  if (!file) throw Error('Provide an unused output path');
  const cameras=ids.map(id=>{
    const camera=findCamera(id,[16,20,25,32,38],isApproach(id),true);
    console.log(id,approachEvidence(camera,undefined,true));
    return camera;
  });
  writeFileSync(file,JSON.stringify(cameras,null,2)+'\n',{flag:'wx'});
}
