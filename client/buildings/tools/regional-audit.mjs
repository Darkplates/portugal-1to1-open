import { readFileSync } from 'node:fs';
import { tileReader } from '../../../tools/qa/pose/world.mjs';
import { project, zoneForLonLat, tileOf } from '../../../shared/geo.js';
import { ARCH } from '../../../shared/enums.js';
import { styleRuralBuildings } from '../../landscape/build.js';
import { buildBuildings } from '../build.js';

export function* regionalTiles() {
  const read = tileReader('data/tiles-v10');
  for (const camera of JSON.parse(readFileSync('tools/qa/cameras/polish-w340-r5.json'))) {
    const { lon, lat } = camera;
    const zone = zoneForLonLat(lon,lat);
    const [x,y] = tileOf(0,...project(zone,lon,lat));
    yield {camera,tile:styleRuralBuildings(read(zone,x,y))};
  }
}

export function survey(tile, regionalFinish) {
  const spans = [];
  const meshes = buildBuildings(tile,{quality:'high',detail:1,infillPlan:[],regionalFinish,
    onGeometry(b,key,start,end) { spans.push({b,key,start,end}); }});
  const heights = new Map(), owners = new Map();
  for (const {b,key,start,end} of spans) {
    const m = meshes.find(m=>m.key===key);
    let top = heights.get(b.id) ?? -Infinity;
    for (let i=start;i<end;i++) top = Math.max(top,m.positions[3*m.indices[i]+1]);
    heights.set(b.id,top);
    if (key !== 'bld.facade') continue;
    const v = m.indices[start];
    const type = Object.keys(ARCH).find(k=>ARCH[k]===m.attrs.aArch.array[v]);
    owners.set(b.id,type);
  }
  const counts = {};
  for (const type of owners.values()) counts[type]=(counts[type]??0)+1;
  return {meshes,heights,counts,triangles:meshes.reduce((n,m)=>n+m.indices.length/3,0)};
}

if (import.meta.main) {
  for (const {camera,tile} of regionalTiles()) {
    const {counts,triangles,meshes,heights} = survey(tile,true);
    console.log(camera.name,heights.size,triangles,meshes.length,
      Object.entries(counts).sort((a,b)=>b[1]-a[1]).slice(0,3).map(([k,v])=>k+'='+v).join(' '));
  }
}
