import { terrainProfiles } from './w344-r26-terrain.js';
import { terrainProfiles27 } from './w344-r27-terrain.js';
import { downhillFoundation, penicheSideFeet } from './w344-round28-repairs.js';

function fitPath(points, samples, datum) {
  return samples.map(([station, height])=> {
    const i=Math.min(Math.floor(station),points.length-2), t=station-i;
    const [x,z]=points[i], [u,v]=points[i+1];
    return [x+(u-x)*t,height-datum,z+(v-z)*t];
  });
}

function breakAtRoad(samples) {
  // V10 road 98870520 crosses way 491966855 at station 0.49205.
  // A 6 m break clears the 5 m carriageway at its measured bearing.
  const left=.47258, right=.51152;
  const cut=t=> {
    const i=samples.findIndex(([station])=>station>t);
    const [s,a]=samples[i-1], [u,b]=samples[i];
    return [t,a+(b-a)*(t-s)/(u-s)];
  };
  return [[...samples.filter(([t])=>t<left),cut(left)], [cut(right),...samples.filter(([t])=>t>right)]];
}

function foundations(rings, profiles, datum) {
  const edges=new Map(), samples=[];
  for (const [r,ring] of rings.entries()) {
    const keys=profiles[r];
    const path=fitPath([...ring,ring[0]],keys,datum);
    for (let i=0, start=0;i<ring.length;i++) {
      let end=start+1;
      while (keys[end][0]<i+1) end++;
      const points=path.slice(start,end+1);
      edges.set([ring[i],ring[(i+1)%ring.length]].join('/'),points);
      for (let j=1;j<points.length;j++) samples.push([points[j-1],points[j]]);
      start=end;
    }
  }
  const foot=([x,z])=> {
    let best=Infinity, height=0;
    for (const [[a,h,b],[u,k,v]] of samples) {
      const dx=u-a, dz=v-b, d=dx*dx+dz*dz;
      const t=d ? Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/d)) : 0;
      const error=(x-a-t*dx)**2+(z-b-t*dz)**2;
      if (error>=best) continue;
      best=error;
      height=h+(k-h)*t;
    }
    return [x,height,z];
  };
  return (a,b)=>edges.get([a,b].join('/'))??[foot(a),foot(b)];
}

// Models sent to a world tile use the absolute L0 profiles. Standalone
// model previews keep the authored survey datum for their turntable.
export function fitWorldGround(parts, { e, n, groundZ }) {
  if (!Number.isFinite(e) || !Number.isFinite(n) || !Number.isFinite(groundZ)) return parts;
  return parts.flatMap(part=> {
    const downhill = downhillFoundation(part);
    if (downhill) return { ...part, footing: foundations(part.rings,downhill,groundZ) };
    const updated=terrainProfiles27[part.id ?? part.ref?.slice(2)];
    if (updated?.path) {
      const points=part.path.map(([x,,z])=>[x,z]);
      const path = fitPath(points,updated.path,groundZ);
      const sideFeet = penicheSideFeet(part.id,path,groundZ) ??
        updated.sideFeet?.map(side => side.map(y => y-groundZ));
      return { ...part, grounded27:true, path, ...(sideFeet && {sideFeet}) };
    }
    if (updated) {
      const datum=updated.datum ?? groundZ;
      const footing=updated.rings && foundations(part.rings ?? part.points,updated.rings,datum);
      return { ...part, footing, y:updated.floor===undefined ? part.y : updated.floor-datum };
    }
    const fit=terrainProfiles[part.id];
    if (!fit) return part;
    if (fit.path) {
      const points=part.path.map(([x,,z])=>[x,z]);
      const runs=part.id===491966855 ? breakAtRoad(fit.path) : [fit.path];
      return runs.map(run=>({ ...part, fittedGround:true, path:fitPath(points,run,groundZ) }));
    }
    const footing=foundations(part.rings,fit.rings,groundZ);
    if (fit.threshold!==undefined) return { ...part, footing, threshold:fit.threshold-groundZ };
    return { ...part, footing, y:fit.floor===undefined ? part.y : fit.floor-groundZ };
  });
}
