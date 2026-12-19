// Offline only. Recover attributes discarded by the v10 point codec.
// Run from the repository root with node test/props/service-survey.mjs.
import { gunzipSync } from 'node:zlib';
import { tileReader } from '../../tools/qa/pose/world.mjs';
import { PT } from '../../shared/enums.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { buildProps } from '../../client/props/build.js';
import assert from 'node:assert/strict';
import { decodePbfBlob, decodeBlobHeader } from '../../pipeline/osm/pbf-decode.js';
import { TAG_KEYS } from '../../pipeline/osm/tags.js';
import { readFileSync } from 'node:fs';
// Extend the decoder's filter for this offline process only.
for (const key of ['outdoor_seating','fire_hydrant:type','indoor','shelter','toilets:disposal','level']) TAG_KEYS.add(key);
const data = readFileSync('data/raw/portugal-latest.osm.pbf');
const points = new Map();
for (let offset=0; offset<data.length;) {
  const end = offset+4+data.readUInt32BE(offset);
  const {type,size} = decodeBlobHeader(data.subarray(offset+4,end));
  const block = decodePbfBlob(type,data.subarray(end,end+size),'nodes');
  offset = end+size;
  for (const {ids,tagged} of block.nodes ?? []) for (const {index,tags:a} of tagged) {
    if (a.emergency === 'fire_hydrant' || a.amenity === 'toilets' || a.highway === 'bus_stop' ||
        (['cafe','restaurant'].includes(a.amenity) && a.outdoor_seating === 'yes')) points.set(ids[index],a);
  }
}
const read = tileReader('data/tiles-v10');
const cameras = JSON.parse(readFileSync('tools/qa/cameras/polish-w355.json'));
const centres = [...cameras.map(c=>[c.lat,c.lon]), [38.7351,-9.1504], [38.697,-9.203], [38.766,-9.097],
  [41.158,-8.63], [41.149,-8.605], [40.64,-8.65], [38.572,-7.91], [41.55,-8.426],
  [38.524,-8.891], [39.74,-8.81], [37.13,-8.537], [40.659,-7.913], [38.707,-9.136], [41.147,-8.611]];
const tiles = new Map();
for (const [lat,lon] of centres) {
  const z = zoneForLonLat(lon,lat), [tx,ty] = tileOf(0,...project(z,lon,lat));
  for (let x=tx-1; x<=tx+1; x++) for (let y=ty-1; y<=ty+1; y++) {
    const key = [z,x,y].join('/');
    if (tiles.has(key)) continue;
    const t = read(z,x,y);
    if (t) tiles.set(key,t);
  }
}
const toilets=[], cafes=[], poles=[], hydrants={};
const files=new Map();
for(const [k,t] of tiles){
  const key=t.zone+'/'+Math.floor(t.x/16)+'_'+Math.floor(t.y/16);
  if (!files.has(key)) {
    const rows=[];
    for(const line of gunzipSync(readFileSync('data/features-v4/'+key+'.ndjson.gz')).toString().split('\n')) {
      if(!line.includes('"fire_hydrant"') || !line.includes('"t":"p"'))continue;
      const p=JSON.parse(line), a=points.get(p.id);
      if(a?.emergency==='fire_hydrant' && a['fire_hydrant:type']==='pillar') rows.push(p);
    }
    files.set(key,rows);
  }
  for(const p of files.get(key)){
    const x=p.x-t.originX,y=p.y-t.originY;
    if(x>=0&&y>=0&&x<512&&y<512)(hydrants[k]??=[]).push([p.id,+x.toFixed(2),+y.toFixed(2)]);
  }
  for(const p of t.points){
    const a=points.get(p.id);
    if(!a)continue;
    if(p.kind===PT.POI_OTHER && a.amenity==='toilets' && !p.attr && !a.historic && !a.building && (!a.level||a.level==='0') && !a.location && a.indoor!=='yes' && (!a.access||a.access==='yes'||a.access==='public'))toilets.push(p.id);
    if(p.kind===PT.POI_FOOD && a.outdoor_seating==='yes' && ['cafe','restaurant'].includes(a.amenity))cafes.push(p.id);
    if(p.kind===PT.BUS_STOP && a.shelter==='no')poles.push(p.id);
  }
}
console.log({tiles:tiles.size,hydrants:Object.values(hydrants).flat().length,toilets:toilets.length,cafes:cafes.length,poles:poles.length});
import * as survey from '../../client/props/service-data.js';
for (const [k,v] of Object.entries({toilets,cafes,poles})) assert.deepEqual(new Set(v),survey[k]);
assert.deepEqual(hydrants,survey.hydrants);
const countsByModel = {};
for(const tile of tiles.values()) for(const {model,matrices} of buildProps(tile,{quality:'high',yards:false}).instances) {
  if (/^(bus-|post-box|bench-aliados|lamp-colonnade|public-wc|hydrant|terrace-set)/.test(model))
    countsByModel[model] = (countsByModel[model] ?? 0) + matrices.length/16;
}
console.log(countsByModel);
