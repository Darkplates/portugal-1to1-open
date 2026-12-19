import { ROAD, STYLE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { sampleLane } from './graph.js';

// Service entries on the westbound Lisbon and southbound Porto corridors.
// The lane's mapped source and start node survive L0 admission reordering.
// Reuse the existing traffic seeds so ambient selection cannot duplicate a run.
const corridors = new Map([
  [238581556,{from:'0/-9237246/-10424527/0', seed:579609346, s:33, model:'bus'}],
  [35384689,{from:'0/-3771903/16563935/1', seed:3087776594, s:70, model:'busStcp'}],
]);

// Keep Lisbon's pedestrian-priority historic streets on their existing
// arrivals. Injecting even a short queue there delays mapped crossings.
const city = new Set([STYLE.LISBOA_AVENIDAS, STYLE.LISBOA_MODERN,
  STYLE.PORTO_HISTORIC, STYLE.PORTO_MODERN]);

// Initialise a small urban cohort when entering a loaded area. Refills keep
// the normal exclusion radius so cars never materialise beside a moving eye.
export function initialTraffic(tiles,player,hour,limit) {
  const buses=[], local=[];
  const busy=(hour>=7 && hour<10)||(hour>=16 && hour<20);
  const reach=105;
  for (const tile of tiles) {
    const near=Math.max(Math.abs(tile.originX+tile.size/2-player.e),
      Math.abs(tile.originY+tile.size/2-player.n)) < tile.size/2+reach;
    for (const lane of tile.driving) {
      if (!lane.live) continue;
      const {path}=lane;
      const line=corridors.get(path.source);
      if (line && lane.from.id===line.from && lane.dir===1 && lane.index===0 &&
          path.length>line.s+6 && hour>=6 && hour<23) {
        const at=sampleLane(lane,line.s);
        if (Math.hypot(at.e-player.e,at.n-player.n)<limit.radius)
          buses.push({lane,seed:line.seed,s:line.s,service:line.model});
      }
      if (!near || !city.has(path.style) || path.cls<ROAD.PRIMARY ||
          path.cls>ROAD.RESIDENTIAL || path.length<17) continue;
      const seed=hash32(path.source,Math.round(path.points[0]),Math.round(path.points[1]),lane.dir,lane.index,91);
      const s=6+(path.length-12)*((seed>>>8)/16777216);
      const at=sampleLane(lane,s);
      const d=Math.hypot(at.e-player.e,at.n-player.n);
      if (d<10 || d>reach || Math.abs(at.h-player.h)>50) continue;
      local.push({lane,seed,s,at,rank:d*(.78+(seed&255)/512)*(path.cls>=ROAD.RESIDENTIAL?1.5:1)});
    }
  }
  // A single through road surrounded by residential lanes is not an
  // avenue junction. Leave quiet neighbourhoods to the normal refill.
  if (!local.some(({lane:{path}})=>path.style!==STYLE.LISBOA_MODERN ||
      path.cls===ROAD.SECONDARY || path.cls===ROAD.TERTIARY)) return buses;
  local.sort((a,b)=>a.rank-b.rank || a.seed-b.seed);
  const choices=[];
  const max=Math.min(Math.floor(limit.vehicles/6),busy?18:hour>=6 && hour<22?11:3);
  for (const item of local) {
    if (choices.length>=max) break;
    if (choices.some(q=>Math.hypot(q.at.e-item.at.e,q.at.n-item.at.n)<8)) continue;
    choices.push(item);
  }
  return [...buses,...choices.map(({lane,s,seed})=>({lane,s,seed,urban:true}))];
}


export function bendSpeed(target,span,at,ahead) {
  const angle=Math.acos(Math.max(-1,Math.min(1,at.de*ahead.de+at.dn*ahead.dn)));
  return angle<.08 ? target : Math.min(target,Math.sqrt(2.4*span/angle));
}
