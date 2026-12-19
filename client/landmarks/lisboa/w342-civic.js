import { bounds, one, quad, series, SIDES, solid } from './geometry.js';
import { walls, roof } from './w342-envelopes.js';
import { frustum, ringAt, soffit } from './wave4-geometry.js';
import { groundedBase, wallGrade } from './wall-terrain.js';
import { inPolygon } from '../../engine/collision.js';
import { recessedCourse } from './w342-relief.js';

// Keep the steps in the thickness of the entrance bay. The landing meets
// the door and the top of each riser is the next tread's starting height.
function entrance(g, { w, point, rect }, count) {
  const jamb = .65, depth = 3.4, rise = 1.4;
  for (const [a,b] of [[0,jamb],[w-jamb,w]]) rect('concrete',a,b,0,9.4);
  const steps = g.detail ? 8 : 3;
  for (let i=0; i<steps; i++) {
    const y = rise*i/steps, top = rise*(i+1)/steps;
    const d = depth*i/steps, back = depth*(i+1)/steps;
    rect('concrete',jamb,w-jamb,y,top,d);
    quad(g,'concrete',point(jamb,top,d),point(w-jamb,top,d),
      point(w-jamb,top,back),point(jamb,top,back));
  }
  for (const x of [jamb,w-jamb]) {
    const side = [point(x,0),point(x,0,depth),point(x,8.7,depth),point(x,8.7)];
    quad(g,'white',...(x===jamb ? side : side.reverse()));
  }
  quad(g,'white',point(jamb,8.7),point(jamb,8.7,depth),point(w-jamb,8.7,depth),point(w-jamb,8.7));
  const pitch = (w-2*jamb)/count;
  for (let i=0; i<count; i++) {
    const x = jamb+pitch*i;
    rect('dark',x,x+pitch,rise,4.35,depth);
    rect('concrete',x,x+pitch,4.35,4.63,depth);
    rect('dark',x,x+pitch,4.63,8.7,depth);
    if (g.detail) {
      const centre = point(x+pitch/2,4.63,depth-.06);
      g.box('concrete',...centre,.09,4.07,.14);
    }
    if (i) {
      const a=point(x,1.4,depth-.23);
      g.box('white',...a,.38,7.3,.48);
    }
  }
  rect('white',jamb,w-jamb,8.7,9.4);
}

// Narrow raised capitals on the upper block. The back of each stroke
// intersects the lintel by 1 cm, within the setback from the main facade.
function inscription(g) {
  const strokes={
    I:'1014', N:'04002420', S:'200002222404', T:'0020 1014', U:'00042420',
    O:'0020240400', P:'0400202202', E:'20000424 0222', R:'0400202202 1224',
    C:'20000424',
  };
  const title='INSTITUTO SUPERIOR TÉCNICO';
  for (const [j,letter] of [...title].entries()) {
    if (letter===' ') continue;
    const x=(j-(title.length-1)/2)*.61;
    const at=(u,v)=>[x+(u-1)*.172,13.47-v*.105,27.522];
    for (const path of strokes[letter==='É' ? 'E' : letter].split(' ')) {
      for (let k=2;k<path.length;k+=2) {
        g.beam('dark',at(+path[k-2],+path[k-1]),at(+path[k],+path[k+1]),.058,.064);
      }
    }
    if (letter==='É') g.beam('dark',at(.8,-.52),at(1.48,-1.16),.05,.064);
  }
}

export function tecnico(g,parts,h) {
  const hall=one(parts,'central');
  roof(g,hall,'concrete',9.4);
  walls(g,hall,face=>{
    const {outer,i,w,rect,bays}=face;
    if (outer && i>=11 && i<=14) return entrance(g,face,2);
    rect('concrete',0,w,0,1.25);
    for (const y of [1.25,5.05]) {
      bays('white','dark','concrete',y,y+2.55,5.1,.68,.42,2);
      rect('concrete',0,w,y+2.55,y+2.76);
      rect('white',0,w,y+2.76,y+3.8);
    }
    if (g.detail) recessedCourse(g,face,{wall:'concrete',lining:'concrete',sill:8.85,head:9.4,margin:.4,depth:.28});
    else rect('concrete',0,w,8.85,9.4);
  });
  const upper={points:[ringAt(0,19.5,37,16)]};
  walls(g,upper,({w,rect,bays})=>{
    rect('white',0,w,9.4,10.05);
    bays('white','dark','concrete',10.05,12.92,5.3,.56,.62,2);
    rect('white',0,w,12.92,h-.35);
    rect('concrete',0,w,h-.35,h);
  });
  roof(g,upper,'concrete',h);
  if (g.detail>=2) inscription(g);
}

export function amoreiras(g,[mall,...towers],h) {
  const [podium,...holes]=mall.points.map(ring=>ring.flat());
  roof(g,mall,'concrete',10.2);
  walls(g,mall,({w,rect,bays})=>{
    rect('concrete',0,w,0,.4);
    bays('pink','glass','concrete',.4,4.5,6.8,.73,.45,2);
    rect('blue',0,w,4.5,5.2);
    if(g.geographicElevation && w<3.35) rect('concrete',0,w,5.2,10.2);
    else {
      bays('concrete','glass','pink',5.2,9.4,5.5,.8,.21,1);
      rect('pink',0,w,9.4,10.2);
    }
  });
  for (const [index,tower] of towers.entries()) {
    const {x,z,w,d}=bounds(tower.points[0]);
    const shoulder=h-(index===0 ? 14.7 : 18.6);
    const top=index===1 ? h-2.5 : h;
    const floors=g.detail ? 15 : 6;
    const pitch=(shoulder-10.2)/floors;
    roof(g,tower,'blue',shoulder);
    walls(g,tower,face=>{
      const {w:span,rect,bays}=face;
      if(g.geographicElevation) {
        for(const [a,b] of exposedTowerSpans(face,podium,holes)) {
          groundedBase(g,face,'concrete',tower,0,0,a,b);
          rect('glass',a,b,0,10.2);
        }
      } else rect('glass',0,span,0,10.2);
      for (let k=0;k<floors;k++) {
        const y=10.2+k*pitch;
        rect(k===floors-1 ? 'pink':'concrete',0,span,y,y+.24);
        if (span>6 && g.detail) bays('blue','glass','concrete',y+.24,y+pitch,8,.95,.12,2);
        else rect('glass',0,span,y+.24,y+pitch);
      }
    });
    // Paired stepped fins grow out of the surveyed roof, with contrasting
    // shoulders below the smaller central crown.
    const crown=top-shoulder;
    for (const side of SIDES) {
      const u=x+side*w*.295;
      frustum(g,'blue',u,z,shoulder,w*.196,d*.62,crown*.26,.91);
      frustum(g,'pink',u,z,shoulder+crown*.26,w*.178,d*.56,crown*.15,.83);
      for (const end of SIDES) {
        const a=[u,shoulder+crown*.37,z+end*d*.18];
        const b=[x+side*w*.115,top-4.1,z+end*d*.11];
        g.beam('pink',a,b,1.42,1.42);
        if (g.detail) g.beam('concrete',[a[0],shoulder+1,a[2]],b,.42,.42);
      }
    }
    g.box('blue',x,shoulder,z,w*.34,crown-5,d*.41);
    g.box('pink',x,top-5,z,w*.39,1.45,d*.46);
    for (const side of SIDES) {
      const u=x+side*w*.092;
      frustum(g,'blue',u,z,top-3.55,w*.143,d*.32,3.55,.61);
      if (g.detail) for (const end of SIDES) for (const dx of series(5,-2,1)) {
        g.box('concrete',u+dx*.74,top-3.55,z+end*d*.15,.13,2.4,.15);
      }
    }
  }
}

function exposedTowerSpans(face,podium,holes) {
  const {w,point}=face,[x,,z]=point(0,0),[u,,v]=point(w,0);
  const dx=u-x,dz=v-z,cuts=[0,1];
  for(const ring of [podium,...holes]) for(let i=0;i<ring.length;i+=2) {
    const j=(i+2)%ring.length, a=ring[i]-x,b=ring[i+1]-z;
    const ex=ring[j]-ring[i],ez=ring[j+1]-ring[i+1],det=dx*ez-dz*ex;
    if(Math.abs(det)<1e-8)continue;
    const t=(a*ez-b*ex)/det,s=(a*dz-b*dx)/det;
    if(t>0 && t<1 && s>=0 && s<=1)cuts.push(t);
  }
  cuts.sort((a,b)=>a-b);
  const exposed=[];
  for(let i=1;i<cuts.length;i++) {
    const a=cuts[i-1],b=cuts[i],mid=(a+b)*.5;
    // The podium already carries the overlapping tower segments. Only
    // close the ground gap on the two uncovered returns.
    if(!inPolygon(podium,holes,x+mid*dx,z+mid*dz))
      exposed.push([a*w,b*w]);
  }
  return exposed;
}

export function portugal(g,parts,h) {
  const main=one(parts,'main'), pier=one(parts,'pier'), deck=one(parts,'portico');
  const [a,b,c,d]=one(parts,'canopy').points[0];
  const lerp=(p,q,t)=>p.map((x,i)=>x+t*(q[i]-x));
  function support(key,x,z,width,depth,top) {
    // Both rows of piers meet the plaza or the lowered approaches. Extend
    // only the lower endpoints; the soffit and suspension plane stay fixed.
    const bottom=g.geographicElevation ? Math.min(0,...SIDES.flatMap(u=>SIDES.map(v=>
      wallGrade(g,x+u*width/2,z+v*depth/2)-.16))) : 0;
    g.box(key,x,bottom,z,width,top-bottom,depth);
  }
  roof(g,main,'concrete',h);
  walls(g,main,face=>{
    const {outer,i,w,rect,bays,point,recess}=face;
    if (outer && i===13) {
      bays('azulejo','iron','white',0,10.2,7,.7,1,1);
      // White ceramic pilasters stand on the tile joints between the
      // deep vertical openings, below the untouched iron shadow course.
      const count=Math.max(1,Math.floor(w/7)), step=w/count;
      for(let j=1;j<count;j++) rect('white',j*step-.28,j*step+.28,0,10.2);
      recessedCourse(g,face,{wall:'concrete',lining:'iron',sill:10.2,
        head:10.44,margin:.36,depth:.18});
      // Upper tile register: recessed azulejo fields between the
      // continuous white ceramic pilasters, with a white moulded course
      // under the concrete parapet.
      for(let j=0;j<count;j++) {
        const L=j===0 ? 0 : j*step+.28, R=j===count-1 ? w : (j+1)*step-.28;
        const a=L+.18, b=R-.18, y0=10.62, y1=14.1;
        rect('concrete',L,a,10.44,14.28);
        rect('concrete',b,R,10.44,14.28);
        rect('concrete',a,b,10.44,y0);
        rect('concrete',a,b,y1,14.28);
        if(g.detail===2) recess('azulejo','white',a,b,y0,y1,.18,0);
        else rect('azulejo',a,b,y0,y1);
      }
      for(let j=1;j<count;j++) rect('white',j*step-.28,j*step+.28,10.44,14.28);
      if(g.detail===2) recessedCourse(g,face,{wall:'concrete',lining:'white',sill:14.28,head:14.62,margin:.36,depth:.26});
      else rect('concrete',0,w,14.28,14.62);
      rect('concrete',0,w,14.62,h);
      if(g.detail===2) {
        // Horizontal ceramic transoms cross each tall river opening.
        const margin=Math.max(1.1, step*.15);
        for(let j=0;j<count;j++) {
          const a=j*step+margin, b=(j+1)*step-margin;
          for(const y of [5.02,7.62]) {
            quad(g,'white',point(a,y,.86),point(b,y,.86),point(b,y+.22,.86),point(a,y+.22,.86));
          }
        }
      }
      return;
    }
    rect('concrete',0,w,0,.45);
    bays('white','iron','azulejo',.45,6.8,6.8,.58,.65,2);
    rect('white',0,w,6.8,8.9);
    if(g.detail===2 && outer) recessedCourse(g,face,{wall:'white',lining:'white',sill:8.9,head:9.25,margin:.45,depth:.2});
    else rect('white',0,w,8.9,9.25);
    bays('white','iron','concrete',9.25,11.86,6,.68,.5,1);
    if (outer && w>3) {
      if (g.detail===2 && w>=8) {
        rect('white',0,w,11.86,12.25);
        bays('white','iron','azulejo',12.25,13.45,6,.34,.38,0);
        rect('white',0,w,13.45,13.95);
      } else rect('white',0,w,11.86,13.95);
      recessedCourse(g,face,{wall:'white',lining:'concrete',sill:13.95,head:14.3,margin:.36,depth:.22});
      rect('white',0,w,14.3,h);
    } else rect('white',0,w,11.86,h);
  });
  solid(g,deck,'white',7.9,.7);
  soffit(g,deck,'concrete',7.9);
  for (const x of series(14,45,6.7)) support('azulejo',x,36.3,1.14,1.17,7.9);
  for (const z of series(5,5,6.3)) support('azulejo',132.5,z,1.15,1.15,7.9);
  solid(g,pier,'concrete',10.2,4.75);
  soffit(g,pier,'white',10.2);
  for (const z of series(8,-24,48/7)) {
    support('concrete',-36,z,9.94,1.44,10.2);
    support('azulejo',-30.86,z,.34,1.44,10.2);
  }
  // Sample the hanging concrete sheet between the two shared survey edges.
  function section(t) {
    const y=10.2+3.45*(Math.cosh(2*t-1)-1)/(Math.cosh(1)-1);
    const ends=[lerp(a,d,t),lerp(b,c,t)];
    return [0,.2].map(dy=>ends.map(([x,z])=>[x,y+dy,z]));
  }
  const segments=g.detail ? 32 : 12, gap=.022;
  let left=section(gap);
  for (let i=1;i<=segments;i++) {
    const right=section(gap+(1-2*gap)*i/segments);
    const [[p,q],[u,v]]=left, [[r,s],[t,w]]=right;
    quad(g,'white',u,v,w,t);
    quad(g,'white',q,p,r,s);
    quad(g,'concrete',p,u,t,r);
    quad(g,'concrete',v,q,s,w);
    left=right;
  }
  for (const edge of [0,1]) {
    const [foot]=section(edge);
    const [bottom,top]=section(edge ? 1-gap : gap);
    const face=[...bottom,...top.slice().reverse()];
    quad(g,'white',...(edge ? face.reverse() : face));
    const count=g.detail===2 ? 46 : g.detail ? 38 : 14;
    for (let i=0;i<count;i++) {
      // Square-cut the steel at the actual support plane. Rotated cylinders
      // would straddle the join between two survey polygons.
      const sectionPoint=(pair,angle)=>{
        const t=(i+.5)/count+.045*Math.cos(angle)/50.34;
        const p=lerp(pair[0],pair[1],t);
        p[1]+=.1+.045*Math.sin(angle);
        return p;
      };
      for (let j=0;j<6;j++) {
        const u=j*Math.PI/3, v=(j+1)*Math.PI/3;
        const face=[sectionPoint(foot,u),sectionPoint(bottom,u),
          sectionPoint(bottom,v),sectionPoint(foot,v)];
        quad(g,'iron',...(edge ? face.reverse() : face));
      }
    }
  }
}
