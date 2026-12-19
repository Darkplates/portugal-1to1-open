import { AREA, LC, PT, ROAD, STYLE } from '../../shared/enums.js';
import { makeSites } from '../decor/sites.js';
import { greeneryGroundMask, hardPolygonNear, hardRasterNear } from '../landscape/greenery-clearance.js';

// Regional street furnishing by Hospital de Faro. Coordinates are tile
// metres. Mapped avenue and footway IDs guard the surveyed furniture
// strip against an incompatible rebake.
const blocks = new Map([
  [35, [
    { road: [944603158, 944603160, 944603166], x: 473, y: 411, kind: 'palm', cover: LC.GRASS },
  ]],
  [36, [
    { road: [603476378], x: 93, y: 446, kind: 'palm', cover: LC.RESIDENTIAL, planter: true, paved: true },
    { road: [1460646424], x: 81, y: 446, kind: 'palm', cover: LC.RESIDENTIAL, planter: true, paved: true },
    { road: [942969474], x: 96, y: 446, kind: 'waste-basket', cover: LC.RESIDENTIAL, paved: true },
  ]],
]);
const excluded = new Set([AREA.ROAD_AREA, AREA.FOOTWAY_AREA, AREA.PARKING, AREA.WATER,
  AREA.BEACH, AREA.SAND, AREA.PLAYGROUND, AREA.PITCH, AREA.SCHOOLYARD, AREA.PLAZA]);

function hasFaroStreetProfile(tile) {
  return tile.zone === 0 && tile.y === -574 && blocks.has(tile.x);
}

export function inFaroStreetView(tile) {
  return hasFaroStreetProfile(tile) || tile.zone === 0 && tile.y === -573 && blocks.has(tile.x);
}

export function faroStreetFurniture(tile, quality, lamps = [], otherFurniture = []) {
  if ((quality !== 'high' && quality !== 'ultra') || tile.mock || !hasFaroStreetProfile(tile) ||
      tile.level !== 0 || !tile.landcover?.cls?.length) return [];
  const candidates = blocks.get(tile.x);
  if (!candidates.some(({ road }) => tile.roads?.some(r => road.includes(r.id)))) return [];

  const sites = makeSites(tile), raster = greeneryGroundMask(tile), { n, cls } = tile.landcover;
  const hard = (tile.areas ?? []).filter(({ cls, rings }) => excluded.has(cls) && rings?.length);
  const blockedPoints = (tile.points ?? []).filter(({ kind }) =>
    [PT.TREE, PT.STREET_LAMP, PT.BENCH, PT.WASTE_BASKET, PT.BUS_STOP, PT.BOLLARD].includes(kind));
  const reserved = [...blockedPoints, ...lamps, ...otherFurniture];
  const placements = [];
  for (const { road, x, y, kind, cover, planter, paved } of candidates) {
    const radius = planter ? 1.4 : 1.25;
    if (!sites.inside(x, y, radius) || sites.localStyle(x, y) !== STYLE.ALGARVE ||
        cls[Math.floor(y * n / sites.size) * n + Math.floor(x * n / sites.size)] !== cover) continue;
    const anchor = sites.roadAt(x, y, 22, route => road.includes(route.id));
    // Contained planting and street hardware can stand on the broad paved
    // furniture strip, but cannot occupy an actual road or walk surface.
    const coverMask = paved && raster ? { side: raster.side, hard: raster.hard } : raster;
    if (!anchor || sites.buildingAt(x, y) || sites.wallNear(x, y, { radius: 3, facing: false }) ||
        sites.roadAt(x, y, 18, route => route.cls <= ROAD.CYCLEWAY &&
          sites.roadAt(x, y, route.width / 2 + radius + 1.2, other => other === route)) ||
        Math.sqrt(anchor.d2) < anchor.segment.route.width / 2 + radius + 1.2 ||
        hardRasterNear(sites.size, coverMask, tile.landcover, x, y, radius) ||
        hard.some(({ rings }) => hardPolygonNear(rings, x, y, radius)) ||
        reserved.some(p => Math.hypot(p.x - x, p.y - y) < 3)) continue;
    // Keep a planter or litter bin level on its own footprint.
    const z = sites.ground(x, y, NaN);
    if (!Number.isFinite(z) || (planter || kind !== 'palm') &&
        [[x - .68, y], [x + .68, y], [x, y - .68], [x, y + .68]]
          .some(([a, b]) => Math.abs(sites.ground(a, b, NaN) - z) > .14)) continue;
    const yaw = Math.atan2(x - anchor.x, anchor.y - y);
    if (planter) placements.push({ model: 'tree-planter', x, y, z, yaw, scale: 1 });
    placements.push({ model: kind, x, y, z: z + (planter ? .355 : 0), yaw, scale: planter ? .86 : 1 });
    reserved.push({ x, y });
  }
  return placements;
}
