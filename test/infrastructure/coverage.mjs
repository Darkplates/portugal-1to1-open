// Geometric visibility proxy only. No occlusion, lighting, or GPU timing.
import { readFileSync } from 'node:fs';
import { project } from '../../shared/geo.js';
import { sites } from '../../client/infrastructure/sites.js';

const cameras = JSON.parse(readFileSync('tools/qa/cameras/tour-w79-infra.json'));
const vertical = Math.tan(67*Math.PI/360);
for (const {name,lon,lat,yaw,pitch,eye} of cameras) {
  const site = sites.find(s=>s.name===name);
  if (!site) continue;
  const [e,n] = project(site.z,lon,lat);
  const visible = {};
  for (const [kind,x,y,,,] of site.objects) {
    const dx=x-e, dy=y-n;
    const ahead=dy*Math.cos(yaw)-dx*Math.sin(yaw);
    const right=dx*Math.cos(yaw)+dy*Math.sin(yaw);
    const depth=ahead*Math.cos(pitch)-eye*Math.sin(pitch);
    const up=-eye*Math.cos(pitch)-ahead*Math.sin(pitch);
    if (Math.abs(right)<depth*vertical*16/9 && Math.abs(up)<depth*vertical) {
      visible[kind]=(visible[kind]??0)+1;
    }
  }
  console.log(name,visible);
}
