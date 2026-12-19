import { readFileSync } from 'node:fs';
import { loadHeadland, renderMeshes } from '../landscape/headland-audit.mjs';
import { project } from '../../shared/geo.js';
import { HEADLESS_THREE as THREE } from '../landmarks/headless-three.js';
import { createLandmark, countTriangles, disposeLandmark, LANDMARKS } from '../../client/landmarks/sul/index.js';

// Two-sided first hit, in metres relative to the landmark anchor.
function trace(triangles, origin, aim) {
  const [x,y,z] = origin;
  const [dx,dy,dz] = aim.map((value,i) => value - origin[i]);
  let distance = Infinity, key;
  for (const [ax,ay,az,bx,by,bz,cx,cy,cz,name] of triangles) {
    const px = dy*cz-dz*cy, py = dz*cx-dx*cz, pz = dx*cy-dy*cx;
    const det = bx*px+by*py+bz*pz;
    if (Math.abs(det)<1e-8) continue;
    const sx=x-ax, sy=y-ay, sz=z-az;
    const u=(sx*px+sy*py+sz*pz)/det;
    if (u<0 || u>1) continue;
    const qx=sy*bz-sz*by, qy=sz*bx-sx*bz, qz=sx*by-sy*bx;
    const v=(dx*qx+dy*qy+dz*qz)/det;
    if (v<0 || u+v>1) continue;
    const t=(cx*qx+cy*qy+cz*qz)/det;
    if (t>0 && t<distance) { distance=t; key=name; }
  }
  return { key, distance: distance*Math.hypot(dx,dy,dz) };
}

export async function replay(id, camera) {
  const site = LANDMARKS.find(row => row.id === id);
  const [e,n] = project(0,site.lon,site.lat);
  const pose = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/algarve-icons-w68.json',import.meta.url)))
    .find(row => row.name === camera);
  const [ce,cn] = project(0,pose.lon,pose.lat);
  const origin = [ce-e,pose.eye,n-cn];
  const triangles = [];
  function add(p,index,key,ox=0,oz=0) {
    for(let i=0;i<(index?.length ?? p.length/3);i+=3) {
      const a=3*(index?.[i]??i), b=3*(index?.[i+1]??i+1), c=3*(index?.[i+2]??i+2);
      const x=p[a]+ox, z=p[a+2]+oz;
      if(Math.abs(x-origin[0])>240 || Math.abs(z-origin[2])>240) continue;
      triangles.push([x,p[a+1],z,p[b]-p[a],p[b+1]-p[a+1],p[b+2]-p[a+2],
        p[c]-p[a],p[c+1]-p[a+1],p[c+2]-p[a+2],key]);
    }
  }
  const {tiles} = await loadHeadland(pose,1);
  if(!tiles.size) return;
  for(const entry of tiles.values()) {
    for(const mesh of renderMeshes(entry)) add(mesh.positions,mesh.indices,mesh.key,entry.tile.originX-e,n-entry.tile.originY);
  }
  const root=createLandmark(id,{THREE,settings:{quality:'high'}});
  for(const mesh of root.children) if(mesh.name) add(mesh.geometry.attributes.position.array,null,mesh.name);
  const count=countTriangles(root);
  disposeLandmark(root);
  return {origin,count,hit:(aim,from=origin)=>trace(triangles,from,aim)};
}
