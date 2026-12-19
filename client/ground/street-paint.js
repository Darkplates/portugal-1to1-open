import { PT, RF, ROAD, SURF } from '../../shared/enums.js';
import { specialLane } from './roadside-paint.js';
import { roadSurface } from './styles.js';

// The existing signed short stores mode in eighths. Reserve 16..28 for
// motorways, 32..44 for kerbed streets, then sixteen 240-unit pages.
// A page holds one event, located to 25 cm over 480 m of centreline.
const key = p => (Math.round(p.x * 100) << 16) | Math.round(p.y * 100);

// Keep entry.paint an integer throughout planning, including on ways with
// fractional stations. Only convert back to the material units at emission.
function eventCode(type, distance) {
  return (64 + type * 960) * 8 + Math.round(distance * 4);
}

export function planPaint(entries, points) {
  if (!entries.length) return;
  const links = new Map();
  const eligible = [];
  for (const walk of entries) {
    const { road, path } = walk;
    if (road.cls !== ROAD.FOOTWAY || road.layer || road.flags & RF.BRIDGE) continue;
    for (let i = 1; i < path.points.length - 1; i++) {
      const p = path.points[i];
      links.set(key(p), walk);
    }
  }

  for (const entry of entries) {
    const { road, path, width } = entry;
    if (road.cls < ROAD.PRIMARY || road.cls > ROAD.RESIDENTIAL || road.cls === ROAD.UNCLASSIFIED ||
        road.layer || road.flags & (RF.BRIDGE | RF.TRAM_TRACKS) || width < 4 || path.length < 10) continue;
    if (width >= 5.5 && path.length >= 14) eligible.push(entry);
    if (!links.size) continue;
    for (const p of path.points) {
      if (p.distance < 5 || p.distance > Math.min(479.75, path.length - 5)) continue;
      const walk = links.get(key(p));
      if (!walk) continue;
      const foot = walk.path.points.find(q => q.x === p.x && q.y === p.y);
      if (!foot || Math.abs(foot.h - p.h) > 0.5 || Math.abs(foot.dx * p.dx + foot.dy * p.dy) > 0.45) continue;
      entry.paint = eventCode(road.flags & RF.ONEWAY ? 1 : 0, p.distance);
      // Only a real paint event can take ownership from a crossing path.
      // The centreline remains available for routing and collision.
      const surface = roadSurface(road);
      if ((surface === SURF.ASPHALT || surface === SURF.CONCRETE) &&
          paintMode(entry, road.lanes || 2) >= 64 && !entry.owner && !walk.owner) {
        (walk.crossings ??= new Set()).add(entry);
      }
      break;
    }
  }

  // A mapped boarding point supports a short bus box, never a whole
  // reserved lane. Only the nearest eligible kerb gets the inscription.
  for (const stop of points ?? []) {
    if (stop.kind !== PT.BUS_STOP) continue;
    let best, station, side, error = 2.8;
    for (const entry of eligible) {
      const { points, length } = entry.path;
      // The centreline cannot get closer than the straight-line distance
      // from its first point minus its length. Reject distant ways once.
      const reach = length + entry.half + error;
      if (Math.abs(stop.x - points[0].x) > reach || Math.abs(stop.y - points[0].y) > reach) continue;
      for (let i = 0; i < points.length - 1; i++) {
        const p = points[i];
        const x = stop.x - p.x, y = stop.y - p.y;
        const t = x * p.dx + y * p.dy;
        if (t < 0 || t > p.length) continue;
        const d = p.distance + t;
        if (d < 7 || d > Math.min(479.75, length - 7)) continue;
        const lateral = y * p.dx - x * p.dy;
        const offset = Math.abs(lateral) - entry.half;
        if (offset < -1 || Math.abs(offset) >= error || (lateral > 0 && entry.road.flags & RF.ONEWAY)) continue;
        if (Math.abs(stop.z - p.h - t / p.length * (points[i + 1].h - p.h)) > 2) continue;
        best = entry;
        station = d;
        side = lateral > 0 ? 3 : 2;
        error = Math.abs(offset);
      }
    }
    if (best && !best.paint) best.paint = eventCode(side, station);
  }
}

export function paintMode(entry, lanes) {
  const cls = entry.road.cls;
  if (cls === ROAD.CYCLEWAY || cls === ROAD.LINK || cls === ROAD.MOTORWAY || cls === ROAD.TRUNK) {
    const mode = specialLane(entry.road, entry.path);
    if (mode) return mode;
  }
  if (!lanes) return 0;
  if (cls === ROAD.MOTORWAY || cls === ROAD.TRUNK) return 16 + lanes;
  // Keep the original count on narrow streets with implausible lane
  // widths. A bus box or crossing would run into the opposite lane.
  if (entry.width / lanes < 2.45) return lanes;
  if (entry.paint && lanes <= 4) return entry.paint / 8 + (lanes - 1) * 240;
  return (entry.left || entry.right) && !(entry.road.flags & RF.BRIDGE) ? 32 + lanes : lanes;
}
