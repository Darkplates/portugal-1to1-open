import { createLandmark,disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { partsFor } from '../landmarks/elevations.mjs';
import { auditThree as THREE,edgeStations } from './w346-r24-audit.mjs';
import { baseEdges } from './w346-r24-footings.mjs';
import { gradePlan } from './w346-r25-ground.mjs';
import { mudas,terraceRings } from './w346-r26-ground.mjs';

const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
export function terraceContact(world,tier) {
  const {xy,datum,height}=gradePlan(world,mudas);
  const root=createLandmark(mudas,{THREE,groundZ:datum,settings:{quality:'high'}},tier);
  let min=Infinity,max=-Infinity,missing=0,count=0,embedded=0,lowest,highest;
  try {
    const parts=partsFor(root,false);
    for (const [level,{ring,top,start,end}] of terraceRings().entries()) for(let i=0;i<ring.length;i++) {
      const a=ring[i], b=ring[(i+1)%ring.length];
      // These short internal risers bear on the next roof slab. Only the
      // perimeter wall toes form contacts with the outside terrain.
      if(a[1]===b[1] && (a[1]===start || a[1]===end)) continue;
      const edges=baseEdges(a,b,parts,.002);
      const length=Math.hypot(b[0]-a[0],b[1]-a[1]), epsilon=.00005/length;
      const corner=Math.min(.01/length,.1);
      const p=xy(a),q=xy(b);
      const stations=edgeStations(p,q);
      for (const station of stations) {
        const t=Math.max(corner,Math.min(1-corner,station));
        const grade=height(mix(p,q,t));
        if(grade>=top) {embedded++;continue;}
        const floor=Math.min(...edges.filter(([u,,v])=>t>=u-epsilon && t<=v+epsilon)
          .map(([u,y,v,z])=>y+(z-y)*Math.max(0,Math.min(1,(t-u)/(v-u)))));
        if(!Number.isFinite(floor)) {missing++;continue;}
        const delta=floor-grade;
        if(delta<min) {min=delta;lowest=[level,i,t,floor,grade];}
        if(delta>max) {max=delta;highest=[level,i,t,floor,grade];}
        count++;
      }
    }
    return {min,max,missing,count,embedded,lowest,highest};
  } finally { disposeLandmark(root); }
}
