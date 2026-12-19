// Refresh explicit beach and harbour anchors from the local extract.
import { decodePbfBlob, decodeBlobHeader } from '../../pipeline/osm/pbf-decode.js';
import { project } from '../../shared/geo.js';
import { TAG_KEYS } from '../../pipeline/osm/tags.js';
import { readFileSync, writeFileSync } from 'node:fs';


for(const key of 'natural man_made waterway leisure amenity highway surface bridge material boardwalk emergency lifeguard seamark:type seamark:small_craft_facility:category fuel:marine boat access foot shower foot_shower'.split(' '))TAG_KEYS.add(key);
const data=readFileSync('data/raw/portugal-latest.osm.pbf');
function* blocks(pass) {
  for(let offset=0;offset<data.length;) {
    const end=offset+4+data.readUInt32BE(offset);
    const {type,size}=decodeBlobHeader(data.subarray(offset+4,end));
    yield decodePbfBlob(type,data.subarray(end,end+size),pass);
    offset=end+size;
  }
}

const main=[];
const coords=new Map(),ways=[],nodes=[];
function kind(t){
  if(t.access==='private'||t.access==='no')return;
  if(t.natural==='beach')return 'beach';
  if(t.leisure==='marina')return 'marina';
  if(t.man_made==='quay'||t.waterway==='quay'||t['seamark:type']==='quay')return 'quay';
  if(t.man_made==='pier')return 'pier';
  if(t.emergency==='life_ring')return 'ring';
  if(t.emergency==='lifeguard'||t.lifeguard==='yes')return 'flag';
  if(t.amenity==='shower')return 'shower';
  if(t.amenity==='foot_shower'||t.foot_shower==='yes')return 'rinse';
  if(t.amenity==='waste_basket')return 'bin';
  if(t.amenity==='fuel'||t['seamark:small_craft_facility:category']?.includes('fuel')||t['fuel:marine']==='yes')
    return t.boat==='yes'||t['fuel:marine']==='yes'||t['seamark:small_craft_facility:category']?.includes('fuel')?'marine-fuel':'fuel';
  if(['footway','path','pedestrian','cycleway'].includes(t.highway)&&
    (t.boardwalk==='yes'||t.bridge==='boardwalk'||['wood','boardwalk','wooden'].includes(t.surface)||t.material==='wood'))return 'walk';
}
for(const block of blocks('ways'))for(const {tags,id,refs} of block.ways??[]){
  const k=kind(tags);
  if(!k)continue;
  for(const id of refs)coords.set(id,null);
  ways.push([k,id,[...refs]]);
}
for(const block of blocks('nodes'))for(const {ids,lons,lats,tagged} of block.nodes??[]) {
  const pos=i=>project(0,lons[i]/1e7,lats[i]/1e7);
  for(let i=0;i<ids.length;i++)if(coords.has(ids[i]))coords.set(ids[i],pos(i));
  for(const {index:i,tags} of tagged) {
    const k=kind(tags);
    if(k)nodes.push([k,ids[i],pos(i)]);
  }
}
const records=[...nodes];
for(const [k,id,refs] of ways){
  const pts=refs.map(i=>coords.get(i));
  if(pts.length>1&&pts.every(Boolean))records.push([k,-id,pts.flat()]);
}
console.log(Object.fromEntries(Object.entries(Object.groupBy(records,a=>a[0])).map(([k,a])=>[k,a.length])));
writeFileSync('test/props/r10-source.json',JSON.stringify(records));
