import { LC, TILE_SIZE, ZONE } from '../../shared/enums.js';
import { MeshBatch } from './buffers.js';
import { coastForTile } from './coast-source.js';
import { COAST_LAND } from './coastline.js';
import { platformRockStyle } from './platform-rock.js';

// Survey extent for the solid arms and precinct of OSM marina way 155209387.
// The regional coast supplies the footprint. The extent itself creates no land.
const CASCAIS = { west: -112044, south: -107840, east: -111358, north: -107330 };

// Exposed face on coastline way 11288184, including the tagged breakwater
// 1190789462 at its western end. East/north pairs from the local OSM extract.
const CASCAIS_ARMOUR = [
  -112028.85, -107663.97, -112013.35, -107660.36, -112010.51, -107668.76,
  -112017.75, -107681.68, -112024.57, -107694.61, -112024.57, -107708.17,
  -111999.16, -107732.42, -111984.7, -107735.7, -111917.71, -107805.07,
  -111887.72, -107822.27, -111867.73, -107830.21, -111849.39, -107833.56,
  -111828.92, -107833.29, -111808.36, -107829.3, -111786.34, -107818.72,
  -111767.16, -107805.41, -111504.94, -107551.25, -111492.9, -107552.16,
  -111419.53, -107486.23, -111414.87, -107473.66, -111413.01, -107461.68,
  -111393.43, -107437.54, -111368.78, -107405.8, -111370.02, -107397.23,
  -111378.32, -107390.3, -111387.35, -107394.45, -111400.42, -107407.31,
];

export const MARINA_QUAY_MIN_Z = 2.4; // Maximum visual tide (+0.9 m) plus 1.5 m.
const QUAY_TOE = -1;
const EPS = 1e-6;
const plans = new WeakMap();

function surveyBox(tile, size) {
  if (tile.zone !== ZONE.MAINLAND || tile.level > 1 || tile.sea) return;
  const { originX: ox, originY: oy } = tile;
  const west = Math.max(ox, CASCAIS.west), south = Math.max(oy, CASCAIS.south);
  const east = Math.min(ox + size, CASCAIS.east), north = Math.min(oy + size, CASCAIS.north);
  if (west < east && south < north) return { west, south, east, north };
}

function clipEdge({ x, y, bx, by }, { west, south, east, north }) {
  const dx = bx - x, dy = by - y;
  if ((!dx && (x < west || x > east)) || (!dy && (y < south || y > north))) return;
  const u = dx ? (west - x) / dx : -Infinity, v = dx ? (east - x) / dx : Infinity;
  const s = dy ? (south - y) / dy : -Infinity, t = dy ? (north - y) / dy : Infinity;
  const first = Math.max(0, Math.min(u, v), Math.min(s, t));
  const last = Math.min(1, Math.max(u, v), Math.max(s, t));
  if (last <= first) return;
  const ax = x + first * dx, ay = y + first * dy, ex = x + last * dx, ey = y + last * dy;
  return { ax, ay, ex, ey, low: Math.min(ay, ey), high: Math.max(ay, ey), slope: dx / dy };
}

function quayPlan(tile, size) {
  const box = surveyBox(tile, size);
  if (!box) return;
  const coast = coastForTile(tile, { raw: true });
  if (!coast?.precise) return;
  // The worker's terrain and legacy-water views can share one decoded grid.
  const key = tile.landcover ?? tile;
  const cached = plans.get(key);
  if (cached?.index === coast.index && cached.size === size &&
      cached.ox === tile.originX && cached.oy === tile.originY) return cached;
  const { west, south, east, north } = box;
  const edges = [];
  for (const edge of coast.index.edges({ minX: west, minY: south, maxX: east, maxY: north })) {
    const clipped = clipEdge(edge, box);
    if (clipped) edges.push(clipped);
  }
  const plan = { box, edges, index: coast.index, raster: coast.raster, size, ox: tile.originX, oy: tile.originY };
  plans.set(key, plan);
  return plan;
}

function wholeDryCells(plan, n) {
  const { size, ox, oy, box: { west, south, east, north } } = plan;
  const step = size / n;
  const firstX = Math.ceil((west - ox) / step), lastX = Math.floor((east - ox) / step);
  const firstY = Math.ceil((south - oy) / step), lastY = Math.floor((north - oy) / step);
  if (firstX >= lastX || firstY >= lastY) return [];
  const land = plan.raster(n);
  if (typeof land === 'number' && land !== COAST_LAND) return [];
  let boundary;
  for (const edge of plan.edges) {
    const { ax, ay, ex, low, high, slope } = edge;
    const endRow = Math.min(lastY - 1, Math.floor((high - oy) / step));
    for (let j = Math.max(firstY, Math.floor((low - oy) / step)); j <= endRow; j++) {
      const a = low === high ? ax : ax + (Math.max(low, oy + j * step) - ay) * slope;
      const b = low === high ? ex : ax + (Math.min(high, oy + (j + 1) * step) - ay) * slope;
      const start = Math.max(firstX, Math.floor((Math.min(a, b) - ox) / step));
      const end = Math.min(lastX, Math.floor((Math.max(a, b) - ox) / step) + 1);
      if (start >= end) continue;
      (boundary ??= new Uint8Array(n * n)).fill(1, j * n + start, j * n + end);
    }
  }
  const indices = [];
  for (let j = firstY; j < lastY; j++) {
    for (let i = j * n + firstX, end = j * n + lastX; i < end; i++) {
      if (!boundary?.[i] && (land === COAST_LAND || land[i] === COAST_LAND)) indices.push(i);
    }
  }
  return indices;
}

/** Reclassify whole dry cells only. A cell crossed by the coast can still
 * carry water on its seaward side, under the exact raised quay mesh. */
export function marinaLandcover(tile, source) {
  const plan = quayPlan(tile, tile.size ?? TILE_SIZE[tile.level]);
  if (!plan) return source;
  const { n, cls } = source;
  if (plan.rasterSide !== n) {
    plan.dryCells = wholeDryCells(plan, n);
    plan.rasterSide = n;
  }
  let result = cls;
  for (const i of plan.dryCells) {
    if (cls[i] !== LC.SEA && cls[i] !== LC.WATER) continue;
    if (result === cls) result = new Uint8Array(cls);
    result[i] = LC.PLAZA;
  }
  return result === cls ? source : { n, cls: result };
}

function exposed(e, n) {
  for (let i = 2; i < CASCAIS_ARMOUR.length; i += 2) {
    const x = CASCAIS_ARMOUR[i - 2], y = CASCAIS_ARMOUR[i - 1];
    const dx = CASCAIS_ARMOUR[i] - x, dy = CASCAIS_ARMOUR[i + 1] - y;
    const t = Math.max(0, Math.min(1, ((e - x) * dx + (n - y) * dy) / (dx * dx + dy * dy)));
    if ((e - x - t * dx) ** 2 + (n - y - t * dy) ** 2 < 9) return true;
  }
  return false;
}

// Expose the same clipped solid quay edge to the area pass. Exclude rock armour.
export function marinaCoping(tile,heightAt,emit) {
  const plan=quayPlan(tile,tile.size);
  if(!plan) return;
  for(const {ax,ay,ex,ey} of plan.edges) {
    if(exposed((ax+ex)/2,(ay+ey)/2)) continue;
    const dx=ex-ax,dy=ey-ay,len=Math.hypot(dx,dy);
    if(len<EPS) continue;
    const count=Math.ceil(len/12);
    const ox=ax-tile.originX,oy=ay-tile.originY,px=dy/len*0.1,py=dx/len*0.1;
    let x=ox+dx*0/count,y=oy+dy*0/count;
    let z=Math.max(MARINA_QUAY_MIN_Z,heightAt(x-px,y+py));
    for(let i=1;i<=count;i++) {
      const bx=ox+dx*i/count,by=oy+dy*i/count;
      const bz=Math.max(MARINA_QUAY_MIN_Z,heightAt(bx-px,by+py));
      emit(x,y,z,bx,by,bz);
      x=bx; y=by; z=bz;
    }
  }
}

/** Raise only the missing part of the grade. Taller terrain remains visible
 * above the paving, and the coastline is a hard edge on both sides. */
export function buildMarinaQuays(tile, size, heightAt) {
  const plan = quayPlan(tile, size);
  if (!plan) return;
  const { box: { west, south, east, north }, edges, index } = plan;
  const { originX: ox, originY: oy } = tile;
  const batch = new MeshBatch(tile);
  const top = batch.get('gnd.sett');
  const levels = [...new Set([south, north, ...edges.flatMap(edge => [edge.low, edge.high])])].sort((a, b) => a - b);
  const rect = (x, y) => ({ ax: x, ay: y, slope: 0 });
  const left = rect(west, south), right = rect(east, south);
  const at = (edge, y) => Math.max(west, Math.min(east, edge.ax + (y - edge.ay) * edge.slope));
  const topVertex = (x, y) => top.vertex(x - ox, y - oy, MARINA_QUAY_MIN_Z);
  const crossings = [];
  for (let i = 1; i < levels.length; i++) {
    const a = levels[i - 1], b = levels[i], y = (a + b) / 2;
    if (b - a < EPS) continue;
    crossings.length = 0;
    for (const edge of edges) if (edge.low < y && y < edge.high) crossings.push(edge);
    crossings.sort((l, r) => at(l, y) - at(r, y));
    let l = left;
    for (let j = 0; j <= crossings.length; j++) {
      const r = crossings[j] ?? right, xl = at(l, y), xr = at(r, y);
      if (xr - xl > EPS && index.side((xl + xr) / 2, y) === COAST_LAND) {
        const la = at(l, a), ra = at(r, a), lb = at(l, b), rb = at(r, b);
        const sw = topVertex(la, a), se = topVertex(ra, a);
        const nw = topVertex(lb, b), ne = topVertex(rb, b);
        if (ra - la > EPS) top.triangle(sw, se, nw);
        if (rb - lb > EPS) top.triangle(se, ne, nw);
      }
      l = r;
    }
  }
  if (!top.indexCount) return;

  const rockStyle = platformRockStyle(tile, size);
  for (const { ax, ay, ex, ey } of edges) {
    const dx = ex - ax, dy = ey - ay, length = Math.hypot(dx, dy);
    if (length < EPS) continue;
    const rock = exposed((ax + ex) / 2, (ay + ey) / 2);
    const wall = batch.get(rock ? 'gnd.platform' : 'gnd.bank');
    const nx = dy / length, nz = dx / length;
    const count = Math.ceil(length / (rock ? 4 : 12));
    let cap, toe;
    for (let i = 0; i <= count; i++) {
      const x = ax - ox + dx * i / count, y = ay - oy + dy * i / count;
      const z = Math.max(MARINA_QUAY_MIN_Z, heightAt(x - nx * 0.1, y + nz * 0.1));
      // Pin the ends of each armour face to the vector line so joints and
      // tile cuts meet. The toe between them projects seaward.
      const run = rock && i > 0 && i < count ? 1.55 : 0;
      const scale = 1 / Math.hypot(1, run / (z - QUAY_TOE));
      const add = (e, n, h) => wall.vertex(e, n, h, nx * scale, run / (z - QUAY_TOE) * scale, nz * scale,
        0, 0, rockStyle, 1);
      const nextCap = add(x, y, z);
      const nextToe = add(Math.max(0, Math.min(size, x + nx * run)),
        Math.max(0, Math.min(size, y - nz * run)), QUAY_TOE);
      if (i) {
        wall.triangle(cap, toe, nextCap);
        wall.triangle(nextCap, toe, nextToe);
      }
      cap = nextCap; toe = nextToe;
    }
  }
  return { meshes: batch.finish(), heightAt(x, y) {
    const h = heightAt(x, y), e = x + ox, n = y + oy;
    return e >= west && e <= east && n >= south && n <= north && index.side(e, n) === COAST_LAND
      ? Math.max(h, MARINA_QUAY_MIN_Z) : h;
  } };
}
