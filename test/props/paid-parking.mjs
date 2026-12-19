// Offline lookup of ticket machines associated with explicitly paid parking.
import { decodePbfBlob, decodeBlobHeader } from '../../pipeline/osm/pbf-decode.js';
import { TAG_KEYS } from '../../pipeline/osm/tags.js';
import { readFileSync, writeFileSync } from 'node:fs';
import { project, zoneForLonLat } from '../../shared/geo.js';
import { insidePolygon } from '../../client/decor/sites.js';
import assert from 'node:assert/strict';

const sides=['left','right','both'];
for(const k of ['fee','vending','parking:fee','parking:condition:both','parking:condition:left','parking:condition:right',
  ...sides.flatMap(s=>['parking:'+s+':fee','parking:'+s])]) TAG_KEYS.add(k);
const data=readFileSync('data/raw/portugal-latest.osm.pbf');
function* blocks(pass) {
  for(let offset=0;offset<data.length;) {
    const end=offset+4+data.readUInt32BE(offset);
    const {type,size}=decodeBlobHeader(data.subarray(offset+4,end));
    yield decodePbfBlob(type,data.subarray(end,end+size),pass);
    offset=end+size;
  }
}
const zones=[], coords=new Map(), machines=[];
for(const block of blocks('ways')) for(const {tags:a,refs,id} of block.ways ?? []) {
  const lot=a.amenity==='parking' && a.fee==='yes' && refs.length>=4 && refs[0]===refs.at(-1);
  const paid=sides.filter(s=>a['parking:'+s+':fee']==='yes' || a['parking:condition:'+s]==='ticket');
  if(!lot && (!a.highway || !paid.length)) continue;
  zones.push({id,lot,paid,refs});
  for(const key of refs)coords.set(key,null);
}
function location(lon,lat) {
  const z=zoneForLonLat(lon/1e7,lat/1e7);
  return [z,...project(z,lon/1e7,lat/1e7)];
}
for(const block of blocks('nodes')) for(const {ids,lons,lats,tagged} of block.nodes ?? []) {
  for(let i=0;i<ids.length;i++) if(coords.has(ids[i]))coords.set(ids[i],location(lons[i],lats[i]));
  for(const {index:i,tags:a} of tagged) if(a.amenity==='vending_machine' && a.vending==='parking_tickets')
    machines.push([ids[i],...location(lons[i],lats[i])]);
}
const meters=new Map();
for(const {id,lot,paid,refs} of zones) {
  const pts=Array.from(refs,key=>coords.get(key));
  if(pts.some(v=>!v))continue;
  const ring=pts.flatMap(([,x,y])=>[x,y]);
  const xs=pts.map(v=>v[1]),ys=pts.map(v=>v[2]);
  const xmin=Math.min(...xs)-10,xmax=Math.max(...xs)+10,ymin=Math.min(...ys)-10,ymax=Math.max(...ys)+10;
  for(const [key,z,x,y] of machines) {
    if(z!==pts[0][0] || x<xmin || x>xmax || y<ymin || y>ymax)continue;
    if(lot) {
      if(insidePolygon([ring],x,y))meters.set(key,id);
      continue;
    }
    for(let i=1;i<pts.length;i++) {
      const [,u,v]=pts[i-1],dx=pts[i][1]-u,dy=pts[i][2]-v;
      const t=((x-u)*dx+(y-v)*dy)/(dx*dx+dy*dy);
      if(!(t>=0 && t<=1) || Math.hypot(x-u-t*dx,y-v-t*dy)>10)continue;
      if(paid.includes('both') || paid.includes((y-v)*dx-(x-u)*dy>0?'left':'right'))meters.set(key,id);
    }
  }
}
console.log({machines:machines.length,zones:zones.length,meters:meters.size});
const entries=[...meters].sort(([a],[b])=>a-b);
if(process.argv.includes('--generate')) {
  const rows=entries.map(pair=>'  '+JSON.stringify(pair)+',').join('\n');
  writeFileSync('client/props/paid-parking.js','// OSM parking_tickets node -> paid parking way. See test/props/paid-parking.mjs.\nexport const paidParking = new Map([\n'+rows+'\n]);\n');
}
const {paidParking}=await import('../../client/props/paid-parking.js');
assert.deepEqual(paidParking,meters);

import { tileReader } from '../../tools/qa/pose/world.mjs';
import { unproject,tileOf } from '../../shared/geo.js';
import { buildProps } from '../../client/props/build.js';
const get=tileReader('data/tiles-v10'),keys=new Set();
for(const [id,z,e,n] of machines)if(meters.has(id))keys.add([z,...tileOf(0,e,n)].join('/'));
for(const [lat,lon] of [[38.71,-9.137],[38.716,-9.148],[38.75555,-9.2382],[41.149,-8.6104],[41.145,-8.616],[40.21,-8.43],[38.57,-7.91],[37.017,-7.93],[32.65,-16.91],[41.55,-8.43],[37.74,-25.67]]) {
  const z=zoneForLonLat(lon,lat),[tx,ty]=tileOf(0,...project(z,lon,lat));
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)keys.add([z,tx+i,ty+j].join('/'));
}
const captures=[],counts={};
let loaded=0;
for(const k of keys) {
  const t=get(...k.split('/').map(Number));
  if(!t)continue;
  loaded++;
  for(const {model,matrices:m}of buildProps(t,{quality:'high',yards:false}).instances) {
    if(!/^(wall-|plate-|ecoponto|lisbon-kiosk|parking-meter|waste-basket|lisbon-post|bollard-stone)/.test(model))continue;
    for(let i=0;i<m.length;i+=16){
      const x=m[i+12],y=-m[i+14],e=t.originX+x,n=t.originY+y,h=m[i+13];
      const p=t.points.find(p=>Math.hypot(p.x-x,p.y-y)<.002);
      if(model==='parking-meter')assert.ok(p && meters.has(p.id));
      const added=!p && ['waste-basket','lisbon-post','bollard-stone'].includes(model);
      const group=(added?'inferred ':'')+model;
      counts[group]=(counts[group]??0)+1;
      if(!added && ['waste-basket','lisbon-post','bollard-stone'].includes(model))continue;
      const [lon,lat]=unproject(t.zone,e,n);
      captures.push({model,k,lat,lon,e,n,h,a:Math.atan2(-m[i+8],m[i+10]),scale:Math.hypot(m[i+8],m[i+10])});
    }
  }
}
console.log({loaded,counts});
if(process.argv.includes('--candidates'))writeFileSync('test/props/r6-views.json',JSON.stringify(captures));
