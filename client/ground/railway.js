import { PT, RF, ROAD } from '../../shared/enums.js';
import { cells, rings } from './railway-sites.js';

// Local east, north, elevation. Use the existing opaque kerb batch.
const BALLAST=26, DRAIN=27, INVERT=28, PAVING=29, LINE=30, TACTILE=31,
  COPING=32, WALL=33, RUBBER=34, PANEL=35, GROOVE=36;

function quad(w,a,b,c,d,style) {
  w.styledQuad(a,b,c,d,style,true);
}

// Nearest segment with a compatible bearing. Query only the local 16 m bin.
function segments(entries,accept) {
  const bins=new Map(),key=(x,y)=>Math.floor(x/16)*65536+Math.floor(y/16);
  for(const entry of entries) {
    if(!accept(entry) || entry.owner || entry.road.flags&RF.BRIDGE) continue;
    const points=entry.path.points;
    for(let i=1;i<points.length;i++) {
      const a=points[i-1],b=points[i],s={a,b,entry};
      const l=Math.floor((Math.min(a.x,b.x)-6)/16),r=Math.floor((Math.max(a.x,b.x)+6)/16);
      const bottom=Math.floor((Math.min(a.y,b.y)-6)/16),top=Math.floor((Math.max(a.y,b.y)+6)/16);
      for(let x=l;x<=r;x++)for(let y=bottom;y<=top;y++) {
        const k=x*65536+y;
        if(!bins.has(k)) bins.set(k,[]);
        bins.get(k).push(s);
      }
    }
  }
  return (x,y,limit,exclude,dx=0,dy=0)=>{
    let best,dist=limit*limit;
    for(const {a,b,entry} of bins.get(key(x,y))??[]) {
      if(entry===exclude || Math.abs(a.dx*dy-a.dy*dx)>0.42) continue;
      const t=Math.max(0,Math.min(a.length,(x-a.x)*a.dx+(y-a.y)*a.dy));
      const e=a.x+a.dx*t,n=a.y+a.dy*t,d=(x-e)**2+(y-n)**2;
      if(d>=dist) continue;
      dist=d;
      best={entry,x:e,y:n,h:a.h+(b.h-a.h)*t/a.length,dx:a.dx,dy:a.dy,d:Math.sqrt(d)};
    }
    return best;
  };
}

// Preserve street-layout cuts, then open a slot for each mapped crossing.
// Use both walk edges so even the acute corner clears the rail.
function cutWalk(clear,a,b,low,high,markers) {
  for(const {x,y,h,dx,dy,reach} of markers) {
    if(Math.min(a.h,b.h)>h+0.6 || Math.max(a.h,b.h)<h-0.6) continue;
    const offsets=(s,d)=>{
      const ex=s.x+d*(d<0?s.rx:s.lx)-x,ny=s.y+d*(d<0?s.ry:s.ly)-y;
      return [ex*dx+ny*dy,ny*dx-ex*dy];
    };
    const al=offsets(a,low),ar=offsets(a,high),bl=offsets(b,low),br=offsets(b,high);
    if(Math.min(al[0],ar[0],bl[0],br[0])>reach || Math.max(al[0],ar[0],bl[0],br[0])< -reach)continue;
    const minA=Math.min(al[1],ar[1]),maxA=Math.max(al[1],ar[1]);
    const minB=Math.min(bl[1],br[1]),maxB=Math.max(bl[1],br[1]);
    const radius=2.04;
    if(Math.min(minA,minB)>radius || Math.max(maxA,maxB)< -radius) continue;
    let start=0,end=1;
    if(minA>radius)start=(minA-radius)/(minA-minB);
    if(maxA< -radius)start=(maxA+radius)/(maxA-maxB);
    if(minB>radius)end=(radius-minA)/(minB-minA);
    if(maxB< -radius)end=(-radius-maxA)/(maxB-maxA);
    const intervals=clear??[0,1];
    clear=[];
    for(let i=0;i<intervals.length;i+=2) {
      const l=intervals[i],r=intervals[i+1];
      if(l<start-1e-6) clear.push(l,Math.min(start,r));
      if(r>end+1e-6) clear.push(Math.max(end,l),r);
    }
  }
  return clear;
}

function vicinity(markers) {
  const bins=new Map();
  for(const m of markers) {
    for(let i=Math.floor((m.x-m.reach)/16);i<=Math.floor((m.x+m.reach)/16);i++)
      for(let j=Math.floor((m.y-m.reach)/16);j<=Math.floor((m.y+m.reach)/16);j++) {
        const k=i*65536+j;
        if(!bins.has(k)) bins.set(k,[]);
        bins.get(k).push(m);
      }
  }
  return (x,y)=>bins.get(Math.floor(x/16)*65536+Math.floor(y/16))?.some(m=>
    (x-m.x)**2+(y-m.y)**2<m.reach*m.reach);
}

const vergeOffsets=[0.54,0.76,1.02,1.22,1.39];
const vergeHeights=[0.12,0.036,0.036,0.12,0.012];
const midpoint=(a,b)=>a+0.5*(b-a);

function formationRow(row,p,q,t,half,side,sample,clearShoulder) {
  const x=p.x+(q.x-p.x)*t,y=p.y+(q.y-p.y)*t,h=p.h+(q.h-p.h)*t;
  row[0][0]=x-p.dy*(half-0.045)*side;
  row[0][1]=y+p.dx*(half-0.045)*side;
  row[0][2]=h+0.053;
  row[1][0]=x-p.dy*(half+0.19)*side;
  row[1][1]=y+p.dx*(half+0.19)*side;
  row[1][2]=h+0.067;
  for(let i=0;i<vergeOffsets.length;i++) {
    const distance=half+vergeOffsets[i],point=row[i+2];
    point[0]=x-p.dy*distance*side;
    point[1]=y+p.dx*distance*side;
    const ground=sample(point[0],point[1]);
    point[2]=(clearShoulder ? Math.min(h, ground) : ground)+vergeHeights[i];
  }
}

function formation(w,entry,track,street,sample,occupied) {
  const {points}=entry.path;
  const half=entry.half;
  const clearShoulder=entry.graded && Boolean(entry.road.railCorridor);
  let a=Array.from({ length: 7 },()=>new Float64Array(3));
  let b=Array.from({ length: 7 },()=>new Float64Array(3));
  for(let i=1;i<points.length;i++) {
    const p=points[i-1],q=points[i],count=Math.ceil(p.length/6);
    for(const side of [-1,1]) {
      formationRow(a,p,q,0,half,side,sample,clearShoulder);
      for(let j=1;j<=count;j++) {
        formationRow(b,p,q,j/count,half,side,sample,clearShoulder);
        if(!occupied(midpoint(a[0][0],b[0][0]),midpoint(a[0][1],b[0][1]))) {
          const x=midpoint(a[4][0],b[4][0]),y=midpoint(a[4][1],b[4][1]);
          const near=track(x,y,2.1,entry);
          const streetEdge=street(x,y,6);
          if(!near && (!streetEdge||streetEdge.d>streetEdge.entry.half+0.5) &&
            Math.abs(a[0][2]-a[2][2])<0.72 && Math.abs(b[0][2]-b[2][2])<0.72) {
            quad(w,a[0],b[0],b[1],a[1],BALLAST);
            quad(w,a[1],b[1],b[2],a[2],BALLAST);
            quad(w,a[2],b[2],b[3],a[3],DRAIN);
            quad(w,a[3],b[3],b[4],a[4],INVERT);
            quad(w,a[4],b[4],b[5],a[5],DRAIN);
            quad(w,a[5],b[5],b[6],a[6],BALLAST);
          } else if(!near||near.d>1.55) {
            quad(w,a[0],b[0],b[1],a[1],BALLAST);
          }
        }
        const previous=a;
        a=b;
        b=previous;
      }
    }
  }
}

// Lay the panel ends parallel to the street edges, even on a skew crossing.
// Leave the running head exposed with a dark flangeway on the gauge side.
function crossing(w,track,road,markers,walk) {
  if(!track||!road || track.entry.road.layer || road.entry.road.layer ||
     Math.abs(road.h-track.h)>0.42 || road.entry.width>16) return;
  const {x,y,h,dx,dy}=track;
  const sin=dx*road.dy-dy*road.dx;
  if(Math.abs(sin)<0.53) return;
  const skew=(dx*road.dx+dy*road.dy)/sin;
  const extra=road.entry.left||road.entry.right?walk:0;
  const half=Math.max(1.45,road.entry.half+0.18+extra)/Math.abs(sin);
  const g=track.entry.width/2;
  if(markers.some(m=>Math.hypot(m.x-x,m.y-y)<1.8)) return;
  markers.push({x,y,h,dx,dy,reach:half+3});
  const count=Math.ceil(2*half/1.1);
  const point=(s,d,z)=>[x+dx*(s+d*skew)-dy*d,y+dy*(s+d*skew)+dx*d,z];
  const top=Math.max(h+0.156,road.h+0.064);
  const panel=(l,r,z,u,style)=>{
    for(let i=0;i<count;i++) {
      const a=half*(2*i/count-1),b=half*(2*(i+1)/count-1);
      quad(w,point(a,l,z),point(b-0.022,l,z),point(b-0.022,r,u),point(a,r,u),style);
      quad(w,point(b-0.022,l,z),point(b,l,z),point(b,r,u),point(b-0.022,r,u),GROOVE);
    }
  };
  panel(0.13-g,g-0.13,top,top,RUBBER);
  for(const side of [-1,1]) {
    const edge=side*g;
    panel(edge-side*0.13,edge-side*0.037,top-0.018,top-0.018,GROOVE);
    panel(edge+side*0.037,edge+side*0.33,top,top,RUBBER);
    panel(edge+side*0.33,side*1.72,top,top-0.014,PANEL);
    panel(side*1.72,side*2.35,top-0.014,road.h+0.055,RUBBER);
  }
}

// Slice mapped platform polygons perpendicular to the long axis. Keep the
// measured widths along curves and tapers. Open ways describe a centreline.
function platform(w,index,tile,track,sample,markers) {
  const [id,...p]=rings[index];
  let e=0,n=0;
  for(let i=0;i<p.length;i+=2){
    e+=p[i];n+=p[i+1];p[i]=e/100-tile.originX;p[i+1]=n/100-tile.originY;
  }
  const closed=p[0]===p.at(-2)&&p[1]===p.at(-1);
  let length=0,dx=0,dy=0;
  for(let i=0;i<p.length;i+=2)for(let j=i+2;j<p.length;j+=2){
    const a=p[j]-p[i],b=p[j+1]-p[i+1],d=a*a+b*b;
    if(d>length){length=d;dx=a;dy=b;}
  }
  if(length<36) return;
  length=Math.sqrt(length);dx/=length;dy/=length;
  let lo=Infinity,hi=-Infinity;
  for(let i=0;i<p.length;i+=2) {
    const u=p[i]*dx+p[i+1]*dy,v=p[i+1]*dx-p[i]*dy;
    lo=Math.min(lo,u);hi=Math.max(hi,u);p[i]=u;p[i+1]=v;
  }
  // Furniture is placed against the original surface. Keep platform
  // paving low where a mapped bench is on the existing platform.
  const furnished=tile.points?.some(pnt=>{
    if(pnt.kind!==PT.BENCH) return false;
    const s=pnt.x*dx+pnt.y*dy,v=pnt.y*dx-pnt.x*dy;
    if(s<lo || s>hi) return false;
    let inside=false;
    for(let i=2;i<p.length;i+=2) {
      const l=p[i-2],r=p[i];
      if((l>s)!==(r>s) && p[i-1]+(s-l)*(p[i+1]-p[i-1])/(r-l)>v)inside=!inside;
    }
    return inside;
  });
  const at=(u,v,z)=>[dx*u-dy*v,dy*u+dx*v,z];
  function section(s) {
    const hits=[];
    for(let j=2;j<p.length;j+=2){
      const a=p[j-2],b=p[j];
      if((a>s)!==(b>s)) hits.push(p[j-1]+(p[j+1]-p[j-1])*(s-a)/(b-a));
    }
    if(!closed && hits.length===1)hits.splice(0,1,hits[0]-1.45,hits[0]+1.45);
    if(hits.length!==2)return;
    const left=Math.max(...hits),right=Math.min(...hits),width=left-right;
    if(width<1.38 || width>16) return;
    const centre=at(s,(left+right)/2,0);
    if(centre[0]<0||centre[0]>512||centre[1]<0||centre[1]>512) return;
    const near=(v,sign)=>{
      const [x,y]=at(s,v,0);
      const a=track(x,y,3.35,null,dx,dy);
      return a && sign*((a.y-y)*dx-(a.x-x)*dy)>1.05 && a.d>=a.entry.width*0.5+0.3 && Math.abs(a.h-sample(x,y))<1.35 ? a : null;
    };
    const r=near(right,-1),l=near(left,1);
    if(!r&&!l) return;
    const z=furnished ? Math.max(sample(centre[0],centre[1]),sample(...at(s,right)),sample(...at(s,left)))+0.12 :
      Math.max((r??l).h,(l??r).h)+0.73;
    const point=(offset,h=0)=>at(s,offset,z+h);
    return {s,left,right,l,r,point,centre,z,width};
  }
  const count=Math.ceil(length/3.2);
  const cap=(row,front)=>{
    const l=row.point(front?row.left:row.right),r=row.point(front?row.right:row.left);
    quad(w,[l[0],l[1],l[2]-1.02],[r[0],r[1],r[2]-1.02],r,l,WALL);
  };
  let a,open=false;
  for(let k=0;k<=count;k++) {
    const b=section(lo+0.05+(hi-lo-0.1)*k/count);
    if(a && b && Math.abs(a.z-b.z)<0.58) {
      if(!open) cap(a,true);
      open=true;
      const strip=(p,q,r,s,style)=>quad(w,p,q,r,s,style);
      strip(a.point(a.right),b.point(b.right),b.point(b.left),a.point(a.left),PAVING);
      for(const side of [-1,1]) {
        const v=side<0?'right':'left',key=side<0?'r':'l';
        const pa=(d,h)=>a.point(a[v]-side*d,h),pb=(d,h)=>b.point(b[v]-side*d,h);
        const bottom=side<0?[pa(0,-1.02),pb(0,-1.02),pb(0),pa(0)]:[pb(0,-1.02),pa(0,-1.02),pa(0),pb(0)];
        strip(...bottom,WALL);
        if(!a[key]||!b[key]) continue;
        const band=(l,r,style)=>strip(pa(l,0.018),pb(l,0.018),pb(r,0.018),pa(r,0.018),style);
        const scale=Math.min(1,Math.min(a.width,b.width)/2.3);
        band(0,0.29*scale,COPING);
        band(0.32*scale,0.49*scale,LINE);
        band(0.54*scale,0.99*scale,TACTILE);
      }
      markers.push({id,x:a.centre[0],y:a.centre[1],h:a.z,dx,dy,reach:a.width/2+2});
    } else if(open) {
      cap(a,false);
      open=false;
    }
    a=b;
  }
  if(open)cap(a,false);
}

export function railwayDetail(batch,entries,sample,detail,walk,markers=[]) {
  if(!detail) return;
  const lines=entries.filter(e=>e.kind==='rail' && !e.owner && !e.road.sharedRail && !(e.road.flags&RF.BRIDGE) && e.width<=2.1);
  if(!lines.length) return;
  const tile=batch.tile;
  const track=segments(lines,()=>true),street=segments(entries,e=>e.road.cls<=ROAD.SERVICE);
  const cell=tile.zone===0 && cells[tile.originX/512+','+tile.originY/512];
  const w=batch.get('gnd.kerb');
  if(cell) {
    const [nodes,platforms]=cell;
    for(let i=0;i<nodes.length;i+=3) {
      const x=nodes[i+1]/100,y=nodes[i+2]/100;
      crossing(w,track(x,y,1.8),street(x,y,1.8),markers,walk);
    }
    if(markers.length) {
      const crossings=markers.slice();
      for(const entry of entries) if((entry.left||entry.right) && !entry.road.layer && !(entry.road.flags&RF.BRIDGE)) {
        const near=crossings.filter(m=>entry.path.points.some(p=>Math.hypot(p.x-m.x,p.y-m.y)<m.reach+12));
        if(near.length) entry.railCut=(clear,a,b,low,high)=>cutWalk(clear,a,b,low,high,near);
      }
    }
    for(const index of platforms) platform(w,index,tile,track,sample,markers);
  }
  const occupied=vicinity(markers);
  for(const entry of lines) formation(w,entry,track,street,sample,occupied);
}
