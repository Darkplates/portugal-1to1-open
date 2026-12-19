import { PT, ROAD, RF, ZONE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { islandInterior } from '../ground/roadside.js';
import { terrainSampler } from '../ground/terrain.js';
import { COVER } from './biomes.js';
const LAWN = 50;

// pipeline/bake/features.js samples natural=tree_row every seven metres.
// Its IDs are -1-hash32(way,sample). Municipal IDs start below -2^48.
// Match only a parallel surface road and keep the original species and roots.
function treeRows(tile) {
  const points = (tile.points ?? []).filter(p => p.kind === PT.TREE && p.id < 0 && p.id >= -4294967296);
  if (points.length < 2) return;
  const roots = [];
  const roads = tile.roads.filter(r => (r.cls <= ROAD.SERVICE || r.cls === ROAD.LINK) &&
    !r.layer && !(r.flags & (RF.TUNNEL | RF.BRIDGE)));
  if (!roads.length) return;
  const cells = new Map();
  for (const p of points) {
    const key = Math.floor(p.y/8)*128+Math.floor(p.x/8);
    if (!cells.has(key)) cells.set(key,[]);
    cells.get(key).push(p);
  }
  for (const p of points) {
    const key = Math.floor(p.y/8)*128+Math.floor(p.x/8);
    const neighbours = [];
    for (let j=-1; j<=1; j++) for (let i=-1; i<=1; i++) {
      for (const q of cells.get(key+j*128+i) ?? []) {
        const d2 = (p.x-q.x)**2+(p.y-q.y)**2;
        if (d2 >= 6.5**2 && d2 < 7.05**2) neighbours.push(q);
      }
    }
    if (!neighbours.length) continue;
    let gap = Infinity, parallel = false;
    for (const {pts,width} of roads) for (let i=2; i<pts.length; i+=2) {
      const dx = pts[i]-pts[i-2], dy = pts[i+1]-pts[i-1];
      const u = p.x-pts[i-2], v = p.y-pts[i-1], length2 = dx*dx+dy*dy;
      if (!length2) continue;
      const t = Math.max(0, Math.min(1, (u*dx+v*dy)/length2));
      const d = Math.hypot(u-dx*t,v-dy*t)-(width || 6)/2;
      if (d >= gap) continue;
      gap = d;
      parallel = neighbours.some(q => ((p.x-q.x)*dx+(p.y-q.y)*dy)**2 > 33*length2);
    }
    if (!parallel || gap < 1.25 || gap > 12) continue;
    const roll = hash32(p.id)/4294967296;
    // Leave room over kerbs, broaden the canopies along wider verges.
    const width = Math.min(1.38,1.02+gap*.075) + .1*roll;
    roots.push(p.x,-p.y,width,1.11+.18*roll);
  }
  return roots.length ? Float32Array.from(roots) : undefined;
}

export function rowTransform(roots) {
  if (!roots) return;
  const lookup = new Map();
  for (let i=0; i<roots.length; i+=4) lookup.set(roots[i]+','+roots[i+1],i);
  return matrices => {
    let output;
    for (let i=0; i<matrices.length; i+=16) {
      const k = lookup.get(matrices[i+12]+','+matrices[i+14]);
      if (k === undefined) continue;
      const scale = Math.hypot(matrices[i],matrices[i+2]);
      if (!scale) continue;
      output ??= matrices.slice();
      for (let axis=0; axis<3; axis++) {
        const factor = roots[k+(axis === 1 ? 3 : 2)]/scale;
        for (let j=0; j<3; j++) output[i+4*axis+j] *= factor;
      }
    }
    return output ?? matrices;
  };
}

export function roadsidePlan(tile) {
  const { roads, size } = tile;
  if (!roads?.length || size !== 512) return;
  const islands = [];
  if (roads.some(r => r.flags & RF.ONEWAY)) for (const area of tile.areas ?? []) {
    if (!area.rings?.length) continue;
    const island = islandInterior(area, roads);
    if (!island) continue;
    const { x, y, radius } = island;
    if (islands.some(p => Math.hypot(p.x-x,p.y-y)<radius)) continue;
    const occupied = (tile.points ?? []).some(p => Math.hypot(p.x-x,p.y-y)<radius+1);
    islands.push({ x, y, radius, occupied, ring: area.rings[0] });
  }
  const roots = treeRows(tile);
  if (islands.length || roots) return { islands, roots };
}

// Interpolate the actual 29 cm centre and 21 cm rim of Ground's soil fan.
function lawnHeight(island, sample) {
  const { x, y, ring } = island, top = sample(x,y)+.29;
  const edge = [];
  for (let i=0; i<ring.length; i+=2) {
    const u = ring[i]-x, v = ring[i+1]-y;
    const scale = 1-.27/Math.hypot(u,v);
    edge.push([u*scale,v*scale,sample(x+u,y+v)+.21-top]);
  }
  return (u,v) => {
    for (let i=0; i<edge.length; i++) {
      const [a,b,h] = edge[i], [c,d,z] = edge[(i+1)%edge.length];
      const det = a*d-b*c, s = (u*d-v*c)/det, t = (v*a-u*b)/det;
      if (s>=-1e-6 && t>=-1e-6) return top+s*h+t*z;
    }
    return top;
  };
}

function plantIsland(island, sample, put, model) {
  const { x, y, radius, occupied } = island;
  const h = lawnHeight(island,sample), centre = h(0,0);
  const r = radius*.9, sides = 24, a = Math.PI/sides;
  // Close the edge of each wedge into the soil. All wedges share the apex.
  for (let i=0; i<sides; i++) {
    const angle = 2*a*i, width = 2*r*Math.sin(a), depth = r*Math.cos(a);
    const ha = h(r*Math.cos(angle+a), r*Math.sin(angle+a));
    const hb = h(r*Math.cos(angle-a), r*Math.sin(angle-a));
    const mid = (ha+hb)/2;
    put(model.TERRACE,x+depth*Math.cos(angle),y+depth*Math.sin(angle),mid+.054-1,
      angle-Math.PI/2,width,1,depth,LAWN,.5+(centre-mid)/10,(hb-ha)/width);
  }
  if (occupied) return;
  const count = Math.min(14,Math.max(3,Math.floor(r*1.35)));
  for (let i=0; i<count; i++) {
    const t = i*2*Math.PI/count, u = .59*r*Math.cos(t), v = .59*r*Math.sin(t);
    const width = Math.min(2.4,r*.47);
    put(model.SCRUB,x+u,y+v,h(u,v),t+Math.PI/2,width,.57+.09*Math.sin(3*t),width*.8,7,.5,0);
  }
  if (radius >= 9) put(model.ORCHARD,x,y,centre,.43,3.8,3.25,3.5,COVER.OLIVE,.56,0);
}

export function valley(data) {
  return data.zone === ZONE.MAINLAND && data.originX >= 26000 && data.originX < 52500 &&
    data.originY >= 159000 && data.originY < 173000;
}

export function roadsideEntry(data, terrain, model, limit, stride) {
  const douro = valley(data);
  if (!data.roadside && !douro) return data;
  const groups = data.groups.map(g => {
    if (!douro || g.model !== model.TERRACE && g.model !== model.VINE) return g;
    const values = g.values.slice();
    for (let i=0; i<values.length; i+=stride) {
      if (values[i+7] !== COVER.TERRACE) continue;
      // Raise the battered face and the associated vine by the same amount.
      if (g.model === model.TERRACE) {
        values[i+5] += .36;
        values[i+6] *= 1.16;
      } else {
        values[i+1] += .36;
        values[i+6] *= 1.48;
      }
    }
    return { ...g, values };
  });
  if (data.roadside?.islands.length) {
    let room = limit - groups.reduce((s,g) => s+g.values.length/stride,0);
    const sample = terrainSampler({ ...data, terrain });
    const batches = new Map();
    function put(m,u,v,h,...args) {
      if (!batches.has(m)) batches.set(m,[]);
      batches.get(m).push(u,h,-v,...args);
      room--;
    }
    for (const island of data.roadside.islands) if (room >= 39) plantIsland(island,sample,put,model);
    for (const [m, values] of batches) groups.push({ model:m, roadside:true, values:Float32Array.from(values) });
  }
  return { ...data, groups };
}
