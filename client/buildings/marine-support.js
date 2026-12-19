import { ARCH, AREA, BF, LC, RF, ROAD, SURF } from '../../shared/enums.js';
import { coarseCoastForZone } from '../ground/coast-source.js';
import { COAST_LAND, COAST_SEA, indexCoastline } from '../ground/coastline.js';
import { deckFreeboard, DECK_AREA_LIFT } from '../ground/decks.js';
import { roadWidth } from '../ground/styles.js';
import { contains, DECK_ROAD_LIFT, ringBounds } from '../ground/water-footprint.js';
import { terrainSampler } from '../ground/terrain.js';
import { HARBOUR_WATER_IDS, PORT_BASINS } from '../ocean/regions.js';
import { cleanRing, containsPoint } from './polygon.js';

export const MARINE_SUPPORT_REACH = 384;
const WATER = 0;
const MIN_DECK_Z = .50;
const MOLE_Z = 1;
const WET_SHARE = .90;
const MIN_SHARED_DECK = .60;
const SKIP = BF.LANDMARK | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND;

function coastNearTile(tile) {
  const { originX, originY, size } = tile;
  if (tile.coastlines?.length) return { index: indexCoastline(tile.coastlines), ox: 0, oy: 0 };
  if (!Number.isFinite(originX + originY)) return;
  const index = coarseCoastForZone(tile.zone);
  const reach = MARINE_SUPPORT_REACH;
  const bounds = { minX: originX - reach, minY: originY - reach,
    maxX: originX + size + reach, maxY: originY + size + reach };
  if (index?.edges(bounds).size) return { index, ox: originX, oy: originY };
}

function deckQuery(tile) {
  const piers = [];
  for (const area of tile.areas ?? []) {
    if (area.cls !== AREA.PIER || !Number.isFinite(area.z)) continue;
    const bounds = ringBounds(area.rings);
    if (bounds) piers.push({ ...bounds, rings: area.rings, height: Math.max(area.z + DECK_AREA_LIFT, deckFreeboard(area)) });
  }
  const segments = [];
  for (const road of tile.roads ?? []) {
    const { flags, pts, z, cls } = road;
    if (flags & (RF.TUNNEL | RF.AREA_EDGE) || road.layer < 0 ||
        !(cls >= ROAD.MOTORWAY && cls <= ROAD.LINK) ||
        !(flags & RF.BRIDGE || cls === ROAD.FOOTWAY && road.surface === SURF.WOOD) || !pts || !z) continue;
    const half = roadWidth(road, 'road') / 2;
    for (let i = 2; i < pts.length; i += 2) {
      const ax = pts[i - 2], ay = pts[i - 1], dx = pts[i] - ax, dy = pts[i + 1] - ay;
      const zz = z[i / 2 - 1], endZ = z[i / 2], length2 = dx * dx + dy * dy;
      if (length2 > 0 && Number.isFinite(zz + endZ)) {
        segments.push({ ax, ay, dx, dy, length2, reach2: half * half, zz, endZ });
      }
    }
  }
  return (x, y) => {
    let height = -Infinity;
    for (const pier of piers) if (contains(pier, x, y)) height = Math.max(height, pier.height);
    for (const { ax, ay, dx, dy, length2, reach2, zz, endZ } of segments) {
      const px = x - ax, py = y - ay, t = (px * dx + py * dy) / length2;
      if (t >= 0 && t <= 1 && (px - t * dx) ** 2 + (py - t * dy) ** 2 <= reach2) {
        height = Math.max(height, Math.max(zz + t * (endZ - zz) + DECK_ROAD_LIFT, MIN_DECK_Z));
      }
    }
    return height;
  };
}

function harbourAreas(tile) {
  const { originX, originY, size } = tile;
  const areas = [];
  function add(rings) {
    const bounds = ringBounds(rings);
    if (bounds && bounds.east >= 0 && bounds.north >= 0 && bounds.west <= size && bounds.south <= size) {
      areas.push({ ...bounds, rings });
    }
  }
  for (const { id, cls, rings } of tile.areas ?? []) {
    if (cls === AREA.MARINA || (cls === AREA.WATER && HARBOUR_WATER_IDS.has(id))) add(rings);
  }
  for (const ring of PORT_BASINS[tile.zone] ?? []) {
    add([ring.map((value, i) => value - (i % 2 ? originY : originX))]);
  }
  return areas;
}

function eligible(building) {
  return !(building.flags & (SKIP | BF.PART)) && building.minHeight <= .02 &&
    Number.isFinite(building.baseZ) && building.baseZ <= .35 &&
    Number.isFinite(building.groundZ) && building.groundZ <= 2.5;
}

function isFloatingKiosk(building, area) {
  const type = building.tags?.building;
  return area <= 100 && (building.archetype === ARCH.KIOSK || type === 'kiosk' ||
    (building.tags?.floating === 'yes' && ['office', 'service', 'commercial'].includes(type)));
}

/**
 * L0-only decisions: a landward coastal footprint can be drowned by the WBM
 * raster. Seaward footprints need positive evidence of a deck or floating use.
 * The worker calls this before async regional preparation. Only baked data and
 * the synchronous national coastline enter the decision.
 */
export function marineBuildingSupports(tile, buildings = tile.buildings ?? []) {
  const grid = tile.landcover;
  if (tile.level !== 0 || !buildings.length || !grid?.n || !grid.cls?.length ||
      !buildings.some(eligible)) return;
  if (!grid.cls.includes(LC.SEA) && !grid.cls.includes(LC.WATER)) return;
  const harbours = harbourAreas(tile);
  if (!harbours.length) return;
  const coast = coastNearTile(tile);
  if (!coast) return;
  const { size } = tile, step = size / grid.n, ground = terrainSampler(tile);
  const toCell = value => Math.min(grid.n - 1, Math.floor(value / step));
  const waterCell = (i, j) => {
    const cls = grid.cls[j * grid.n + i];
    return cls === LC.SEA || cls === LC.WATER;
  };
  let deckAt, result;
  for (const building of buildings) {
    if (!eligible(building)) continue;
    const bounds = building.ring?.length >= 6 && ringBounds([building.ring]);
    if (!bounds) continue;
    const { west, south, east, north } = bounds;
    // Missing adjacent water and deck evidence must not remove a seam footprint.
    if (west < 0 || south < 0 || east > size || north > size || east <= west || north <= south) continue;
    if (!harbours.some(shape => contains(shape, (west + east) / 2, (south + north) / 2))) continue;
    let wetCell = false;
    for (let j = toCell(south); j <= toCell(north) && !wetCell; j++) {
      for (let i = toCell(west); i <= toCell(east) && !wetCell; i++) wetCell = waterCell(i, j);
    }
    if (!wetCell) continue;
    const ring = cleanRing(building.ring);
    if (!ring) continue;
    const holes = (building.holes ?? []).map(hole => cleanRing(hole, true)).filter(Boolean);
    let count = 0, wet = 0, land = 0, openSea = 0, low = 0, supported = 0, height = -Infinity;
    for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
      const x = west + (i + .5) * (east - west) / 8;
      const y = south + (j + .5) * (north - south) / 8;
      if (!containsPoint(ring, x, y) || holes.some(hole => containsPoint(hole, x, y))) continue;
      count++;
      const h = ground(x, y);
      if (!waterCell(toCell(x), toCell(y)) || h > 2.5) continue;
      wet++;
      if (h <= WATER + .25) low++;
      const side = coast.index.side(coast.ox + x, coast.oy + y);
      if (side === COAST_LAND) land++;
      if (side === COAST_SEA) openSea++;
      deckAt ??= deckQuery(tile);
      const z = deckAt(x, y);
      if (z !== -Infinity) {
        supported++;
        height = Math.max(height, z);
      }
    }
    if (count < 4 || wet < count * WET_SHARE) continue;
    let decision;
    if (supported >= count * MIN_SHARED_DECK) {
      if (building.baseZ - .5 < height - .02) decision = { kind: 'deck', z: height };
    } else if (land >= count * WET_SHARE) {
      // Only replace the missing grade below the building. A harbour's full
      // apron, piles and coastline belong to the ground and ocean builders.
      if (low >= count / 8) decision = { kind: 'mole', z: Math.max(MOLE_Z, building.groundZ) };
    } else if (openSea >= count * WET_SHARE && supported === 0) {
      if (isFloatingKiosk(building, (east - west) * (north - south))) decision = { kind: 'pontoon', z: MIN_DECK_Z };
      else if (!building.name && !(building.flags & BF.HISTORIC)) decision = { kind: 'drop' };
    }
    if (decision) (result ??= new Map()).set(building, decision);
  }
  return result;
}
