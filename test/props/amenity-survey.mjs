// Refresh explicit street amenity anchors from the local extract.
import { decodePbfBlob, decodeBlobHeader } from '../../pipeline/osm/pbf-decode.js';
import { TAG_KEYS } from '../../pipeline/osm/tags.js';
import { readFileSync, writeFileSync } from 'node:fs';
import { project, zoneForLonLat, tileOf } from '../../shared/geo.js';
import { insidePolygon } from '../../client/decor/sites.js';
import assert from 'node:assert/strict';

for(const key of ['amenity','leisure','access','indoor','building','bicycle_rental','surface','covered','location'])TAG_KEYS.add(key);
const data=readFileSync('data/raw/portugal-latest.osm.pbf');
function* blocks(pass) {
  for(let offset=0;offset<data.length;) {
    const end=offset+4+data.readUInt32BE(offset);
    const {type,size}=decodeBlobHeader(data.subarray(offset+4,end));
    yield decodePbfBlob(type,data.subarray(end,end+size),pass);
    offset=end+size;
  }
}

function kind(a) {
  if(['no','private','customers'].includes(a.access) || a.indoor==='yes' || a.location==='underground' ||
    a.building && a.building!=='no')return;
  if(a.amenity==='marketplace' && !['grass','dirt','earth','ground','unpaved'].includes(a.surface))return 'market-stall';
  if(a.amenity==='bicycle_rental' && !['shop','dropoff_point','key_dispensing_machine'].includes(a.bicycle_rental))return 'cycle-dock';
  if(a.amenity==='charging_station')return 'charge-post';
  if(a.leisure==='fitness_station')return 'street-gym';
  if(a.leisure==='playground')return 'play-slide';
}
const coords=new Map(),ways=[],rows={};
for(const block of blocks('ways'))for(const {tags,refs,id} of block.ways??[]) {
  const name=kind(tags);
  if(!name || name==='play-slide' || refs.length<4 || refs[0]!==refs.at(-1))continue;
  for(const k of refs)coords.set(k,null);
  ways.push({name,refs,id});
}
function add(id,name,z,e,n) {
  const [x,y]=tileOf(0,e,n);
  (rows[[z,x,y].join('/')]??=[]).push([id,name,Math.round((e-x*512)*100)/100,Math.round((n-y*512)*100)/100]);
}
for(const block of blocks('nodes'))for(const {ids,lons,lats,tagged} of block.nodes??[]) {
  function location(i) {
    const lon=lons[i]/1e7,lat=lats[i]/1e7,z=zoneForLonLat(lon,lat);
    return [z,...project(z,lon,lat)];
  }
  for(let i=0;i<ids.length;i++)if(coords.has(ids[i]))coords.set(ids[i],location(i));
  for(const {index,tags} of tagged) {
    const name=kind(tags);
    if(name)add(ids[index],name,...location(index));
  }
}
for(const {name,refs,id} of ways) {
  const a=Array.from(refs.slice(1),key=>coords.get(key));
  if(a.some(v=>!v))continue;
  const e=a.reduce((s,v)=>s+v[1],0)/a.length,n=a.reduce((s,v)=>s+v[2],0)/a.length;
  if(insidePolygon([a.flatMap(v=>v.slice(1))],e,n))add(-id,name,a[0][0],e,n);
}
const counts={};
for(const a of Object.values(rows))for(const [,name] of a)counts[name]=(counts[name]||0)+1;
console.log(counts);
if(process.argv.includes('--generate')) {
  const lines=Object.entries(rows).map(([k,a])=>'  '+JSON.stringify(k)+': '+JSON.stringify(a)+',');
  writeFileSync('client/props/amenity-data.js','// OSM node or negative way ID, model, local metres. See test/props/amenity-survey.mjs.\nexport const anchors = {\n'+lines.join('\n')+'\n};\n');
}
assert.deepEqual((await import('../../client/props/amenity-data.js')).anchors,rows);
