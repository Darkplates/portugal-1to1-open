import { writeFileSync } from 'node:fs';
import { tileReader } from '../../tools/qa/pose/world.mjs';
import { unproject } from '../../shared/geo.js';
import { railData } from '../../client/props/rail-data.js';
import { planStreetLamps } from '../../client/props/street-lamps.js';
import { streetSites } from '../../client/props/street-sites.js';
const get=tileReader('data/tiles-v10'),views=[],counts={},stops=new Set(),crossings=new Set();
for(const [k,rows] of Object.entries(railData)){
  const t=get(...k.split('/').map(Number));
  const sites=streetSites(t,planStreetLamps(t).lamps);
  for(const [model,id,station,x,y,a] of rows){
    const item=sites.find(p=>p.x===x && p.y===y && p.model===model);
    if(!item)continue;
    if(station)stops.add(station);else crossings.add(id);
    const e=t.originX+x,n=t.originY+y,[lon,lat]=unproject(0,e,n);
    counts[model]=(counts[model]??0)+1;
    views.push({k,id,station,model,e,n,h:item.z,lat,lon,a});
  }
}
for(const m of ['rail-barrier','rail-cross','rail-warning','rail-gate'])console.log(m,new Set(views.filter(a=>a.model===m).map(a=>a.id)).size);
console.log({tiles:Object.keys(railData).length,counts,stops:stops.size,crossings:crossings.size});
if(process.argv.includes('--candidates'))writeFileSync('test/props/r9-views.json',JSON.stringify(views));
