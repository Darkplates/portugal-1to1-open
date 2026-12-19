import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { ARCH } from '../../shared/enums.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { project, tileOf, zoneForLonLat, unproject } from '../../shared/geo.js';
import { buildBuildings } from '../../client/buildings/build.js';

const sites = [
  ['maia',41.244,-8.633], ['carregado',39.02,-8.96], ['palmela',38.594,-8.914],
  ['loule',37.125,-8.011], ['faro',37.025,-7.933], ['porto',41.18,-8.602],
  ['lisboa',38.75,-9.16], ['coimbra',40.22,-8.414], ['funchal',32.65,-16.925],
  ['flores',39.455,-31.13], ['horta',38.534,-28.63], ['ponta',37.75,-25.67],
];
export function* sample() {
  for (const [site,lat,lon] of sites) {
    const z = zoneForLonLat(lon,lat);
    const [x,y] = tileOf(0,...project(z,lon,lat));
    for (let i=x-3;i<=x+3;i++) for (let j=y-3;j<=y+3;j++) {
      const path = `data/tiles-v10/${z}/0/${i}/${j}.bin.gz`;
      if (existsSync(path)) yield { site, tile:decodeTile(gunzipSync(readFileSync(path))) };
    }
  }
}

if (import.meta.main) {
  const counts = {}, zones = {}, largest = {};
  for (const {site,tile} of sample()) {
    zones[tile.zone] = (zones[tile.zone] ?? 0)+1;
    for (const b of tile.buildings) {
      const key = Object.keys(ARCH)[b.archetype];
      const row = counts[key] ??= { count:0, area:0 };
      let area = 0;
      for (const r of [b.ring,...b.holes]) {
        for (let i=0,j=r.length-2;i<r.length;j=i,i+=2) area += (r[j]*r[i+1]-r[i]*r[j+1])/2;
      }
      row.count++;
      row.area += area;
      if (area > (largest[site+key]?.area ?? 0)) largest[site+key] = {area,b,tile};
    }
  }
  console.log(zones);
  for (const [key,row] of Object.entries(counts).sort((a,b)=>b[1].area-a[1].area))
    console.log(key,row.count,Math.round(row.area));
  for (const [key,{area,b,tile}] of Object.entries(largest)) {
    if (!/INDUSTRIAL|RETAIL|HOSPITAL|SCHOOL|SPORTS|MARKET|TRANSPORT/.test(key)) continue;
    const [lon,lat] = unproject(tile.zone,tile.originX+b.ring[0],tile.originY+b.ring[1]);
    const meshes = buildBuildings(tile,{detail:1,quality:'high'});
    console.log(key,b.id,Math.round(area),lat.toFixed(5),lon.toFixed(5),b.name,
      meshes.reduce((n,m)=>n+m.indices.length/3,0));
  }
}
