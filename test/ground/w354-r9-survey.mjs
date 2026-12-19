// Run from the repository root with node --import ./test/ground/w354-r9-survey.mjs test/ground/w354-r9-survey.mjs
import { catalogue } from './w354-r9-catalogue.mjs';
import { isMainThread } from 'node:worker_threads';
import { TAG_KEYS } from '../../pipeline/osm/tags.js';
import { readPbf } from '../../pipeline/osm/pbf.js';
import { project,zoneForLonLat } from '../../shared/geo.js';
if(!isMainThread) {
  for(const key of ['train','disused','abandoned','location','indoor','subway','tram']) TAG_KEYS.add(key);
} else {
  if(!process.execArgv.some(x=>x.includes('w354-r9-survey.mjs'))) throw Error('Run with --import');
  const blocks=pass=>readPbf('data/raw/portugal-latest.osm.pbf',{pass,threads:2});
  const lookup=new Map(),ways=[],crossings=[];
  for await(const b of blocks('ways')) for(const {id,tags:t,refs} of b.ways??[]) {
    if(t.railway!=='platform' && !(t.public_transport==='platform'&&t.train==='yes')) continue;
    if(t.building || t.disused || t.abandoned || t.indoor==='yes' || t.location==='underground' ||
       t.subway==='yes'|| t.tram==='yes'|| t.tunnel==='yes'|| +t.layer<0) continue;
    ways.push([id,[...refs]]);
    for(const n of refs) lookup.set(n,null);
  }
  for await(const b of blocks('nodes')) for(const {ids,lons,lats,tagged} of b.nodes??[]) {
    function xy(i) {
      const lon=lons[i]/1e7,lat=lats[i]/1e7;
      if(zoneForLonLat(lon,lat)!==0) return null;
      return project(0,lon,lat).map(x=>Math.round(x*100));
    }
    for(let i=0;i<ids.length;i++) if(lookup.has(ids[i])) lookup.set(ids[i],xy(i));
    for(const {index:i,tags:t} of tagged) if(t.railway==='level_crossing'&&!t.disused&&!t.abandoned&&xy(i))
      crossings.push([ids[i],...xy(i)]);
  }
  const platforms=[];
  for(const [id,refs] of ways) {
    const points=refs.map(x=>lookup.get(x));
    if(points.length>=2&&points.every(Boolean)) platforms.push([id,...points.flat()]);
  }
  process.stdout.write(catalogue({crossings,platforms}));
}