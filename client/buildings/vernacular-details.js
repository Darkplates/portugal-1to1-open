import { BF, LC, RF, ROAD } from '../../shared/enums.js';
import { roadWidth } from '../ground/styles.js';
import { minhoEdges } from './minho.js';
import { containsPoint, isConvex } from './polygon.js';

export function wallPoint(edge, along, out, h) {
  const { a, ux, uy } = edge;
  return [a[0] + ux * along + uy * out, a[1] + uy * along - ux * out, h];
}

// A horizontal cornice must sit below the lowest actual wall vertex.
// Each clipped plane break is in pitch.walls, including stepped valleys.
export function corniceSeat(pitch,edge,eave) {
  const {a,b,ux,uy,len}=edge;
  let low=Math.min(pitch.heightAt(a),pitch.heightAt(b),pitch.heightAt(wallPoint(edge,len*.5,0)));
  for(const [x,y,z] of pitch.walls ?? []) {
    const dx=x-a[0], dy=y-a[1], u=dx*ux+dy*uy;
    if(u>0 && u<len && Math.abs(dx*uy-dy*ux)<.01) low=Math.min(low,z);
  }
  return Math.min(eave,low)-.045;
}

export function hearthWall(ring, holes, pitch, eave, width, depth) {
  let best;
  for (const edge of minhoEdges(ring)) {
    if (edge.len < width + .8) continue;
    for (const fraction of [.5, .28, .72]) {
      const u = edge.len * fraction;
      if (u < width / 2 + .2 || u > edge.len - width / 2 - .2) continue;
      const inner = [-width / 2, 0, width / 2].map(offset => wallPoint(edge, u + offset, -depth));
      if (inner.some(([x, y]) => !containsPoint(ring, x, y) || holes.some(hole => containsPoint(hole, x, y)))) continue;
      const roof = pitch?.heightAt ? Math.max(...inner.map(pitch.heightAt)) : eave;
      const score = roof - eave + Math.abs(fraction - .5) * .4 - Math.min(edge.len, 18) * .008;
      if (!best || score < best.score) best = { edge, u, roof, score };
    }
  }
  return best;
}

export function insideRoof(ring, x, y, clearance) {
  return ring.every(([ax, ay], i) => {
    const [bx, by] = ring[(i + 1) % ring.length];
    return (bx - ax) * (y - ay) - (by - ay) * (x - ax) >= clearance * Math.hypot(bx - ax, by - ay);
  });
}

export function terraceFixture(ring, depth, width) {
  if (!isConvex(ring)) return;
  const edges = minhoEdges(ring).sort((a, b) => b.len - a.len);
  for (const edge of edges) {
    const { ux, uy, len } = edge;
    if (len < width + .8) continue;
    const [x, y] = wallPoint(edge, len * .62, -depth * .5 - .65);
    if ([-1, 1].every(u => [-1, 1].every(v => insideRoof(ring,
      x + u * ux * width / 2 - v * uy * depth / 2, y + u * uy * width / 2 + v * ux * depth / 2, .30)))) {
      return { x, y, ux, uy };
    }
  }
}

function roadAt(tile, neighbours, x, y, margin) {
  for (const source of [tile, ...(neighbours ?? [])]) {
    if (source.zone !== tile.zone || source.level > 0) continue;
    const u = x + tile.originX - source.originX, v = y + tile.originY - source.originY;
    if (source !== tile && (u < -20 || u > source.size + 20 || v < -20 || v > source.size + 20)) continue;
    for (const road of source.roads ?? []) {
      if (road.cls > ROAD.LINK || road.flags & RF.TUNNEL) continue;
      const reach = roadWidth(road) * .5 + margin;
      const { pts } = road;
      for (let i = 2; i < pts.length; i += 2) {
        const ax = pts[i - 2], ay = pts[i - 1], dx = pts[i] - ax, dy = pts[i + 1] - ay;
        const t = Math.max(0, Math.min(1, ((u - ax) * dx + (v - ay) * dy) / (dx * dx + dy * dy || 1)));
        if ((u - ax - t * dx) ** 2 + (v - ay - t * dy) ** 2 <= reach * reach) return true;
      }
    }
  }
  return false;
}

export function exteriorRunClear(edge, from, to, depth, building, ground, tile, neighbours, street) {
  if ([.06, depth * .55, depth + .05].some(offset => street?.partyRanges(edge, ground, building, offset)
    .some(([start, end]) => end > from && start < to))) return false;
  const grid = tile.landcover;
  for (const along of [from, (2 * from + to) / 3, (from + 2 * to) / 3, to]) {
    const [x, y] = wallPoint(edge, along, depth);
    const i = Math.floor(x * grid?.n / tile.size), j = Math.floor(y * grid?.n / tile.size);
    if (i >= 0 && j >= 0 && i < grid.n && j < grid.n &&
        [LC.WATER, LC.SEA, LC.PLAZA].includes(grid.cls[j * grid.n + i])) return false;
    if (roadAt(tile, neighbours, x, y, .65)) return false;
  }
  return true;
}

export function stoneStairSite(ring, building, finish, { ground, eave }, { tile, neighbours, context, sampleSynthetic }) {
  if (building.levels < 2 || building.levels > 3 || building.flags & BF.PART ||
      finish.ground < 2 || finish.ground > 3.65 || eave - ground - finish.ground < 1.9) return;
  const deck = ground + finish.ground - .06;
  const depth = 1.12, landing = 1.25;
  const edges = minhoEdges(ring).sort((a, b) => b.len - a.len);
  for (const edge of edges) {
    const from = .36;
    const [x, y] = wallPoint(edge, from, depth * .65);
    const foot = sampleSynthetic?.(x, y) ?? ground;
    const climb = deck - foot;
    const steps = Math.ceil(climb / .20);
    const run = steps * .233 + landing;
    if (climb < 1.35 || climb > 3.55 || from + run + .35 > edge.len ||
        !exteriorRunClear(edge, from, from + run, depth, building, ground, tile, neighbours, context.street())) continue;
    const grades = [.3, .65, 1].map(t => {
      const [x, y] = wallPoint(edge, from + run * t, depth);
      return sampleSynthetic?.(x, y) ?? ground;
    });
    const base = Math.min(foot, ...grades) - .25;
    if (foot - base > 1.35 || Math.max(...grades) > deck - .25) continue;
    return { edge, from, depth, landing, deck, foot, base, steps, stepRun: .233 };
  }
}
