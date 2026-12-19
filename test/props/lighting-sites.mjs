import { tileReader } from '../../tools/qa/pose/world.mjs';
import { unproject,project,tileOf } from '../../shared/geo.js';
import { writeFileSync,readFileSync } from 'node:fs';
import { buildProps } from '../../client/props/build.js';
import { ROAD, PT } from '../../shared/enums.js';
import { lit,clocks } from '../../client/props/lighting-data.js';
const get=tileReader('data/tiles-v10'),views=[],counts={},keys=new Set();
for(const [lat,lon,r=1] of [[38.711,-9.137],[38.713,-9.13],[41.145,-8.612],[38.571,-7.91],[40.209,-8.427],[41.443,-8.293],[38.755,-9.23],[38.737,-9.17,2],[38.771,-9.12,2],[38.794,-9.10,2],[41.164,-8.59,2],[41.166,-8.64,2],[38.72,-9.23,2],[38.67,-9.16,2],[40.205,-8.46],[41.55,-8.43],[38.695,-9.31],[37.017,-7.93],[39.74,-8.81],[41.69,-8.83],[39.235,-8.69]]) {
  const [x,y]=tileOf(0,...project(0,lon,lat));
  for(let i=-r;i<=r;i++)for(let j=-r;j<=r;j++)keys.add([0,x+i,y+j].join('/'));
}
if(process.argv.includes('--stone'))for(const k of JSON.parse(readFileSync('test/props/r8-keys.json')).filter(k=>k.startsWith('0/')).slice(0,100))keys.add(k);
let loaded=0,motor=0,tagged=0,clock=0;
for(const k of keys) {
  const t=get(...k.split('/').map(Number));
  if(!t)continue;
  loaded++;
  for(const p of t.points)if(clocks.has(p.id))clock++;
  for(const r of t.roads)if(r.cls===ROAD.MOTORWAY){motor++;if(lit.has(r.id))tagged++;}
  for(const {model,matrices:m} of buildProps(t,{quality:'high',yards:false}).instances) {
    if(!/^(lamp-|public-clock|fountain|drinking-fountain|stone-spout)/.test(model))continue;
    for(let i=0;i<m.length;i+=16){
      const x=m[i+12],y=-m[i+14],e=t.originX+x,n=t.originY+y,h=m[i+13];
      const [lon,lat]=unproject(t.zone,e,n);
      counts[model]=(counts[model]??0)+1;
      views.push({model,k,lat,lon,e,n,h,a:Math.atan2(m[i+8],m[i+10])});
    }
  }
}
console.log({loaded,motor,tagged,clock,counts});
if(process.argv.includes('--candidates'))writeFileSync('test/props/r8-views.json',JSON.stringify(views));
