import { railwayDetail } from '../../client/ground/railway.js';
import { offsetPolyline } from '../../client/ground/lines.js';
import { roadWidth,roadKind } from '../../client/ground/styles.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { canopySupportPlanner } from '../../client/buildings/canopy-supports.js';
import { cleanRing } from '../../client/buildings/polygon.js';
import { ARCH } from '../../shared/enums.js';

// Sample Ground's actual platform triangles, not the terrain beneath the slab.
function paving(tile) {
  const entries=tile.roads.filter(r=>!(r.flags&RF.TUNNEL)).map(road=>{
    const kind=roadKind(road),width=roadWidth(road,kind),half=width/2+(kind==='rail'?.48:0);
    return {road,kind,width,half,path:offsetPolyline(road.pts,road.z,half)};
  });
  const triangles=[];
  const writer={
    vertex:(x,y,z,nx,ny,nz,u,v,style)=>style===29?[x,y,z]:null,
    quad(a,b,c,d){if(a)triangles.push([a,b,c],[a,c,d]);}
  };
  railwayDetail({tile,get:()=>writer},entries,terrainSampler(tile),1);
  return (e,n)=>{
    const x=e-tile.originX,y=n-tile.originY;
    for(const [[a,b,h],[c,d,i],[f,g,j]] of triangles){
      const det=(c-a)*(g-b)-(f-a)*(d-b);
      if(Math.abs(det)<1e-8)continue;
      const u=((x-a)*(g-b)-(y-b)*(f-a))/det,v=((c-a)*(y-b)-(d-b)*(x-a))/det;
      if(u>=-1e-6&&v>=-1e-6&&u+v<=1.000001)return h+u*(i-h)+v*(j-h);
    }
  };
}
// Offline placement evidence, including ownership checks against the existing corridor layer.
import { readFileSync,writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { tileReader } from '../../tools/qa/pose/world.mjs';
import { tileOf } from '../../shared/geo.js';
import { ROAD, RF, PT } from '../../shared/enums.js';
import { insidePolygon } from '../../client/decor/sites.js';
import { build,prepare } from '../../client/infrastructure/build.js';
import { crossingType } from './crossing-type.mjs';
const {platforms,stops,crossings,main}=JSON.parse(readFileSync('test/props/r9-source.json'));
const mainLines=new Set(main),protectedIds=new Set();
const read=tileReader('data/tiles-v10'),table={},groups=new Map(),claimed=[],stats={};
const add=(x,y,j)=>{const k=tileOf(0,x,y).join('/');if(!groups.has(k))groups.set(k,[]);groups.get(k).push(j);};
for(const [id,x,y,barrier,light,crossing] of crossings)add(x,y,{id,x,y,barrier,light,crossing});
for(const p of platforms){
  const stop=stops.filter(([,x,y])=>Math.hypot(p.x-x,p.y-y)<190)
    .sort((a,b)=>Math.hypot(p.x-a[1],p.y-a[2])-Math.hypot(p.x-b[1],p.y-b[2]))[0];
  if(stop)add(p.x,p.y,{...p,stop});
}
const count=k=>stats[k]=(stats[k]??0)+1;
const round=n=>Math.round(n*100)/100 || 0;
for(const [key,items] of groups){
  const tile=read(0,...key.split('/').map(Number));
  if(!tile)continue;
  await prepare(tile);
  const existing=build(tile).data??[],X=tile.originX,Y=tile.originY;
  const obstacles=[],surface=items.some(p=>p.stop)?paving(tile):null;
  const roofs=tile.buildings.filter(b=>b.archetype===ARCH.ROOF_ONLY);
  if(roofs.length && surface){
    const support=canopySupportPlanner(tile);
    for(const b of roofs) {
      const ring=cleanRing(b.ring);
      if(!ring || ring.length<3)continue;
      for(const post of support(b,ring,(b.holes??[]).map(h=>cleanRing(h,true)).filter(Boolean),b.groundZ+b.minHeight))
        obstacles.push([X+post.x,Y+post.y,post.width*.72+.12]);
    }
  }
  for(const [k,e,n,,a,w] of existing){
    if(k==='contact')for(const s of [-1,1])obstacles.push([e+s*20*w*Math.cos(a)+3.35*Math.sin(a),n+s*20*w*Math.sin(a)-3.35*Math.cos(a),.75]);
    if(k==='platform')for(const u of [-7,0,7])obstacles.push([e+u*Math.cos(a),n+u*Math.sin(a),.68]);
    if(k==='seating'||k==='relay'||k==='buffer')obstacles.push([e,n,3]);
  }
  function near(x,y,accept,limit) {
    let best;
    for(const r of tile.roads){
      if(!accept(r.cls)||r.flags&(RF.BRIDGE|RF.TUNNEL|RF.AREA_EDGE))continue;
      const p=r.pts;
      for(let i=2;i<p.length;i+=2){
        const dx=p[i]-p[i-2],dy=p[i+1]-p[i-1],len=Math.hypot(dx,dy);
        if(len<.1)continue;
        const t=Math.max(0,Math.min(1,((x-X-p[i-2])*dx+(y-Y-p[i-1])*dy)/(len*len)));
        const e=X+p[i-2]+dx*t,n=Y+p[i-1]+dy*t,d=Math.hypot(x-e,y-n);
        if(d>=limit)continue;
        const j=i/2;
        best={r,d,e,n,dx:dx/len,dy:dy/len,h:r.z[j-1]*(1-t)+r.z[j]*t};
        limit=d;
      }
    }
    return best;
  }
  const rail=c=>c===ROAD.RAIL;
  const rows=[];
  for(const p of items) {
    const {x,y,id}=p;
    const track=near(x,y,rail,p.stop?10:1.75);
    if(!track)continue;
    const has=(name,r)=>existing.some(([kind,e,n])=>kind===name && Math.hypot(x-e,y-n)<r);
    const record=(name,e,n,yaw,r)=>{
      if(Math.min(e-X,n-Y,512+X-e,512+Y-n)<r+.4 ||
        obstacles.some(([u,v,d])=>Math.hypot(u-e,v-n)<r+d) ||
        rows.some(a=>(p.stop?a[0]===name:!a[2]&&Math.cos(a[5]-yaw)>.6) && Math.hypot(a[3]+X-e,a[4]+Y-n)<(p.stop?8:12)))return false;
      const line=near(e,n,rail,14);
      if(!line||line.d<2.52||line.d<r+1.85)return false;
      let base=line.h;
      if(p.stop) {
        const c=Math.cos(yaw),s=Math.sin(yaw);
        const deck=surface(e,n);
        if(!Number.isFinite(deck))return false;
        const depth=name==='rail-shelter'?.8:.26;
        for(const i of [-r,0,r])for(const j of [-depth,depth]){
          const a=e+i*c-j*s,b=n+i*s+j*c;
          if(!(Math.abs(surface(a,b)-deck)<.084))return false;
          if(!['rail-seat','rail-times'].includes(name)&&roofs.some(q=>insidePolygon([q.ring],a-X,b-Y)))return false;
        }
        base=deck;
      }
      rows.push([name,id,p.stop?.[0]??0,round(e-X),round(n-Y),+yaw.toFixed(5)||0,line.r.id,round(base)]);
      return true;
    };
    if(!p.stop){
      if(has('crossing',12)){
        count('infrastructure crossing');
        const row=existing.find(([k,e,n])=>k==='crossing'&&Math.hypot(x-e,y-n)<12);
        protectedIds.add(row[1]+'/'+row[2]);
        claimed.push([key,...row]);
        continue;
      }
      const street=near(x,y,c=>c>=ROAD.MOTORWAY && c<=ROAD.SERVICE || c===ROAD.TRACK,1.8);
      if(!street || Math.abs(track.h-street.h)>.7 || Math.abs(street.dx*track.dy-street.dy*track.dx)<.6)continue;
      const name=crossingType(p,mainLines.has(track.r.id),street.r.cls);
      if(!p.barrier&&name==='rail-barrier')count('inferred');
      const {dx,dy}=street;
      const off=street.r.width/2+1.46;
      for(const s of [-1,1])for(const d of [6.8,8.5,10.5]){
        // Drivers approach from this side. Put the signal on their right.
        const u=x+s*(dx*d-dy*off),v=y+s*(dy*d+dx*off);
        if(record(name,u,v,Math.atan2(-s*dx,s*dy),1.08))break;
      }
      continue;
    }
    if(track.d<2.75 || Math.abs(track.dx*Math.cos(p.angle)+track.dy*Math.sin(p.angle))<.94)continue;
    const yaw=Math.atan2(x-track.e,track.n-y),c=Math.cos(yaw),s=Math.sin(yaw);
    const roof=has('platform',20),seat=has('seating',16) || tile.points.some(q=>q.kind===PT.BENCH&&Math.hypot(X+q.x-x,Y+q.y-y)<14);
    if(roof)count('infrastructure shelter');
    if(seat)count('existing seat');
    const slots=[];
    function fit(name,r,offsets) {
      for(const u of offsets){
        if(Math.abs(u)+r>p.length/2-1 || slots.some(([v,d])=>Math.abs(u-v)<r+d+.65))continue;
        const e=x+u*c,n=y+u*s;
        if(p.ring && [-r,0,r].some(i=>[-.35,.35].some(j=>!insidePolygon([p.ring],e+i*c-j*s,n+i*s+j*c))))continue;
        if((name==='lamp-modern'||name==='public-clock') && existing.some(([k,a,b])=>k==='platform'&&Math.hypot(e-a,n-b)<12))continue;
        if(record(name,e,n,yaw,r)){slots.push([u,r]);break;}
      }
    }
    if(!roof && p.shelter!=='no' && p.covered!=='no')fit('rail-shelter',2.24,[0,-5,5,-11,11]);
    if(!seat && p.bench!=='no')fit('rail-seat',1.22,[3.98,-3.98,9,-9,14,-14]);
    fit('rail-times',.94,[-4.12,4.12,-9,9,-14,14]);
    if(p.stop[3]==='station')fit('public-clock',.66,[12.8,-12.8,8,-8,17,-17]);
    if(p.lit!=='no')for(const side of [-1,1])fit('lamp-modern',.24,[19,16,24,10].map(v=>side*v));
  }
  if(rows.length)table['0/'+key]=rows;
  for(const row of rows)count(row[0]);
}
console.log(protectedIds.size,groups.size,Object.keys(table).length,stats);
if(process.argv.includes('--generate')){
  const lines=Object.entries(table).map(([k,a])=>'  '+JSON.stringify(k)+': '+JSON.stringify(a)+',');
  writeFileSync('client/props/rail-data.js','// OSM contributors (ODbL). Model, feature, station, local x/y, yaw, rail way, deck or rail elevation.\nexport const railData = {\n'+lines.join('\n')+'\n};\n');
}
if(process.argv.includes('--candidates'))writeFileSync('test/props/r9-infra.json',JSON.stringify(claimed));
assert.deepEqual((await import('../../client/props/rail-data.js')).railData,table);
