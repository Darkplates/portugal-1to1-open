import { AREA, RF, ROAD } from '../../shared/enums.js';
import { hasSidewalk } from '../ground/styles.js';
import { local, piece } from './batches.js';
import { insidePolygon } from './sites.js';

const HALF_LENGTH = .17;
const HALF_DEPTH = .055;
const HEIGHT = .026;
const RADIUS = Math.hypot(HALF_LENGTH, HALF_DEPTH);
const WALKWAY = new Set([ROAD.PEDESTRIAN, ROAD.FOOTWAY, ROAD.STEPS]);
const close = (x, y, ax, ay, bx, by) => {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2 <= RADIUS ** 2;
};

function nearArea(rings, x, y) {
  if (insidePolygon(rings, x, y)) return true;
  return rings.some(ring => {
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      if (close(x, y, ring[j], ring[j + 1], ring[i], ring[i + 1])) return true;
    }
    return false;
  });
}

export function kerbStonePlanner(tile, sites) {
  const squares = [];
  for (const { cls, rings } of tile.areas ?? []) {
    if (cls !== AREA.PLAZA && cls !== AREA.FOOTWAY_AREA || !rings?.[0]?.length) continue;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < rings[0].length; i += 2) {
      minX = Math.min(minX, rings[0][i]); maxX = Math.max(maxX, rings[0][i]);
      minY = Math.min(minY, rings[0][i + 1]); maxY = Math.max(maxY, rings[0][i + 1]);
    }
    squares.push({ rings, west: minX - RADIUS, east: maxX + RADIUS, south: minY - RADIUS, north: maxY + RADIUS });
  }
  return (out, road, p, side, color) => {
    const tagged = road.flags & (RF.SIDEWALK_LEFT | RF.SIDEWALK_RIGHT);
    const sidewalk = tagged ? tagged & (side > 0 ? RF.SIDEWALK_LEFT : RF.SIDEWALK_RIGHT) : hasSidewalk(road, side);
    if (road.layer || road.cls > ROAD.SERVICE || !sidewalk || !Number.isFinite(p.h)) return;
    const edge = { x: p.x - p.dy * road.width * .5 * side, y: p.y + p.dx * road.width * .5 * side,
      h: p.h, yaw: p.yaw };
    const [x, y] = local(edge, 0, 0, -.10 * side);
    if (!sites.inside(x, y, RADIUS) || sites.buildingAt(x, y) ||
        squares.some(a => x >= a.west && x <= a.east && y >= a.south && y <= a.north && nearArea(a.rings, x, y))) return;
    const walk = sites.roadAt(x, y, 14, route => WALKWAY.has(route.cls));
    if (walk && walk.d2 <= (walk.segment.route.width * .5 + RADIUS) ** 2) return;
    const anchor = { ...edge, x, y, h: p.h + .20 };
    return out.add('calcadaKerb', [piece(anchor, 'box', 0, -HEIGHT / 2, 0, HALF_LENGTH * 2, HEIGHT, HALF_DEPTH * 2, color)],
      [], '', { kind: 'kerb', anchor, edge, side, budget: 24 });
  };
}

export function fitKerb({ anchor, edge, side }, surface) {
  const tops = [];
  for (const x of [-HALF_LENGTH, HALF_LENGTH]) {
    const upper = local(edge, x, 0, -.16 * side);
    const sidewalk = surface(...upper);
    if (surface.sidewalk && Math.abs(surface.sidewalk(...upper) - sidewalk) > .005) return;
    const carriageway = surface(...local(edge, x, 0, .13 * side));
    const rise = sidewalk - carriageway;
    if (!(rise >= .095 && rise <= .23)) return;
    for (const d of [-HALF_DEPTH, HALF_DEPTH]) tops.push(surface(...local(anchor, x, 0, d)));
  }
  const top = Math.max(...tops);
  // A level inset can follow a shallow kerb but would make a step on a slope.
  if (top - Math.min(...tops) <= .008) return top + .001 - HEIGHT * .5;
}
