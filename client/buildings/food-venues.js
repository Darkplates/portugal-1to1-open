import { PT } from '../../shared/enums.js';
import { containsPoint } from './polygon.js';

// aFlags uses all eight bits. Bit 10 of the Uint16 appearance finish word is free.
export const FOOD_VENUE_FINISH = 1 << 10;

const REACH = 3;

function nearRing(ring, x, y) {
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[j], [bx, by] = ring[i];
    const dx = bx - ax, dy = by - ay;
    const length2 = dx * dx + dy * dy;
    const t = length2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length2)) : 0;
    if ((x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2 <= REACH * REACH) return true;
  }
  return false;
}

export function foodVenueMatcher(points = []) {
  const venues = points.filter(({ kind, x, y }) => kind === PT.POI_FOOD && Number.isFinite(x) && Number.isFinite(y));
  if (!venues.length) return undefined;
  venues.sort((a, b) => a.x - b.x);

  return (outer, holes) => {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [x, y] of outer) {
      minX = Math.min(minX, x); minY = Math.min(minY, y);
      maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
    }
    minX -= REACH; minY -= REACH;
    maxX += REACH; maxY += REACH;

    let first = 0, end = venues.length;
    while (first < end) {
      const mid = (first + end) >>> 1;
      if (venues[mid].x < minX) first = mid + 1;
      else end = mid;
    }

    for (let i = first; i < venues.length; i++) {
      const { x, y } = venues[i];
      if (x > maxX) break;
      if (y < minY || y > maxY) continue;
      if (!containsPoint(outer, x, y)) {
        if (nearRing(outer, x, y)) return true;
        continue;
      }
      const courtyard = holes.find(hole => containsPoint(hole, x, y));
      if (!courtyard || nearRing(courtyard, x, y)) return true;
    }
    return false;
  };
}
