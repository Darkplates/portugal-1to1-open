import { cap, quad, solid, TAU } from './geometry.js';
import { soffit } from './wave4-geometry.js';
import { walls } from './w342-envelopes.js';
import { recordFooting, wallGrade } from './wall-terrain.js';
import { recessedCourse } from './w342-relief.js';

// Both surveyed bowls are star-shaped about the pitch. Intersect the actual
// boundary so that even the diagonal pylons land on the concourse.
function ray(ring, angle) {
  const x = Math.cos(angle), z = Math.sin(angle);
  for (let i=0;i<ring.length;i++) {
    const [a,b]=ring[i], [c,d]=ring[(i+1)%ring.length];
    const det=x*(d-b)-z*(c-a);
    if (Math.abs(det)<1e-8) continue;
    const t=(z*a-x*b)/det;
    const r=(a*d-b*c)/det;
    if (r>0 && t>=-1e-8 && t<=1+1e-8) return r;
  }
  throw new Error('Invalid stadium boundary');
}

export function stadium(g,parts,h,palette,isLuz) {
  const [outer,hole]=parts[0].points;
  const { wall, seats, glass, turf }=palette;
  const deck=isLuz ? 22.9 : 23.7, canopy=isLuz ? 31.7 : 32.2;
  walls(g,{id:parts[0].id,points:[outer]},face=>{
    const {i,w,rect,bays}=face;
    const gate=i%4===0;
    rect(wall,0,w,0,.32);
    bays(wall,'iron',seats,.32,4.35,5,gate ? .81 : .5,.41,3);
    rect(seats,0,w,4.35,5.22);
    for (let level=0;level<3;level++) {
      const y=5.22+level*5.25;
      const panel=isLuz ? wall : (i+level)%3===0 ? glass : seats;
      if(!isLuz && gate && w>3.5) {
        recessedCourse(g,face,{wall:seats,lining:'iron',sill:y+.3,
          head:y+.92,margin:.48,depth:.24});
        rect(seats,0,w,y,y+.3);
        rect(panel,0,w,y+.92,y+1.18);
      } else rect(panel,0,w,y,y+1.18);
      bays(wall,'iron',wall,y+1.18,y+4.75,5.8,.82,.39,2);
      rect(wall,0,w,y+4.75,y+5.25);
    }
    rect(seats,0,w,20.97,deck);
  });
  const point=(angle,f,y)=>{
    const r=ray(outer,angle)*f;
    return [r*Math.cos(angle),y,r*Math.sin(angle)];
  };
  // Preserve all vertices of both measured rings at the two ends of the bowl.
  const angles=[...new Set([...outer,...hole].map(([x,z])=>Math.atan2(z,x)))].sort((a,b)=>b-a);
  const rows=g.detail ? 12 : 4;
  const sections=angles.map(a=>{
    const r=ray(outer,a), start=ray(hole,a)/r;
    const at=(f,y)=>[r*f*Math.cos(a),y,r*f*Math.sin(a)];
    const section=[at(1,deck),at(.926,deck),at(.926,25.9)];
    for (let i=rows;i>0;i--) {
      const f=start+(.926-start)*(i-1)/rows;
      section.push(at(f,2.1+23.8*i/rows),at(f,2.1+23.8*(i-1)/rows));
    }
    const foot=at(start,0);
    if(isLuz && g.geographicElevation)
      foot[1]=Math.min(2.1,wallGrade(g,foot[0],foot[2])-.16);
    section.push(foot);
    return section;
  });
  sections.forEach((s,i)=>{
    const next=sections[(i+1)%sections.length];
    for (let j=0;j<s.length-1;j++) {
      const aisle=j<2 || j===rows+2 || i%13===0;
      quad(g,aisle ? wall : seats,s[j],next[j],next[j+1],s[j+1]);
      if(isLuz && g.geographicElevation && j===s.length-2)
        recordFooting(g,parts[0].id,s[j+1],next[j+1],s[j][1],next[j][1],
          s[j+1][1]===s[j][1] || next[j+1][1]===next[j][1]);
    }
  });
  solid(g,parts.find(p=>p.role==='pitch'),turf,0,.17);
  cap(g,wall,[outer,hole],canopy);
  soffit(g,{points:[outer,hole]},wall,canopy-.52);
  // Return the underside and fascia to the same perimeter and opening.
  for (const ring of [outer,hole]) {
    ring.forEach(([x,z],i)=>{
      const [u,v]=ring[(i+1)%ring.length];
      quad(g,seats,[x,canopy-.52,z],[u,canopy-.52,v],[u,canopy,v],[x,canopy,z]);
    });
  }
  const count=g.detail ? 36 : 20;
  for (let i=0;i<count;i++) {
    const a=TAU*i/count;
    const foot=point(a,.96,deck), head=point(a,.96,canopy);
    const tip=point(a,.77,canopy);
    g.beam(wall,foot,head,.69,.69);
    g.beam(glass,foot,tip,.38,.38);
    if (g.detail) g.beam('iron',head,point(a+TAU/count,.96,deck),.2,.2);
  }
  for (let i=0;i<4;i++) {
    const a=Math.PI/4+i*Math.PI/2;
    if (isLuz) {
      // Four red arches, each springing from two points on the roof ring.
      const segments=g.detail ? 18 : 8;
      const arc=[];
      for (let j=0;j<=segments;j++) {
        const t=j/segments, angle=a+t*Math.PI/2;
        const y=canopy+(h-canopy-.8)*Math.sin(Math.PI*t);
        const p=point(angle,.905,y);
        arc.push(p);
        if (j && j<segments) g.beam('iron',p,point(angle,.785,canopy),.19,.19);
      }
      g.chain('red',arc,.8,.8,true);
    } else {
      const tip=point(a,.98,h-.30);
      g.beam('yellow',point(a,.947,deck),tip,1.35,1.35,true);
      for (const sign of [-1,1]) {
        g.beam('yellow',tip,point(a+sign*.46,.79,canopy),.32,.32,true);
        if (g.detail) g.beam('iron',tip,point(a+sign*.22,.76,canopy),.16,.16);
      }
    }
  }
}
