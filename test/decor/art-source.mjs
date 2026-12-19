// Read the local OSM snapshot. The extra keys live only in these PBF workers.
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { isMainThread } from 'node:worker_threads';
import { readPbf } from '../../pipeline/osm/pbf.js';
import { TAG_KEYS } from '../../pipeline/osm/tags.js';
import { project, zoneForLonLat } from '../../shared/geo.js';
import { artKind as kind } from '../../client/decor/art-kind.js';

if (!isMainThread) {
  TAG_KEYS.clear();
  for (const k of ['name','tourism','artwork_type','historic','memorial','building','building:part',
    'barrier','street_art','width','height','direction','indoor','access','location']) TAG_KEYS.add(k);
}

const source = 'data/raw/portugal-latest.osm.pbf';
function position(lon,lat) {
  lon/=1e7; lat/=1e7;
  const z = zoneForLonLat(lon,lat);
  if (z==null || z<0) return;
  return [z,...project(z,lon,lat).map(x=>+x.toFixed(2))];
}

export async function collect() {
  const nodes = [], ways = [], walls = new Map(), wanted = new Map();
  for await (const block of readPbf(source,{threads:1})) {
    for (const {ids,lons,lats,tagged} of block.nodes??[]) for (const {index:i,tags} of tagged) {
      const type = kind(tags);
      if (!type) continue;
      const row = {id:ids[i],type,tags,position:position(lons[i],lats[i])};
      if (!row.position) continue;
      nodes.push(row);
      if (type==='mural' || type==='plaque') walls.set(row.id,row);
    }
    for (const {id,refs,tags} of block.ways??[]) {
      if (tags.building || tags['building:part'] || tags.barrier==='wall') {
        for (const ref of refs) {
          const wall = walls.get(ref);
          if (wall) (wall.hosts??=[]).push(id);
        }
      }
      const type = kind(tags);
      if (!type || refs.length<2) continue;
      ways.push({id,type,tags,refs:Array.from(refs)});
      for (const ref of refs) wanted.set(ref,null);
    }
  }
  console.log('nodes',nodes.length,'attached',nodes.filter(p=>p.hosts).length,'ways',ways.length);
  for await (const block of readPbf(source,{threads:1,pass:'nodes'})) {
    for (const {ids,lons,lats} of block.nodes??[]) {
      for (let i=0;i<ids.length;i++) if (wanted.has(ids[i])) wanted.set(ids[i],position(lons[i],lats[i]));
    }
  }
  for (const w of ways) {
    w.path = w.refs.map(id=>wanted.get(id));
    delete w.refs;
  }
  writeFileSync(new URL('./art-inventory.json',import.meta.url),JSON.stringify({nodes,ways}));
}

if (import.meta.main) {
  const url = import.meta.url;
  const child = spawnSync(process.execPath,['--import',url,'-e',
    'import('+JSON.stringify(url)+').then(m=>m.collect())'],{stdio:'inherit'});
  if (child.error) throw child.error;
  process.exitCode = child.status ?? 1;
}
