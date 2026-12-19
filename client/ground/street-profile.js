import { ROAD, SURF } from '../../shared/enums.js';
import { roadSurface } from './styles.js';

// Keep the rail clear of the host triangles by two millimetres. The slot
// and retaining lip meet the running head without overlapping its face.
export const embeddedRail = Object.freeze({
  rise: 0.002, groove: 0.055, halfSlot: 0.020, guard: 0.086, halfLip: 0.011, slotRise: 0.001,
});

// Split only the sidewalk. The road remains continuous and the two
// shoulders of the ramp retain their source lamp span and paving profile.
export function crossingWalk(entry, top, lighting, interpolate) {
  const {road, paint} = entry;
  if (!paint || paint >= 1984*8 || road.cls === ROAD.MOTORWAY || entry.slopeDraped ||
      entry.width/(road.lanes || 2)<2.45 || road.lanes>4) return;
  const surface=roadSurface(road);
  if (surface!==SURF.ASPHALT && surface!==SURF.CONCRETE) return;
  const centre=((paint-64*8)%(960*8))/4;
  if (top[0].distance>=centre+3.8 || top.at(-1).distance<=centre-3.8) return;
  const stations=[centre-3.8,centre-2,centre+2,centre+3.8];
  const sections=[], pairs=lighting && [];
  function push(section,index) {
    const t=Math.min(1,Math.max(0,(3.8-Math.abs(section.distance-centre))/1.8));
    sections.push(t ? {...section,h:section.h-t*0.145} : section);
    if (pairs) pairs.push(lighting.pairs[index]);
  }
  push(top[0],0);
  for (let i=1;i<top.length;i++) {
    const a=top[i-1], b=top[i];
    for (const d of stations) {
      if (d<=a.distance+1e-5 || d>=b.distance-1e-5) continue;
      const t=(d-a.distance)/(b.distance-a.distance);
      push(interpolate(a,b,t,a.h+t*(b.h-a.h)),i);
    }
    push(b,i);
  }
  return {sections, lighting:pairs && {pools:lighting.pools,pairs}};
}

// Dedicated tracks have a baked centre grade, but the road can be lifted
// later by the terrain contact solver. Sample both running heads separately
// on the final triangles. Only buckets containing a rail need any storage.
// Each phase is a small function so the engine can optimise the triangle
// scan on its own. One monolithic body was repeatedly deoptimised.
export function fitTrams(batch, tracks, interpolate, emit, lift, terrain) {
  const grid = bucketStations(tracks, interpolate, lift);
  for (const key of ['gnd.asphalt','gnd.sett','gnd.calcada','gnd.dirt']) {
    const writer=batch.writers.get(key);
    if (writer) fitToTriangles(writer, grid, lift, key==='gnd.calcada');
  }
  for (const {path,width,lines} of tracks) {
    // The host ribbon can fall below a nearby terrain facet between its
    // endpoints. Check the actual rail lines before simplifying the run.
    if (terrain && width>=0.8 && width<=1.5) raiseToTerrain(lines, width, terrain, lift);
    // Drop intermediate samples on planar runs. Always keep source bends.
    for (const line of lines) simplify(line);
    emit(batch,path,width,true,1,undefined,lines);
  }
}

// Rail stations are bucketed in 2 m cells with a counting sort over the
// occupied cell range, so the triangle scan reads flat typed arrays.
// Local tile coordinates can have a small negative apron.
const CELL = 2;
function bucketStations(tracks, interpolate, lift) {
  const stations=[], xs=[], ys=[];
  for (const track of tracks) {
    track.lines = [];
    for (const side of [-1,1]) {
      const offset = side * track.width * 0.5;
      const line = [];
      track.lines.push(line);
      const source = track.sections;
      for (let i=0;i<source.length;i++) {
        const a=source[i-1], b=source[i];
        const steps=i ? Math.max(1,Math.ceil((b.distance-a.distance)/1.5)) : 1;
        for (let j=1;j<=steps;j++) {
          // Keep the same shape for source and interpolated stations.
          // Only the rail frame is needed after the host has been built.
          const s={x:b.x,y:b.y,h:b.h,lx:b.lx,ly:b.ly,rx:b.rx,ry:b.ry,
            distance:b.distance,interior:j<steps};
          if (j<steps) interpolate(a,b,j/steps,a.h+(b.h-a.h)*j/steps,s);
          line.push(s);
          stations.push(s);
          xs.push(s.x+offset*(side<0?s.rx:s.lx));
          ys.push(s.y+offset*(side<0?s.ry:s.ly));
        }
      }
    }
  }
  const count=stations.length;
  let cx0=Infinity,cy0=Infinity,cx1=-Infinity,cy1=-Infinity;
  const cellX=new Int32Array(count), cellY=new Int32Array(count);
  for (let i=0;i<count;i++) {
    const cx=cellX[i]=Math.floor(xs[i]/CELL), cy=cellY[i]=Math.floor(ys[i]/CELL);
    if (cx<cx0) cx0=cx;
    if (cx>cx1) cx1=cx;
    if (cy<cy0) cy0=cy;
    if (cy>cy1) cy1=cy;
  }
  const width=count ? cx1-cx0+1 : 0, height=count ? cy1-cy0+1 : 0;
  const start=new Int32Array(width*height+1), order=new Int32Array(count);
  for (let i=0;i<count;i++) start[(cellY[i]-cy0)*width+cellX[i]-cx0+1]++;
  for (let i=1;i<start.length;i++) start[i]+=start[i-1];
  const fill=start.slice(0,-1);
  for (let i=0;i<count;i++) order[fill[(cellY[i]-cy0)*width+cellX[i]-cx0]++]=i;
  const grade=new Float64Array(count);
  for (let i=0;i<count;i++) grade[i]=stations[i].h+lift;
  return {stations,xs,ys,grade,best:new Float64Array(count).fill(-Infinity),start,order,cx0,cy0,cx1,cy1,width};
}

function fitToTriangles({positions:p,indices,indexCount}, grid, lift, calcada) {
  const {stations,xs,ys,grade,best,start,order,cx0,cy0,cx1,cy1,width}=grid;
  if (!stations.length) return;
  for (let i=0;i<indexCount;i+=3) {
    const a=3*indices[i], b=3*indices[i+1], c=3*indices[i+2];
    const ax=p[a], ay=-p[a+2], bx=p[b], by=-p[b+2], cx=p[c], cy=-p[c+2];
    const y0=Math.max(cy0,Math.floor(Math.min(ay,by,cy)/CELL)), y1=Math.min(cy1,Math.floor(Math.max(ay,by,cy)/CELL));
    if (y0>y1) continue;
    const x0=Math.max(cx0,Math.floor(Math.min(ax,bx,cx)/CELL)), x1=Math.min(cx1,Math.floor(Math.max(ax,bx,cx)/CELL));
    if (x0>x1) continue;
    const det=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);
    if (Math.abs(det)<1e-8) continue;
    for (let y=y0;y<=y1;y++) {
      const row=(y-cy0)*width-cx0;
      for (let k=start[row+x0], end=start[row+x1+1];k<end;k++) {
        const n=order[k], qx=xs[n], qy=ys[n];
        const u=((qx-ax)*(cy-ay)-(qy-ay)*(cx-ax))/det;
        const v=((bx-ax)*(qy-ay)-(by-ay)*(qx-ax))/det;
        if (u < -1e-5 || v < -1e-5 || u+v > 1.00001) continue;
        const h=p[a+1]+u*(p[b+1]-p[a+1])+v*(p[c+1]-p[a+1]);
        // Reject different levels and avoid pulling tracks up onto a kerb.
        if (Math.abs(h-grade[n])>0.32 || h<=best[n] || (calcada && h-grade[n]>0.12)) continue;
        best[n]=h;
        stations[n].h=h-lift;
      }
    }
  }
}

function raiseToTerrain(lines, width, terrain, lift) {
  for (let index=0;index<lines.length;index++) {
    const line=lines[index], d=(index?0.5:-0.5)*width;
    for (let k=0;k<line.length;k++) {
      const p=line[k];
      const x=p.x+d*(index?p.lx:p.rx), y=p.y+d*(index?p.ly:p.ry);
      const floor=terrain(x,y)-lift+0.013;
      if (floor>p.h && floor-p.h<0.40) p.h=floor;
    }
  }
}

function simplify(line) {
  let count=1;
  for (let i=1;i<line.length;i++) {
    const a=line[count-1], b=line[i], c=line[i+1];
    if (b.interior && c && c.distance>a.distance) {
      const t=(b.distance-a.distance)/(c.distance-a.distance);
      if (Math.abs(b.h-a.h-t*(c.h-a.h))<0.00015) continue;
    }
    line[count++]=b;
  }
  line.length=count;
}
