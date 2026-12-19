import { project } from '../../shared/geo.js';
import { LANDMARKS,createLandmark,disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { rampartSurveys } from '../../client/landmarks/ilhas/rampart-surveys.js';
import { createWorld,tileReader } from '../../tools/qa/pose/world.mjs';
import { partsFor } from '../landmarks/elevations.mjs';
import { auditThree, edgeStations } from './w346-r24-audit.mjs';
import { fortRings } from './w346-r24-ramparts.mjs';

export const repaired=[...Object.keys(rampartSurveys),...Object.keys(fortRings)];
const mix=(a,b,t)=>a.map((v,k)=>v+(b[k]-v)*t);
const unit=([a,b],[x,z])=>{
  const d=Math.hypot(x-a,z-b);
  return [(b-z)/d,(x-a)/d];
};

export function rampartSides({path,width}) {
  const edges=path.slice(1).map((b,i)=>unit(path[i],b));
  return [-1,1].map(side=>path.map(([x,z],i)=>{
    const a=edges[i-1]??edges[i], b=edges[i]??a;
    const dx=a[0]+b[0],dz=a[1]+b[1],d=Math.hypot(dx,dz)||1;
    return [x+width*side*dx/d,z+width*side*dz/d];
  }));
}

export function baseEdges(a,b,parts,tolerance) {
  const dx=b[0]-a[0],dz=b[1]-a[1], squared=dx*dx+dz*dz;
  const length=Math.sqrt(squared);
  const local=([x,y,z])=>[(dx*(x-a[0])+dz*(z-a[1]))/squared,y,
    ((x-a[0])*dz-(z-a[1])*dx)/length];
  const edges=[];
  for(const {triangles} of parts) for(const points of triangles??[]) {
    const p=points.map(local);
    for(let i=0;i<3;i++) {
      const [x,y,z]=p[i], [u,v,w]=p[(i+1)%3];
      if(Math.abs(z)>tolerance || Math.abs(w)>tolerance || Math.abs(x-u)*length<.001) continue;
      if(Math.max(x,u)<-.001 || Math.min(x,u)>1.001) continue;
      if(x<u) edges.push([x,y,u,v]); else edges.push([u,v,x,y]);
    }
  }
  return edges;
}

export function footholds(world,id,quality,tier,create=createLandmark,rings) {
  const entry=LANDMARKS.find(e=>e.id===id);
  const {zone,lat,lon,heightRef,rotationDeg}=entry;
  const [e,n]=project(zone,lon,lat), groundZ=heightRef==='sea'?0:world.ground(zone,e,n).h;
  const c=Math.cos(rotationDeg*Math.PI/180),s=-Math.sin(rotationDeg*Math.PI/180);
  const horizontal=([x,z])=>[e+c*x+s*z,0,n+s*x-c*z];
  const wall=rampartSurveys[id]?.[tier?1:0];
  const outlines=rings??(wall?rampartSides(wall):fortRings[id]);
  const root=create(id,{THREE:auditThree,settings:{quality},zone,e,n,groundZ},tier);
  try {
    let count=0,min=Infinity,max=-Infinity,missing=0,at,peak;
    const parts=partsFor(root,false);
    for (const [part,ring] of outlines.entries()) {
      for(let i=wall?1:0;i<ring.length;i++) {
        const a=wall?ring[i-1]:ring[i], b=wall?ring[i]:ring[(i+1)%ring.length];
        const edges=baseEdges(a,b,parts,rings?.length ? .45 : .002);
        const length=Math.hypot(b[0]-a[0],b[1]-a[1]);
        const times=edgeStations(horizontal(a),horizontal(b)).map(t=>Math.max(.0001,Math.min(.9999,t)));
        for(const [x,,u] of edges) {
          if(x>0 && x<1) times.push(x);
          if(u>0 && u<1) times.push(u);
        }
        for(const t of times) {
          const base=Math.min(...edges.filter(([x,,u])=>t>=x-.002/length && t<=u+.002/length)
            .map(([x,y,u,v])=>y+(v-y)*Math.max(0,Math.min(1,(t-x)/(u-x)))));
          if(!Number.isFinite(base)) {missing++;continue;}
          const [x,,z]=horizontal(mix(a,b,t));
          const delta=base+groundZ-world.ground(zone,x,z).h;
          if(delta<min) {min=delta;at=[part,i,t,base+groundZ,world.ground(zone,x,z).h,x,z];}
          if(delta>max) {max=delta;peak=[part,i,t,base+groundZ,world.ground(zone,x,z).h,x,z];}
          count++;
        }
      }
    }
    return {min,max,count,missing,at,peak};
  } finally {disposeLandmark(root);}
}

if(import.meta.main) {
  const world=createWorld(tileReader('data/tiles-v10'));
  for(const id of repaired) console.log(id,[0,1,2].map(tier=>{
    const {min,max,count,missing,at}=footholds(world,id,'high',tier);
    return [min.toFixed(3),max.toFixed(3),count,missing,at.map(x=>+x.toFixed(3))];
  }));
}
