// Retain closed outdoor substation yards only. No changes to the tile whitelist.
import {isMainThread} from 'node:worker_threads';
import {writeFileSync} from 'node:fs';
import {TAG_KEYS} from '../../pipeline/osm/tags.js';
import {readPbf} from '../../pipeline/osm/pbf.js';
import {project,zoneForLonLat} from '../../shared/geo.js';
if(!isMainThread){
  for(const key of ['substation','location','voltage'])TAG_KEYS.add(key);
}else{
  if(!process.execArgv.some(arg=>arg.includes('survey-r5.mjs')))throw Error('Use --import ./test/energy/survey-r5.mjs before the script path');
  const read=pass=>readPbf('data/raw/portugal-latest.osm.pbf',{threads:3,pass});
  const shapes=[],lookup=new Map();
  for await(const b of read('ways'))for(const {id,tags:t,refs} of b.ways??[]){
    if(t.power!=='substation'||t.building||t.disused||t.abandoned||refs.length<4||
      refs[0]!==refs.at(-1)||t.location&&t.location!=='outdoor'||
      /minor_distribution|transition|converter/.test(t.substation))continue;
    shapes.push({id,refs:[...refs]});
    for(const n of refs)lookup.set(n,null);
  }
  for await(const b of read('nodes'))for(const {ids,lons,lats} of b.nodes??[]){
    for(let i=0;i<ids.length;i++)if(lookup.has(ids[i])){
      const lon=lons[i]/1e7,lat=lats[i]/1e7,z=zoneForLonLat(lon,lat);
      lookup.set(ids[i],[z,...project(z,lon,lat)]);
    }
  }
  console.log(shapes.length);
  writeFileSync('test/energy/survey-r5.json',JSON.stringify(shapes.map(({id,refs})=>[id,refs.map(n=>lookup.get(n))])));
}
