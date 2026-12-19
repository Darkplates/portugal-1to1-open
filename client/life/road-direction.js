import { RF } from '../../shared/enums.js';
import legacyWays from './legacy-directions.generated.js';

const sourceWays = new Map();
for (const [zone, id, points] of legacyWays) {
  if (!sourceWays.has(zone)) sourceWays.set(zone, new Map());
  sourceWays.get(zone).set(id, points);
}

const SIDEWALKS = RF.SIDEWALK_LEFT | RF.SIDEWALK_RIGHT;
const TOLERANCE = 0.025; // Clipping and tile encoding round vertices to centimetres.

export function legacyWay(tile, road) {
  return road.flags & RF.ONEWAY ? sourceWays.get(tile.zone)?.get(road.id) : undefined;
}

export function normalizeRoadDirection(road, vertices, originX, originY, source) {
  if (!source) return road;
  for (let i = 1; i < vertices.length; i++) {
    const a = vertices[i - 1], b = vertices[i];
    if (Math.hypot(b.x - a.x, b.y - a.y) < 0.10) continue;
    let direction = 0;
    for (let j = 0; j + 3 < source.length; j += 2) {
      const e = source[j] - originX, n = source[j + 1] - originY;
      const dx = source[j + 2] - source[j], dy = source[j + 3] - source[j + 1];
      const length = Math.hypot(dx, dy);
      if (length < 0.10) continue;
      const de = dx / length, dn = dy / length;
      const ae = a.x - e, an = a.y - n, be = b.x - e, bn = b.y - n;
      if (Math.abs(ae * dn - an * de) > TOLERANCE || Math.abs(be * dn - bn * de) > TOLERANCE) continue;
      const u = ae * de + an * dn, v = be * de + bn * dn;
      if (Math.min(u, v) < -TOLERANCE || Math.max(u, v) > length + TOLERANCE) continue;
      const match = Math.sign(v - u);
      if (direction && direction !== match) { direction = 0; break; }
      direction = match;
    }
    if (direction < 0) return road; // Already follows the allowable direction.
    if (direction > 0) {
      vertices.reverse();
      const { flags } = road;
      return { ...road, flags: (flags & ~SIDEWALKS) |
        (flags & RF.SIDEWALK_LEFT ? RF.SIDEWALK_RIGHT : 0) |
        (flags & RF.SIDEWALK_RIGHT ? RF.SIDEWALK_LEFT : 0) };
    }
  }
  return road;
}
