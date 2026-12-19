import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { project, zoneForLonLat, tileOf } from '../../../shared/geo.js';
import { decodeTile } from '../../../shared/tilecodec.js';
import { ARCH, BF } from '../../../shared/enums.js';
import { styleRuralBuildings } from '../../landscape/build.js';
import { buildBuildings } from '../build.js';
import { ROOF_SURFACE } from '../appearance.js';

export function* frontTiles() {
  const cameras = JSON.parse(readFileSync('tools/qa/cameras/polish-w340-r4.json'));
  for (const camera of cameras) {
    const { lon, lat } = camera;
    const zone = zoneForLonLat(lon,lat);
    const [x,y] = tileOf(0,...project(zone,lon,lat));
    yield { camera, tile:styleRuralBuildings(decodeTile(gunzipSync(readFileSync(`data/tiles-v10/${zone}/0/${x}/${y}.bin.gz`)))) };
  }
}

export function survey(tile, periodFronts = false, totals = {}) {
  const ranges = new Map();
  const meshes = buildBuildings(tile,{quality:'high',detail:1,infillPlan:[],periodFronts,
    onGeometry(b,key,start,end) {
      if (!ranges.has(b)) ranges.set(b,[]);
      ranges.get(b).push({key,start,end});
    }});
  const styles = {}, counts = {};
  let selected = 0, simple = 0, dormers = 0, eaves = 0;
  for (const [b,parts] of ranges) {
    if (b.flags & BF.PART || b.levels < 2 || b.levels > 5) continue;
    const wall = parts.find(p=>p.key === 'bld.facade');
    if (!wall) continue;
    const m = meshes.find(x=>x.key === wall.key), v = m.indices[wall.start];
    const arch = m.attrs.aArch.array[v], style = m.attrs.aStyle.array[v];
    const name = Object.keys(ARCH).find(k=>ARCH[k] === arch);
    const row = totals[name] ??= {total:0,simple:0};
    row.total++;
    counts[arch] = (counts[arch]??0)+1;
    styles[style] = (styles[style]??0)+1;
    const extra = parts.some(p=>{
      if (p.key === 'bld.detail') return true;
      if (p.key !== 'bld.roof.tile') return false;
      const roof = meshes.find(x=>x.key === p.key);
      for (let i=p.start;i<p.end;i++) if (roof.attrs.aRoofDetail.array[roof.indices[i]] & ROOF_SURFACE.stack) return true;
      return false;
    });
    if (!extra) row.simple++;
    if (m.attrs.aAppearance.array[v*4+1] & 32768) {
      selected++;
      if (!extra) simple++;
      const roofs = parts.filter(p=>p.key==='bld.roof.tile');
      if (roofs.length === 2) {
        const cost = (roofs[1].end-roofs[1].start)/3;
        if (cost === 26) dormers++;
        if (cost === 10) eaves++;
      }
    }
  }
  return {counts,styles,selected,simple,dormers,eaves,
    triangles:meshes.reduce((n,m)=>n+m.indices.length/3,0),draws:meshes.length};
}

if (import.meta.main) {
  const totals = {};
  for (const {camera,tile} of frontTiles()) {
    const {counts,styles,triangles,draws} = survey(tile,false,totals);
    const after = survey(tile,true);
    console.log(camera.name, JSON.stringify({counts,styles,triangles,draws,selected:after.selected,
      simple:after.simple,dormers:after.dormers,eaves:after.eaves,
      extra:after.triangles-triangles,groups:after.draws}));
  }
  console.table(totals);
}
