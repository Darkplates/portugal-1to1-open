import { roqueta } from './w343-gates.js';
import { prism, quad } from './geometry.js';
import { palace, parapet, sentry } from './w343-terraces.js';
import { wallBase, wallFoot, withWallFoot } from './wall-ground.js';
export { arena, granaries as soajo } from './w343-terraces.js';


const mix = (a, b, t) => a + (b - a) * t;


function pathSpans(points, step) {
  const spans = [];
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1], [bx, bz] = points[i];
    const length = Math.hypot(bx - ax, bz - az);
    if (length < .025) continue;
    const count = Math.max(1, Math.round(length / step));
    for (let n = 0; n < count; n++) {
      spans.push([
        [mix(ax, bx, n / count), mix(az, bz, n / count)],
        [mix(ax, bx, (n + 1) / count), mix(az, bz, (n + 1) / count)],
      ]);
    }
  }
  return spans;
}

function elevationAt(profile, x, z) {
  let best = Infinity, y = 0;
  for (let i = 1; i < profile.length; i++) {
    const [ax, az, ay] = profile[i - 1], [bx, bz, by] = profile[i];
    const dx = bx - ax, dz = bz - az;
    const lengthSquared = dx * dx + dz * dz;
    if (lengthSquared < 1e-8) continue;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lengthSquared));
    const distance = (x - mix(ax, bx, t)) ** 2 + (z - mix(az, bz, t)) ** 2;
    if (distance < best) {
      best = distance;
      y = mix(ay, by, t);
    }
  }
  return y;
}

function elevatedSpans(line, profile, step) {
  let length = 0;
  const heights = profile.map(([x, z, y], i) => {
    if (i) length += Math.hypot(x - profile[i - 1][0], z - profile[i - 1][1]);
    return [length, y];
  });
  let distance = 0, index = 1;
  const height = length => {
    while (index < heights.length - 1 && heights[index][0] < length) index++;
    const [start, ay] = heights[index - 1], [end, by] = heights[index];
    return mix(ay, by, Math.min(1, (length - start) / Math.max(.001, end - start)));
  };
  return pathSpans(line, step).map(([a, b]) => {
    const low = height(distance);
    distance += Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [a, b, low, height(distance), distance];
  });
}

// Combine consecutive collinear spans on long curtains. A change of
// grade sign keeps the original crest or hollow at every distance.
function curtainSpans(part,tier) {
  const result=[];
  const max=[9.7,16,29][tier];
  for (const [a,b,y,z] of elevatedSpans(part.line,part.profile,3.2)) {
    const last=result.at(-1);
    if (last) {
      const [[x0,z0],[x1,z1],low,high]=last;
      const cross=(x1-x0)*(b[1]-z1)-(z1-z0)*(b[0]-x1);
      const length=Math.hypot(b[0]-x0,b[1]-z0);
      if (Math.abs(cross)<1e-6 && length<=max && length>Math.hypot(x1-x0,z1-z0)
        && (high-low)*(z-y)>=0 && Math.abs(high-mix(low,z,Math.hypot(x1-x0,z1-z0)/length))<.24) {
        last[1]=b;
        last[3]=z;
        continue;
      }
    }
    result.push([a,b,y,z]);
  }
  return result;
}

function wall(g, part, width, wallHeight, style, tier=0) {
  const { line, profile = line?.map(([x, z]) => [x, z, part.at[1]]) } = part;
  const bastion=style==='bastion' || style==='valenca';
  const step = tier === 2 ? 12.8 : (tier === 1 || g.detail < 2) ? 6.4 : 3.2;
  if (!line) {
    const base=part.at[1]-.65, top=part.at[1]+wallHeight*.77;
    withWallFoot(g,base,top,()=>prism(g,'granite',part.rings,base,top));
    return;
  }
  const spans=style==='valenca' ? curtainSpans(part,tier) : elevatedSpans(line,profile,step);
  for (const [a, b, ay, by] of spans) {
    const [x, z] = a, [nx, nz] = b;
    const length = Math.hypot(nx - x, nz - z);
    // Three square returns are present in the Guindais survey.
    const styleTower=part.id===459911510 && ((x<2 && z>-11) ||
      (z<-63 && z>-72 && x<18) || z<-177);
    const height=styleTower ? wallHeight+2.42 : wallHeight;
    const normal = [-(nz - z) / length, (nx - x) / length];
    const top = width / 2, base = top + (bastion ? .85 : .13);
    const foot = bastion ? height * .48 : .8;
    const points = [a, b].map(([px, pz], i) => {
      const y = i ? by : ay;
      return [-1, 1].flatMap(side => {
        const x=px+normal[0]*side*base, z=pz+normal[1]*side*base;
        return [
          [x,wallFoot(g,x,z,y-foot,y+height),z],
          [px + normal[0] * side * top, y + height, pz + normal[1] * side * top],
        ];
      });
    });
    const [a0, a1, a2, a3] = points[0], [b0, b1, b2, b3] = points[1];
    wallBase(g,a0,b0);
    wallBase(g,a2,b2);
    quad(g, 'granite', a1, b1, b0, a0);
    quad(g, 'granite', a2, b2, b3, a3);
    quad(g, bastion ? 'bronze' : 'granite', a3, b3, b1, a1);
    // The stone cordon follows the surveyed grade on both faces.
    if (part.id===1091914383 || (style==='valenca' && width>3 && tier<2) || styleTower) {
      const edges=style==='bastion' ? [[a1,b1,1],[b3,a3,-1]] : [[b1,a1,-1],[a3,b3,1]];
      for (const [a,b,d] of edges) {
        const at=([x,y,z],r,h)=>[x+normal[0]*d*r,y+h,z+normal[1]*d*r];
        const section=styleTower?[[0,0],[.12,-.08],[.12,-.46],[0,-.46]]:tier===2?[[0,0],[.26,-.12],[.08,-.57]]:
          [[0,0],[.26,-.12],[.26,-.42],[.08,-.57],[0,-.57]];
        for (let j=1;j<section.length;j++) {
          const low=section[j],high=section[j-1];
          quad(g,'granite',at(a,...low),at(b,...low),at(b,...high),at(a,...high));
        }
      }
    }
    // Close turns in the individual alignment spans.
    quad(g, 'granite', a2, a3, a1, a0);
    quad(g, 'granite', b0, b1, b3, b2);
    if (style==='valenca' && width>3 && Math.max(ay,by)<5.35 && length>1.5) {
      // The alternating intervals interrupt the parapet without
      // cutting into the retained bronze walkway.
      parapet(g,a3,b3,b1,a1,0,.81,.82,.26);
      if (tier===0 && g.detail>0) parapet(g,a3,b3,b1,a1,.81,1,.28,.26);
    }
    if (style==='medieval' && length>1.05) {
      const n=Math.max(1,Math.round(length/(tier===2?3.5:2.47)));
      for (let i=0;i<n;i++) {
        const start=(i+.16)/n,end=(i+.75)/n;
        const peak=Math.max(mix(ay,by,start),mix(ay,by,end));
        const rise=Math.min(.91,17.81-height-peak);
        if (rise>.05) {
          if (part.id===459911510) {
            // The closed, counterclockwise Guindais survey has its
            // exposed face to the right of the trace. Leave the other
            // two thirds of the crown clear for the wall-walk.
            parapet(g,b1,a1,a3,b3,1-end,1-start,rise,.35);
          } else parapet(g,a3,b3,b1,a1,start,end,rise);
        }
      }
      if (tier<2) {
        const [u,v]=normal,angle=Math.atan2(z-nz,nx-x);
        const mid=(ay+by)/2+height;
        if (styleTower || (part.id===459911510 && length>2)) {
          for (const sign of [-1,1]) {
            g.box('dark',(x+nx)/2+u*sign*(top+.016),mid-2.85,(z+nz)/2+v*sign*(top+.016),
              .25,1.51,.19,angle);
          }
        }
      }
    }
    if (style==='ruin' && length>1.05 && Math.max(ay,by)+height<4.86) {
      const n=tier===2?2:4;
      for (let i=0;i<n;i++) parapet(g,a3,b3,b1,a1,i/n,(i+1)/n,[.43,.22,.59,.35][i]);
    }
  }
}

export function fernandinas(g, { parts }, { heightM: h }, tier=0) {
  for (const part of parts) {
    const guindais = part.id === 459911510;
    wall(g, part, guindais ? 1.45 : .80, guindais ? h - .8 : h * .54, 'medieval',tier);
  }
}

export function santiagoBarra(g, { parts }, { heightM: h }, tier=0) {
  for (const part of parts.filter(p => p.line)) wall(g, part, 1.8, h * .39, 'bastion',tier);
  roqueta(g,parts.at(-1),h,tier);
}

export function valenca(g, { parts }, { heightM: h }, tier=0) {
  for (const part of parts) {
    const main = part.id === 110154942 || part.id === 187311935;
    wall(g, part, main ? 3.1 : 1.35, main ? h : h * .55, 'valenca',tier);
    if (part.id===110154942) {
      // Only the surveyed main curtain has a broad enough walk.
      for (const i of [0,8,13,16,21,29,39,46,52,60,65,71,80,85,89]) {
        const [x,z]=part.line[i], [u,v]=part.line[i+1];
        const d=Math.hypot(u-x,v-z);
        if (d<5) continue;
        const a=mix(x,u,2.1/d),b=mix(z,v,2.1/d);
        const base=elevationAt(part.profile,a,b)+h;
        if (base<14.5) sentry(g,a,b,base,tier);
      }
    }
  }
}

export function pacoBarcelos(g, { parts }, { heightM: h },tier=0) {
  const [terrace, west] = parts;
  wall(g, terrace, 1.1, h * .36, 'ruin',tier);
  wall(g, west, 1.2, h * .47, 'ruin',tier);
  const [x,z]=terrace.line[3];
  palace(g,x,elevationAt(terrace.profile,x,z),z,h,tier);
}



function aqueductBay(g,a,b,baseA,baseB,topA,topB,segments,dressed) {
  const [x,z]=a,[u,v]=b;
  const length=Math.hypot(u-x,v-z);
  const pier=Math.min(.99,length*.26),span=length-pier;
  const rise=Math.min(span*.5,Math.min(topA-baseA,topB-baseB)*.46);
  const point=(t,y,r)=>[mix(x,u,t)-(v-z)*r/length,y,mix(z,v,t)+(u-x)*r/length];
  const top=t=>mix(topA,topB,t);
  const base=t=>mix(baseA,baseB,t);
  const limit=pier/(2*length);
  // One continuous cap per bay. Projecting courses stay inside the
  // original 1.22 m strip by stepping the wall below the lip inward.
  const r=dressed ? .45:.61,lip=dressed ? .31:0;
  quad(g,'granite',point(0,topA,-.61),point(0,topA,.61),point(1,topB,.61),point(1,topB,-.61));
  for (const sign of [-1,1]) {
    const face=(a,b,c,d)=>quad(g,'granite',...(sign>0?[a,b,c,d]:[b,a,d,c]));
    const out=(t,y)=>point(t,y,sign*r);
    if (dressed) {
      const rim=(t,y)=>point(t,y,sign*.61);
      face(rim(0,topA-lip),rim(1,topB-lip),rim(1,topB),rim(0,topA));
      face(out(0,topA-lip),out(1,topB-lip),rim(1,topB-lip),rim(0,topA-lip));
    }
    for (const t of [0,1-limit]) {
      const k=t+limit;
      face(out(t,base(t)),out(k,base(k)),out(k,top(k)-lip),out(t,top(t)-lip));
    }
    const spring=(t,lift)=>top(t)-.58-rise+lift;
    const t=sign>0?limit:1-limit;
    face(point(t,base(t),r),point(t,base(t),-r),point(t,spring(t,0),-r),point(t,spring(t,0),r));
    if (dressed) {
      const at=(k,dy)=>point(k,spring(k,dy),sign*.61);
      // The impost blocks meet the pier at the back edge.
      for (const start of [0,1-limit]) {
        const end=start+limit;
        face(at(start,-.26),at(end,-.26),at(end,0),at(start,0));
        face(at(start,0),at(end,0),out(end,spring(end,0)),out(start,spring(start,0)));
      }
    }
    for (let i=0;i<segments;i++) {
      const angle=Math.PI*i/segments,next=Math.PI*(i+1)/segments;
      const a=.5-(.5-limit)*Math.cos(angle),b=.5-(.5-limit)*Math.cos(next);
      const ay=spring(a,rise*Math.sin(angle)),by=spring(b,rise*Math.sin(next));
      face(out(a,ay),out(b,by),out(b,top(b)-lip),out(a,top(a)-lip));
      if (sign>0) quad(g,'granite',out(a,ay),point(a,ay,-r),point(b,by,-r),out(b,by));
    }
  }
}

export function aqueduct(g,{parts:[part]},{heightM:h},tier=0) {
  const spans=elevatedSpans(part.line,part.profile,5.3);
  const total=spans.at(-1)[4];
  for (const [a,b,ay,by,distance] of spans) {
    if (distance>total-15) break;
    const crown=h*(.34+.66*distance/total);
    const town=total-distance<670;
    const segments=tier===2?2:tier===1?(town?5:3):g.detail===0?4:town?10:6;
    aqueductBay(g,a,b,ay-.32,by-.32,ay+crown,by+crown,segments,town && tier<2);
  }
}

export { funicular, ship, gardenBraga, anemona } from './w343-harbour.js';

export { mares } from './w343-coast-and-abbeys.js';

export { boaNova } from './w343-r23.js';
