import { surfaceBatch } from './landmark-surfaces.js';
import { aqueductAxis, aqueductSupports } from './w231-plans.js';
import { along } from './icon-geometry.js';

const bend = aqueductSupports[22][0];
const reach = aqueductSupports.at(-1)[0];
const width = 5.25;
const crown = station => 98.65 + (station - 385) * .0014;
const axes = aqueductAxis.slice(0, -1).map(([x, z], i) => {
  const [dx, dz] = aqueductAxis[i + 1].map((value, j) => value - [x, z][j]);
  const length = Math.hypot(dx, dz);
  return { x, z, dx, dz, nx: -dz / length, nz: dx / length, start: i ? bend : 0, end: i ? reach : bend };
});

const [a, b] = axes;
const miterScale = 1 + a.nx * b.nx + a.nz * b.nz;
const miter = [(a.nx + b.nx) / miterScale, (a.nz + b.nz) / miterScale];

function point(station, y, offset) {
  const axis = station <= bend ? a : b;
  const t = (station - axis.start) / (axis.end - axis.start);
  const [nx, nz] = station === bend ? miter : [axis.nx, axis.nz];
  return [axis.x + axis.dx * t + nx * offset, y, axis.z + axis.dz * t + nz * offset];
}

export function alcantaraBays() {
  return aqueductSupports.slice(0, -1).map(([from, left], i) => {
    const [to, right] = aqueductSupports[i + 1];
    const start = from + left / 2, end = to - right / 2;
    const pointed = i >= 8 && i < 22;
    const rise = (end - start) * (pointed ? (i === 14 ? .81 : .69) : .5);
    return { from, to, start, end, rise, pointed };
  });
}

function section(station, y, halfWidth, offset = 0) {
  return [point(station, y, offset - halfWidth), point(station, y, offset + halfWidth)];
}

export function arcadeDetails(g, detail) {
  // Use the local tangent of each straight run. Projecting courses stay
  // inside the patrol walk and clear both edges of each arch opening.
  const face = (station, half) => along(g, ...[-half,half].map(d => {
    const [x,,z] = point(station+d, 0, 0);
    return [x,z];
  }));
  const bays = alcantaraBays();
  for (let i=9; i<=21; i++) {
    const [station, width, foot] = aqueductSupports[i];
    const spring = crown(station)-Math.min(bays[i-1].rise,bays[i].rise);
    if (spring-foot < 3) continue;
    const pier = face(station,width/2);
    pier.box('granite',0,spring-.81,0,width-.05,.65,6.17);
    if (!detail) pier.box('granite',0,spring-1.13,0,width-.11,.29,5.94);
  }
}

function strip(batch, from, to, bottomFrom, bottomTo, topFrom, topTo, half, centre = 0, roof = true, ring, buried = false, edges) {
  // The archivolt projects at its lower arris and runs back into the
  // spandrel. Adjacent stones share their intrados stations exactly.
  const a = section(from, bottomFrom, half+(ring?.start ?? 0), centre);
  const b = section(to, bottomTo, half+(ring?.end ?? 0), centre);
  const c = section(from, topFrom, half, centre), d = section(to, topTo, half, centre);
  // Share an edge with the spandrel instead of floating trim in front
  // of it. Increase the vertical course depth on steep arch shoulders.
  let left = a, right = b;
  if (ring) {
    left = section(from, Math.min(topFrom-.06,bottomFrom+ring.low), half);
    right = section(to, Math.min(topTo-.06,bottomTo+ring.high), half);
    ring.batch.face(a[1],b[1],right[1],left[1]);
    ring.batch.face(b[0],a[0],left[0],right[0]);
  }
  // Split the pier face itself into ashlar edges and a recessed-colour
  // centre. There is no separate overlapping or detached trim mesh.
  if (edges) {
    const l=section(from+.89,bottomFrom,half-.16), r=section(to-.89,bottomTo,half-.16);
    const u=section(from+.89,topFrom,half-.16), v=section(to-.89,topTo,half-.16);
    edges.face(a[1],l[1],u[1],c[1]);
    edges.face(l[0],a[0],c[0],u[0]);
    edges.face(r[1],b[1],d[1],v[1]);
    edges.face(b[0],r[0],v[0],d[0]);
    batch.face(l[1],r[1],v[1],u[1]);
    batch.face(r[0],l[0],u[0],v[0]);
  } else {
    batch.face(left[1], right[1], d[1], c[1]);
    batch.face(right[0], left[0], c[0], d[0]);
  }
  if (!buried) batch.face(a[0], b[0], b[1], a[1]);
  if (roof) batch.face(c[0], c[1], d[1], d[0]);
}

function cap(batch, station, bottom, top, half, reverse) {
  const lower = section(station, bottom, half), upper = section(station, top, half);
  const face = [lower[0], lower[1], upper[1], upper[0]];
  batch.face(...(reverse ? face.reverse() : face));
}

function archPoints(bay, subdivisions) {
  const half = (bay.end - bay.start) / 2;
  const offset = (bay.rise ** 2 - half ** 2) / (2 * half);
  const radius = half + offset;
  const angle = Math.atan2(bay.rise, offset);
  const center = (bay.start + bay.end) / 2;
  return Array.from({ length: subdivisions + 1 }, (_, i) => {
    const t = 2 * i / subdivisions - 1;
    const u = Math.abs(t);
    const x = bay.pointed ? Math.sign(t) * (radius * Math.cos(angle * (1 - u)) - offset)
      : half * Math.sin(t * Math.PI / 2);
    const height = bay.pointed ? radius * Math.sin(angle * (1 - u)) : bay.rise * Math.cos(t * Math.PI / 2);
    const station = center + x;
    return [station, crown(station) - bay.rise + height];
  });
}

// Leave actual openings in the channel wall. Build the reveals from the
// aperture down to the darker recessed inner face on the same gradient.
function galleryWall(stone, lining, from, to, side, bays, detail) {
  const p=(s,h,d=1.01)=>point(s,crown(s)+h,side*d);
  const panel=(batch,...v)=>batch.face(...(side>0?v.reverse():v));
  const slab=(a,b,h,k)=>panel(stone,p(a,h),p(a,k),p(b,k),p(b,h));
  let start=from;
  for(const bay of bays) {
    if(!bay.pointed || bay.from<from || bay.to>to || detail===2) continue;
    const mid=(bay.start+bay.end)/2, a=mid-.55,b=mid+.55;
    slab(start,a,1.22,2.68);
    slab(a,b,1.22,1.75);
    slab(a,b,2.48,2.68);
    const frame=d=>[p(a,1.75,d),p(a,2.48,d),p(b,2.48,d),p(b,1.75,d)];
    const front=frame(1.01), back=frame(.63);
    panel(lining,...back);
    for(let i=0;i<4;i++) {
      const j=(i+1)%4;
      panel(stone,front[i],front[j],back[j],back[i]);
    }
    start=b;
  }
  slab(start,to,1.22,2.68);
}

export function aqueduct(g, detail = 0) {
  g.weathering={granite:.35};
  const masonry = surfaceBatch(), piers = surfaceBatch(), bases = surfaceBatch();
  const gallery = surfaceBatch(), trim = surfaceBatch();
  const bays = alcantaraBays();

  for (const bay of bays) {
    const span = archPoints(bay, (bay.pointed ? [20,12,6] : [20,6,4])[detail]);
    const [left, right] = [span[0][1], span.at(-1)[1]];
    const depth=span.map((p,j)=>{
      const [x0,y0]=span[j-1]??p, [x1,y1]=span[j+1]??p;
      return Math.min(2.35,1.36*Math.hypot(1,(y1-y0)/(x1-x0)));
    });
    const relief=j=>j===0||j===span.length-1 ? 0 : .34;
    const top = station => crown(station) + .9;
    // Both shoulders end inside the wider solid pier. Omit buried soffits.
    strip(masonry, bay.from, bay.start, left, left, top(bay.from), top(bay.start), width / 2, 0, false, undefined, true);
    for (let i = 1; i < span.length; i++) {
      const [a, y] = span[i - 1], [b, h] = span[i];
      strip(masonry, a, b, y, h, top(a), top(b), width / 2, 0, false,
        bay.pointed || !detail ? {batch:trim,start:relief(i-1),end:relief(i),low:depth[i-1],high:depth[i]} : undefined);
    }
    strip(masonry, bay.end, bay.to, right, right, top(bay.end), top(bay.to), width / 2, 0, false, undefined, true);
  }

  for (const [i, [at, pierWidth, foot]] of aqueductSupports.entries()) {
    const from = Math.max(0, at - pierWidth / 2), to = Math.min(reach, at + pierWidth / 2);
    const spring = crown(at) - Math.min(bays[i - 1]?.rise ?? Infinity, bays[i]?.rise ?? Infinity);
    // At higher shoulders the ground covers the springing. A short solid
    // abutment still seats the deck where its cross section remains exposed.
    const top = Math.min(crown(at) + .89, Math.max(spring + .04, foot + .2));
    if (foot >= top) continue;
    const cuts = at === bend ? [from, bend, to] : [from, to];
    for (let j = 1; j < cuts.length; j++) {
      const a = cuts[j - 1], b = cuts[j];
      const edges=i>=12 && i<=21 ? bases : undefined;
      strip(piers, a, b, foot, foot, top, top, 2.84, 0, true, undefined, true, edges);
      if (i>=11 && i<=20 && top-foot>7) {
        const courses=detail===0 ? 2 : 1;
        for(let k=1;k<=courses;k++) {
          const y=foot+1.6+(top-foot-2.8)*k/(courses+1);
          strip(bases,a+.03,b-.03,y,y,y+.34,y+.34,3.045);
          cap(bases,a+.03,y,y+.34,3.045,false);
          cap(bases,b-.03,y,y+.34,3.045,true);
        }
      }
      if (detail < 2 && top - foot > 2.5)
        strip(bases, a, b, foot, foot, foot + 1.65, foot + 1.65, 3.36, 0, true, undefined, true);
    }
    cap(piers, from, foot, top, 2.84, false);
    cap(piers, to, foot, top, 2.84, true);
    if (detail < 2 && top - foot > 2.5) {
      cap(bases, from, foot, foot + 1.65, 3.36, false);
      cap(bases, to, foot, foot + 1.65, 3.36, true);
    }
  }
  cap(masonry, 0, crown(0) - bays[0].rise, crown(0) + .90, width / 2, false);
  cap(masonry, reach, crown(reach) - bays.at(-1).rise, crown(reach) + .90, width / 2, true);

  for (const [from, to] of [[0, bend], [bend, reach]]) {
    const h = crown(from), y = crown(to);
    // Recessed dark course below the covered water channel and a
    // limestone coping above each flank of the maintenance walkway.
    for (const side of [-1,1]) {
      // The slab above covers the full upper face of the string course.
      strip(bases, from, to, h+.37, y+.37, h+.91, y+.91, .21, side*2.8, false);
      strip(gallery, from, to, h+2.04, y+2.04, h+2.24, y+2.24, .285, side*2.82);
    }
    strip(gallery, from, to, h + .89, y + .89, h + 1.22, y + 1.22, 3.11);
    for (const side of [-1, 1]) {
      strip(gallery, from, to, h + 1.22, y + 1.22, h + 2.05, y + 2.05, .23, side * 2.82);
      galleryWall(gallery,bases,from,to,side,detail===1 ? bays.filter((_,i)=>i%2===0) : bays,detail);
      const roof = [point(from, h + 2.68, side * 1.15), point(to, y + 2.68, side * 1.15),
        point(to, y + 3.42, 0), point(from, h + 3.42, 0)];
      gallery.face(...(side < 0 ? roof.reverse() : roof));
    }
  }
  for (const [at, reverse] of [[0, false], [reach, true]]) {
    const y = crown(at), [l, r] = section(at, y + 2.68, 1.01);
    const end = [...section(at, y + 1.22, 1.01), r, point(at, y + 3.42, 0), l];
    gallery.face(...(reverse ? end.reverse() : end));
  }
  masonry.finish(g, '35 arches and spandrels', 'sandstone');
  piers.finish(g, 'DEM-founded piers', 'sandstone');
  bases.finish(g, 'Ashlar pier footings', 'granite');
  trim.finish(g, 'Stone arch rings', 'lioz');
  gallery.finish(g, 'Kinked gallery and patrol walks', 'lioz');
}
