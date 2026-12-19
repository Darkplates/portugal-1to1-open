import {surfGroup} from './surf-group.js';
import {crews,menderOffset,drySeat} from './mender-offset.js';
import {nearRestrictedBeach,restrictedBeach} from './beach-access.js';
import {nightSites} from './night.js';
// OSM features-v4 (OpenStreetMap contributors, ODbL). These IDs select
// specific quays, Atlantic breaks and car-free riverside paths. Positions
// are resolved against the decoded L0 features, never the camera.
import { AREA, PT, ROAD, RF } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { contains, ringBounds } from '../ground/water-footprint.js';
import { FISHING_GROUNDS } from './fishing-grounds.js';

const sites=new Map([
  ['-159/-18',{quay:['nazare-port',0,40,5]}],
  ['-209/-67',{quay:['peniche',4,4,11]}],
  ['51/-573',{quay:['olhao',2,72,3]}],
  ['-218/-147',{beach:27265003,start:[55,410],yaw:-1.16}],
  ['-208/-69',{beach:530345667,start:[232,246],yaw:-1.18}],
  ['-160/-13',{beach:-6150268,start:[31,247],yaw:-1.32}],
  ['-171/-208',{paths:[676931397,676932940,599419209]}],
  ['-172/-208',{paths:[40409154,676931389,329322721]}],
  ['-173/-208',{paths:[213834543,579308797]}],
  ['-181/-210',{paths:[507133712,104624990,702184910]}],
  ['-182/-211',{paths:[1393245850,1393245854]}],
  ['-183/-211',{paths:[181368947,181368954]}],
  ['-89/321',{paths:[518391638,506756206,447051744,551538521]}],
  ['-88/321',{paths:[555827177]}],
  ['-88/211',{paths:[759766749,493867720,1469832718]}],
  ['-87/211',{paths:[41397879]}],
  ['-86/212',{paths:[542401283,542401282]}],
  ['-48/408',{square:-14626258}],
  ['-50/117',{square:101817837}],
  ['-130/-248',{square:-17787144}],
  ['38/-238',{square:-4228890}],
]);

const inside=(x,y)=>x>2 && y>2 && x<510 && y<510;
const unit=(seed,i)=>hash32(seed,i)/4294967296;
const dry=(w,x,y)=>!Number.isFinite(w?.level(x,y));
const extent=a=>({...ringBounds(a.rings),rings:a.rings});
const apron=[[0,0],[1,0],[-1,0],[0,1],[0,-1],[.71,.71],[-.71,.71],[.71,-.71],[-.71,-.71]];

function mendingSite(tile,[port,edge,along,across],clear,height,water) {
  const [,a,b,c,d]=FISHING_GROUNDS.find(g=>g.id===port).edges[edge];
  const length=Math.hypot(c-a,d-b),dx=(c-a)/length,dy=(d-b)/length;
  const x=a+dx*along-dy*across-tile.originX,y=b+dy*along+dx*across-tile.originY;
  const yard=tile.areas?.find(a=>a.cls===AREA.INDUSTRIAL_YARD && contains(extent(a),x,y));
  if(!yard || !inside(x,y) || !clear(x,y,1.58) ||
      Math.abs(water?.level(x+dy*(across+2),y-dx*(across+2))??Infinity)>.05)return;
  const h=height(x,y);
  // No mapped edge protection is assumed. Require a dry metre around
  // all actual seated poses, even when the centre of the rack is dry.
  const yaw=Math.atan2(-dx,dy);
  const crew=port==='peniche'?1:port==='olhao'?2:0;
  for(const seat of crews[crew]){
    const [u,v]=menderOffset(yaw,seat);
    if(!drySeat(water,x+u,y+v))return;
  }
  if(apron.every(([u,v])=>dry(water,x+u*1.4,y+v*1.4) &&
      Math.abs(height(x+u*1.4,y+v*1.4)-h)<.11))
    return {kind:'net',crew,x,y,h:h+.018,yaw,id:yard.id};
}

function gathering(area,clear,height,water) {
  const box=extent(area),radius=1.75;
  let best,score=Infinity;
  for(let i=0;i<180;i++){
    const x=box.west+unit(area.id,i*2)*(box.east-box.west);
    const y=box.south+unit(area.id,i*2+1)*(box.north-box.south);
    if(!inside(x,y) || !contains(box,x,y) || !clear(x,y,radius+.18))continue;
    const h=height(x,y);
    if(!Number.isFinite(h) || !apron.every(([dx,dy])=>{
      const u=x+dx*radius,v=y+dy*radius;
      return contains(box,u,v) && dry(water,u,v) && Math.abs(height(u,v)-h)<.11;
    }))continue;
    // Prefer a quiet plaza margin.
    const rank=Math.min(x-box.west,box.east-x,y-box.south,box.north-y);
    if(rank<score){
      best={kind:'cards',x,y,h:h+.045,yaw:unit(area.id,99)*Math.PI*2,id:area.id};
      score=rank;
    }
    if(!rank)break;
  }
  return best;
}

// Sample at <= 1 m along the actual polyline. Keep only the longest
// continuous safe part between road crossings, without chord shortcuts.
function pathSite(road,clear,height,water) {
  if(road.flags & (RF.TUNNEL|RF.BRIDGE) || ![ROAD.PEDESTRIAN,ROAD.FOOTWAY,ROAD.CYCLEWAY,ROAD.PATH].includes(road.cls))return;
  const bike=road.cls===ROAD.CYCLEWAY, p=road.pts;
  let line=[],best=[],length=0,max=0;
  for(let i=2;i<p.length;i+=2){
    const dx=p[i]-p[i-2],dy=p[i+1]-p[i-1],len=Math.hypot(dx,dy),steps=Math.ceil(len);
    for(let j=1;j<=steps;j++){
      const x=p[i-2]+j*dx/steps,y=p[i-1]+j*dy/steps,h=height(x,y);
      if(!inside(x,y) || !Number.isFinite(h) || !dry(water,x,y) ||
          !clear(x,y,bike?1.35:1.0) || line.length && Math.abs(line.at(-1).h-h)>.25){
        line=[];length=0;continue;
      }
      if(line.length)length+=len/steps;
      line.push({x,y,h,d:length});
      if(length>max){best=line;max=length}
    }
  }
  if(max<(bike?35:22))return;
  const wet=best.some(({x,y},i)=>i%8===0 && [[24,0],[-24,0],[0,24],[0,-24],[0,-46]]
    .some(([a,b])=>inside(x+a,y+b) && !dry(water,x+a,y+b)));
  if(wet)return {kind:bike?'ride':'run',line:best,length:max,id:road.id};
}

function queue(tile,point,clear,height,water) {
  // Project the shop POI to the closest public footway. Line up along its
  // edge, leaving the central walking lane free.
  let best,dist=13;
  for(const r of tile.roads??[]){
    if(![ROAD.FOOTWAY,ROAD.PEDESTRIAN].includes(r.cls) || r.flags&(RF.BRIDGE|RF.TUNNEL))continue;
    const p=r.pts;
    for(let i=2;i<p.length;i+=2){
      const vx=p[i]-p[i-2],vy=p[i+1]-p[i-1],l=Math.hypot(vx,vy);
      if(l<3.8)continue;
      const dx=vx/l,dy=vy/l;
      const k=Math.max(1.7,Math.min(l-1.7,dx*(point.x-p[i-2])+dy*(point.y-p[i-1])));
      const side=Math.sign(dx*(point.y-p[i-1])-dy*(point.x-p[i-2]))*Math.min(1.6,(r.width||1.8)*.5-.32);
      const x=p[i-2]+k*dx-side*dy,y=p[i-1]+k*dy+side*dx;
      const d=Math.hypot(point.x-x,point.y-y);
      if(d>=dist || !inside(x,y))continue;
      const h=height(x,y);
      if(![-1.42,-.47,.47,1.42].every(s=>{
        const u=x+s*dx,v=y+s*dy;
        return inside(u,v) && clear(u,v,.58) && dry(water,u,v) && Math.abs(height(u,v)-h)<.18;
      }))continue;
      const sign=(point.x-x)*dx+(point.y-y)*dy>0?1:-1;
      best={kind:'queue',x,y,dx:dx*sign,dy:dy*sign,h,yaw:Math.atan2(-dx*sign,dy*sign),
        heights:[-1.42,-.47,.47,1.42].map(s=>height(x+s*dx*sign,y+s*dy*sign)+.055),id:point.id,path:r.id};
      dist=d;
    }
  }
  return best;
}

export function planActivities(tile,height,water,clear){
  if(tile.zone!==0 || tile.level!==0 || tile.sea)return;
  const site=sites.get(tile.x+'/'+tile.y), items=nightSites(tile,height,water,clear);
  if(site?.quay)items.push(mendingSite(tile,site.quay,clear,height,water));
  if(site?.square){
    const a=tile.areas?.find(a=>a.id===site.square && a.cls===AREA.PLAZA);
    if(a)items.push(gathering(a,clear,height,water));
  }
  if(site?.paths){
    for(const road of tile.roads??[]){
      if(!site.paths.includes(road.id))continue;
      const p=pathSite(road,clear,height,water);
      if(!p)continue;
      const i=items.findIndex(b=>b?.kind===p.kind);
      if(i<0)items.push(p);
      else if(items[i].length<p.length)items[i]=p;
    }
  }
  if(site?.beach && tile.areas?.some(a=>a.id===site.beach && a.cls===AREA.BEACH && !restrictedBeach(a))){
    const [x,y]=site.start;
    const lane={kind:'surf',id:site.beach,x,y,yaw:site.yaw};
    items.push(...surfGroup(lane,(u,v)=>inside(u,v) && !nearRestrictedBeach(tile,u,v) &&
      Math.abs(water?.level(u,v)??Infinity)<=.05 && height(u,v)<=.25 && clear(u,v,1)));
  }
  // One short queue per selected tile. Never infer a bakery from generic food.
  if(hash32(tile.x,tile.y,3588)%3===0){
    for(const p of tile.points??[]){
      if(![PT.POI_FOOD,PT.POI_SHOP].includes(p.kind) || !/\b(pastelaria|confeitaria)\b/i.test(p.name))continue;
      const q=queue(tile,p,clear,height,water);
      if(q){items.push(q);break}
    }
  }
  if(items.some(Boolean))return items.filter(Boolean);
}

