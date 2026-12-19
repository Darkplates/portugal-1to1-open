import { insideRing } from '../../client/landmarks/ilhas/mesh.js';

const tolerance=.00008; // Float32 on the 800 m rampart
const distance=([x,z],[a,b],[u,v])=>{
  const dx=u-a, dz=v-b;
  const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz)));
  return Math.hypot(x-a-dx*t,z-b-dz*t);
};
const cross=([x,z],[a,b],[u,v])=>(a-x)*(v-z)-(b-z)*(u-x);
function footprint(ring, precision=tolerance) {
  const edges=ring.map((a,i)=>[a,ring[(i+1)%ring.length]]);
  const contains=p=>insideRing(...p,ring)||edges.some(([a,b])=>distance(p,a,b)<precision);
  const separates=(a,b,c,d)=>{
    const t=precision*Math.hypot(a[0]-b[0],a[1]-b[1]);
    return Math.min(cross(a,b,c),cross(a,b,d)) < -t && Math.max(cross(a,b,c),cross(a,b,d)) > t;
  };
  return points=>points.every(contains) && points.every((a,i)=>{
    const b=points[(i+1)%3];
    return !edges.some(([c,d])=>separates(a,b,c,d)&&separates(c,d,a,b));
  });
}
const circle=([x,z],r)=>points=>points.every(([a,b])=>Math.hypot(a-x,b-z)<=r+tolerance);
const corridor=(path,r)=>points=>path.slice(1).some((b,i)=>points.every(p=>distance(p,path[i],b)<=r+tolerance));

export { tolerance, footprint, circle, corridor };
