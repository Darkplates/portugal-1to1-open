import { PT, ROAD, RF, SURF } from '../../shared/enums.js';

// Service ways terminating within one metre of a mapped loading dock.
// Store the endpoint too, so another clipped piece cannot inherit the bay.
// The trailing ID is the loading node in the local Portugal OSM snapshot.
const docks = new Map([
  [362349763, [-9786.7, -20588.8]], // 3666771847
  [217299526, [-86490.5, -98937.1]], // 6323513672
  [900889964, [-43295.4, 166533.7]], // 8369094431
  [904121976, [-43683.3, 166054.4]], // 8396845945
  [934817802, [-44116.9, 166958.4]], // 8663157262
  [1091036435, [-39181.4, 168033.1]], // 9993111842
  [1188630014, [-43809.6, 167638.4]], // 11037159464
  [1192715852, [-40151.8, 176632.9]], // 11071706922
  [1254215971, [-70447.5, -107901]], // 11658436908
  [1254215972, [-70443.3, -107910.3]], // 11658436910
  [1254215973, [-70440.4, -107922.5]], // 11658436912
  [1254215974, [-70471.7, -107857.8]], // 11658436914
  [1254215975, [-70468.9, -107864.3]], // 11658436916
  [1254215976, [-70487.8, -107820.9]], // 11658436918
  [1254215977, [-70485.6, -107825.8]], // 11658436920
  [1330426056, [-25218.5, 195218.1]], // 12309657085
  [1331694178, [-27266.8, 194017.6]], // 12321244896
  [1331694209, [-25543.6, 194672.6]], // 12321245075
  [1355504398, [-41560.3, 175387.3]], // 12544937922
  [1450917129, [-32206.5, 192745.3]], // 13306797405
  [1522888689, [-10699.1, 152393.6]], // 13884335891
]);

export function carrisBed(batch) {
  const {zone,originX:x,originY:y}=batch.tile;
  return zone===0 && x > -96500 && x < -82600 && y > -109000 && y < -99000;
}

export function resortWalk(tile, road) {
  if (tile.zone || tile.originY > -255000) return false;
  return road.id===556870499 || road.id===557402910 || road.id===281888729 || road.id===1254220109 ||
    /^(avenida infante de sagres|passeio das dunas|passeio marítimo de quarteira)$/i.test(road.name);
}

// Endpoints use tile-local centimetres. A crossing under a ramp is not a
// divergence. Only accept the same node at the same grade.
const node = (x,y) => Math.round(x*100)*100000+Math.round(y*100);
export function approaches(tile) {
  let portal, main, garages;
  const links=tile.roads.some(r=>r.cls===ROAD.LINK && r.flags&RF.ONEWAY);
  for (const r of tile.roads) {
    if (r.cls>ROAD.PRIMARY || r.pts.length<4) continue;
    const tunnel = r.flags & RF.TUNNEL;
    if (!tunnel && (!links || r.cls>ROAD.TRUNK)) continue;
    const map = tunnel ? (portal ??= new Map()) : (main ??= new Map());
    for (let i=0;i<r.pts.length;i+=tunnel ? r.pts.length-2 : 2) {
      const j=i+2<r.pts.length?i+2:i-2;
      // pipeline/bake/features.js lowers underground ways by exactly 8 m.
      map.set(node(r.pts[i],r.pts[i+1]),[r.z[i/2]+(tunnel?8:0),r.pts[j]-r.pts[i],r.pts[j+1]-r.pts[i+1]]);
    }
  }
  for (const p of tile.points??[]) if (p.kind===PT.PARKING_ENTRANCE) (garages??=[]).push(p);
  return {portal,main,garages,tile};
}

// Reserved exact modes between bicycle paint (52) and crossing codes (64).
// Negative return values reverse stationing at the far end of this way.
export function approachMode(plan,entry,mode) {
  const {road:r,path,width}=entry;
  if (r.surface===SURF.WOOD && [ROAD.FOOTWAY,ROAD.PEDESTRIAN,ROAD.PATH,ROAD.CYCLEWAY].includes(r.cls)) return 53;
  if (mode>=64 || path.length<5 || entry.paint || width<2.7) return mode;
  const slip=r.cls===ROAD.LINK && (r.flags&RF.ONEWAY);
  if (!slip && r.cls!==ROAD.SERVICE && !(plan.portal && r.cls<=ROAD.PRIMARY)) return mode;
  for (const end of [false,true]) {
    const p=end ? path.points.at(-1) : path.points[0];
    const sign=end ? -1 : 1;
    if (r.cls===ROAD.SERVICE) {
      const dock=docks.get(r.id);
      if (dock && Math.hypot(p.x+plan.tile.originX-dock[0],p.y+plan.tile.originY-dock[1])<0.25) return 56*sign;
      if (plan.garages?.some(q=>Math.abs(p.h-q.z)<1.2 && Math.hypot(p.x-q.x,p.y-q.y)<2.5)) return end ? -55 : 54;
      continue;
    }
    const match=(slip ? plan.main : plan.portal)?.get(node(p.x,p.y));
    if (!match || Math.abs(match[0]-p.h)>0.8) continue;
    if (!slip) {
      const a=path.points[end?path.points.length-2:0];
      if ((a.dx*match[1]+a.dy*match[2])*sign > -0.75*Math.hypot(match[1],match[2])) continue;
      return sign*(59+Math.max(1,Math.min(4,r.lanes||2)));
    }
    if (width<3.6 || path.length<16 || r.lanes>1) return mode;
    const a=path.points[end?path.points.length-2:0];
    let [,dx,dy]=match;
    if (dx*a.dx+dy*a.dy<0) {dx=-dx;dy=-dy;}
    const cross=(a.dx*dy-a.dy*dx)*sign;
    return sign*((cross>0 ? 57 : 58)+(end ? 0.5 : 0));
  }
  return mode;
}
