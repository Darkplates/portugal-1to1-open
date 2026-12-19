// Refresh explicit street amenity anchors from the local extract.
import { decodePbfBlob, decodeBlobHeader } from '../../pipeline/osm/pbf-decode.js';
import { project } from '../../shared/geo.js';
import { TAG_KEYS } from '../../pipeline/osm/tags.js';
import { readFileSync, writeFileSync } from 'node:fs';


for(const key of ['usage','railway:crossing','railway','public_transport','crossing:barrier','crossing:light','shelter','covered','bench','lit','train','station','location','subway','building','tunnel','access','disused','abandoned'])TAG_KEYS.add(key);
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
const coords=new Map(),ways=[],stops=[],crossings=[];
const skip=t=>t.disused==='yes'||t.abandoned==='yes'||t.access==='private'||t.location==='underground'||t.station==='subway'||t.subway==='yes'||t.train==='no';
const station=t=>t.railway==='station'||t.railway==='halt';
for(const block of blocks('ways'))for(const {tags:t,id,refs} of block.ways??[]) {
  if(t.railway==='rail'&&t.usage==='main')main.push(id);
  if(skip(t)||!(station(t)||t.railway==='platform'||t.public_transport==='platform'&&t.train==='yes'))continue;
  for(const k of refs)coords.set(k,null);
  ways.push({id,t,refs:[...refs]});
}
for(const block of blocks('nodes'))for(const {ids,lons,lats,tagged} of block.nodes??[]) {
  const pos=i=>project(0,lons[i]/1e7,lats[i]/1e7);
  for(let i=0;i<ids.length;i++)if(coords.has(ids[i]))coords.set(ids[i],pos(i));
  for(const {index:i,tags:t} of tagged) {
    if(skip(t))continue;
    if(station(t))stops.push([ids[i],...pos(i),t.railway]);
    if(t.railway==='level_crossing')crossings.push([ids[i],...pos(i),t['crossing:barrier']||'',t['crossing:light']||'',t['railway:crossing']||'']);
  }
}
const platforms=[];
for(const {id,t,refs} of ways) {
  const p=refs.map(k=>coords.get(k));
  if(!p.length||p.some(a=>!a))continue;
  if(station(t)){
    stops.push([-id,...[0,1].map(i=>p.reduce((s,v)=>s+v[i],0)/p.length),t.railway]);
    continue;
  }
  const far=([x,y])=>p.reduce((a,b)=>Math.hypot(a[0]-x,a[1]-y)>Math.hypot(b[0]-x,b[1]-y)?a:b);
  const a=far(p[0]),b=far(a);
  const angle=Math.atan2(b[1]-a[1],b[0]-a[0]),c=Math.cos(angle),s=Math.sin(angle);
  const mid=a=>(Math.min(...a)+Math.max(...a))/2;
  const u=p.map(([x,y])=>x*c+y*s),v=p.map(([x,y])=>y*c-x*s);
  const x=mid(u)*c-mid(v)*s,y=mid(u)*s+mid(v)*c,length=Math.max(...u)-Math.min(...u);
  if(length<24 || t.building || t.tunnel==='yes')continue;
  platforms.push({id,x,y,angle,length,shelter:t.shelter,covered:t.covered,bench:t.bench,lit:t.lit,
    ring:refs[0]===refs.at(-1)?p.flat():null});
}
console.log({platforms:platforms.length,stops:stops.length,crossings:crossings.length});
for(const i of [3,4,5])console.log(Object.fromEntries(Object.entries(Object.groupBy(crossings,a=>a[i])).map(([k,a])=>[k,a.length])));
writeFileSync('test/props/r9-source.json',JSON.stringify({platforms,stops,crossings,main}));
