// Refresh explicit street amenity anchors from the local extract.
import { decodePbfBlob, decodeBlobHeader } from '../../pipeline/osm/pbf-decode.js';
import { zoneForLonLat, project, tileOf } from '../../shared/geo.js';
import { TAG_KEYS } from '../../pipeline/osm/tags.js';
import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

for(const key of ['amenity','lit','indoor','support','display','access','building','location','man_made','name','historic','highway'])TAG_KEYS.add(key);
const data=readFileSync('data/raw/portugal-latest.osm.pbf');
function* blocks(pass) {
  for(let offset=0;offset<data.length;) {
    const end=offset+4+data.readUInt32BE(offset);
    const {type,size}=decodeBlobHeader(data.subarray(offset+4,end));
    yield decodePbfBlob(type,data.subarray(end,end+size),pass);
    offset=end+size;
  }
}

const sites=new Set();
const lit=new Set(),clocks=new Set(),drinks=new Set(),stone=new Set();
for(const block of blocks('ways'))for(const {tags:a,id} of block.ways??[]) {
  if(a.lit==='yes' && a.highway==='motorway')lit.add(id);
}
for(const block of blocks('nodes'))for(const {ids,tagged,lons,lats} of block.nodes??[]) {
  for(const {index,tags:a} of tagged) {
    if(['private','no','customers'].includes(a.access)||a.indoor==='yes'||a.location==='indoor')continue;
    const id=ids[index];
    if(a.amenity==='clock' && !['wall','building','facade','tower','roof'].includes(a.support) &&
      !['digital','sundial'].includes(a.display) && !a.building)clocks.add(id);
    if(a.amenity!=='drinking_water')continue;
    if(/\b(chafariz|fonte|fontan[a\u00e1]rio)\b/i.test(a.name??'') || a.man_made==='water_tap' && a.historic) {
      stone.add(id);
      const lon=lons[index]/1e7,lat=lats[index]/1e7,z=zoneForLonLat(lon,lat);
      sites.add([z,...tileOf(0,...project(z,lon,lat))].join('/'));
    }
    else if(!a.name || /bebedouro/i.test(a.name))drinks.add(id);
  }
}
if(process.argv.includes('--candidates'))writeFileSync('test/props/r8-keys.json',JSON.stringify([...sites]));
const sets={lit,clocks,drinks,stone};
if(process.argv.includes('--generate')) {
  const lines=['// OSM IDs, verified by test/props/lighting-survey.mjs.'];
  for(const [name,set] of Object.entries(sets)){
    lines.push('export const '+name+' = new Set([');
    const ids=[...set].sort((a,b)=>a-b);
    while(ids.length)lines.push('  '+ids.splice(0,10).join(',')+',');
    lines.push(']);');
  }
  writeFileSync('client/props/lighting-data.js',lines.join('\n')+'\n');
}
const dataModule=await import('../../client/props/lighting-data.js');
for(const [k,v] of Object.entries(sets)){console.log(k,v.size);assert.deepEqual(dataModule[k],v);}
