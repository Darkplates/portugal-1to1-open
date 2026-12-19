import { ARCH, PT, RF, ROAD } from '../../shared/enums.js';
import { accessibleLots, otherParking, fuelWays } from './forecourt-tags.js';

// Kerb styles 17..23 use the existing opaque vertex channel. Coordinates
// are east, north, elevation. Winding is counterclockwise from above.
function face(w,a,b,c,d,style) {
  w.styledQuad(a,b,c,d,style,false,1e-6);
}

function frame(x,y,ux,uy,sample) {
  return (u,v,lift)=>{
    const a=x+ux*u-uy*v,b=y+uy*u+ux*v;
    return [a,b,sample(a,b)+lift];
  };
}

function slab(w,at,l,r,b,t,z,style) {
  face(w,at(l,b,z),at(r,b,z),at(r,t,z),at(l,t,z),style);
}

// Narrow bevels catch the light even with the long faces in shadow.
function block(w,at,l,r,b,t,base,height,bevel,top) {
  const loop=(e,z)=>[at(l+e,b+e,z),at(r-e,b+e,z),at(r-e,t-e,z),at(l+e,t-e,z)];
  const low=loop(0,base),mid=loop(0,height-bevel),high=loop(bevel,height);
  for(let i=0;i<4;i++) {
    const j=(i+1)%4;
    face(w,low[i],low[j],mid[j],mid[i],18);
    face(w,mid[i],mid[j],high[j],high[i],top);
  }
  face(w,...high,top);
}

// Index the segments once per tile. The same bins serve stops and pumps.
function roadLookup(tile) {
  const bins=new Map();
  const key=(a,b)=>a*65536+b;
  for(const road of tile.roads??[]) {
    if(road.layer || road.flags&(RF.BRIDGE|RF.TUNNEL) || road.cls>ROAD.SERVICE) continue;
    const r=(road.width||5)*0.5+1.3,p=road.pts;
    for(let i=2;i<p.length;i+=2) {
      const l=Math.max(0,Math.floor((Math.min(p[i],p[i-2])-r)/16));
      const b=Math.max(0,Math.floor((Math.min(p[i+1],p[i-1])-r)/16));
      const right=Math.min(32,Math.floor((Math.max(p[i],p[i-2])+r)/16));
      const top=Math.min(32,Math.floor((Math.max(p[i+1],p[i-1])+r)/16));
      const segment={road,i};
      for(let u=l;u<=right;u++)for(let v=b;v<=top;v++) {
        const k=key(u,v);
        if(!bins.has(k)) bins.set(k,[]);
        bins.get(k).push(segment);
      }
    }
  }
  return (x,y)=>bins.get(key(Math.floor(x/16),Math.floor(y/16)))??[];
}
function nearRoad(tile,x,y,margin,state={}) {
  const lookup=state.lookup??=roadLookup(tile);
  for(const {road,i} of lookup(x,y)) {
    const r=(road.width||5)*0.5+margin,p=road.pts;
    const a=p[i-2]-x,b=p[i-1]-y;
    if((a>r && p[i]-x>r)||(a< -r && p[i]-x< -r)||
       (b>r && p[i+1]-y>r)||(b< -r && p[i+1]-y< -r)) continue;
    const dx=p[i]-p[i-2],dy=p[i+1]-p[i-1];
    const f=Math.min(1,Math.max(0,-(a*dx+b*dy)/(dx*dx+dy*dy||1)));
    if((a+dx*f)**2+(b+dy*f)**2<r*r) return true;
  }
  return false;
}

// Use the fractional width byte for an offset of up to 63 stalls.
// Check the whole accessible pair, including the transfer aisle.
function firstClearPair(tile,{ux,uy,u,v,cols},state) {
  const at=frame(u*ux-v*uy,u*uy+v*ux,ux,uy,()=>0);
  for(let col=0;col<Math.min(cols-1,64);col++) {
    let clear=true;
    for(const a of [0.35,2.5,4.65])for(const b of [0.35,2.5,4.65]) {
      const [x,y]=at(col*2.5+a,b,0);
      if(nearRoad(tile,x,y,0.44,state)) clear=false;
    }
    if(clear) return col;
  }
  return -1;
}

function stops(batch,sample,grid,reserved,state) {
  const {ux,uy,u,v,cols,rows}=grid;
  const at=frame(u*ux-v*uy,u*uy+v*ux,ux,uy,sample);
  for(let row=0;row<rows;row++) for(let col=0;col<cols;col++) {
    if(!state.left) return;
    if(reserved>=0 && !row && col===reserved+1) continue;
    const a=col*2.5+(!row && col===reserved?1.8:1.25),b=row*10.5+4.31;
    const [x,y]=at(a,b,0);
    if(nearRoad(batch.tile,x,y,0.96,state)) continue;
    const w=batch.get('gnd.kerb');
    slab(w,at,a-0.91,a+0.91,b-0.21,b+0.17,0.047,10);
    block(w,at,a-0.83,a+0.83,b-0.105,b+0.105,0.024,0.192,0.045,19);
    state.left--;
  }
}

function rim(batch,sample,{x,y,r,turn,clearance}) {
  const w=batch.get('gnd.kerb');
  const width=Math.min(2.1,clearance-0.14);
  if(width<0.08) return;
  const point=(i,d,h)=>{
    const k=turn>0?i:r.length-2-i;
    const a=r[k]-x,b=r[k+1]-y;
    const scale=1+d/Math.hypot(a,b);
    const e=x+a*scale,n=y+b*scale;
    return [e,n,sample(e,n)+h];
  };
  for(let i=0;i<r.length;i+=2) {
    const j=(i+2)%r.length;
    const band=(l,u,z,h,style)=>face(w,point(i,l,z),point(i,u,h),point(j,u,h),point(j,l,z),style);
    const edge=Math.min(width*0.49,0.23);
    band(-0.02,edge,0.21,0.21,19);
    band(edge,edge+0.026,0.21,0.082,18);
    band(edge+0.026,width,0.082,0.061,20);
    if(width>0.72) band(width-0.18,width-0.055,0.079,0.079,14);
  }
}

function canopy(b) {
  const p=b.ring;
  if(!p || p.length<8 || b.holes?.length) return;
  let ux=0,uy=0,len=0;
  for(let i=0,j=p.length-2;i<p.length;j=i,i+=2) {
    const dx=p[i]-p[j],dy=p[i+1]-p[j+1],d=dx*dx+dy*dy;
    if(d>len){ux=dx;uy=dy;len=d;}
  }
  if(len<9) return;
  ux/=Math.sqrt(len);uy/=Math.sqrt(len);
  let l=Infinity,r=-Infinity,bottom=Infinity,t=-Infinity,area=0;
  for(let i=0,j=p.length-2;i<p.length;j=i,i+=2) {
    const u=p[i]*ux+p[i+1]*uy,v=p[i+1]*ux-p[i]*uy;
    l=Math.min(l,u);r=Math.max(r,u);bottom=Math.min(bottom,v);t=Math.max(t,v);
    area+=p[j]*p[i+1]-p[j+1]*p[i];
  }
  const u=(l+r)/2,v=(bottom+t)/2,a=(r-l)/2,c=(t-bottom)/2;
  if(a<3 || c<2.1 || a>22 || c>17 || Math.abs(area)<6.4*a*c) return;
  return {x:u*ux-v*uy,y:u*uy+v*ux,ux,uy,a,c};
}

export function stationPlans(tile) {
  const stations=[];
  const fuels=(tile.points??[]).filter(p=>p.kind===PT.FUEL);
  const yards=(tile.areas??[]).filter(a=>fuelWays.has(a.id));
  const sources=[...fuels];
  for(const yard of yards) {
    const centre=canopy({ring:yard.rings[0]});
    if(centre) sources.push({...centre,id:yard.id});
  }
  const used=new Set();
  for(const b of tile.buildings??[]) {
    const tagged=fuelWays.has(b.id);
    if(b.archetype!==ARCH.ROOF_ONLY || (!sources.length && !tagged)) continue;
    const plan=canopy(b);
    if(!plan) continue;
    let dist=Infinity,nearest;
    for(const p of sources) {
      const dx=p.x-plan.x,dy=p.y-plan.y;
      const d=Math.hypot(Math.max(0,Math.abs(dx*plan.ux+dy*plan.uy)-plan.a),
        Math.max(0,Math.abs(dy*plan.ux-dx*plan.uy)-plan.c));
      if(d<dist){dist=d;nearest=p;}
    }
    if(!tagged && dist>5) continue;
    used.add(nearest);
    stations.push({...plan,id:b.id,roof:true});
  }
  for(const p of sources) {
    if(used.has(p)||stations.some(s=>Math.hypot(s.x-p.x,s.y-p.y)<15)) continue;
    if(nearRoad(tile,p.x,p.y,1.3)) continue;
    stations.push({x:p.x,y:p.y,ux:p.ux??1,uy:p.uy??0,a:4,c:3,id:p.id,roof:false});
  }
  return stations;
}

function fuel(batch,sample,state) {
  for(const {x,y,ux,uy,a,c,roof} of stationPlans(batch.tile)) {
    const at=frame(x,y,ux,uy,sample);
    const margin=roof?2.45:0.8;
    const radius=Math.hypot(a+margin,c+margin);
    if(Math.min(x,y,batch.tile.size-x,batch.tile.size-y)<radius) continue;
    const heights=[at(-a,-c,0),at(a,-c,0),at(a,c,0),at(-a,c,0)].map(p=>p[2]);
    if(Math.max(...heights)-Math.min(...heights)>2.6) continue;
    const w=batch.get('gnd.kerb');
    // Drape each layer on the same grid so the opaque footprint cannot
    // cut through the apron on a change of slope.
    const grid=d=>{
      const n=Math.ceil(2*d/2.5);
      return [-d-margin,...Array.from({length:n+1},(_,i)=>d*(2*i/n-1)),d+margin];
    };
    const xs=grid(a),ys=grid(c);
    for(let i=1;i<xs.length;i++)for(let j=1;j<ys.length;j++) {
      const shade=roof && i>1 && i<xs.length-1 && j>1 && j<ys.length-1;
      slab(w,at,xs[i-1],xs[i],ys[j-1],ys[j],0.092,shade?22:21);
    }
    const n=Math.max(1,Math.floor(a/3.15)),span=Math.min(2.9,c-0.6);
    for(let i=0;i<n;i++) {
      const u=(i+0.5)*2*a/n-a;
      const [e,k]=at(u,0,0);
      // PT.FUEL has an existing prop with its own plinth and pumps.
      if(batch.tile.points?.some(p=>p.kind===PT.FUEL && Math.hypot(p.x-e,p.y-k)<4.1)) continue;
      if(nearRoad(batch.tile,e,k,0.48,state)) continue;
      slab(w,at,u-0.86,u+0.86,-span-0.32,span+0.32,0.126,10);
      block(w,at,u-0.63,u+0.63,-span,span,0.055,0.28,0.066,19);
      block(w,at,u-0.33,u+0.33,-0.65,0.65,0.28,1.39,0.05,23);
    }
  }
}

export function forecourts(batch,sample) {
  const state={left:192};
  return {
    skip:area=>otherParking.has(area.id),
    parking(writer,start,area,grid) {
      if(!grid || start===writer.vertexCount) return;
      const reserved=accessibleLots.has(area.id)?firstClearPair(batch.tile,grid,state):-1;
      if(reserved>=0) for(let i=start;i<writer.vertexCount;i++) {
        writer.data[i*4+2]+=0.25;
        writer.data[i*4+3]+=reserved/128;
      }
      stops(batch,sample,grid,reserved,state);
    },
    island(info) { if(info) rim(batch,sample,info); },
    fuel:()=>fuel(batch,sample,state)
  };
}
