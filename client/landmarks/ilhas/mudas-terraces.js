// Cut both the stepped roof and the exterior wall survey at the same
// stations. Coordinates remain in the original landmark plan.
const stations=[-64,-15,4,22,39,51,62];

function clip(ring,z,side) {
  const clipped=[];
  for (let i=0;i<ring.length;i++) {
    const [x,a]=ring[i], [u,b]=ring[(i+1)%ring.length];
    if ((a-z)*side>=0) clipped.push([x,a]);
    if ((a-z)*(b-z)<0) clipped.push([x+(u-x)*(z-a)/(b-a),z]);
  }
  return clipped;
}

export function mudasTerraces(ring,height) {
  return [height,3,-3,-9,-14,-19].map((top,i)=>({
    top,
    start:stations[i],
    end:stations[i+1],
    ring:clip(clip(ring,stations[i],1),stations[i+1],-1),
  }));
}
