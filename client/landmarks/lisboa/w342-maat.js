import { triangulateRings } from '../../ground/polygons.js';
import { bounds, quad, signedArea, triangle } from './geometry.js';

// The two plans diverge at the terrace and the access ramp. Cut both at
// identical stations, so the deck underside lands on the gallery surface
// wherever they overlap, even across a long diagonal of the triangulation.
function divide(poly,x,sign) {
  const clipped=[];
  poly.forEach((p,i)=>{
    const q=poly[(i+1)%poly.length];
    const a=sign*(p[0]-x), b=sign*(q[0]-x);
    if (a>=0) clipped.push(p);
    if (a*b<0) clipped.push([x,p[1]+(q[1]-p[1])*a/(a-b)]);
  });
  return clipped;
}

export function maat(g,[gallery,deck],height) {
  const {x0,w}=bounds(deck.points[0]);
  const n=[14,22,32,36][g.detail], pitch=w/n;
  const station=x=>Math.min(n-1,Math.max(0,Math.floor((x-x0)/pitch)));
  const level=i=>1.34+(height-1.34)*Math.sin(Math.PI*i/n)**1.43;
  function elevation(x) {
    const i=station(x), t=(x-x0)/pitch-i;
    return level(i)*(1-t)+level(i+1)*t;
  }
  for (const p of [gallery,deck]) {
    const upper=p===deck;
    const {points,indices}=triangulateRings(p.points.map(r=>r.flat()));
    for (let i=0;i<indices.length;i+=3) {
      const corners=indices.slice(i,i+3).map(k=>points[k]);
      if (signedArea(corners)>0) corners.reverse();
      const b=bounds(corners);
      for (let j=station(b.x0);j<=station(b.x1);j++) {
        const part=divide(divide(corners,x0+j*pitch,1),x0+(j+1)*pitch,-1);
        const top=part.map(([x,z])=>[x,elevation(x)-(upper ? 0 : .49),z]);
        for (let k=2;k<top.length;k++) {
          const face=[top[0],top[k-1],top[k]];
          triangle(g,'white',...face);
          if (upper) triangle(g,'concrete',...face.reverse().map(([x,y,z])=>[x,y-.55,z]));
        }
      }
    }
    for (const ring of p.points) ring.forEach(([x,z],i)=>{
      const [u,v]=ring[(i+1)%ring.length];
      const width=Math.hypot(u-x,v-z);
      const cuts=[0,1];
      for (let j=1;j<n;j++) {
        const t=(x0+j*pitch-x)/(u-x);
        if (t>0 && t<1) cuts.push(t);
      }
      cuts.sort((a,b)=>a-b);
      const water=!upper && ring===p.points[0] && (z+v)/2>4;
      for (let j=1;j<cuts.length;j++) {
        const a=cuts[j-1], b=cuts[j];
        const at=(t,y,d=0)=>[x+t*(u-x)+d*(v-z)/width,y,z+t*(v-z)-d*(u-x)/width];
        const top=t=>elevation(x+t*(u-x))-(upper ? 0 : .49);
        if (upper) {
          quad(g,'ceramic',at(a,top(a)-.55),at(b,top(b)-.55),at(b,top(b)),at(a,top(a)));
          continue;
        }
        const foot=t=>Math.min(3.75,top(t)*.43);
        quad(g,'concrete',at(a,0),at(b,0),at(b,.19),at(a,.19));
        const count=water && g.detail ? Math.ceil(width*(b-a)/1.82) : 1;
        for (let k=0;k<count;k++) {
          const l=a+(b-a)*k/count, r=a+(b-a)*(k+1)/count;
          const m=water && g.detail ? l+.067*(r-l) : l;
          if (m>l) quad(g,'concrete',at(l,.19),at(m,.19),at(m,foot(m)),at(l,foot(l)));
          quad(g,water ? 'glass' : 'white',at(m,.19),at(r,.19),at(r,foot(r)),at(m,foot(m)));
        }
        const rows=water ? [1,5,8,9][g.detail] : 1;
        const y=(t,k)=>foot(t)+(top(t)-foot(t))*k/rows;
        for (let k=0;k<rows;k++) {
          // Fold the tile course into the elevation and close both ends.
          const d=rows===1 ? 0 : Math.min(.09,width*(b-a)*.09);
          const A=at(a,y(a,k)), B=at(b,y(b,k));
          const C=at(b,y(b,k+1)), D=at(a,y(a,k+1));
          const inset=2*d/width;
          const e=at(a+inset,y(a+inset,k+.22),d), f=at(b-inset,y(b-inset,k+.22),d);
          if (d) {
            quad(g,'white',A,B,f,e);
            triangle(g,'ceramic',A,e,D);
            triangle(g,'ceramic',B,C,f);
          }
          quad(g,water ? 'ceramic' : 'white',d ? e : A,d ? f : B,C,D);
        }
      }
    });
  }
}
