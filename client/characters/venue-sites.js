import { PT, RF, ROAD } from '../../shared/enums.js';
import { wallAt } from '../decor/sites.js';

const traffic = road => road.cls < ROAD.PEDESTRIAN;
const street = road => road.cls === ROAD.PEDESTRIAN || road.cls === ROAD.LIVING_STREET ||
  (traffic(road) && Boolean(road.flags & (RF.SIDEWALK_LEFT | RF.SIDEWALK_RIGHT)));

export function buildVenueSites(tile, sites) {
  const venues = [];
  for (const { id, kind, x, y } of tile.points ?? []) {
    if (kind !== PT.POI_FOOD || !Number.isFinite(id) || !Number.isFinite(x) || !Number.isFinite(y)) continue;
    const venue = { id, e: tile.originX + x, n: tile.originY + y };
    venues.push(venue);
    const road = sites.roadAt(x, y, 22, street);
    if (!road) continue;
    const front = sites.wallNear(x, y, { target: road, radius: 16, margin: .85 });
    const streetPoint = front ? wallAt(front.wall, front.offset, 1.45) : road;
    const yaw = front ? front.wall.yaw : Math.atan2(road.segment.dy, road.segment.dx);
    const dx = Math.cos(yaw), dy = Math.sin(yaw);
    // Fit the table and both chair positions along the frontage. Keep the
    // approach and the seating out of mapped moving-traffic lanes.
    const clear = (px, py) => {
      if (!sites.inside(px, py, .25) || sites.buildingAt(px, py)) return false;
      const car = sites.roadAt(px, py, 12, traffic);
      return !car || car.d2 >= (car.segment.route.width / 2 + .45) ** 2;
    };
    if ([0, -.95, .95].every(side => clear(streetPoint.x + dx * side, streetPoint.y + dy * side))) {
      venue.front = { e: tile.originX + streetPoint.x, n: tile.originY + streetPoint.y, yaw: yaw + Math.PI / 2,
        night: [-.85, .85].every(side => clear(streetPoint.x - dy * side, streetPoint.y + dx * side)) };
    }
  }
  return venues;
}
