import { writeFileSync } from 'node:fs';
import { tileReader } from '../../tools/qa/pose/world.mjs';
import { unproject } from '../../shared/geo.js';
import { coastalData } from '../../client/props/coastal-data.js';
import { planStreetLamps } from '../../client/props/street-lamps.js';
import { streetSites } from '../../client/props/street-sites.js';

const get=tileReader('data/tiles-v10'),views=[],counts={};
for(const [k,rows] of Object.entries(coastalData)){
  const t=get(...k.split('/').map(Number));
  const sites=streetSites(t,planStreetLamps(t).lamps);
  for(const [model,id,anchor,x,y,a] of rows){
    const item=sites.find(p=>p.x===x && p.y===y && p.model===model);
    if(!item)continue;
    const e=t.originX+x,n=t.originY+y,[lon,lat]=unproject(t.zone,e,n);
    counts[model]=(counts[model]??0)+1;
    views.push({k,id,anchor,model,e,n,h:item.z,lat,lon,a});
  }
}
console.log({tiles:Object.keys(coastalData).length,counts,quays:views.filter(v=>!v.anchor&&v.id<0&&v.model!=='dock-fuel').length});
if(process.argv.includes('--candidates'))writeFileSync('test/props/r10-views.json',JSON.stringify(views));
