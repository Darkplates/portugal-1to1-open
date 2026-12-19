import { readFileSync } from 'node:fs';
import { tileReader } from '../../../tools/qa/pose/world.mjs';
import { project,tileOf } from '../../../shared/geo.js';
import { terrainSampler } from '../../ground/terrain.js';
import { styleRuralBuildings } from '../../landscape/build.js';
import { buildBuildings } from '../build.js';
import { RENDER, POSTWAR } from '../suburban-belts.js';

export function* beltTiles() {
  const read=tileReader('data/tiles-v10');
  const cameras=JSON.parse(readFileSync('tools/qa/cameras/polish-w340-r7.json'));
  for (const camera of cameras) {
    const [e,n]=project(0,camera.lon,camera.lat);
    const [x,y]=tileOf(0,e,n);
    const tile=styleRuralBuildings(read(0,x,y));
    const ground=terrainSampler(tile)(e-tile.originX,n-tile.originY);
    yield {camera,tile,ground};
  }
}

export function measureBelt(tile,belts) {
  const spans=[], owners=new Map(), codes=new Map();
  const meshes=buildBuildings(tile,{quality:'high',detail:1,belts,metroApartments:false,
    onGeometry(b,key,start,end) {
      owners.set(b.id,[b.height,b.levels,b.groundZ]);
      if (key==='bld.facade') spans.push({b,start,end});
    }});
  const m=meshes.find(m=>m.key==='bld.facade');
  for(const {b,start,end} of spans) {
    for(let i=start;i<end;i++) {
      const word=m.attrs.aFinish.array[m.indices[i]];
      if(word>=RENDER && word<=POSTWAR+1) codes.set(b.id,Math.max(word,codes.get(b.id)??0));
    }
  }
  const counts=Array.from({length:6},(_,i)=>[...codes.values()].filter(v=>v===RENDER+i).length);
  return {meshes,owners,counts,triangles:meshes.reduce((n,m)=>n+m.indices.length/3,0)};
}

if (import.meta.main) {
  for (const {camera,tile,ground} of beltTiles()) {
    const old=measureBelt(tile,false), now=measureBelt(tile,true);
    console.log(camera.name,ground.toFixed(3),camera.h,tile.x,tile.y,now.owners.size,
      now.counts.join('/'),old.triangles,now.triangles,old.meshes.length,now.meshes.length);
  }
}
