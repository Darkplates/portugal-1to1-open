import { LC, ROAD, RF, SURF, STYLE } from '../../shared/enums.js';
import { pointAlong } from './lines.js';
import { profiledBridgeRoad } from './bridge-roads.js';
import { abutmentRails } from './bridge-abutments.js';

// Packed gnd.kerb palette. Keep geometry in the existing opaque batch.
const SOFFIT=7, FASCIA=8, STEEL=9, JOINT=10, REFLECTOR=11, GRANITE=12, SCHIST=13, WHITE=14;

function block(ops,w,p,offset,length,width,low,high,style) {
  const start=w.vertexCount;
  ops.box(w,p.x-p.dy*offset,p.y+p.dx*offset,p.dx,p.dy,length,width,low,high,style!==GRANITE && style!==SCHIST && !(style===STEEL && length<0.2));
  w.data.fill(style,start,w.vertexCount);
}

function beam(ops,w,s,a,b,low,high,style) {
  const right=Math.min(a,b),left=Math.max(a,b);
  ops.ribbon(w,s,right,left,high,[style,0]);
  ops.stripWall(w,s,right,low,high,-1,style);
  ops.stripWall(w,s,left,low,high,1,style);
  ops.ribbon(w,s,right,left,low,[style,0],-1);
}

// Reject pier and field wall sites over another mapped carriageway.
// A projected station is clamped at both ends of each line segment.
function conflict(tile,road,p,radius,bridge,graded) {
  for (const source of tile.roads) {
    if (source===road || (road.id!==undefined && source.id===road.id) || (source.flags&RF.TUNNEL) || source.cls>ROAD.FUNICULAR) continue;
    const other=graded ? profiledBridgeRoad(tile, source)?.road ?? source : source;
    const d=radius+(other.width||4)*0.5;
    const pts=other.pts;
    for (let i=2;i<pts.length;i+=2) {
      const x=pts[i-2],y=pts[i-1],dx=pts[i]-x,dy=pts[i+1]-y;
      if (p.x<Math.min(x,pts[i])-d || p.x>Math.max(x,pts[i])+d ||
          p.y<Math.min(y,pts[i+1])-d || p.y>Math.max(y,pts[i+1])+d) continue;
      const t=Math.max(0,Math.min(1,((p.x-x)*dx+(p.y-y)*dy)/(dx*dx+dy*dy||1)));
      const h=other.z[i/2-1]*(1-t)+other.z[i/2]*t;
      if (bridge ? h>p.h-1.6 : Math.abs(h-p.h)>3) continue;
      if ((x+dx*t-p.x)**2+(y+dy*t-p.y)**2 < d*d) return true;
    }
  }
  return false;
}

function viaduct(ops,batch,entry,sample,detail) {
  const {road,path,half,left,right,graded}=entry;
  const w=batch.get('gnd.kerb'),s=path.sections;
  const lit=road.flags&RF.LIT;
  // planStreetLamps already owns columns and light pools. Carry the cantilever
  // out to their mapped base (680 mm outside the lane on unpaved edges).
  const edge=walk=>half+(walk?1.6:lit?0.98:0.31);
  const depth=half>=4?1.65:1.04;
  ops.ribbon(w,s,-edge(right),edge(left),-0.48,[SOFFIT,0],-1);
  beam(ops,w,s,-half*0.68,half*0.68,-depth,-0.46,SOFFIT);
  const posts=Math.max(1,Math.ceil(path.length/(detail?5.25:10)));
  for (const side of [-1,1]) {
    const rails = abutmentRails(entry, side, ops.interpolateSection);
    const walk=side>0?left:right;
    const top=walk?0.20:0.05,outer=edge(walk);
    if(!walk) ops.ribbon(w,s,side<0?-outer:half,side<0?-half:outer,top,[FASCIA,0]);
    ops.stripWall(w,s,side*outer,-0.48,top,side,FASCIA);
    ops.stripWall(w,s,side*outer,-0.70,-0.48,side,JOINT);
    beam(ops,w,rails,side*(outer-0.31),side*outer,top,top+0.32,FASCIA);
    const line=side*(outer-0.14);
    beam(ops,w,rails,line-0.081,line+0.081,top+0.84,top+0.99,STEEL);
    if(detail) beam(ops,w,rails,line-0.065,line+0.065,top+0.52,top+0.66,SOFFIT);
    let at=0;
    for(let i=0;i<=posts;i++) {
      const station = 0.12 + (path.length - 0.24) * i / posts;
      if (rails !== s && (station < rails[0].distance || station > rails.at(-1).distance)) continue;
      const p=pointAlong(path,station,at);
      at=p.index;
      block(ops,w,p,line,0.15,0.13,p.h+top+0.31,p.h+top+0.88,STEEL);
      if(detail && i%4===0) block(ops,w,p,line,0.16,0.18,p.h+top+0.98,p.h+top+1.09,REFLECTOR);
    }
  }
  const spans=Math.max(1,Math.round(path.length/44));
  for(let i=1;i<spans;i++) {
    const station=path.length*i/spans;
    const p=pointAlong(path,station,0);
    if (detail && i%2===1) {
      // Only a narrow seal and the steel lips sit above the asphalt.
      block(ops,w,p,0,0.29,half*2,p.h+0.03,p.h+0.065,STEEL);
      block(ops,w,p,0,0.135,half*2,p.h+0.04,p.h+0.077,JOINT);
    }
    for (const shift of [0,-8,8]) {
      const foot=shift?pointAlong(path,station+shift,0):p;
      const base=sample(foot.x,foot.y),soffit=foot.h-depth;
      if (soffit-base<1.6 || conflict(batch.tile,road,foot,half*0.64,true,graded)) continue;
      const tall=soffit-base>18, pitch=half*0.35;
      const cap=soffit-(tall?1.9:0.86);
      block(ops,w,foot,0,3.3,half*1.52,cap,soffit-0.17,FASCIA);
      block(ops,w,foot,0,2.4,half*1.20,soffit-0.17,soffit+0.12,JOINT);
      for(const side of [-1,1]) {
        const offset=side*pitch;
        const low=Math.min(base,sample(foot.x-foot.dy*offset,foot.y+foot.dx*offset))-0.45;
        block(ops,w,foot,offset,tall?2.65:1.7,half*0.38,low,cap+0.03,FASCIA);
        block(ops,w,foot,offset,tall?3.5:2.1,half*0.53,low,low+0.85,SOFFIT);
        if(tall) block(ops,w,foot,offset,2.88,half*0.45,cap-1.5,cap,SOFFIT);
      }
      break;
    }
  }
}

function country(tile,r) {
  if (tile.zone!==0 || !tile.terrain || tile.buildings?.length>28 ||
      (r.cls!==ROAD.UNCLASSIFIED && r.cls!==ROAD.TERTIARY) || r.layer ||
      r.flags&(RF.BRIDGE|RF.TUNNEL|RF.LIT|RF.TRAM_TRACKS|RF.SIDEWALK_LEFT|RF.SIDEWALK_RIGHT) ||
      r.waterfrontRaised || r.historicSett || r.surface>SURF.CONCRETE || r.width>7.5) return false;
  const a=r.pts;
  if (a.length<4) return false;
  const {n,cls}=tile.landcover??{};
  const k=2*Math.floor(a.length/4);
  const x=Math.floor(a[k]*n/tile.size),y=Math.floor(a[k+1]*n/tile.size);
  const cover=cls?.[y*n+x];
  if (cover===LC.BUILTUP || cover===LC.RESIDENTIAL || cover===LC.INDUSTRIAL || cover===LC.PLAZA) return false;
  // Continue a clipped way right up to its tile boundary.
  return Math.hypot(a[0]-a.at(-2),a[1]-a.at(-1))>=55 ||
    tile.roads.some(other=>other!==r && other.id===r.id && other.pts.length>8);
}

function countryEdges(ops,batch,entry,region,detail,sample,contact) {
  const {road,path,half}=entry, tile=batch.tile;
  const w=batch.get('gnd.kerb');
  // Feather both edges into low vegetation, deliberately without a raised kerb.
  for(const side of [-1,1]) {
    const a=side*half,b=side*(half+0.73);
    ops.ribbon(w,path.sections,Math.min(a,b),Math.max(a,b),0.05,[15,0],1,
      undefined,undefined,undefined,undefined,entry.drape,entry.drape && contact);
    if (!entry.drape) ops.stripWall(w,path.sections,b,-0.65,0.05,side,15);
  }
  if(!detail) return;
  const stone=region.style===STYLE.MINHO_GRANITE || region.style===STYLE.TRAS_OS_MONTES ||
    region.style===STYLE.BEIRA_GRANITE ? GRANITE : region.style===STYLE.BEIRA_SCHIST ? SCHIST : 0;
  let index=0;
  const side=road.id%2 ? 1 : -1;
  const count=Math.ceil(path.length/3.8);
  const step=path.length/count;
  for(let i=2;i<count-2;i++) {
    const d=(i+0.5)*step,p=pointAlong(path,d,index);
    index=p.index;
    const village=tile.buildings?.some(b=>b.ring?.length && (b.ring[0]-p.x)**2+(b.ring[1]-p.y)**2<45**2);
    if(!village && (!stone || (i+road.id)%39<9)) continue;
    if(conflict(tile,road,p,half+2,false)) continue;
    const grade=(path.points[p.index+1].h-path.points[p.index].h)/path.points[p.index].length;
    const ground=offset=>sample(p.x-p.dy*offset,p.y+p.dx*offset);
    if(village) {
      for(const sign of [-1,1]) {
        const offset=sign*(half+0.35);
        const h=entry.drape?ground(offset):p.h;
        block(ops,w,p,offset,0.72,0.30,Math.min(h,ground(offset))-0.14,h+0.32,WHITE);
      }
    } else {
      const offset=side*(half+0.99);
      const base=ground(offset);
      const h=(entry.drape?base:p.h)+0.65+0.035*Math.sin(d);
      const first=w.vertexCount;
      block(ops,w,p,offset,step+0.08,0.42,Math.min(base-0.4,h-0.95),h,stone);
      block(ops,w,p,offset,step+0.12,0.49,h,h+0.115,stone===GRANITE?8:16);
      // Slope each section along its lane instead of leaving open steps.
      for(let j=first*3;j<w.vertexCount*3;j+=3) {
        w.positions[j+1]+=grade*((w.positions[j]-p.x)*p.dx+(-w.positions[j+2]-p.y)*p.dy);
      }
    }
  }
}

export const corridor={country,countryEdges,viaduct};
