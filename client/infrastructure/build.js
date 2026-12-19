// L0 worker. Local survey bands contain feature evidence, not mesh data.
import { ROAD, RF } from '../../shared/enums.js';
import { sampleTerrain } from '../engine/collision.js';
import electrified from './survey/rail.js';
import substations from '../energy/substations.js';
import fittings from './survey/fittings.js';

const electric=new Set(electrified);
const loaded=new Map();
const bandOf=t=>t.zone===0?'pt'+Math.floor(t.y/256):'islands'+t.zone;
export async function prepare(tile){
  if(tile.level!==0 || tile.sea)return;
  const band=bandOf(tile);
  if(loaded.has(band))return;
  if(!/^(pt(-[123]|[012])|islands[1-4])$/.test(band))return;
  loaded.set(band,(await import('./survey/'+band+'.js')).default);
}

function nearest(roads,x,y,accept,limit){
  let best, min=limit*limit;
  for(const r of roads){
    if(!accept(r) || (r.flags&RF.TUNNEL))continue;
    const p=r.pts;
    for(let i=2;i<p.length;i+=2){
      const a=p[i-2],b=p[i-1],dx=p[i]-a,dy=p[i+1]-b,d=dx*dx+dy*dy;
      if(!(d>.001))continue;
      const f=Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/d));
      const e=a+dx*f,n=b+dy*f,dist=(e-x)**2+(n-y)**2;
      if(dist>=min)continue;
      min=dist;
      const j=i/2,h=r.z[j-1]+f*(r.z[j]-r.z[j-1]);
      best={e,n,h,angle:Math.atan2(dy,dx),r,dist:Math.sqrt(dist)};
    }
  }
  return best;
}

function occupied(tile,x,y,margin){
  for(const b of tile.buildings??[]){
    const r=b.ring;
    let left=true,right=true,above=true,below=true;
    for(let i=0;i<r.length;i+=2){
      left&&=r[i]<x-margin;right&&=r[i]>x+margin;
      above&&=r[i+1]>y+margin;below&&=r[i+1]<y-margin;
    }
    if(!(left||right||above||below))return true;
  }
  return false;
}
const rail=r=>r.cls===ROAD.RAIL;
const street=r=>r.cls<=ROAD.SERVICE;
const motorway=r=>r.cls<=ROAD.TRUNK||r.cls===ROAD.LINK;
const approach=r=>r.cls===ROAD.TRACK||r.cls===ROAD.SERVICE;

// Bin the expanded bounds once per rail tile. A support query visits only
// the segments and facades that can intersect its 16 m cell.
function poleClearance(tile){
  const cells=new Map();
  const cell=v=>Math.max(-1,Math.min(32,Math.floor(v/16)));
  function insert(bounds){
    for(let i=cell(bounds.left);i<=cell(bounds.right);i++)
      for(let j=cell(bounds.bottom);j<=cell(bounds.top);j++){
        const key=64*i+j;
        if(!cells.has(key))cells.set(key,[]);
        cells.get(key).push(bounds);
      }
  }
  for(const {ring} of tile.buildings??[]){
    let l=Infinity,b=Infinity,r=-Infinity,t=-Infinity;
    for(let i=0;i<ring.length;i+=2){
      l=Math.min(l,ring[i]);r=Math.max(r,ring[i]);
      b=Math.min(b,ring[i+1]);t=Math.max(t,ring[i+1]);
    }
    insert({left:l-.34,right:r+.34,bottom:b-.34,top:t+.34});
  }
  for(const road of tile.roads){
    if(!rail(road)||road.flags&RF.TUNNEL)continue;
    const p=road.pts;
    for(let i=2;i<p.length;i+=2){
      const x=p[i-2],y=p[i-1],dx=p[i]-x,dy=p[i+1]-y,d=dx*dx+dy*dy;
      if(!(d>.001))continue;
      insert({road,x,y,dx,dy,d,left:Math.min(x,p[i])-2.1,right:Math.max(x,p[i])+2.1,
        bottom:Math.min(y,p[i+1])-2.1,top:Math.max(y,p[i+1])+2.1});
    }
  }
  return (x,y,road)=>{
    const candidates=cells.get(cell(x)*64+cell(y));
    if(!candidates)return true;
    for(const o of candidates){
      if(o.road===road || x<o.left || x>o.right || y<o.bottom || y>o.top)continue;
      if(!o.road)return false;
      const u=x-o.x,v=y-o.y,t=Math.max(0,Math.min(1,(u*o.dx+v*o.dy)/o.d));
      if((u-t*o.dx)**2+(v-t*o.dy)**2<2.1**2)return false;
    }
    return true;
  };
}

// Keep the span tangent to the surveyed track on curves. Each supported
// span is one atomic instance so range culling cannot orphan the wires.
function contact(clear,r,put){
  const {pts:p,z}=r;
  for(let i=0;i+2<p.length;){
    let j=i+2;
    while(j+2<p.length){
      const dx=p[j+2]-p[i],dy=p[j+3]-p[i+1],d=Math.hypot(dx,dy);
      if(d>50 || d<.01)break;
      let ok=true;
      for(let k=i+2;k<=j;k+=2){
        const x=p[k]-p[i],y=p[k+1]-p[i+1],t=(x*dx+y*dy)/(d*d);
        if(Math.abs(x*dy-y*dx)>.55*d || t<0 || t>1 ||
          Math.abs(z[k/2]-z[i/2]-t*(z[j/2+1]-z[i/2]))>.43){ok=false;break;}
      }
      if(!ok)break;
      j+=2;
    }
    const dx=p[j]-p[i],dy=p[j+1]-p[i+1],d=Math.hypot(dx,dy);
    if(d>=7 && d<=55 && Math.abs(z[j/2]-z[i/2])<d*.13){
      const x=(p[j]+p[i])/2,y=(p[j+1]+p[i+1])/2;
      for(const sign of [1,-1]){
        const ex=dy*3.35*sign/d,ny=-dx*3.35*sign/d;
        if(!clear(p[i]+ex,p[i+1]+ny,r)||!clear(p[j]+ex,p[j+1]+ny,r))continue;
        put('contact',x,y,(z[i/2]+z[j/2])/2,Math.atan2(sign*dy,sign*dx),
          d/40,1,1,sign*(z[j/2]-z[i/2])/40);
        break;
      }
    }
    i=j;
  }
}

export function build(tile){
  if(tile.level!==0 || !tile.terrain)return {};
  const rows=[],roads=tile.roads??[];
  const ground=(x,y)=>sampleTerrain(tile.terrain,tile.size,x,y);
  function put(kind,x,y,h,a=0,sx=1,sy=1,sz=1,grade=0){
    if(Number.isFinite(x+y+h+a+sx+sy+sz+grade))
      rows.push([kind,tile.originX+x,tile.originY+y,h,a,sx,sy,sz,grade]);
  }
  for(const [e,n,h,a] of substations[tile.zone+'/'+tile.x+'/'+tile.y]??[])
    put('substation',e-tile.originX,n-tile.originY,h,a);
  let clear;
  for(const r of roads)if(rail(r)&&electric.has(r.id)&&!(r.flags&(RF.TUNNEL|RF.BRIDGE)))
    contact(clear??=poleClearance(tile),r,put);
  const evidence=loaded.get(bandOf(tile))?.[tile.x+'/'+tile.y]??[];
  for(const [kind,x,y,v,b,c] of evidence){
    const base=ground(x,y);
    if(kind==='access'){
      const hit=nearest(roads,x,y,approach,65);
      if(!hit||hit.dist<5||hit.r.flags&RF.BRIDGE)continue;
      const d=hit.dist,dx=(hit.e-x)/d,dy=(hit.n-y)/d;
      const count=Math.ceil((d-3)/3),step=(d-3)/count;
      const start=rows.length;
      // One shared crossfall keeps adjoining slab edges continuous.
      // Local +Z points right of travel. Stay within the host tile.
      const mid=(d+3)/2,ex=x+mid*dx,ny=y+mid*dy;
      if(Math.min(ex,ny,tile.size-ex,tile.size-ny)<2)continue;
      const slope=(ground(ex+dy*1.925,ny-dx*1.925)-ground(ex-dy*1.925,ny+dx*1.925))/3.85;
      if(!Number.isFinite(slope)||Math.abs(slope)>.4)continue;
      for(let j=0;j<count;j++){
        const t=3+(j+.5)*step, u=x+t*dx,w=y+t*dy;
        const low=ground(u-dx*step/2,w-dy*step/2),high=ground(u+dx*step/2,w+dy*step/2);
        if(Math.abs(high-low)>.31*step || occupied(tile,u,w,2) ||
          nearest(roads,u,w,r=>!approach(r)&&r.cls<=ROAD.RAIL,3)){
          rows.length=start;break;
        }
        rows.push([kind,tile.originX+u,tile.originY+w,(low+high)/2,
          Math.atan2(dy,dx),step/3,1,1,(high-low)/3,slope]);
      }
    }else if(kind==='waterTower'||kind==='mast'){
      const radius=kind==='mast'?2:5;
      if(occupied(tile,x,y,radius)||nearest(roads,x,y,r=>street(r)||rail(r),radius+2))continue;
      put(kind,x,y,base,0,1,v/(kind==='mast'?34:22));
    }else if(kind==='platform'){
      const near=nearest(roads,x,y,rail,9);
      if(!near || near.dist<2.8 || near.r.flags&RF.BRIDGE)continue;
      const dx=Math.cos(near.angle),dy=Math.sin(near.angle);
      if([-9,0,9].some(t=>occupied(tile,x+t*dx,y+t*dy,2.2)||
        nearest(roads,x+t*dx,y+t*dy,rail,2.7)))continue;
      put(kind,x,y,base,near.angle);
    }else if(kind==='screen'){
      const start=ground(x-v/2,y-b/2),end=ground(x+v/2,y+b/2);
      put(kind,x,y,(start+end)/2,Math.atan2(b,v),Math.hypot(v,b)/6,c/3,1,(end-start)/6);
    }else if(kind==='crossing'){
      const track=nearest(roads,x,y,rail,2),road=nearest(roads,x,y,street,2);
      if(!track||!road||Math.abs(road.h-track.h)>1||Math.abs(Math.sin(road.angle-track.angle))<.55)continue;
      if(rows.some(o=>o[0]===kind&&Math.hypot(o[1]-tile.originX-x,o[2]-tile.originY-y)<12))continue;
      put(kind,x,y,road.h,road.angle,1,1,Math.max(.75,Math.min(1.7,(road.r.width+1.4)/8)));
    }else{
      const hit=nearest(roads,x,y,motorway,3);
      if(!hit || hit.r.flags&RF.BRIDGE)continue;
      const covered=occupied(tile,x,y,1);
      const width=kind==='gantry'?Math.max(6,hit.r.width+1.6):Math.max(3.55,Math.min(5,hit.r.width+.55));
      put(covered?'sign'+kind:kind,x,y,hit.h,hit.angle,1,1,width/4);
    }
  }
  for(const [kind,e,n,h,a] of fittings[tile.zone+'/'+tile.x+'/'+tile.y]??[])
    put(kind,e-tile.originX,n-tile.originY,h,a);
  return rows.length?{data:rows}:{};
}
