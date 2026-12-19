import { planStreetLamps } from '../../client/props/street-lamps.js';
import { anchors } from '../../client/props/amenity-data.js';
import { streetSites } from '../../client/props/street-sites.js';
import { tileReader } from '../../tools/qa/pose/world.mjs';
import { unproject,project,tileOf } from '../../shared/geo.js';
import { readFileSync,writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const get=tileReader('data/tiles-v10'),views=[],counts={};
const chouto=JSON.parse(readFileSync('tools/qa/cameras/polish-w355-r5.json')).find(c=>c.name==='fair-market-stall').target;
const bad=get(0,...tileOf(0,...project(0,chouto.lon,chouto.lat)));
assert.ok(bad && !streetSites(bad).some(v=>v.model==='market-stall'));
console.log('Chouto clear',bad.x,bad.y);
const keys=new Set();
for(const [lat,lon] of [[38.71,-9.137],[38.735,-9.145],[38.754,-9.238],[41.149,-8.61],[40.21,-8.43],[38.57,-7.91],[37.017,-7.93],[41.55,-8.43],[38.77,-9.096],[38.693,-9.31]]){
  const [x,y]=tileOf(0,...project(0,lon,lat));
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)keys.add([0,x+i,y+j].join('/'));
}
for(const [k,list] of Object.entries(anchors))if(list.some(a=>a[1]==='market-stall'))keys.add(k);
let loaded=0;
for(const k of keys) {
  const tile=get(...k.split('/').map(Number));
  if(!tile)continue;
  loaded++;
  const rows=streetSites(tile,planStreetLamps(tile).lamps);
  assert.equal(rows.filter(p=>p.model==='market-stall').length%3,0);
  for(const {model,x,y,z:h,yaw:a} of rows) {
    if(!['play-swings','play-slide','market-stall','street-gym','charge-post','cycle-dock','public-phone'].includes(model))continue;
    const e=tile.originX+x,n=tile.originY+y,[lon,lat]=unproject(tile.zone,e,n);
    counts[model]=(counts[model]??0)+1;
    views.push({model,k,lat,lon,e,n,h,a});
  }
}
console.log({loaded,counts},views.filter(v=>v.model==='market-stall').slice(0,4));
if(process.argv.includes('--candidates'))writeFileSync('test/props/r7-views.json',JSON.stringify(views));
