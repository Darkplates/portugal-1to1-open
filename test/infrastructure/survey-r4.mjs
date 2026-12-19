import {isMainThread} from 'node:worker_threads';
import {writeFileSync} from 'node:fs';
import {TAG_KEYS} from '../../pipeline/osm/tags.js';
import {readPbf} from '../../pipeline/osm/pbf.js';
import {project,zoneForLonLat} from '../../shared/geo.js';
if(!isMainThread){
  for(const key of ['electrified','crossing:barrier','crossing:light','crossing:activation','toll:via_verde','payment:via_verde','payment:cash','payment:via_verde:only','toll:electronic','toll','shelter','tower:construction','communication:mobile_phone','communication:radio','communication:television'])TAG_KEYS.add(key);
}else{
  if(!process.execArgv.some(arg=>arg.includes('survey-r4.mjs')))throw Error('Use --import ./test/infrastructure/survey-r4.mjs before the script path');
  const read=pass=>readPbf('data/raw/portugal-latest.osm.pbf',{threads:3,pass});
  const rail=[],shapes=[],points=[],lookup=new Map();
  for await(const b of read('ways'))for(const {id,tags:t,refs} of b.ways??[]){
    if(t.railway==='rail' && t.electrified==='contact_line' && !t.disused && !t.abandoned && !t.tunnel)rail.push(id);
    const kind=t.barrier==='noise_barrier'?'screen':
      (t.railway==='platform'||t.public_transport==='platform'&&t.train==='yes')&&!t.building?'platform':
      t.highway==='services'?'services':null;
    if(!kind)continue;
    shapes.push({kind,id,t,refs:[...refs]});
    for(const n of refs)lookup.set(n,null);
  }
  for await(const b of read('nodes'))for(const {ids,lons,lats,tagged} of b.nodes??[]){
    function coords(i){
      const lon=lons[i]/1e7,lat=lats[i]/1e7,z=zoneForLonLat(lon,lat);
      return [z,...project(z,lon,lat).map(x=>Math.round(x*100)/100)];
    }
    for(let i=0;i<ids.length;i++)if(lookup.has(ids[i]))lookup.set(ids[i],coords(i));
    for(const {index:i,tags:t} of tagged){
      const kind=t.man_made==='water_tower'?'waterTower':
        ['mast','tower','communications_tower'].includes(t.man_made)&&
        (t.man_made==='communications_tower'||/communication|radio|telecom/.test(t['tower:type'])||t['communication:mobile_phone']==='yes')?'mast':
        t.railway==='level_crossing'?'crossing':
        t.barrier==='toll_booth'||t.highway==='toll_gantry'?'toll':
        t.amenity==='fuel'?'fuel':null;
      if(kind)points.push({kind,id:ids[i],t,p:coords(i)});
    }
  }
  for(const s of shapes)s.pts=s.refs.map(n=>lookup.get(n));
  console.log(rail.length,Object.entries(Object.groupBy([...points,...shapes],o=>o.kind)).map(([k,a])=>[k,a.length]));
  writeFileSync('test/infrastructure/survey-r4.json',JSON.stringify({rail,points,shapes}));
}
