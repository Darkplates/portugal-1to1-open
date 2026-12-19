import { AREA, LC } from '../../shared/enums.js';
import { waterfrontShards } from './waterfront-source.js';
import { waterFootprint } from './water-footprint.js';
import { marinaCoping } from './marina-quays.js';

// The original bank mesh and collision planes stay in the terrain pass.
// All new faces use the existing opaque bank material in the area pass.
const CAP=2, LIP=3, APRON=4, TREAD=5, RISER=6, WET=7, RAMP=8, CHANNEL=9;
const inside=(tile,x,y,pad=0)=>x>=pad && y>=pad && x<=tile.size-pad && y<=tile.size-pad;

function copingPoint(out,x,y,z,nx,ny,distance,lift) {
  out[0]=x+distance*nx;
  out[1]=y+distance*ny;
  out[2]=z+lift;
}

function dryCourse(tile,height,point,z,marina) {
  if (!inside(tile,point[0],point[1])) return false;
  const floor=height(point[0],point[1]);
  if(Math.abs(floor-z)>0.38 && !marina) return false;
  point[2]=(marina?Math.max(floor,z):floor)+0.072;
  return true;
}

// +normal faces water. Clip the inner courses to the measured dry grade.
function coping(w,tile,height,points,x,y,z,bx,by,bz,marina=false) {
  const dx=bx-x,dy=by-y,len=Math.hypot(dx,dy);
  if(len<0.028 || Math.abs(z-bz)>0.26+len*0.25) return;
  const nx=dy/len,ny=-dx/len;
  const {a,b,c,d,p,q,u,v}=points;
  copingPoint(a,x,y,z,nx,ny,0.072,0.126);
  copingPoint(b,bx,by,bz,nx,ny,0.072,0.126);
  copingPoint(c,bx,by,bz,nx,ny,-0.48,0.126);
  copingPoint(d,x,y,z,nx,ny,-0.48,0.126);
  w.styledQuad(a,b,c,d,CAP);
  copingPoint(p,x,y,z,nx,ny,0.072,-0.18);
  copingPoint(q,bx,by,bz,nx,ny,0.072,-0.18);
  w.styledQuad(p,q,b,a,LIP);
  copingPoint(p,x,y,z,nx,ny,0.037,-0.26);
  copingPoint(q,bx,by,bz,nx,ny,0.037,-0.26);
  copingPoint(u,bx,by,bz,nx,ny,0.037,-0.18);
  copingPoint(v,x,y,z,nx,ny,0.037,-0.18);
  w.styledQuad(p,q,u,v,CHANNEL);
  copingPoint(p,x,y,z,nx,ny,-0.48,0.073);
  copingPoint(q,bx,by,bz,nx,ny,-0.48,0.073);
  copingPoint(u,x,y,z,nx,ny,-1.85,0);
  copingPoint(v,bx,by,bz,nx,ny,-1.85,0);
  const startDry=dryCourse(tile,height,u,z,marina),endDry=dryCourse(tile,height,v,bz,marina);
  w.styledQuad(d,c,q,p,CHANNEL);
  if(startDry && endDry) w.styledQuad(p,q,v,u,APRON);
}

// Straight runs with one exposed riser and two cheek faces per tread.
// The final tread submerges so an ebb does not expose a floating lip.
function steps(w,points,point,topA,topB,water,run,count,startCap,endCap=startCap) {
  const bed=water-0.42;
  const {a,b,c,d,p,q,u,v}=points;
  for(let i=0;i<count;i++) {
    const t=i/count, next=(i+1)/count;
    const x=run*t,y=run*next;
    const ha=topA+(water-0.20-topA)*t,hb=topB+(water-0.20-topB)*t;
    point(a,0,x,ha); point(b,1,x,hb); point(c,1,y,hb); point(d,0,y,ha);
    point(p,0,y,i===count-1?bed:topA+(water-0.20-topA)*next);
    point(q,1,y,i===count-1?bed:topB+(water-0.20-topB)*next);
    w.styledQuad(d,c,b,a,ha<water+0.38?WET:TREAD);
    w.styledQuad(p,q,c,d,ha<water+0.44?WET:RISER);
    if(startCap) {
      point(u,0,x,bed); point(v,0,y,bed);
      w.styledQuad(u,v,d,a,RISER);
    }
    if(endCap) {
      point(u,1,y,bed); point(v,1,x,bed);
      w.styledQuad(u,v,b,c,RISER);
    }
  }
}

// OSM 678786844 spans two cells. Keep the bands continuous at e=-87552.
// The rendered dry shelf extends beyond the polygon, so the first nosing
// starts just inland of the existing drop, leaving the terrain untouched.
function naus(w,tile,height,points) {
  if(!tile.areas?.some(a=>a.id===678786844)) return;
  const west=Math.max(-87681.96,tile.originX),east=Math.min(-87445,tile.originX+tile.size);
  if(west>=east) return;
  function at(out,e,d,z) {
    out[0]=e-tile.originX;
    out[1]=-106395.97+(e+87681.96)*0.2969-d-tile.originY;
    out[2]=z;
  }
  const {a,b,p}=points;
  const cap=e=>{
    at(p,e,9,0);
    return Math.max(1.78,Math.min(2.48,Math.max(height(p[0],p[1]),height(p[0],p[1]-4))+0.18));
  };
  const back=(out,e,run)=>{
    at(out,e,run,0);
    out[2]=height(out[0],out[1])+0.11;
  };
  // The cut ends of adjacent strips share their exact cap and apron grade.
  const leftBack=new Float64Array(6), rightBack=new Float64Array(6);
  const leftMid=leftBack.subarray(0,3),leftEdge=leftBack.subarray(3);
  const rightMid=rightBack.subarray(0,3),rightEdge=rightBack.subarray(3);
  let za=cap(west), eastEdge=west;
  back(leftMid,west,8);
  back(leftEdge,west,0);
  let x=west;
  const point=(out,side,run,z)=>at(out,side?eastEdge:x,16+run,z);
  for(;x<east;x+=3) {
    eastEdge=Math.min(east,x+3);
    const zb=cap(eastEdge);
    steps(w,points,point,za,zb,0,8.5,13,x===-87681.96,eastEdge===-87445);
    point(a,0,0,za); point(b,1,0,zb);
    back(rightMid,eastEdge,8); back(rightEdge,eastEdge,0);
    w.styledQuad(a,b,rightMid,leftMid,APRON);
    w.styledQuad(leftMid,rightMid,rightEdge,leftEdge,CAP);
    za=zb;
    leftBack.set(rightBack);
  }
}

// Local landing locations from the v10 bank and nearby mapped stairways.
// Heading, depth and width are visual approximations, never navigation data.
const landings=[
  [-87785.5,-106422.95,0.33,-0.944,10,1.50,0,4.7], // Cais do Sodre
  [-40373.6,163296,-0.264,0.965,5.6,4,0,7.8], // Gaia, steps 1079535207
  [-43933,108168.1,0.054,0.999,5.2,4.01,1.75,3.8], // Aveiro, central canal
  [-44247.5,108492.9,-0.64,0.768,4.6,1.23,0.73,2.1], // western canal
];

function flights(w,tile,height,points) {
  for(const [e,n,nx,ny,width,z,level,run] of landings) {
    const x=e-tile.originX,y=n-tile.originY;
    if(!inside(tile,x,y,Math.max(width,run))) continue;
    if(Math.abs(height(x-nx,y-ny)-z)>0.65 || height(x+nx*1.6,y+ny*1.6)>level+0.2) continue;
    const point=(out,side,d,h)=>{
      const a=(side-0.5)*width;
      out[0]=x-a*ny+(d-0.08)*nx;
      out[1]=y+a*nx+(d-0.08)*ny;
      out[2]=h;
    };
    steps(w,points,point,z+0.126,z+0.126,level,run,Math.ceil((z-level+0.28)/0.173),true);
  }
}

// Survey lines are split into short centimetre-grid segments. Join only
// continuous runs, rejecting bends, closed rings and entirely dry reaches.
function ramps(w,tile,height,rendered,points) {
  let water;
  const seen=new Set();
  const {a:p0,b:p1,c:p2,d:p3,p,q,u,v}=points;
  // The maximum accepted span is 55 m, at a step of at most 0.55 m.
  let heights;
  for(const {data} of waterfrontShards(tile)) {
    const lines=data.ramps;
    if(!lines?.length) continue;
    for(let i=0;i<lines.length;) {
      const x=lines[i]/100-tile.originX,y=lines[i+1]/100-tile.originY;
      let j=i;
      while(j+4<lines.length && lines[j+2]===lines[j+4] && lines[j+3]===lines[j+5]) j+=4;
      const bx=lines[j+2]/100-tile.originX,by=lines[j+3]/100-tile.originY;
      const len=Math.hypot(bx-x,by-y),first=i;
      i=j+4;
      if(len<5 || len>55 || !inside(tile,x,y,2) || !inside(tile,bx,by,2)) continue;
      const key=x+','+y;
      if(seen.has(key)) continue;
      seen.add(key);
      let bend=0;
      for(let k=first;k<=j;k+=4) bend=Math.max(bend,Math.abs((lines[k]/100-tile.originX-x)*(by-y)-
        (lines[k+1]/100-tile.originY-y)*(bx-x))/len);
      if(bend>0.85) continue;
      water??=waterFootprint(tile);
      const a=height(x,y),b=height(bx,by),reverse=b>a;
      const dx=(reverse?x-bx:bx-x)/len,dy=(reverse?y-by:by-y)/len;
      const high=Math.max(a,b),low=Math.min(a,b);
      const sx=reverse?bx:x,sy=reverse?by:y;
      const wet=water?.level(sx+dx*len,sy+dy*len);
      if(!Number.isFinite(wet) || low>wet+0.18 || high<wet+0.28 || high-wet>len*0.32) continue;
      const top=high+0.09,foot=wet-0.26;
      const point=(out,d,side,h)=>{
        out[0]=sx+dx*d-dy*side;
        out[1]=sy+dy*d+dx*side;
        out[2]=h;
      };
      const count=Math.ceil(len/0.55);
      // Raise the dry head above both edges of the rendered terrain.
      // Refuse an elevated cross-slope and keep a submerged toe.
      heights??=new Float64Array(101);
      let valid=true;
      for(let k=count;k>=0;k--) {
        let floor=-Infinity;
        const d=len*k/count;
        for(let side=-1;side<=1;side++) {
          point(p,d,1.6*side,0);
          floor=Math.max(floor,rendered(p[0],p[1]));
        }
        const grade=top+(foot-top)*k/count;
        heights[k]=Math.max(grade,floor+0.09,k<count?heights[k+1]:-Infinity);
        if(heights[k]>grade+0.62) valid=false;
      }
      if(!valid || heights[count]>wet-0.04) continue;
      let d,end,z,h;
      const surface=(l,r,lift,style)=>{
        point(p0,d,l,z+lift); point(p1,end,l,h+lift);
        point(p2,end,r,h+lift); point(p3,d,r,z+lift);
        w.styledQuad(p0,p1,p2,p3,style);
      };
      for(let k=0;k<count;k++) {
        d=k*len/count; end=(k+1)*len/count;
        z=heights[k]; h=heights[k+1];
        surface(-1.78,1.78,0,z<wet+0.18?WET:RAMP);
        for(let side=-1;side<=1;side+=2) {
          const out=1.78*side;
          surface(out-0.095,out+0.095,0.07,CAP);
          const edge=out+side*0.095;
          point(p,d,edge,z+0.07); point(q,end,edge,h+0.07);
          point(u,d,edge,Math.min(z-0.22,wet-0.35)); point(v,end,edge,Math.min(h-0.22,wet-0.35));
          if(side<0) w.styledQuad(u,v,q,p,RISER);
          else w.styledQuad(v,u,p,q,RISER);
        }
        const mid=(d+end)/2,rz=(z+h)/2+0.012,offset=0.028*(z-h)/(end-d);
        point(p0,mid-0.028,-1.69,rz+offset); point(p1,mid+0.028,-1.69,rz-offset);
        point(p2,mid+0.028,1.69,rz-offset); point(p3,mid-0.028,1.69,rz+offset);
        w.styledQuad(p0,p1,p2,p3,CHANNEL);
      }
    }
  }
}

export function quayDetail(batch,plan,sample) {
  const tile=batch.tile;
  if(tile.level!==0 || tile.size!==512) return;
  const shore=tile.areas?.some(a=>a.cls===AREA.WATER) || tile.landcover?.cls?.includes(LC.SEA);
  if(!shore && !plan?.walls?.length) return;
  const height=plan?.heightAt??sample;
  const w=batch.get('gnd.bank');
  // Reuse the coping corners for all survey spans in this build. The writer
  // copies coordinates immediately and keeps each face's normal and style.
  const points={a:new Float64Array(3),b:new Float64Array(3),c:new Float64Array(3),d:new Float64Array(3),
    p:new Float64Array(3),q:new Float64Array(3),u:new Float64Array(3),v:new Float64Array(3)};
  for(const m of plan?.walls??[]) {
    if(m.key!=='gnd.bank') continue;
    const p=m.positions,s=m.attrs.aGroundStyle.array;
    // The refiner emits top/toe pairs in groups of four. Deduplicate
    // overlapping water polygons sharing the same directed wall.
    const seen=new Set();
    for(let i=0;i+11<p.length;i+=12) {
      if(s[i/3]!==1) continue;
      const x=p[i],y=-p[i+2],z=p[i+1],bx=p[i+6],by=-p[i+8],bz=p[i+7];
      const key=Math.round(x*100)*65536+Math.round(y*100);
      if(seen.has(key)) continue;
      seen.add(key);
      coping(w,tile,height,points,x,y,z,bx,by,bz);
    }
  }
  marinaCoping(tile,height,(x,y,z,bx,by,bz)=>coping(w,tile,height,points,x,y,z,bx,by,bz,true));
  if(tile.zone===0) {
    naus(w,tile,height,points);
    if(plan?.walls?.length) flights(w,tile,height,points);
  }
  if(shore) ramps(w,tile,sample,height,points);
}
