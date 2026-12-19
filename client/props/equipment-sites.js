import { AREA, LC, PT, ROAD } from '../../shared/enums.js';
import { insidePolygon } from '../decor/sites.js';
import { anchors } from './amenity-data.js';

export function localEquipment(tile) {
  const local=[];
  if(!tile.mock && tile.originX===tile.x*512 && tile.originY===tile.y*512) {
    for(const [id,model,x,y] of anchors[[tile.zone,tile.x,tile.y].join('/')]??[]) {
      const owner=id>0 ? tile.points?.find(p=>p.id===id && Math.hypot(p.x-x,p.y-y)<.3) : undefined;
      // Amenity nodes survive the bake. Require their actual ID and position.
      // Leisure nodes and area centroids need a populated vector tile instead.
      if(id>0 && model!=='street-gym' && model!=='play-slide') {
        if(owner?.kind!==PT.POI_OTHER)continue;
      } else if(!tile.areas?.length && !tile.points?.length && !tile.buildings?.length)continue;
      local.push({model,x,y,owner});
    }
  }
  for(const p of tile.points??[])if(p.kind===PT.TELEPHONE)
    local.push({model:'public-phone',x:p.x,y:p.y,owner:p});
  for(const area of tile.areas??[])if(area.cls===AREA.PLAYGROUND) {
    const ring=area.rings?.[0];
    if(!ring || ring.length<6)continue;
    let x=0,y=0;
    for(let i=0;i<ring.length;i+=2){x+=ring[i];y+=ring[i+1];}
    local.push({model:'play-slide',x:2*x/ring.length,y:2*y/ring.length,area});
  }
  return local;
}

const hard=new Set([LC.BUILTUP,LC.PLAZA,LC.RESIDENTIAL,LC.ROAD_SURFACE]);
export function equipmentSites(items,tile,sites,placed,place,cover) {
  for(const {model,x,y,area,owner} of items) {
    if(!Number.isFinite(x+y) || !sites.inside(x,y,.5) || sites.buildingAt(x,y))continue;
    const edge=sites.roadAt(x,y,20,r=>r.cls<=ROAD.PEDESTRIAN);
    const yaw=edge ? Math.atan2(x-edge.x,edge.y-y) : 0;
    if(model==='market-stall') {
      // Only a paved square or a frontage on a named urban street qualifies.
      const plaza=tile.areas?.find(a=>a.cls===AREA.PLAZA && insidePolygon(a.rings,x,y));
      const street=edge && edge.segment.route.name && Math.sqrt(edge.d2)<=edge.segment.route.width/2+8 &&
        sites.wallNear(x,y,{radius:22,margin:0,facing:false});
      if(!plaza && cover(x,y)!==LC.PLAZA && !street)continue;
      const fields=tile.areas?.filter(a=>a.cls===AREA.GRASS || a.cls===AREA.FARMLAND || a.cls===AREA.GARDEN);
      const paved=(u,v)=>hard.has(cover(u,v)) && !fields?.some(a=>insidePolygon(a.rings,u,v)) &&
        (street || cover(u,v)===LC.PLAZA || plaza && insidePolygon(plaza.rings,u,v));
      const angle=edge ? Math.atan2(edge.segment.dy,edge.segment.dx) : 0;
      for(const a of [angle,...(street && !plaza ? [] : [angle+Math.PI/2])]) {
        const c=Math.cos(a),s=Math.sin(a),start=placed.length;
        for(const offset of [0,-3.36,3.36]) {
          const u=x+c*offset,v=y+s*offset;
          if(!paved(u,v) || [-1,1].some(i=>[-1,1].some(j=>!paved(u+i*c*1.22-j*s*.9,v+i*s*1.22+j*c*.9))))break;
          if(!place(model,u,v,Math.cos(a-yaw)<0?a+Math.PI:a,owner))break;
        }
        // A failed row must leave no reservations or single stalls.
        if(placed.length===start+3)break;
        placed.length=start;
      }
      continue;
    }
    const play=model==='play-slide', gym=model==='street-gym';
    if(placed.some(p=>p.model===model && Math.hypot(p.x-x,p.y-y)<(play||gym?12:model==='cycle-dock'?5:1.4)))continue;
    if(area && [-1.94,0,1.94].some(u=>[-.8,0,.8].some(v=>!insidePolygon(area.rings,x+u,y+v))))continue;
    if(play || gym) {
      const path=sites.roadAt(x,y,8);
      if(path && Math.sqrt(path.d2)<path.segment.route.width/2+2)continue;
    }
    if(!place(model,x,y,play ? 0 : yaw,owner) || !area)continue;
    // A second play structure needs confirmed polygon extent and swing clearance.
    for(const [dx,dy] of [[4.8,0],[-4.8,0],[0,5.4],[0,-5.4]]) {
      const u=x+dx,v=y+dy;
      if([-2,0,2].some(i=>[-2.2,0,2.2].some(j=>!insidePolygon(area.rings,u+i,v+j))))continue;
      const path=sites.roadAt(u,v,8);
      if(path && Math.sqrt(path.d2)<path.segment.route.width/2+2.25)continue;
      if(place('play-swings',u,v,0))break;
    }
  }
}
