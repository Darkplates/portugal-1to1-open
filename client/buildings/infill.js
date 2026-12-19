import { classifyBuilding, hash32 } from '../../shared/archetypes.js';
import { AREA, BF, LC, PLACE, PT, RF, ROAD, STYLE } from '../../shared/enums.js';
import { styleAt } from '../../shared/regions.js';
import { lateralX, lateralY, offsetPolyline, pointAlong } from '../ground/lines.js';
import { SIDEWALK_WIDTH } from '../ground/roads.js';
import { hasSidewalk, roadKind, roadWidth } from '../ground/styles.js';
import { terrainSampler, tileSize } from '../ground/terrain.js';
import { inPolygon } from '../engine/collision.js';
import { boundsOf, entirelySettled, infillRoadFilter, obstacleIndex, rectangle } from './infill-clearance.js';
import { planUrbanInfill, urbanCentresForTile } from './urban-infill.js';

export const INFILL_COVERAGE = Object.freeze({ trigger: .16, low: .21, target: .30, high: .34 });
export const MAX_INFILL_HOUSES = 192;
const MAX_SLOTS = 3200;
const TILE_EDGE_CLEARANCE = 12;
const NEIGHBOURHOOD_RADIUS = 50;
const SETTLEMENT_RADIUS = 140;
const FRONTAGE_ALIGNMENT = Math.cos(30 * Math.PI / 180);
const RURAL_STYLES = new Set([
  STYLE.MINHO_GRANITE, STYLE.TRAS_OS_MONTES, STYLE.BEIRA_SCHIST, STYLE.BEIRA_GRANITE,
  STYLE.CENTRO_LITORAL, STYLE.OESTE_RIBATEJO, STYLE.ALENTEJO_WHITE, STYLE.ALGARVE,
  STYLE.MADEIRA, STYLE.AZORES,
]);
const RESERVED_AREAS = new Set([
  AREA.PLAZA, AREA.PARKING, AREA.WATER, AREA.PARK, AREA.GARDEN, AREA.PLAYGROUND,
  AREA.PITCH, AREA.BEACH, AREA.CEMETERY, AREA.INDUSTRIAL_YARD, AREA.RAILWAY_YARD,
  AREA.SWIMMING_POOL, AREA.FOOTWAY_AREA, AREA.MARINA, AREA.PIER, AREA.ROCK,
  AREA.WETLAND, AREA.SCHOOLYARD, AREA.CONSTRUCTION, AREA.SALT_PAN, AREA.ROAD_AREA,
]);
const STREET_ORDER = new Map([
  [ROAD.LIVING_STREET, 0], [ROAD.RESIDENTIAL, 0], [ROAD.PEDESTRIAN, 0],
  [ROAD.FOOTWAY, 1], [ROAD.UNCLASSIFIED, 1], [ROAD.TERTIARY, 1],
  [ROAD.SERVICE, 2], [ROAD.PATH, 2], [ROAD.STEPS, 2],
]);
const OFFSETS = [.25, 1.15, 2.4, 3.75, 5.25, 7];
const isSettled = land => land === LC.RESIDENTIAL || land === LC.BUILTUP;

function sumGrid(grid, contribution) {
  const { n } = grid, stride = n + 1;
  const prefix = new Uint32Array(stride * stride);
  for (let j = 0; j < n; j++) {
    let sum = 0;
    for (let i = 0; i < n; i++) {
      sum += contribution(j * n + i);
      prefix[(j + 1) * stride + i + 1] = prefix[j * stride + i + 1] + sum;
    }
  }
  return (left, bottom, right, top) =>
    prefix[top * stride + right] - prefix[bottom * stride + right] -
    prefix[top * stride + left] + prefix[bottom * stride + left];
}

function mappedCoverage(grid, buildings) {
  const { n, step, cls } = grid, half = step / 2;
  const samples = new Uint8Array(n * n);
  for (const { ring, holes = [] } of buildings) {
    const bounds = boundsOf(ring);
    if (!bounds) continue;
    const x0 = Math.max(0, Math.floor(bounds.minX / step)), x1 = Math.min(n - 1, Math.floor(bounds.maxX / step));
    const y0 = Math.max(0, Math.floor(bounds.minY / step)), y1 = Math.min(n - 1, Math.floor(bounds.maxY / step));
    for (let j = y0; j <= y1; j++) {
      for (let i = x0; i <= x1; i++) {
        const index = j * n + i;
        if (samples[index] === 15 || !isSettled(cls[index])) continue;
        for (let sub = 0; sub < 4; sub++) {
          if (samples[index] & (1 << sub)) continue;
          const x = i * step + (.5 + (sub & 1)) * half;
          const y = j * step + (.5 + (sub >> 1)) * half;
          if (inPolygon(ring, holes, x, y)) samples[index] |= 1 << sub;
        }
      }
    }
  }
  const counts = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4];
  return sumGrid(grid, i => counts[samples[i]]);
}

function translate(ring, dx, dy) {
  return dx || dy ? Float64Array.from(ring, (value, i) => value + (i % 2 ? dy : dx)) : ring;
}

function mappedFootprints(tile, neighbours) {
  const mapped = [...(tile.buildings ?? [])];
  for (const other of neighbours) {
    if (other.zone !== tile.zone || other.level !== 0 || other.x === tile.x && other.y === tile.y) continue;
    const dx = other.originX - tile.originX, dy = other.originY - tile.originY;
    if (!Number.isFinite(dx + dy)) continue;
    for (const building of other.buildings ?? []) {
      if (!building.ring) continue;
      mapped.push({ ring: translate(building.ring, dx, dy),
        holes: (building.holes ?? []).map(hole => translate(hole, dx, dy)), landmark: building.landmark });
    }
  }
  return mapped;
}

function streetHalfWidths(road, kind) {
  const half = roadWidth(road, kind) / 2 + (kind === 'tram' || kind === 'rail' ? .48 : 0);
  if (kind === 'water' || !kind) return [half, half];
  return [half + (hasSidewalk(road, 1) ? SIDEWALK_WIDTH : 0),
    half + (hasSidewalk(road, -1) ? SIDEWALK_WIDTH : 0)];
}

function addStreets(roads, obstacles, dx = 0, dy = 0, withAnchors = true, eligible, window) {
  const streets = [];
  for (const road of roads ?? []) {
    const kind = roadKind(road);
    if (!kind && road.cls !== ROAD.WALL && road.cls !== ROAD.CITY_WALL && !road.landmarkId) continue;
    const [left, right] = streetHalfWidths(road, kind);
    const half = Math.max(left, right);
    const anchors = withAnchors && (!window || window.anchors.has(road.id));
    const inBounds = !window || window.roadWithinBounds(road, dx, dy, half);
    if (!anchors && !inBounds) continue;
    const path = offsetPolyline(road.pts, road.z, half);
    for (let i = 1; inBounds && i < path.sections.length; i++) {
      const a = path.sections[i - 1], b = path.sections[i];
      obstacles.add([
        lateralX(a, -right) + dx, lateralY(a, -right) + dy,
        lateralX(b, -right) + dx, lateralY(b, -right) + dy,
        lateralX(b, left) + dx, lateralY(b, left) + dy,
        lateralX(a, left) + dx, lateralY(a, left) + dy,
      ], [], road.landmarkId ? .6 : .1);
    }
    const rank = eligible ? (eligible(road) ? 0 : undefined) : STREET_ORDER.get(road.cls);
    if (anchors && rank !== undefined && path.length >= (eligible ? 4.2 : 5.5) &&
        !(road.flags & (RF.BRIDGE | RF.TUNNEL | RF.AREA_EDGE)) && !road.landmarkId &&
        !road.layer && half <= 8) {
      streets.push({ path, left, right, rank, id: road.id });
    }
  }
  return streets.sort((a, b) => a.rank - b.rank || a.id - b.id ||
    a.path.points[0].x - b.path.points[0].x || a.path.points[0].y - b.path.points[0].y);
}

function slotBoxes(streets, tile, grid) {
  const slots = [];
  let attempts = 0;
  for (const { path, left, right, id } of streets) {
    const first = path.points[0];
    const row = hash32(tile.zone, tile.x, tile.y, id, Math.round(first.x * 10), Math.round(first.y * 10));
    for (const side of [-1, 1]) {
      const half = side === 1 ? left : right;
      let index = 0, position = 0.2 + ((row >>> (side === 1 ? 8 : 16)) & 255) / 255 * 2;
      while (position + 5.4 <= path.length) {
        if (++attempts > MAX_SLOTS) return slots;
        const seed = hash32(row, side, Math.round(position * 100));
        const width = Math.min(path.length - position - .15, 5 + (seed & 255) / 255 * 4);
        const start = pointAlong(path, position, index);
        const middle = pointAlong(path, position + width / 2, start.index);
        const end = pointAlong(path, position + width, middle.index);
        const dx = end.x - start.x, dy = end.y - start.y, span = Math.hypot(dx, dy);
        if (width >= 5 && span >= width * .85 && isSettledNear(grid, middle.x, middle.y)) {
          const ux = dx / span, uy = dy / span;
          const bend = side * (-uy * (middle.x - start.x) + ux * (middle.y - start.y));
          slots.push({ x: (start.x + end.x) / 2, y: (start.y + end.y) / 2,
            ux, uy, width, half: half + Math.max(0, bend), seed, side });
        }
        position += width + .15 + (seed >>> 26) / 64 * .45;
        index = end.index;
      }
    }
  }
  return slots;
}

function isSettledNear(grid, x, y) {
  const { n, step, cls } = grid, range = Math.ceil(8 / step);
  const i = Math.floor(x / step), j = Math.floor(y / step);
  for (let y = Math.max(0, j - range); y <= Math.min(n - 1, j + range); y++) {
    for (let x = Math.max(0, i - range); x <= Math.min(n - 1, i + range); x++) {
      if (isSettled(cls[y * n + x])) return true;
    }
  }
  return false;
}

function alignsWithNearestStreet(box, streets) {
  let best = Infinity, alignment = 0;
  for (const { path } of streets) {
    for (let i = 0; i + 1 < path.points.length; i++) {
      const { x, y, dx, dy, length } = path.points[i];
      const px = box.x - x, py = box.y - y;
      const along = Math.max(0, Math.min(length, px * dx + py * dy));
      const distance2 = (px - dx * along) ** 2 + (py - dy * along) ** 2;
      if (distance2 < best) {
        best = distance2;
        alignment = Math.abs(box.ux * dx + box.uy * dy);
      }
    }
  }
  return alignment >= FRONTAGE_ALIGNMENT;
}

function gridWindow(i, j, range, n) {
  return [Math.max(0, i - range), Math.max(0, j - range),
    Math.min(n, i + range + 1), Math.min(n, j + range + 1)];
}

function makeHouse(tile, box, ground, base, levels) {
  const x = tile.originX + box.x, y = tile.originY + box.y;
  const seed = hash32(tile.zone, tile.x, tile.y, Math.round(box.x * 100), Math.round(box.y * 100));
  const id = -(0x1_0000_0000 + seed);
  const roofDirection = (Math.atan2(-box.uy, box.ux) * 180 / Math.PI + 360) % 360;
  const props = classifyBuilding({
    id, centroid: [x, y], rings: [box.ring],
    tags: { building: 'terrace', 'building:levels': String(levels), 'roof:direction': String(roofDirection) },
  }, { zone: tile.zone });
  if (!RURAL_STYLES.has(props.style)) return null;
  return {
    ...props, id, ring: box.ring, holes: [], name: '', landmark: '', groundZ: ground, baseZ: base,
    seed: hash32(id), flags: props.flags | BF.HEIGHT_ESTIMATED, userData: { synthetic: true },
  };
}

function canPlanInfill(tile, level, synthetic) {
  const { n, cls } = tile.landcover ?? {};
  return synthetic && level === 0 && tile.roads?.length && Number.isInteger(n) && n >= 2 &&
    cls?.length === n * n && Number.isFinite(tile.originX + tile.originY) &&
    tile.terrain?.n >= 2 && tile.terrain.heights?.length === tile.terrain.n ** 2;
}

export function planUrbanBuildingInfill(tile, { level = tile.level, synthetic = true, neighbours = [],
  landmarkFootprints = [] } = {}) {
  const urban = canPlanInfill(tile, level, synthetic) && tileSize(tile) === 512 && urbanCentresForTile(tile);
  if (!urban) return undefined;
  const plans = planUrbanInfill(tile, urban, { neighbours, landmarkFootprints }, addStreets, RESERVED_AREAS);
  for (const owner of neighbours) {
    if (owner.zone !== tile.zone || owner.x === tile.x && owner.y === tile.y) continue;
    const key = `${owner.zone}/0/${owner.x}/${owner.y}`;
    if (!urbanCentresForTile(owner) || tileSize(owner) !== 512 ||
        !canPlanInfill(owner, owner.level, synthetic)) plans.delete(key);
  }
  return plans;
}

export function planBuildingInfill(tile, { level = tile.level, synthetic = true, neighbours = [],
  landmarkFootprints = [] } = {}) {
  if (!canPlanInfill(tile, level, synthetic)) return [];
  const size = tileSize(tile);
  const urban = planUrbanBuildingInfill(tile, { level, synthetic, neighbours, landmarkFootprints });
  if (urban) return urban.get(`${tile.zone}/0/${tile.x}/${tile.y}`) ?? [];
  if (!RURAL_STYLES.has(styleAt(tile.zone, tile.originX + size / 2, tile.originY + size / 2))) return [];
  const { n, cls } = tile.landcover;
  const grid = { n, cls, step: size / n };
  let settled = 0;
  for (const land of cls) settled += Number(isSettled(land));
  const cellArea = grid.step ** 2;
  if (settled * cellArea < 1_000 || settled > cls.length * .60) return [];
  const mapped = mappedFootprints(tile, neighbours);
  if (mapped.length === 0 && !tile.points?.some(p => p.kind === PT.PLACE_LABEL &&
      [PLACE.TOWN, PLACE.VILLAGE, PLACE.HAMLET].includes(p.attr))) return [];
  const mappedSum = mappedCoverage(grid, mapped);
  const mappedArea = mappedSum(0, 0, n, n) * cellArea / 4;
  const target = settled * cellArea * INFILL_COVERAGE.target;
  if (mappedArea >= settled * cellArea * INFILL_COVERAGE.trigger) return [];
  const settledSum = sumGrid(grid, i => Number(isSettled(cls[i])));
  const obstacles = obstacleIndex(size);
  for (const b of mapped) obstacles.add(b.ring, b.holes, b.landmark ? .6 : .08);
  for (const b of landmarkFootprints) obstacles.add(b.ring, b.holes, .6);
  for (const area of tile.areas ?? []) {
    if (RESERVED_AREAS.has(area.cls) && area.rings?.length) obstacles.add(area.rings[0], area.rings.slice(1));
  }
  const streetTiles = [tile];
  for (const other of neighbours) {
    if (other.zone !== tile.zone || other.level !== 0 || other.x === tile.x && other.y === tile.y) continue;
    addStreets(other.roads, obstacles, other.originX - tile.originX, other.originY - tile.originY, false);
    streetTiles.push(other);
  }
  const streets = addStreets(tile.roads, obstacles);
  const slots = slotBoxes(streets, tile, grid);
  const terrain = terrainSampler(tile);
  const houses = [];
  let addedArea = 0;
  const range = Math.ceil(NEIGHBOURHOOD_RADIUS / grid.step);
  const settlementRange = Math.ceil(SETTLEMENT_RADIUS / grid.step);
  // Place directly beside a lane before trying more distant setbacks. Every
  // attempt uses the same frontage so retries cannot move a row along the street.
  place: for (const offset of OFFSETS) {
    for (const slot of slots) {
      if (slot.used) continue;
      const { x, y, ux, uy, width, half, side, seed } = slot;
      const depth = 7.5 + ((seed >>> 8) & 255) / 255 * 5;
      const setback = (half + offset + depth / 2) * side;
      const bx = x - uy * setback, by = y + ux * setback;
      const box = rectangle(bx, by, ux, uy, width, depth);
      if (box.minX < TILE_EDGE_CLEARANCE || box.maxX > size - TILE_EDGE_CLEARANCE ||
          box.minY < TILE_EDGE_CLEARANCE || box.maxY > size - TILE_EDGE_CLEARANCE ||
          !entirelySettled(box, grid, isSettled) || obstacles.conflicts(box)) continue;
      const i = Math.floor(bx / grid.step), j = Math.floor(by / grid.step);
      const window = gridWindow(i, j, range, n);
      const local = settledSum(...window);
      if (local * cellArea < 500 || mappedSum(...window) >= local * INFILL_COVERAGE.trigger * 4) continue;
      const settlement = gridWindow(i, j, settlementRange, n);
      if (mappedSum(...settlement) >= settledSum(...settlement) * INFILL_COVERAGE.low * 4 ||
          !alignsWithNearestStreet(box, streets)) continue;
      const grades = [terrain(bx, by)];
      for (let k = 0; k < box.ring.length; k += 2) grades.push(terrain(box.ring[k], box.ring[k + 1]));
      const base = Math.min(...grades);
      const relief = Math.max(...grades) - base;
      if (relief > Math.min(7, depth * .80)) continue;
      const ground = grades.reduce((a, b) => a + b, 0) / grades.length;
      const house = makeHouse(tile, box, ground, base, relief > 3.5 || seed % 5 < 3 ? 2 : 1);
      if (!house) continue;
      houses.push(house);
      obstacles.add(house.ring);
      slot.used = true;
      addedArea += width * depth;
      if (houses.length >= MAX_INFILL_HOUSES || mappedArea + addedArea >= target) break place;
    }
  }
  return infillRoadFilter(streetTiles)(tile, houses);
}
