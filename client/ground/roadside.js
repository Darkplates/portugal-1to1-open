import { AREA, ROAD, RF, SURF } from '../../shared/enums.js';

// Fit a centred rectangle inside a simple parking polygon. The minimum
// L-infinity distance to each segment occurs at an endpoint or a diagonal.
// Keep whole stalls inside the footprint, including at concave corners.
export function parkingGrid(area) {
  if (area.rings.length !== 1 || area.surface === SURF.DIRT || area.surface === SURF.GRAVEL ||
      area.surface === SURF.GRASS || area.surface === SURF.SAND) return;
  const r = area.rings[0], n = r.length;
  let ux = 1, uy = 0, longest = 0;
  for (let i=0, j=n-2; i<n; j=i,i+=2) {
    const x=r[i]-r[j], y=r[i+1]-r[j+1], d=x*x+y*y;
    if (d>longest) { longest=d; ux=x; uy=y; }
  }
  if (!longest) return;
  ux /= Math.sqrt(longest);
  uy /= Math.sqrt(longest);
  let u0=Infinity, u1=-Infinity, v0=Infinity, v1=-Infinity;
  for (let i=0;i<n;i+=2) {
    const u=r[i]*ux+r[i+1]*uy, v=r[i+1]*ux-r[i]*uy;
    u0=Math.min(u0,u); u1=Math.max(u1,u); v0=Math.min(v0,v); v1=Math.max(v1,v);
  }
  const w=(u1-u0)/2, h=(v1-v0)/2, u=(u0+u1)/2, v=(v0+v1)/2;
  if (w<1.3 || h<2.55 || h>126) return;
  let inside=false, scale=1;
  let a=(r[n-2]*ux+r[n-1]*uy-u)/w, b=(r[n-1]*ux-r[n-2]*uy-v)/h;
  for (let i=0;i<n;i+=2) {
    const x=(r[i]*ux+r[i+1]*uy-u)/w, y=(r[i+1]*ux-r[i]*uy-v)/h;
    if ((b>0)!==(y>0) && a-b*(x-a)/(y-b)>0) inside=!inside;
    scale=Math.min(scale,Math.max(Math.abs(x),Math.abs(y)));
    for (let sign=-1;sign<=1;sign+=2) {
      const t=(a-sign*b)/(a-x-sign*(b-y));
      if (t>0 && t<1) scale=Math.min(scale,Math.abs(a+t*(x-a)));
    }
    a=x; b=y;
  }
  const cols=Math.floor((2*w*scale-0.1)/2.5), rows=1+Math.floor((2*h*scale-5.1)/10.5);
  if (!inside || cols<1 || rows<1 || rows>24) return;
  return {ux,uy,u:u-cols*1.25,v:v-(rows-1)*5.25-2.5,cols,rows};
}

export function paintParking(writer, start, area) {
  const grid=parkingGrid(area);
  if (!grid) return;
  const {ux,uy,u,v,cols,rows}=grid;
  for (let i=start;i<writer.vertexCount;i++) {
    const x=writer.positions[3*i], y=-writer.positions[3*i+2];
    writer.data[4*i]=x*ux+y*uy-u;
    writer.data[4*i+1]=y*ux-x*uy-v;
    writer.data[4*i+2]=4000+rows;
    writer.data[4*i+3]=cols;
  }
  return grid;
}

// A near-circular mapped garden or grass polygon inside a one-way ring.
// Only add the bed when the road surrounds it on all sides at grade.
function islandPlan(area, roads) {
  if (area.rings.length!==1) return;
  const r=area.rings[0], n=r.length;
  if (n<16 || n>256) return;
  let x=0,y=0;
  for(let i=0;i<n;i+=2){ x+=r[i]; y+=r[i+1]; }
  x/=n/2; y/=n/2;
  let lo=Infinity,hi=0,turn=0;
  for(let i=0,j=n-2;i<n;j=i,i+=2){
    const dx=r[i]-x, dy=r[i+1]-y, d=Math.hypot(dx,dy);
    lo=Math.min(lo,d); hi=Math.max(hi,d);
    const cross=(r[j]-x)*dy-(r[j+1]-y)*dx;
    if (cross*turn<0) return;
    turn+=cross;
  }
  if (lo<2 || hi>32 || hi>lo*1.22 || !turn) return;
  let sectors=0,clearance=Infinity;
  for(const road of roads) {
    if (road.layer || road.flags & (RF.BRIDGE|RF.TUNNEL) || road.cls>ROAD.LINK) continue;
    const ring=road.cls<=ROAD.RESIDENTIAL && (road.flags & RF.ONEWAY);
    const half=(road.width||6)/2;
    for(let i=0;i<road.pts.length;i+=2){
      const dx=road.pts[i]-x,dy=road.pts[i+1]-y;
      const gap=Math.hypot(dx,dy)-half;
      if(gap<lo-0.1) return;
      clearance=Math.min(clearance,gap-hi);
      if(i) {
        const ax=road.pts[i-2]-x, ay=road.pts[i-1]-y;
        const vx=dx-ax, vy=dy-ay;
        const t=-(ax*vx+ay*vy)/(vx*vx+vy*vy);
        if(t>0 && t<1) {
          const dist=Math.hypot(ax+t*vx,ay+t*vy)-half;
          if(dist<lo-0.1) return;
          clearance=Math.min(clearance,dist-hi);
        }
      }
      if(ring && gap<hi+6) sectors|=1<<(Math.floor(Math.atan2(dy,dx)*4/Math.PI)&7);
    }
  }
  if(sectors!==255) return;
  return {x,y,lo,hi,r,turn,clearance};
}

// Public to Landscape without allocating any render buffers. Local metres.
export function islandInterior(area, roads) {
  if(area.cls!==AREA.GRASS && area.cls!==AREA.GARDEN) return;
  const plan=islandPlan(area,roads);
  if(plan) return {x:plan.x,y:plan.y,radius:plan.lo-0.45};
}

export function plantIsland(batch, area, roads, sample, detail) {
  const plan=islandPlan(area,roads);
  if(!plan) return;
  const {x,y,r,turn,hi}=plan,n=r.length;
  const w=batch.get('gnd.kerb');
  const bed=detail?17:5;
  const centre=w.vertex(x,y,sample(x,y)+0.29,0,1,0,0,0,bed);
  for(let k=0;k<n;k+=2) {
    const i=turn>0?k:n-2-k, a=r[i], b=r[i+1], h=sample(a,b);
    const dx=(a-x)/hi,dy=(b-y)/hi;
    w.vertex(a,b,h-0.09,dx,0,-dy,0,0,2);
    w.vertex(a,b,h+0.21,dx,0,-dy,0,0,2);
    w.vertex(a,b,h+0.21,0,1,0,0,0,2);
    w.vertex(a-0.27*dx,b-0.27*dy,h+0.21,0,1,0,0,0,2);
    w.vertex(a-0.27*dx,b-0.27*dy,h+0.21,0,1,0,0,0,bed);
  }
  for(let i=0;i<n;i+=2) {
    const a=centre+1+i/2*5,b=centre+1+((i+2)%n)/2*5;
    w.quad(a,b,b+1,a+1);
    w.quad(a+2,b+2,b+3,a+3);
    w.triangle(centre,a+4,b+4);
  }
  detail?.island(plan);
}
