import { ROAD, RF, PT } from '../../shared/enums.js';
import { railData } from './rail-data.js';

// Rows were fitted against surveyed platforms, at-grade crossings and
// Infrastructure reservations. Recheck the track and local scene at use time.
export function localRail(tile) {
  if(tile.mock || tile.level!==0 || tile.zone!==0 || !tile.roads?.some(r=>r.cls===ROAD.RAIL))return [];
  return railData[[tile.zone,tile.x,tile.y].join('/')]??[];
}

export function railSites(rows,tile,sites,lamps,placed,place) {
  for(const [model,,station,x,y,yaw,way,h] of rows){
    if(!tile.roads.some(r=>r.id===way && r.cls===ROAD.RAIL && !(r.flags&(RF.BRIDGE|RF.TUNNEL))))continue;
    if(Math.abs(sites.ground(x,y,NaN)-h)> (station?2.16:1.55))continue;
    if(model==='lamp-modern' && lamps.some(p=>Math.hypot(x-p.x,y-p.y)<13))continue;
    if(model==='rail-seat' && tile.points?.some(p=>p.kind===PT.BENCH&&Math.hypot(x-p.x,y-p.y)<9))continue;
    const spacing=model==='lamp-modern'?14:model==='public-clock'?35:station?10:4;
    if(placed.some(p=>p.model===model && Math.hypot(x-p.x,y-p.y)<spacing))continue;
    if(place(model,x,y,yaw) && station)placed.at(-1).z=h;
  }
}
