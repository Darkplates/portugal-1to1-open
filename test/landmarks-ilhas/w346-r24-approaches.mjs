import { writeFileSync } from 'node:fs';
import { project } from '../../shared/geo.js';
import { LANDMARKS } from '../../client/landmarks/ilhas/index.js';
import { approachEvidence, findCamera } from './w346-r23-approaches.mjs';
import { repaired } from './w346-r24-footings.mjs';

export function repairedApproaches() {
  const horizontalRanges=[16,20,25,32,38];
  return repaired.map(id=>{
    const camera=findCamera(id,horizontalRanges,(x,z)=>{
      if(id!=='forte-de-sao-bras-santa-maria') return true;
      const {zone,lon,lat,rotationDeg}=LANDMARKS.find(entry=>entry.id===id);
      const [e,n]=project(zone,lon,lat), a=rotationDeg*Math.PI/180;
      return (x-e)*Math.cos(a)-(z-n)*Math.sin(a)<-37;
    },true);
    const evidence=approachEvidence(camera,undefined,true);
    if(!evidence.wall || !evidence.clean || !evidence.targetClear ||
        evidence.distance<15 || evidence.distance>40) throw Error('Invalid repaired approach '+id);
    return camera;
  });
}

if(import.meta.main) {
  const [out]=process.argv.slice(2);
  if(!out) throw Error('Provide an unused output path');
  const cameras=repairedApproaches();
  writeFileSync(out,JSON.stringify(cameras,null,2)+'\n',{flag:'wx'});
  for(const camera of cameras) console.log(camera.name,approachEvidence(camera,undefined,true));
}
