import { crossing, guide, views, locations } from './wayfinding-data.js';
import { wayKey } from './wayfinding.js';
import { PT, ROAD, RF, AREA, LC } from '../../shared/enums.js';
import { insidePolygon } from '../decor/sites.js';

export function onBeach(tile,x,y) {
  return tile.areas?.some(a=>a.cls===AREA.BEACH && insidePolygon(a.rings,x,y));
}
export function localWays(tile) {
  if (tile.mock) return [];
  return locations[[tile.zone,tile.x,tile.y].join('/')] ?? [];
}
export function wayPoint(p) {
  return p.kind===PT.TRAFFIC_SIGNALS && crossing.has(p.id) ||
    p.kind===PT.VIEWPOINT && views.has(p.id) ||
    p.kind===PT.POI_OTHER && guide.has(p.id);
}

function exitBoard(roads,x,y,name,place) {
  const segments=[];
  for(const r of roads) {
    if(r.cls!==ROAD.MOTORWAY || r.flags & (RF.BRIDGE|RF.TUNNEL|RF.AREA_EDGE)) continue;
    const a=r.pts;
    for(let i=2;i<a.length;i+=2) {
      const vx=a[i]-a[i-2], vy=a[i+1]-a[i-1], length=Math.hypot(vx,vy);
      if(length<.1)continue;
      const dx=vx/length, dy=vy/length;
      const d=(x-a[i-2])*dx+(y-a[i-1])*dy;
      if(d<-.5||d>length+.5||Math.abs((x-a[i-2])*dy-(y-a[i-1])*dx)>1.3) continue;
      segments.push({dx,dy,d,width:r.width||9});
    }
  }
  for(const {dx,dy,width} of segments.sort((a,b)=>b.d-a.d)) {
    for(const lead of [18,13,9,24,32]) for(const gap of [3.27,5.75]) {
      const off=width/2+gap;
      if(place(wayKey('exit',name),x-lead*dx+off*dy,y-lead*dy-off*dx,Math.atan2(dx,-dy)))return;
    }
  }
}

export function addWays(tile,sites,place) {
  const points=tile.points ?? [];
  for(const p of points) {
    if(!wayPoint(p)) continue;
    const {x,y,id}=p;
    if(p.kind===PT.TRAFFIC_SIGNALS) {
      const road=sites.roadAt(x,y,5,r=>r.cls<=ROAD.SERVICE);
      if(!road)continue;
      const {dx,dy,route}=road.segment;
      const s=crossing.get(id);
      // The baked node is usually on the centreline. Put the mast at
      // the approach verge and the pedestrian head across the road.
      for(const inset of [1.32,2.4,.15,3.8]) {
        const off=route.width/2+.92;
        if(place('crossing-signals',road.x+s*(off*dy-inset*dx),road.y-s*(off*dx+inset*dy),
            Math.atan2(s*dx,-s*dy),p)) break;
      }
    } else if(p.kind===PT.VIEWPOINT) {
      let yaw=p.dir>=0 ? -p.dir*Math.PI/180 : 0;
      let east=x,north=y;
      // Some legacy viewpoint nodes are on the carriageway itself. Move
      // the rail parallel to the verge and put its seat on the landward side.
      const road=sites.roadAt(x,y,16,r=>r.cls<=ROAD.SERVICE);
      if(road && Math.sqrt(road.d2)<road.segment.route.width/2+2.06) {
        const {dx,dy,route}=road.segment;
        const side=(x-road.x)*dy-(y-road.y)*dx>=0?1:-1;
        let fitted=false;
        fit: for(const sign of [side,-side]) for(const u of [0,-2.1,2.1]) {
          const off=sign*(route.width/2+2.23);
          east=road.x+dy*off+dx*u;
          north=road.y-dx*off+dy*u;
          yaw=Math.atan2(sign*dy,sign*dx);
          if(place('lookout-rail',east,north,yaw,p)) {fitted=true;break fit;}
        }
        if(!fitted)continue;
      }
      const c=Math.cos(yaw),s=Math.sin(yaw);
      if(points.some(q=>q.kind===PT.BENCH&&Math.hypot(q.x-east,q.y-north)<6)) continue;
      const depth=east===x && north===y ? 2.35 : 3.38;
      for(const offset of [0,-2.16,2.16]) {
        if(place('lookout-seat',east+offset*c+depth*s,north+offset*s-depth*c,yaw))break;
      }
    } else {
      const [kind,name]=guide.get(id);
      const path=sites.roadAt(x,y,24);
      if(!path)continue;
      const {dx,dy,route}=path.segment;
      for(const s of [1,-1]) {
        const off=route.width/2+1.91;
        if(place(wayKey(kind,name),path.x+s*(dy*off-4*dx),path.y-s*(dx*off+4*dy),Math.atan2(s*dx,-s*dy)))break;
      }
    }
  }
  for(const [,x,y,label] of localWays(tile)) {
    if(label==='tower'||label==='base') {
      const beach=tile.areas?.find(a=>a.cls===AREA.BEACH && insidePolygon(a.rings,x,y));
      if(!beach) continue;
      const trySite=(u,v)=>sites.inside(u,v,2) && sites.ground(u,v,0)>.7 &&
        insidePolygon(beach.rings,u,v) && place('rescue-'+label,u,v,Math.PI/2);
      if(trySite(x,y) || label!=='tower') continue;
      // The coastal raster can mark mapped beach nodes as sea. Only shift
      // inland on the same polygon, to checked dry sand within 32 metres.
      const {n,cls}=tile.landcover ?? {};
      const cover=(u,v)=>cls?.[Math.floor(v*n/512)*n+Math.floor(u*n/512)];
      if(cover(x,y)!==LC.SEA) continue;
      search: for(let r=2;r<=32;r++) for(let j=0;j<96;j++) {
        const a=j*Math.PI/48,u=x+r*Math.cos(a),v=y+r*Math.sin(a);
        if(cover(u,v)===LC.SAND && trySite(u,v)) break search;
      }
    } else exitBoard(tile.roads ?? [],x,y,label,place);
  }
}
