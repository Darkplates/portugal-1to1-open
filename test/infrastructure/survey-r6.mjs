import {writeFileSync} from 'node:fs';
import {readPbf} from '../../pipeline/osm/pbf.js';
import {project,zoneForLonLat} from '../../shared/geo.js';
import {TAG_KEYS} from '../../pipeline/osm/tags.js';
import {isMainThread} from 'node:worker_threads';
if(!isMainThread){
  for(const key of ['navigationaid','navigationaid:type','aeroway:light','lighting','light:colour','navigationaid:light'])TAG_KEYS.add(key);
}else{
if(!process.execArgv.some(arg=>arg.includes('survey-r6.mjs')))throw Error('Use --import ./test/infrastructure/survey-r6.mjs');
const read=pass=>readPbf('data/raw/portugal-latest.osm.pbf',{threads:2,pass});
const data=[],lookup=new Map(),air={},rail={};
const ceidao=t=>/ceid/i.test(t.name);
for await(const b of read('ways'))for(const {id,tags:t,refs} of b.ways??[]){
  if(!ceidao(t)&&!(t.aeroway==='runway'&&!t.disused&&!t.abandoned))continue;
  const ends=[refs[0],refs.at(-1)];
  data.push({id,t,ends});
  for(const n of ends)lookup.set(n,null);
}
for await(const b of read('nodes'))for(const {ids,lons,lats,tagged} of b.nodes??[]){
  function coords(i){
    const lon=lons[i]/1e7,lat=lats[i]/1e7,z=zoneForLonLat(lon,lat);
    return [z,...project(z,lon,lat).map(x=>Math.round(x*100)/100)];
  }
  for(let i=0;i<ids.length;i++)if(lookup.has(ids[i]))lookup.set(ids[i],coords(i));
  for(const {index:i,tags:t} of tagged){
    if(t.aeroway)air[t.aeroway]=(air[t.aeroway]??0)+1;
    if(t.railway)rail[t.railway]=(rail[t.railway]??0)+1;
    if(ceidao(t)||t.aeroway||['buffer_stop','signal_box','switch','level_crossing','station','halt'].includes(t.railway))
      data.push({id:ids[i],t,p:coords(i)});
  }
}
for(const row of data)if(row.ends)row.points=row.ends.map(n=>lookup.get(n));
console.log(air,rail,data.filter(r=>ceidao(r.t)).map(r=>[r.t.name,r.p??r.points]).slice(0,20));
writeFileSync('test/infrastructure/survey-r6.json',JSON.stringify(data));
}
