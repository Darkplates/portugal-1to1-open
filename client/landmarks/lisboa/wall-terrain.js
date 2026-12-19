import { quad } from './geometry.js';
import { WALL_TERRAIN } from './wall-terrain-data.js';

const FOOTING = .16;
const MAX_ERROR = 1.80;

function node(rows, x, z) {
  for (const span of rows[z] ?? []) {
    const index = x - span[0] + 1;
    if (index >= 1 && index < span.length) return span[index];
  }
  return NaN;
}

export function wallGrade(g, x, z, fallback = 0) {
  const sample = g.geographicElevation && WALL_TERRAIN[g.landmarkId];
  if (!sample) return fallback;
  const [offsetE, offsetN, c, s, rows] = sample;
  const e = offsetE + (x*c - z*s) / 4, n = offsetN - (x*s + z*c) / 4;
  const i = Math.floor(e), j = Math.floor(n), u = e - i, v = n - j;
  const se = node(rows, i+1, j), nw = node(rows, i, j+1);
  const h = u + v <= 1
    ? node(rows, i, j)*(1-u-v) + se*u + nw*v
    : node(rows, i+1, j+1)*(u+v-1) + se*(1-v) + nw*(1-u);
  return Number.isFinite(h) ? h / 100 : fallback;
}

// Keep surveyed corners, then retain only stations needed to fit the DEM
// within the tolerance on all faces of the same wall strip.
export function gradeStations(g, lines, fallback) {
  const cuts = new Set([0,1]);
  const sample = g.geographicElevation && WALL_TERRAIN[g.landmarkId];
  if (sample) {
    const [e,n,c,s] = sample;
    const grid = ([x,,z]) => [e+(x*c-z*s)/4,n-(x*s+z*c)/4];
    function intersect(a,b) {
      if (a===b) return;
      for (let k=Math.ceil(Math.min(a,b)); k<Math.max(a,b); k++) {
        const t=(k-a)/(b-a);
        if (t>1e-8 && t<1-1e-8) cuts.add(t);
      }
    }
    for (const [a,b] of lines) {
      const [x,z]=grid(a), [u,v]=grid(b);
      intersect(x,u);
      intersect(z,v);
      intersect(x+z,u+v);
    }
  }
  const nodes = [...cuts].sort((a,b)=>a-b).map(t => {
    return {
      t,
      heights: lines.map(([a,b]) => wallGrade(g, a[0]+(b[0]-a[0])*t, a[2]+(b[2]-a[2])*t, fallback(t))),
    };
  });
  const last = nodes.length-1, retained = new Set([0,last]);
  function split(i, j) {
    let worst = MAX_ERROR, index = -1;
    for (let k = i+1; k < j; k++) for (let side = 0; side < lines.length; side++) {
      const t = (nodes[k].t-nodes[i].t)/(nodes[j].t-nodes[i].t);
      const linear = nodes[i].heights[side] + (nodes[j].heights[side]-nodes[i].heights[side])*t;
      const error = Math.abs(nodes[k].heights[side]-linear);
      if (error > worst) {
        worst = error;
        index = k;
      }
    }
    if (index < 0) return;
    retained.add(index);
    split(i, index);
    split(index, j);
  }
  split(0,last);
  return [...retained].sort((a,b) => a-b).map(i => nodes[i]);
}

export function recordFooting(g, source, a, b, topA, topB, burial = false) {
  g.wallAudit?.({ source, a, b, topA, topB, burial });
}

// Keep the coping fixed. The exposed face begins below grade by a small
// bedding allowance and stops where the slope covers this part of the wall.
export function groundedBase(g, face, key, part, bottom, top, left = 0, right = face.w, depth = 0) {
  if (right <= left) return;
  if (!g.geographicElevation || !WALL_TERRAIN[g.landmarkId]) {
    face.rect(key, left, right, bottom, top, depth);
    return;
  }
  const { point } = face;
  const line = [point(left,bottom,depth), point(right,bottom,depth)];
  const stations = gradeStations(g, [line], () => bottom);
  const knots = [stations[0]];
  for (let i = 1; i < stations.length; i++) {
    const a = stations[i-1], b = stations[i];
    const lo = a.heights[0]-FOOTING-top, hi = b.heights[0]-FOOTING-top;
    if (lo*hi < 0) knots.push({ t:a.t+(b.t-a.t)*lo/(lo-hi), heights:[top+FOOTING] });
    knots.push(b);
  }
  const vertex = ({ t }, y) => point(left + (right-left)*t, y, depth);
  for (let i = 1; i < knots.length; i++) {
    const a = knots[i-1], b = knots[i];
    const floorA = Math.min(top, a.heights[0]-FOOTING), floorB = Math.min(top, b.heights[0]-FOOTING);
    if (floorA >= top && floorB >= top) continue;
    const av = vertex(a, floorA), bv = vertex(b, floorB);
    quad(g, key, av, bv, vertex(b,top), vertex(a,top));
    recordFooting(g, part.id, av, bv, top, top, floorA===top || floorB===top);
  }
}

// A lower retaining wall follows the land, with a walk behind its parapet.
// The return is tapered at both corners inside the original parcel.
export function hillsideWall(g, face, part, stone, crown, height, depth) {
  const { w, point } = face;
  const lines = [
    [point(0,0),point(w,0)],
    [point(depth*3,0,depth),point(w-depth*3,0,depth)],
  ];
  const stations = gradeStations(g, lines, () => 0);
  const at = (line,t,y) => {
    const [a,b] = lines[line];
    return [a[0]+(b[0]-a[0])*t, y, a[2]+(b[2]-a[2])*t];
  };
  const section = ({t,heights}) => {
    const top = heights[0] + height, trim = g.geographicElevation ? FOOTING : 0;
    return [at(0,t,heights[0]-trim),at(0,t,top),at(1,t,top),at(1,t,Math.min(top,heights[1]-trim))];
  };
  let a = section(stations[0]);
  quad(g,stone,...a);
  for (const station of stations.slice(1)) {
    const b = section(station);
    quad(g,stone,a[0],b[0],b[1],a[1]);
    quad(g,crown,a[1],b[1],b[2],a[2]);
    quad(g,stone,b[3],a[3],a[2],b[2]);
    recordFooting(g,part.id,a[0],b[0],a[1][1],b[1][1]);
    recordFooting(g,part.id,a[3],b[3],a[2][1],b[2][1]);
    a = b;
  }
  quad(g,stone,...a.reverse());
}

// Join the inside skin and returns to the same footing as the outer wall.
export function groundedCoping(g, face, part, stone, crown, nominal, top, depth, inset) {
  const { w, point } = face;
  const length = w-2*inset;
  if (length <= .001) return;
  const at = (u,y) => point(w-inset-u,y,depth);
  const a = at(length,top), b = at(0,top);
  quad(g,crown,point(0,top),point(w,top),b,a);
  function low([x,,z]) {
    const y = g.geographicElevation ? wallGrade(g,x,z,nominal)-FOOTING : nominal;
    return [x,Math.min(top,y),z];
  }
  groundedBase(g,{
    w:length, point:at,
    rect:(key,u,v,y,h)=>quad(g,key,at(u,y),at(v,y),at(v,h),at(u,h)),
  },stone,part,nominal,top);
  quad(g,stone,low(a),low(point(0,top)),point(0,top),a);
  quad(g,stone,low(point(w,top)),low(b),b,point(w,top));
}
