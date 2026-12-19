import { quad, signedArea, solid, triangle } from './geometry.js';
import { walls, roof } from './w342-envelopes.js';
import { storey, hip } from './w342-complexes.js';
import { roofed } from './wave4-geometry.js';
import { doors, crest } from './w342-courts.js';
import { gradeStations, groundedBase, recordFooting, wallGrade } from './wall-terrain.js';
import { triangulateRings } from '../../ground/polygons.js';

// Nearest point on a surveyed wall line, used to seat a mural turret on
// the existing masonry without changing the survey ring or its grade.
function nearestStation(ring, [x,z]) {
  let best={d:Infinity};
  for(let i=0;i<ring.length;i++) {
    const a=ring[i],b=ring[(i+1)%ring.length];
    const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
    if(!len) continue;
    const t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(len*len)));
    const px=a[0]+dx*t,pz=a[1]+dz*t,d=Math.hypot(x-px,z-pz);
    if(d<best.d) best={d,x:px,z:pz,tx:dx/len,tz:dz/len};
  }
  return best;
}

// Emit a quad wound so its front face looks away from a point inside the
// volume. All new surfaces reuse the builder's existing material groups.
function facingQuad(g,key,a,b,c,d,inside) {
  const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2];
  const vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
  const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
  const mx=(a[0]+b[0]+c[0]+d[0])/4-inside[0];
  const my=(a[1]+b[1]+c[1]+d[1])/4-inside[1];
  const mz=(a[2]+b[2]+c[2]+d[2])/4-inside[2];
  if(nx*mx+ny*my+nz*mz>=0) quad(g,key,a,b,c,d);
  else quad(g,key,d,c,b,a);
}

function facingTri(g,key,a,b,c,inside) {
  const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2];
  const vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
  const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
  const mx=(a[0]+b[0]+c[0])/3-inside[0];
  const my=(a[1]+b[1]+c[1])/3-inside[1];
  const mz=(a[2]+b[2]+c[2])/3-inside[2];
  if(nx*mx+ny*my+nz*mz>=0) triangle(g,key,a,b,c);
  else triangle(g,key,c,b,a);
}

// Square mural turret rising from the wall walk inside the surveyed
// masonry thickness. Side arrow loops sit in framed stone surrounds; the
// cap is either a crenellated parapet or a hipped tiled pyramid.
function muralTurret(g,{cx,cz,tx,tz,base,half,stone,trim,dark,cap,mode}) {
  const nx=-tz,nz=tx;
  const P=(u,v,y)=>[cx+tx*u+nx*v,y,cz+tz*u+nz*v];
  const hp=half+.05,ho=half+.08;
  const yP=base+.32,yS=base+2.45,yT=base+2.85;
  const corners=[[-1,1],[1,1],[1,-1],[-1,-1]];
  function band(key,h,y0,y1) {
    const inside=[cx,(y0+y1)/2,cz];
    for(let i=0;i<4;i++) {
      const a=corners[i],b=corners[(i+1)%4];
      facingQuad(g,key,P(a[0]*h,a[1]*h,y0),P(b[0]*h,b[1]*h,y0),
        P(b[0]*h,b[1]*h,y1),P(a[0]*h,a[1]*h,y1),inside);
    }
  }
  band(trim,hp,base,yP);
  band(stone,half,yP,yS);
  band(trim,hp,yS,yT);
  // Framed arrow loops on the four shaft faces.
  const slitLo=yP+.64,slitHi=slitLo+1.0;
  const faces=[
    (s,o,y)=>P(s*half,o,y),
    (s,o,y)=>P(o,s*half,y),
    (s,o,y)=>P(s*half,-o,y),
    (s,o,y)=>P(-o,s*half,y),
  ];
  for(const face of faces) {
    const inside=[cx,(slitLo+slitHi)/2,cz];
    facingQuad(g,dark,face(-.12,half+.008,slitLo),face(.12,half+.008,slitLo),
      face(.12,half+.008,slitHi),face(-.12,half+.008,slitHi),inside);
    facingQuad(g,trim,face(-.33,half+.011,slitHi),face(.33,half+.011,slitHi),
      face(.33,half+.011,slitHi+.10),face(-.33,half+.011,slitHi+.10),inside);
    facingQuad(g,trim,face(-.33,half+.011,slitLo-.10),face(.33,half+.011,slitLo-.10),
      face(.33,half+.011,slitLo),face(-.33,half+.011,slitLo),inside);
  }
  if(mode==='crenel') {
    // Two merlons per side on the parapet band, flush with the cornice.
    const mh=yT+.58, w=Math.min(.17,half*.3), o0=hp, o1=hp-.22;
    for(let i=0;i<4;i++) {
      const inside=[cx,(yT+mh)/2,cz];
      for(const mid of [-.31,.31]) {
        const q=(t,o,y)=>{
          const s=mid+t;
          if(i===0) return P(s*half,o,y);
          if(i===1) return P(o,s*half,y);
          if(i===2) return P(s*half,-o,y);
          return P(-o,s*half,y);
        };
        facingQuad(g,stone,q(-w,o0,yT),q(w,o0,yT),q(w,o0,mh),q(-w,o0,mh),inside);
        facingQuad(g,stone,q(-w,o1,yT),q(-w,o0,yT),q(-w,o0,mh),q(-w,o1,mh),inside);
        facingQuad(g,stone,q(w,o0,yT),q(w,o1,yT),q(w,o1,mh),q(w,o0,mh),inside);
        facingQuad(g,stone,q(-w,o1,mh),q(w,o1,mh),q(w,o0,mh),q(-w,o0,mh),[cx,mh-1,cz]);
      }
    }
  } else {
    // Hipped tiled cap with a short stone finial.
    const ring=corners.map(([u,v])=>P(u*ho,v*ho,yT));
    const inside=[cx,yT-.6,cz];
    for(let i=0;i<4;i++) facingQuad(g,cap,ring[i],ring[(i+1)%4],
      P(corners[(i+1)%4][0]*hp,corners[(i+1)%4][1]*hp,yT),
      P(corners[i][0]*hp,corners[i][1]*hp,yT),[cx,yT+1,cz]);
    const apex=[cx,yT+.86,cz];
    for(let i=0;i<4;i++) facingTri(g,cap,ring[i],ring[(i+1)%4],apex,inside);
    const fb=Math.min(.16,half*.24);
    band(trim,fb,yT+.78,yT+.98);
    const tip=[cx,yT+1.20,cz];
    facingTri(g,trim,P(-fb,-fb,yT+.98),P(fb,-fb,yT+.98),tip,[cx,yT+.98,cz]);
    facingTri(g,trim,P(fb,-fb,yT+.98),P(fb,fb,yT+.98),tip,[cx,yT+.98,cz]);
    facingTri(g,trim,P(fb,fb,yT+.98),P(-fb,fb,yT+.98),tip,[cx,yT+.98,cz]);
    facingTri(g,trim,P(-fb,fb,yT+.98),P(-fb,-fb,yT+.98),tip,[cx,yT+.98,cz]);
  }
}

// Follow the mapped line and interpolate both ends of each sloping course.
// Width is the existing masonry width, independent of the LOD.
function curtain(g,p,key,width,h,feature) {
  const input=p.points[0], start=input[0], end=input.at(-1);
  const closed=Math.hypot(start[0]-end[0],start[1]-end[1])<.001;
  const ring=closed ? input.slice(0,-1) : input;
  const n=ring.length;
  const outside=signedArea(ring)>0 ? -1 : 1;
  const normal=(a,b)=>{
    const x=b[0]-a[0],z=b[1]-a[1],d=Math.hypot(x,z)||1;
    return [-z/d,x/d];
  };
  const corners=ring.map((a,i)=>{
    const prev=normal(ring[(i+n-1)%n],a),next=normal(a,ring[(i+1)%n]);
    const [u,v]=!closed && !i ? next : !closed && i===n-1 ? prev :
      [prev[0]+next[0],prev[1]+next[1]];
    const k=width*.5/Math.max(.01,Math.hypot(u,v));
    return s=>[a[0]+s*u*k,0,a[1]+s*v*k];
  });
  let first, last;
  for(let i=0;i<n-(closed ? 0 : 1);i++) {
    const j=(i+1)%n,a=corners[i],b=corners[j];
    const lines=[[-1,a,b],[1,a,b]].map(([s,p,q])=>[p(s),q(s)]);
    const stations=gradeStations(g,lines,()=>0);
    const at=(s,t,y)=>{
      const [from,to]=lines[(s+1)/2];
      return [from[0]+(to[0]-from[0])*t,y,from[2]+(to[2]-from[2])*t];
    };
    const topAt=({heights})=>(heights[0]+heights[1])/2+h;
    const t0=topAt(stations[0]),t1=topAt(stations.at(-1));
    const crown=t=>t0+(t1-t0)*t;
    const planar=stations.every(({t,heights})=>Math.max(...heights)+.35<crown(t));
    function section({t,heights}) {
      const top=planar ? crown(t) : topAt({heights});
      const lip=g.geographicElevation ? .16 : 0;
      return [at(-1,t,heights[0]-lip),at(1,t,heights[1]-lip),at(1,t,top),at(-1,t,top)];
    }
    const sections=stations.map(section);
    let low=sections[0];
    first??=low;
    if(planar) {
      const end=sections.at(-1);
      quad(g,key,low[2],end[2],end[3],low[3]);
      for(const s of [-1,1]) {
        const index=(s+1)/2;
        const polygon=stations.map(({t},k)=>[t,sections[k][index][1]]);
        polygon.push([1,t1],[0,t0]);
        const {points,indices}=triangulateRings([polygon.flat()]);
        for(let k=0;k<indices.length;k+=3) {
          const face=indices.slice(k,k+3).map(v=>points[v]);
          if((signedArea(face)>0)!==(s===1)) face.reverse();
          triangle(g,key,...face.map(([t,y])=>at(s,t,y)));
        }
      }
    }
    for(let m=1;m<stations.length;m++) {
      const high=sections[m];
      if(!planar) {
        quad(g,key,low[3],high[3],high[0],low[0]);
        quad(g,key,low[1],high[1],high[2],low[2]);
        quad(g,key,low[2],high[2],high[3],low[3]);
      }
      recordFooting(g,p.id,low[0],high[0],low[3][1],high[3][1]);
      recordFooting(g,p.id,low[1],high[1],low[2][1],high[2][1]);
      if(g.detail===2) {
        const index=outside===1 ? 2 : 3;
        const l=low[index],r=high[index];
        const n=Math.floor(Math.hypot(r[0]-l[0],r[2]-l[2])/4.6);
        for(let k=0;k<n;k++) {
          const merlon=(t,y)=>l.map((v,q)=>v+(r[q]-v)*(k+t)/n+(q===1 ? y : 0));
          const rect=[merlon(.2,0),merlon(.8,0),merlon(.8,.87),merlon(.2,.87)];
          quad(g,key,...(outside===1 ? rect : rect.reverse()));
        }
      }
      low=high;
    }
    last=low;
  }
  if(!closed && first) {
    quad(g,key,...first);
    quad(g,key,...last.toReversed());
  }
  if(g.detail===2 && feature?.at) {
    const st=nearestStation(ring,feature.at);
    if(Number.isFinite(st.x)) {
      const k=width*.5, nx=-st.tz, nz=st.tx;
      const top=(wallGrade(g,st.x+nx*k,st.z+nz*k)+wallGrade(g,st.x-nx*k,st.z-nz*k))/2+h;
      muralTurret(g,{...feature,cx:st.x,cz:st.z,tx:st.tx,tz:st.tz,base:top-.10});
    }
  }
}

// Stone chimney with a hipped tile cap, set on a ridge inside the plan.
function roofChimney(g, key, capKey, x, z, base, top, half) {
  const b = half * 1.28, c = b * .45, t = top + .18;
  quad(g, key, [x + half, base, z - half], [x - half, base, z - half],
    [x - half, top, z - half], [x + half, top, z - half]);
  quad(g, key, [x - half, base, z + half], [x + half, base, z + half],
    [x + half, top, z + half], [x - half, top, z + half]);
  quad(g, key, [x + half, base, z + half], [x + half, base, z - half],
    [x + half, top, z - half], [x + half, top, z + half]);
  quad(g, key, [x - half, base, z - half], [x - half, base, z + half],
    [x - half, top, z + half], [x - half, top, z - half]);
  quad(g, capKey, [x + b, top, z - b], [x - b, top, z - b], [x - c, t, z - c], [x + c, t, z - c]);
  quad(g, capKey, [x - b, top, z + b], [x + b, top, z + b], [x + c, t, z + c], [x - c, t, z + c]);
  quad(g, capKey, [x + b, top, z + b], [x + b, top, z - b], [x + c, t, z - c], [x + c, t, z + c]);
  quad(g, capKey, [x - b, top, z - b], [x - b, top, z + b], [x - c, t, z + c], [x - c, t, z - c]);
}

// Small square stone bellcote with a tiled pyramid cap.
function bellCote(g, x, z, base, top, half, key, capKey, openings) {
  const shoulder = top - (top - base) * .30;
  quad(g, key, [x + half, base, z - half], [x - half, base, z - half],
    [x - half, shoulder, z - half], [x + half, shoulder, z - half]);
  quad(g, key, [x - half, base, z + half], [x + half, base, z + half],
    [x + half, shoulder, z + half], [x - half, shoulder, z + half]);
  quad(g, key, [x + half, base, z + half], [x + half, base, z - half],
    [x + half, shoulder, z - half], [x + half, shoulder, z + half]);
  quad(g, key, [x - half, base, z - half], [x - half, base, z + half],
    [x - half, shoulder, z + half], [x - half, shoulder, z - half]);
  triangle(g, capKey, [x + half, shoulder, z - half], [x - half, shoulder, z - half], [x, top, z]);
  triangle(g, capKey, [x - half, shoulder, z + half], [x + half, shoulder, z + half], [x, top, z]);
  triangle(g, capKey, [x + half, shoulder, z + half], [x + half, shoulder, z - half], [x, top, z]);
  triangle(g, capKey, [x - half, shoulder, z - half], [x - half, shoulder, z + half], [x, top, z]);
  if (openings) {
    const o = half + .012, w = half * .42, lo = base + .28, hi = shoulder - .12;
    for (const s of [-1, 1]) {
      quad(g, 'dark', [x + s * o, lo, z - w], [x + s * o, lo, z + w],
        [x + s * o, hi, z + w], [x + s * o, hi, z - w]);
    }
  }
}

// Keep the entire crenellated parapet on the tower deck.
function tower(g,p,base,top,stone,trim,main=false) {
  const deck=top-.94;
  walls(g,p,f=>{
    const {w,rect}=f;
    if(!g.detail) return groundedBase(g,f,stone,p,base,top);
    const y=deck-(deck-base)*.36;
    groundedBase(g,f,stone,p,base,y);
    if(w>2.65 && g.detail) f.bays(stone,'dark',trim,y,y+1.91,3.8,.18,g.detail===2 ? .46 : 0);
    else rect(stone,0,w,y,y+1.91);
    rect(stone,0,w,y+1.91,deck-.58);
    rect(trim,0,w,deck-.58,deck);
    if(w<1.38) return;
    const n=Math.max(1,Math.floor(w/(main ? 2 : 2.45)));
    for(let j=0;j<n;j++) {
      const l=(j+.26)*w/n,r=(j+.74)*w/n;
      rect(stone,l,r,deck,top);
      if(g.detail<2) continue;
      const d=Math.min(.29,w/n*.11);
      const outline=t=>[f.point(l,deck,t),f.point(r,deck,t),f.point(r,top,t),f.point(l,top,t)];
      const a=outline(0),b=outline(d);
      quad(g,stone,...b.toReversed());
      for(let k=1;k<4;k++) quad(g,stone,a[k],b[k],b[(k+1)%4],a[(k+1)%4]);
    }
  });
  roof(g,p,trim,g.detail ? deck : top);
}

function range(g,p,base,height,key,trim,front=-1) {
  const t=base+height;
  walls(g,p,f=>{
    const {w,rect}=f;
    if(!g.detail) return groundedBase(g,f,key,p,base,t);
    if(f.i===front) {
      groundedBase(g,f,trim,p,base,base+.43);
      doors(g,f,key,trim,w>24 ? 3 : 1,base+.43,t-.54,.74);
      rect(trim,0,w,t-.54,t);
    } else {
      groundedBase(g,f,key,p,base,base+height*.41);
      f.bays(key,'dark',trim,base+height*.41,t-.88,5.4,.42,g.detail===2 ? .37 : 0);
      rect(trim,0,w,t-.88,t);
    }
  });
  roofed(g,p,trim,'tile',t,.24,Math.min(3.43,height*.33));
}

function datum(g,p,fallback=0) {
  const [x,z]=p.at;
  const heights=p.points[0].map(([u,v])=>wallGrade(g,u,v,fallback)).sort((a,b)=>a-b);
  return wallGrade(g,x,z,heights[Math.floor(heights.length/2)]);
}

// This narrow stone range shares its hillside alignment with the Cerca
// Fernandina. Keep the two faces and the coping on the sloping footprint.
function hillsideRange(g,p,height) {
  const crown=[];
  walls(g,p,f=>{
    const tail=f.point(0,0), head=f.point(f.w,0);
    const panel=gradeStations(g,[[tail,head]],()=>0).map(({t,heights:[datum]})=>({
      low:f.point(t*f.w,datum-(g.geographicElevation ? .16 : 0)),
      high:f.point(t*f.w,datum+height),
    }));
    crown.push(...panel.slice(0,-1).map(({high:[x,,z]})=>[x,z]));
    for(let i=1;i<panel.length;i++) {
      const a=panel[i-1],b=panel[i];
      quad(g,'sandstone',a.low,b.low,b.high,a.high);
      recordFooting(g,p.id,a.low,b.low,a.high[1],b.high[1]);
    }
  });
  if(crown.length>=3) roof(g,{points:[crown]},'sandstone',(x,z)=>wallGrade(g,x,z)+height);
}

export function sesimbra(g,parts,h) {
  const [church,outer,inner,keep,ruin,bell,...houses]=parts;
  curtain(g,outer,'sandstone',1.25,5.2);
  curtain(g,inner,'sandstone',1.25,5.2);
  range(g,church,0,7.36,'white','sandstone',4);
  const base=g.geographicElevation ? -1.45 : 0;
  tower(g,keep,datum(g,keep),h,'sandstone','white',true);
  if(g.geographicElevation) {
    const y=datum(g,ruin,base), top=y+3.93;
    walls(g,ruin,f=>groundedBase(g,f,'sandstone',ruin,y,top));
    roof(g,ruin,'sandstone',top);
  } else solid(g,ruin,'sandstone',base,3.93);
  for(const p of houses) range(g,p,datum(g,p,base),4.27,'white','sandstone');
  walls(g,bell,f=>{
    f.rect('white',0,f.w,base,7.52);
    doors(g,f,'white','sandstone',1,7.52,10.36,.41);
    f.rect('sandstone',0,f.w,10.36,10.72);
  });
  roof(g,bell,'tile',10.72);
  hip(g,-19.23,-12.63,-13.64,-8.04,10.72,12.71);
}

export function palmela(g,parts,h) {
  for(const p of parts) {
    if(p.role==='wall') curtain(g,p,'sandstone',1.42,5.1,
      p.id===1098963374 ? {at:[9.56,-79.08],half:.50,stone:'sandstone',trim:'granite',
        dark:'dark',cap:'tile',mode:'roof'} : null);
    if(p.role==='keep') tower(g,p,0,h,'granite','sandstone',true);
    if(p.role==='tower') {
      const y=datum(g,p);
      tower(g,p,y,y+12,'sandstone','granite');
    }
    if(p.role==='rampart') {
      walls(g,p,f=>groundedBase(g,f,'sandstone',p,0,5.68));
      solid(g,p,'granite',5.68,.52);
    }
    if(p.role==='house') {
      const y=datum(g,p);
      range(g,p,y,6.64,'sandstone','granite');
      const ridge=y+6.64+.24+Math.min(3.43,6.64*.33);
      for(const [x,z] of p.id===1098963366 ? [[-24.3,23.1]] :
        p.id===1098963369 ? [[-40.9,17]] : []) {
        roofChimney(g,'granite','tile',x,z,ridge-.75,Math.min(21.4,ridge+.88),.4);
      }
    }
    if(p.role==='church') {
      const y=datum(g,p);
      range(g,p,y,10.6,'sandstone','granite',0);
      walls(g,p,f=>{if(!f.i) crest(g,f,12.42,y+10.84,y+15.77,'sandstone','granite',false);});
      const ridge=y+10.6+.24+3.43;
      bellCote(g,-37.5,-88.1,Math.min(20.1,ridge-.35),Math.min(21.6,ridge+2.05),.62,
        'sandstone','tile',g.detail>0);
    }
  }
}

export function jorge(g,parts,h) {
  for(const p of parts) {
    if(p.role==='rampart') {
      const t=p===parts[0] ? 11.35 : p.h ?? 10.1;
      walls(g,p,f=>{
        if(!g.detail || (g.geographicElevation && f.w<.7)) return groundedBase(g,f,'sandstone',p,0,t);
        groundedBase(g,f,'sandstone',p,0,t-.65);
        f.rect('granite',0,f.w,t-.65,t);
        if(f.outer && g.detail) {
          const n=Math.floor(f.w/(p===parts[0] ? 2.63 : g.detail===2 ? 3.6 : 7.5));
          for(let k=0;k<n;k++) f.rect('sandstone',(k+.2)*f.w/n,(k+.8)*f.w/n,t,t+.87);
        }
      });
      roof(g,p,'sandstone',t);
    }
    if(p.role==='wall') curtain(g,p,'granite',1.7,p.h ?? 5.2,
      p.id===83388539 ? {at:[-46.68,-38.72],half:.62,stone:'sandstone',trim:'granite',
        dark:'dark',cap:'granite',mode:'crenel'} : null);
    if(p.role.startsWith('tower')) {
      const t=p.id===246379169 ? 13 : p.role==='towerBase' ? 9.1 :
        p.role==='towerLow' ? 7.8 : p.id===-19072290 ? h : 18+(Math.abs(p.id)%4)*1.25;
      const foot=p.role==='towerBase' || p.role==='towerLow' ? datum(g,p) : 0;
      tower(g,p,foot,t+foot,'sandstone','granite',p.id===-19072290);
    }
    if(p.id===-19072295) hillsideRange(g,p,p.h ?? 10);
    else if(p.role==='house') {
      const y=datum(g,p);
      range(g,p,y,p.h ? p.h-2.6 : 6.28,'sandstone','granite');
      if(g.detail && p.id===168984058) {
        const ridge=y+6.28+.24+Math.min(3.43,6.28*.33);
        roofChimney(g,'granite','tile',-5.6,99.1,ridge-.85,Math.min(23.7,ridge+.8),.42);
      }
    }
    if(p.role==='gate') {
      const y=datum(g,p), top=y+6.46;
      walls(g,p,f=>{
        if(f.w>4 && g.detail===2) {
          const opening=Math.min(1.92,f.w*.31);
          doors(g,f,'granite','sandstone',1,y,top,.24);
          if(g.geographicElevation) {
            groundedBase(g,f,'granite',p,y,y,0,f.w/2-opening);
            groundedBase(g,f,'granite',p,y,y,f.w/2+opening,f.w);
          }
        } else groundedBase(g,f,'granite',p,y,top);
        if(g.detail && f.w>=1.2) {
          const n=Math.floor(f.w/1.7);
          for(let k=0;k<n;k++) f.rect('granite',(k+.2)*f.w/n,(k+.8)*f.w/n,top,top+.58);
        }
      });
      roof(g,p,'sandstone',top);
    }
  }
}
