import { AREA, ZONE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { coastBox, coastForTile } from './coast-source.js';
import { pavingName } from './styles.js';
import { contains, ringBounds } from './water-footprint.js';

const REACH = 60;
const REACH_SQ = REACH ** 2;
const towns = [
  [-9.420, 38.697, 1400, ['avenida marginal', 'avenida rei humberto ii de italia', 'avenida rei humberto ii']],
  [-8.867, 40.152, 1000, ['avenida 25 de abril', 'avenida de 25 de abril']],
  [-8.767, 41.379, 550, ['passeio alegre', 'largo do passeio alegre']],
  [-9.073, 39.598, 950, ['avenida da republica']],
].map(([lon, lat, radius, names]) => ({
  centre: project(ZONE.MAINLAND, lon, lat), radius, names: new Set(names),
}));

function pointSegmentSquared(x, y, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length)) : 0;
  return (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2;
}

function nearSegment(ax, ay, bx, by, cx, cy, dx, dy) {
  if (Math.max(ax, bx) + REACH < Math.min(cx, dx) || Math.max(cx, dx) + REACH < Math.min(ax, bx) ||
      Math.max(ay, by) + REACH < Math.min(cy, dy) || Math.max(cy, dy) + REACH < Math.min(ay, by)) return false;
  const ux = bx - ax, uy = by - ay, vx = dx - cx, vy = dy - cy;
  const determinant = ux * vy - uy * vx;
  if (determinant) {
    const x = cx - ax, y = cy - ay;
    const a = (x * vy - y * vx) / determinant, b = (x * uy - y * ux) / determinant;
    if (a >= 0 && a <= 1 && b >= 0 && b <= 1) return true;
  }
  return pointSegmentSquared(ax, ay, cx, cy, dx, dy) <= REACH_SQ ||
    pointSegmentSquared(bx, by, cx, cy, dx, dy) <= REACH_SQ ||
    pointSegmentSquared(cx, cy, ax, ay, bx, by) <= REACH_SQ ||
    pointSegmentSquared(dx, dy, ax, ay, bx, by) <= REACH_SQ;
}

function nearBeach(ax, ay, bx, by, beach) {
  if (Math.max(ax, bx) + REACH < beach.west || Math.min(ax, bx) - REACH > beach.east ||
      Math.max(ay, by) + REACH < beach.south || Math.min(ay, by) - REACH > beach.north) return false;
  if (contains(beach, ax, ay)) return true;
  return beach.rings.some(ring => {
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      if (nearSegment(ax, ay, bx, by, ring[j], ring[j + 1], ring[i], ring[i + 1])) return true;
    }
    return false;
  });
}

/** Return a predicate for mapped promenades near the sea, or undefined outside their towns. */
export function seafrontPaving(tile) {
  if (tile.zone !== ZONE.MAINLAND) return;
  const { originX: ox, originY: oy, size = 512 } = tile;
  const town = towns.find(({ centre: [e, n], radius }) => e + radius >= ox && e - radius <= ox + size &&
    n + radius >= oy && n - radius <= oy + size);
  if (!town) return;
  const [e, n] = town.centre;
  let coast, beaches;
  return feature => {
    if (!town.names.has(pavingName(feature.name))) return false;
    const points = feature.pts ?? feature.rings?.[0];
    if (!(points?.length >= 4) || points.length % 2 !== 0 || !points.every(Number.isFinite)) return false;
    if (beaches === undefined) {
      const source = coastForTile(tile);
      coast = source?.index && {
        ...source, edges: source.index.edges(coastBox(source.ox, source.oy, size, REACH)),
      };
      beaches = [];
      for (const { cls, rings } of tile.areas ?? []) {
        if (cls !== AREA.BEACH) continue;
        const bounds = ringBounds(rings);
        if (bounds) beaches.push({ ...bounds, rings });
      }
    }
    for (let i = feature.pts ? 2 : 0, j = feature.pts ? 0 : points.length - 2; i < points.length; j = i, i += 2) {
      const ax = points[j], ay = points[j + 1], bx = points[i], by = points[i + 1];
      if (pointSegmentSquared(e - ox, n - oy, ax, ay, bx, by) > town.radius ** 2) continue;
      if (beaches.some(beach => nearBeach(ax, ay, bx, by, beach))) return true;
      if (!coast) continue;
      const x = ax + coast.ox, y = ay + coast.oy, xx = bx + coast.ox, yy = by + coast.oy;
      for (const edge of coast.edges) {
        if (nearSegment(x, y, xx, yy, edge.x, edge.y, edge.bx, edge.by)) return true;
      }
    }
    return false;
  };
}
