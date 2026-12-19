import {isMainThread} from 'node:worker_threads';
import {writeFileSync} from 'node:fs';
import {TAG_KEYS} from '../../pipeline/osm/tags.js';
import {readPbf} from '../../pipeline/osm/pbf.js';
import {project,zoneForLonLat} from '../../shared/geo.js';
if(!isMainThread){
  for(const field of ['voltage','seamark:type','seamark:light:colour','seamark:beacon_lateral:colour','seamark:beacon_lateral:category'])TAG_KEYS.add(field);
}

if(isMainThread){
  if(!process.execArgv.some(arg=>arg.includes('extract-r3.mjs')))
    throw Error('Run node --import ./test/infrastructure/extract-r3.mjs test/infrastructure/extract-r3.mjs to preload worker tag keys.');
  const read=pass=>readPbf('data/raw/portugal-latest.osm.pbf',{threads:3,pass});
  const shapes=[],points=new Map(),lights=[];
  for await(const b of read('ways'))for(const {id,tags:t,refs} of b.ways??[]){
    const kind=t.power==='line' && t.voltage?.split(';').some(x=>Number(x)>=150000)?'line':
      t.man_made==='storage_tank'||t.building==='storage_tank'?'tank':
      t.man_made==='breakwater'?'mole':t.aeroway==='jet_bridge'?'bridge':null;
    if(!kind)continue;
    shapes.push({kind,id,t,refs:Array.from(refs)});
    for(const n of refs)points.set(n,null);
  }
  for await(const b of read('nodes'))for(const {ids,lons,lats,tagged} of b.nodes??[]){
    function coords(i){
      const lon=lons[i]/1e7,lat=lats[i]/1e7,z=zoneForLonLat(lon,lat);
      return [z,...project(z,lon,lat).map(x=>Math.round(x*100)/100)];
    }
    for(let i=0;i<ids.length;i++)if(points.has(ids[i]))points.set(ids[i],coords(i));
    for(const {index:i,tags:t} of tagged){
      if(t.power==='tower' && points.has(ids[i]))points.get(ids[i]).push(true);
      if(/^(beacon_lateral|light_minor)$/.test(t['seamark:type']) || t.man_made==='lighthouse')
        lights.push({id:ids[i],t,p:coords(i)});
    }
  }
  for(const s of shapes)s.pts=s.refs.map(n=>points.get(n));
  console.log(Object.entries(Object.groupBy(shapes,s=>s.kind)).map(([k,a])=>[k,a.length]),lights.length);
  writeFileSync('test/infrastructure/r3-source.json',JSON.stringify({shapes,lights}));
}

