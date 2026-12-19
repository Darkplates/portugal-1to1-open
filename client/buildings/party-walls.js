import { ARCH, BF } from '../../shared/enums.js';
import { cleanRing } from './polygon.js';

const CELL = 16;
const TOLERANCE = .025;
const INSET = .06;
const BEARINGS = 4;
const bearingScale = BEARINGS / Math.PI;

function cells(ax, ay, bx, by) {
  const left = Math.floor((Math.min(ax, bx) - TOLERANCE) / CELL);
  const right = Math.floor((Math.max(ax, bx) + TOLERANCE) / CELL);
  const bottom = Math.floor((Math.min(ay, by) - TOLERANCE) / CELL);
  const top = Math.floor((Math.max(ay, by) + TOLERANCE) / CELL);
  return { left, right, bottom, top };
}

function record(building) {
  const { flags, archetype, height, id } = building;
  if (flags & (BF.LANDMARK | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND) ||
      archetype === ARCH.ROOF_ONLY || !Number.isFinite(height) || height <= 0) return;
  const ground = building.groundZ ?? building.baseZ ?? 0;
  const bottom = building.minHeight > .005 ? ground + building.minHeight :
    Math.min(ground, building.baseZ ?? ground) - .5;
  const top = ground + height;
  const priority = ((flags & BF.HEIGHT_ESTIMATED) ? 0 : 2) + ((flags & BF.PART) ? 1 : 0);
  return { building, id, bottom, top, priority };
}

function preferred(a, b) {
  return a.priority > b.priority || a.priority === b.priority &&
    (a.top > b.top || a.top === b.top && a.id < b.id);
}

export function partyWallIndex(tile, buildings, neighbours = [], ringFor = building => cleanRing(building.ring)) {
  const index = new Map(), owners = new WeakMap();
  function add(buildings, dx, dy) {
    for (const building of buildings) {
      const source = building.ring;
      if (!source?.length) continue;
      if ((dx || dy) && typeof source[0] === 'number') {
        let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
        for (let i = 0; i + 1 < source.length; i += 2) {
          west = Math.min(west, source[i]); east = Math.max(east, source[i]);
          south = Math.min(south, source[i + 1]); north = Math.max(north, source[i + 1]);
        }
        if (east + dx < -1 || north + dy < -1 || west + dx > tile.size + 1 || south + dy > tile.size + 1) continue;
      }
      const owner = record(building);
      if (!owner) continue;
      owners.set(building, owner);
      const ring = ringFor(building);
      if (!ring) continue;
      for (let i = 0; i < ring.length; i++) {
        const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % ring.length];
        const x = ax + dx, y = ay + dy, ex = bx + dx, ey = by + dy;
        if (Math.max(x, ex) < -1 || Math.max(y, ey) < -1 ||
            Math.min(x, ex) > tile.size + 1 || Math.min(y, ey) > tile.size + 1 ||
            Math.abs(x - ex) + Math.abs(y - ey) > 1600) continue;
        const edge = { x, y, ex, ey, owner,
          west: Math.min(x, ex), east: Math.max(x, ex), south: Math.min(y, ey), north: Math.max(y, ey) };
        const length = Math.hypot(ex - x, ey - y);
        if (length <= .10) continue;
        const angle = Math.atan2(ey - y, ex - x);
        // Both candidate endpoints must lie in the same 5 cm strip.
        // Include adjacent bearing bins only when this length can reach them.
        const slack = Math.asin(2 * TOLERANCE / length) + 1e-8;
        const first = Math.floor((angle - slack) * bearingScale);
        const last = Math.floor((angle + slack) * bearingScale);
        const { left, right, bottom, top } = cells(x, y, ex, ey);
        for (let j = bottom; j <= top; j++) for (let k = left; k <= right; k++) {
          const base = (j * 65536 + k) * BEARINGS;
          for (let bearing = first; bearing <= last; bearing++) {
            const key = base + (bearing & (BEARINGS - 1));
            const bucket = index.get(key);
            if (bucket) bucket.push(edge);
            else index.set(key, [edge]);
          }
        }
      }
    }
  }
  add(buildings, 0, 0);
  for (const neighbour of neighbours) {
    const dx = neighbour.originX - tile.originX, dy = neighbour.originY - tile.originY;
    if (neighbour.zone === tile.zone && neighbour.level === tile.level && (dx || dy) &&
        Math.abs(dx) <= tile.size && Math.abs(dy) <= tile.size) add(neighbour.buildings, dx, dy);
  }
  return (building, a, b, bottom, top, length = Math.hypot(b[0] - a[0], b[1] - a[1])) => {
    const owner = owners.get(building);
    if (!owner || length <= .10) return 0;
    const [ax, ay] = a, [bx, by] = b;
    const dx = bx - ax, dy = by - ay;
    const ux = dx / length, uy = dy / length;
    const west = Math.min(ax, bx) - TOLERANCE, east = Math.max(ax, bx) + TOLERANCE;
    const south = Math.min(ay, by) - TOLERANCE, north = Math.max(ay, by) + TOLERANCE;
    let covering;
    const bearing = Math.floor(Math.atan2(dy, dx) * bearingScale) & (BEARINGS - 1);
    const cell = cells(ax, ay, bx, by);
    for (let y = cell.bottom; y <= cell.top; y++) for (let x = cell.left; x <= cell.right; x++) {
      const key = (y * 65536 + x) * BEARINGS + bearing;
      for (const edge of index.get(key) ?? []) {
        const { x, y, ex, ey, owner: other } = edge;
        if (other === owner || west > edge.east || east < edge.west || south > edge.north || north < edge.south ||
            !preferred(other, owner) || covering?.has(other) ||
            Math.min(top, other.top) - Math.max(bottom, other.bottom) <= .05) continue;
        const cx = x - ax, cy = y - ay, fx = ex - ax, fy = ey - ay;
        if (Math.max(Math.abs(ux * cy - uy * cx), Math.abs(ux * fy - uy * fx)) > TOLERANCE) continue;
        const start = ux * cx + uy * cy, end = ux * fx + uy * fy;
        if (Math.min(length, Math.max(start, end)) - Math.max(0, Math.min(start, end)) > .10) {
          (covering ??= new Set()).add(other);
        }
      }
    }
    return Math.min(3, covering?.size ?? 0) * INSET;
  };
}
