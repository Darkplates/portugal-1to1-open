// Read-only audit. Run from the repository root with the local Portugal PBF
// and v10 cells present. Emits the service endpoint table in approach.js.
import { readPbf } from '../../pipeline/osm/pbf.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { ROAD, RF, SURF } from '../../shared/enums.js';
import { tileReader } from '../../tools/qa/pose/world.mjs';

const read = tileReader('data/tiles-v10');
const docks = [];
for await (const block of readPbf('data/raw/portugal-latest.osm.pbf',{threads:2})) {
  for (const n of block.nodes??[]) for (const {tags,index:i} of n.tagged) {
    if (tags.amenity==='loading_dock' || tags.highway==='loading_dock') {
      docks.push([n.ids[i],n.lons[i]/1e7,n.lats[i]/1e7]);
    }
  }
}

for (const [id,lon,lat] of docks) {
  const z=zoneForLonLat(lon,lat), [e,n]=project(z,lon,lat);
  const tile=read(z,...tileOf(0,e,n));
  let best=0.95, line;
  for (const r of tile?.roads??[]) {
    if (r.cls!==ROAD.SERVICE || r.flags&(RF.BRIDGE|RF.TUNNEL) ||
        r.z.length<3 || r.width<3 || r.surface>SURF.CONCRETE) continue;
    for (const a of [0,r.pts.length-2]) {
      const x=r.pts[a]+tile.originX, y=r.pts[a+1]+tile.originY;
      const d=Math.hypot(e-x,n-y);
      if (d>=best) continue;
      best=d;
      line='  ['+r.id+', ['+(+x.toFixed(1))+', '+(+y.toFixed(1))+']], // '+id;
    }
  }
  if (line) console.log(line);
}
