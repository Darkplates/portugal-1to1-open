import {writeFileSync} from 'node:fs';
import {project,unproject} from '../../shared/geo.js';
import {LANDMARKS} from '../../client/landmarks/ilhas/index.js';
import {fronts,edgeFrame} from '../../client/landmarks/ilhas/civic.js';
import {layouts} from '../../client/landmarks/ilhas/wave4-layouts.js';
import {layouts as eight} from '../../client/landmarks/ilhas/wave8-survey.js';

const cameras=[];
for (const {id,zone,lat,lon,heightM,groundM,rotationDeg} of LANDMARKS) {
  const layout=layouts[id], pico=id==='fortaleza-do-pico';
  if (!pico && !fronts[layout?.model]) continue;
  const f=pico ? edgeFrame(eight[id].parts.main.rings[0],10,11)
    : edgeFrame(layout.parts[0].rings[0],...fronts[layout.model]);
  const [e,n]=project(zone,lon,lat);
  const a=rotationDeg*Math.PI/180, c=Math.cos(a), s=Math.sin(a);
  function point(offset,distance) {
    const [x,,z]=f.at(offset,0,distance);
    return [e+c*x-s*z,n-s*x-c*z];
  }
  const [u,v]=point(0,0);
  const distance=pico?75:Math.max(heightM*1.55,f.w*1.07);
  const [x,y]=point(distance*.14,distance);
  const [lonC,latC]=unproject(zone,x,y);
  const h=groundM+(pico?18:layout.model==='shelter'?10:heightM*.57);
  cameras.push({name:id,lat:latC,lon:lonC,h,yaw:Math.atan2(x-u,v-y),
    pitch:Math.atan2(groundM+heightM*.44-h,Math.hypot(x-u,y-v)),time:15,
    date:'2026-06-21',wait:60,mode:'fly'});
}
writeFileSync(new URL('./polish-w341.json',import.meta.url),JSON.stringify(cameras,null,2)+'\n');

