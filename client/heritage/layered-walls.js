import { ARCH, BF, MAT, ROOF, ZONE } from '../../shared/enums.js';
import { inPolygon } from '../engine/collision.js';
import { signedArea } from '../buildings/polygon.js';
import { RIBEIRA_FRONTAGES } from './ribeira-frontages.js';

const MURO_DA_RIBEIRA = 239020089;
const CUT_RESOLUTION = 1000;
const EPS = 1e-8;
const cross = (ax, ay, bx, by) => ax * by - ay * bx;

function edgesFor(ring) {
  const edges = [];
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const x = ring[j], y = ring[j + 1], u = ring[i], v = ring[i + 1];
    if (Math.hypot(u - x, v - y) < EPS) continue;
    edges.push({ x, y, dx: u - x, dy: v - y, minX: Math.min(x, u), maxX: Math.max(x, u),
      minY: Math.min(y, v), maxY: Math.max(y, v), cuts: [0, 1] });
  }
  return edges;
}

function footprint(building) {
  const valid = ring => ring?.length >= 6 && ring.length % 2 === 0 && ring.every(Number.isFinite);
  if (!valid(building.ring)) return null;
  const holes = (building.holes ?? []).filter(valid);
  const edges = [building.ring, ...holes].flatMap(edgesFor);
  if (edges.length < 3) return null;
  const bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const edge of edges) {
    bounds.minX = Math.min(bounds.minX, edge.minX);
    bounds.minY = Math.min(bounds.minY, edge.minY);
    bounds.maxX = Math.max(bounds.maxX, edge.maxX);
    bounds.maxY = Math.max(bounds.maxY, edge.maxY);
  }
  return { ...bounds, shape: building.ring, holes, edges };
}

function overlaps(a, b) {
  return a.minX <= b.maxX + EPS && b.minX <= a.maxX + EPS && a.minY <= b.maxY + EPS && b.minY <= a.maxY + EPS;
}

function splitAtIntersections(a, b) {
  if (!overlaps(a, b)) return;
  const x = b.x - a.x, y = b.y - a.y;
  const det = cross(a.dx, a.dy, b.dx, b.dy);
  const cut = (edge, t) => { if (t > EPS && t < 1 - EPS) edge.cuts.push(t); };
  if (Math.abs(det) > EPS) {
    const t = cross(x, y, b.dx, b.dy) / det;
    const u = cross(x, y, a.dx, a.dy) / det;
    if (t >= -EPS && t <= 1 + EPS && u >= -EPS && u <= 1 + EPS) {
      cut(a, t);
      cut(b, u);
    }
  } else if (Math.abs(cross(x, y, a.dx, a.dy)) <= EPS) {
    const project = (edge, dx, dy) => (edge.dx * dx + edge.dy * dy) / (edge.dx ** 2 + edge.dy ** 2);
    cut(a, project(a, x, y));
    cut(a, project(a, x + b.dx, y + b.dy));
    cut(b, project(b, -x, -y));
    cut(b, project(b, a.dx - x, a.dy - y));
  }
}

function contains({ shape, holes, minX, minY, maxX, maxY }, x, y) {
  return x >= minX && x <= maxX && y >= minY && y <= maxY && inPolygon(shape, holes, x, y);
}

function difference(subject, cutters) {
  const edges = [...subject.edges, ...cutters.flatMap(mask => mask.edges.filter(edge => overlaps(edge, subject)))];
  for (let i = 0; i < edges.length; i++) {
    for (let j = 0; j < i; j++) splitAtIntersections(edges[i], edges[j]);
  }

  const nodes = new Map(), outgoing = new Map(), links = [];
  function node(x, y) {
    const key = `${Math.round(x * CUT_RESOLUTION)}/${Math.round(y * CUT_RESOLUTION)}`;
    if (!nodes.has(key)) nodes.set(key, { x, y });
    return nodes.get(key);
  }
  const inside = (x, y) => contains(subject, x, y) && !cutters.some(cutter => contains(cutter, x, y));
  for (const { x, y, dx, dy, cuts } of edges) {
    cuts.sort((a, b) => a - b);
    const length = Math.hypot(dx, dy);
    for (let i = 1; i < cuts.length; i++) {
      const span = (cuts[i] - cuts[i - 1]) * length;
      if (span < EPS) continue;
      const t = (cuts[i - 1] + cuts[i]) * 0.5;
      const mx = x + t * dx, my = y + t * dy;
      const pad = Math.min(0.002, span / 10) / length;
      const left = inside(mx - dy * pad, my + dx * pad);
      if (left === inside(mx + dy * pad, my - dx * pad)) continue;
      const u = left ? cuts[i - 1] : cuts[i], v = left ? cuts[i] : cuts[i - 1];
      const a = node(x + u * dx, y + u * dy), b = node(x + v * dx, y + v * dy);
      if (a === b) continue;
      if (!outgoing.has(a)) outgoing.set(a, new Map());
      if (outgoing.get(a).has(b)) continue;
      const link = { a, b, angle: Math.atan2(b.y - a.y, b.x - a.x), visited: false };
      outgoing.get(a).set(b, link);
      links.push(link);
    }
  }

  const shells = [], holes = [];
  const tau = 2 * Math.PI;
  for (const start of links) {
    const points = [];
    let edge = start;
    while (edge && !edge.visited) {
      points.push([edge.a.x, edge.a.y]);
      edge.visited = true;
      if (edge.b === start.a) break;
      const reverse = edge.angle + Math.PI;
      let next, best = Infinity;
      for (const candidate of outgoing.get(edge.b)?.values() ?? []) {
        const turn = (reverse - candidate.angle + tau) % tau;
        if (!candidate.visited && turn < best) {
          best = turn;
          next = candidate;
        }
      }
      edge = next;
    }
    if (edge?.b !== start.a || points.length < 3) continue;
    const area = signedArea(points);
    if (Math.abs(area) < 0.01) continue;
    const ring = Float32Array.from(points.flat());
    if (area > 0) shells.push({ ring, holes: [], area });
    else holes.push(ring);
  }
  shells.sort((a, b) => a.area - b.area);
  for (const hole of holes) shells.find(({ ring }) => inPolygon(ring, [], hole[0], hole[1]))?.holes.push(hole);
  return shells;
}

/** Prepare render copies only. The wall is owned by its building tile, including any overhang. */
export function resolveLayeredWalls(tile) {
  if (tile.zone !== ZONE.MAINLAND || !tile.buildings?.length) return tile;
  const wall = tile.buildings.find(building => building.id === MURO_DA_RIBEIRA);
  if (!wall) return tile;
  const subject = footprint(wall);
  const height = wall.height - Math.max(0, wall.roofHeight || 0);
  if (!subject || !Number.isFinite(height) || height <= 0) return tile;

  const buildings = tile.buildings.filter(building => building !== wall);
  const cutters = [];
  const fullResolution = new Set();
  const top = wall.groundZ + height;
  for (const building of buildings) {
    if (building.flags & (BF.UNDERGROUND | BF.OUTLINE_HAS_PARTS)) continue;
    if (tile.level === 0) fullResolution.add(building.id);
    const bottom = building.minHeight > 0.01 ? building.groundZ + building.minHeight : building.baseZ - 0.5;
    if (building.groundZ + building.height <= wall.baseZ - 0.5 || bottom >= top) continue;
    const mask = footprint(building);
    if (mask && overlaps(mask, subject)) cutters.push(mask);
  }
  // Full source outlines also cover owners outside this tile and frontages omitted or
  // simplified by the L1 bake. They use the same zone frame as the uncut wall footprint.
  for (const [id, ring] of RIBEIRA_FRONTAGES) {
    if (fullResolution.has(id)) continue;
    const mask = footprint({ ring: ring.map((value, i) => value - (i % 2 ? tile.originY : tile.originX)) });
    if (mask && overlaps(mask, subject)) cutters.push(mask);
  }
  const fragments = difference(subject, cutters);
  const masonry = { ...wall, archetype: ARCH.FORTIFICATION, material: MAT.GRANITE,
    roofHeight: 0, roofShape: ROOF.FLAT, height, appearanceCode: 0, appearanceEra: undefined, appearanceVariant: undefined };
  for (const { ring, holes } of fragments) buildings.push({ ...masonry, ring, holes });
  return { ...tile, buildings };
}
