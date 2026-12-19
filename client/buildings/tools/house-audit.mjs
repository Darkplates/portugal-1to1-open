import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { project, zoneForLonLat, tileOf } from '../../../shared/geo.js';
import { decodeTile } from '../../../shared/tilecodec.js';
import { ARCH, BF, ROOF } from '../../../shared/enums.js';
import { styleRuralBuildings } from '../../landscape/build.js';
import { buildBuildings } from '../build.js';
import { ROOF_SURFACE } from '../appearance.js';

export function* houseTiles() {
  const cameras = JSON.parse(readFileSync('tools/qa/cameras/polish-w340-r3.json'));
  for (const camera of cameras) {
    const { lon, lat } = camera;
    const zone = zoneForLonLat(lon,lat);
    const [x,y] = tileOf(0,...project(zone,lon,lat));
    yield { camera, tile:styleRuralBuildings(decodeTile(gunzipSync(readFileSync(`data/tiles-v10/${zone}/0/${x}/${y}.bin.gz`)))) };
  }
}

export function measure(tile, houses, counts = {}) {
  const records = new Map();
  const meshes = buildBuildings(tile, { detail:1, quality:'high', infillPlan:[], houses,
    onGeometry(b,key,start,end) {
      if (!records.has(b)) records.set(b,[]);
      records.get(b).push({key,start,end});
    } });
  const marked = new Set(), equipped = new Set();
  for (const [b,spans] of records) {
    if (b.levels > 3 || b.flags & (BF.HISTORIC | BF.PART)) continue;
    const key = Object.keys(ARCH).find(k => ARCH[k] === b.archetype);
    const row = counts[key] ??= { total:0, pitched:0, stack:0, utility:0, simple:0 };
    row.total++;
    let stack = false, utility = false;
    for (const span of spans) {
      const m = meshes.find(m=>m.key === span.key);
      for (let i=span.start; i<span.end; i++) {
        const v = m.indices[i], code = m.attrs?.aFinish?.array[v] >> 4;
        if (code >= 13) marked.add(b);
        if (code === 1 || code === 2) utility = true;
        if (m.key === 'bld.detail' || m.attrs?.aRoofDetail?.array[v] & ROOF_SURFACE.stack) {
          stack = true;
          if (m.uvs[v*2] > 4096 && [ARCH.DETACHED_HOUSE,ARCH.RURAL_HOUSE,ARCH.TERRACED_HOUSE].includes(b.archetype)) equipped.add(b);
        }
      }
    }
    if (b.roofShape !== ROOF.FLAT) row.pitched++;
    if (stack) row.stack++;
    if (utility) row.utility++;
    if (!stack && !utility) row.simple++;
  }
  return { triangles:meshes.reduce((n,m)=>n+m.indices.length/3,0), groups:meshes.length,
    marked:marked.size, equipped:equipped.size };
}

if (import.meta.main) {
  const counts = {};
  for (const { camera,tile } of houseTiles()) {
    console.log(camera.name,measure(tile,false,counts),measure(tile,true));
  }
  console.table(counts);
}
