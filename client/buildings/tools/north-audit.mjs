import { readFileSync } from 'node:fs';
import { tileReader } from '../../../tools/qa/pose/world.mjs';
import { project,tileOf } from '../../../shared/geo.js';
import { terrainSampler } from '../../ground/terrain.js';
import { styleRuralBuildings } from '../../landscape/build.js';
import { buildBuildings } from '../build.js';
import { VILLA, FLATS, WORKS, SHOWROOM } from '../north-fabric.js';

export function* northTiles() {
  const read=tileReader('data/tiles-v10');
  const cameras=JSON.parse(readFileSync('tools/qa/cameras/polish-w340-r6.json'));
  for (const camera of cameras) {
    const [e,n]=project(0,camera.lon,camera.lat);
    const [x,y]=tileOf(0,e,n);
    const tile=styleRuralBuildings(read(0,x,y));
    const ground=terrainSampler(tile)(e-tile.originX,n-tile.originY);
    yield {camera,tile,ground};
  }
}

export function measureNorth(tile,northFabric) {
  const spans=[];
  const meshes=buildBuildings(tile,{quality:'high',detail:1,northFabric,
    onGeometry(b,key,start,end) { spans.push({b,key,start,end}); }});
  const owners=new Map(), codes=new Map();
  let gates=0;
  for (const {b,key,start,end} of spans) {
    const m=meshes.find(m=>m.key===key);
    owners.set(b.id,[b.height,b.levels,b.groundZ]);
    if (key==='bld.facade') {
      for(let i=start;i<end;i++) {
        const word=m.attrs.aFinish.array[m.indices[i]];
        if (word>=WORKS && word<=FLATS) codes.set(b.id,word<=SHOWROOM+1 ? word&~1 : word);
      }
    }
    if (key==='bld.roof.tile' && b.fabric===VILLA && end-start===90 &&
        m.attrs.aRoofDetail.array[m.indices[start]]>=128 && m.uvs[2*m.indices[start]]<4096) gates++;
  }
  const counts=[WORKS,SHOWROOM,VILLA,FLATS].map(k=>[...codes.values()].filter(v=>v===k).length);
  return {meshes,owners,counts,gates,triangles:meshes.reduce((n,m)=>n+m.indices.length/3,0)};
}

if (import.meta.main) {
  for (const {camera,tile,ground} of northTiles()) {
    const old=measureNorth(tile,false), now=measureNorth(tile,true);
    console.log(camera.name,ground.toFixed(3),camera.h,tile.x,tile.y,now.owners.size,
      now.counts.join('/'),now.gates,old.triangles,now.triangles,old.meshes.length,now.meshes.length);
  }
}
