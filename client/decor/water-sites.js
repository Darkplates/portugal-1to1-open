import { AREA, RF, ROAD } from '../../shared/enums.js';
import { DECK_AREA_LIFT, waterfrontDecks } from '../ground/decks.js';
import { terrainSampler } from '../ground/terrain.js';
import { MAX_DECK_LIFT, contains, packedRibbonHeight, ribbonIndex, ringBounds,
  unpackWaterLevel, waterFootprint } from '../ground/water-footprint.js';
import { sampleVectorShore } from '../ocean/coast-vector.js';

const PAVED_AREAS = new Set([AREA.ROAD_AREA, AREA.FOOTWAY_AREA, AREA.PLAZA]);
const EPS = 0.0001;
const EDGE_INSET = 0.01;
const DECK_CLEARANCE = 0.04;
const BASE_TOLERANCE = 0.30; // Kerb rise and tile height quantisation.
const EDGE_CELL = 16;
export const WALK_SHORE_MARGIN = 1.5;
const cache = new WeakMap();

function deckRoad(road) {
  return road.cls >= ROAD.MOTORWAY && road.cls <= ROAD.LINK &&
    !(road.flags & (RF.TUNNEL | RF.AREA_EDGE)) &&
    (road.flags & RF.BRIDGE || road.layer > 0 || road.waterfrontDeck);
}

function areaHeight(areas, ground, x, y, base, tolerance, deck, trustedOnly) {
  for (const area of areas) {
    if (trustedOnly && !area.rejected || !contains(area, x, y)) continue;
    const height = Math.max(ground(x, y), area.floor ?? -Infinity) + DECK_AREA_LIFT;
    const delta = Math.abs(height - base);
    if (!Number.isFinite(base) ? height > deck : delta <= tolerance &&
        (delta < Math.abs(deck - base) || delta === Math.abs(deck - base) && height > deck)) deck = height;
  }
  return deck;
}

function supported(level, deckHeight, x, y, base, water) {
  const height = deckHeight(x, y, base);
  if (base >= water - EPS && height > water + DECK_CLEARANCE) return true;
  if (height === -Infinity) return false;
  const trusted = deckHeight(x, y, base, true);
  if (trusted === -Infinity || !(trusted.rejected || water - trusted.height > MAX_DECK_LIFT)) return false;
  const reliable = level(x, y, true);
  return base >= reliable - EPS && trusted.height > reliable + DECK_CLEARANCE;
}

function supportQuery(size, level, deckHeight) {
  return (x, y, base) => {
    if (x < 0 || y < 0 || x > size || y > size) return true;
    const water = level(x, y);
    return water === -Infinity || supported(level, deckHeight, x, y, base, water);
  };
}

export function walkSurface(snapshot, terrain) {
  if (!snapshot) return;
  const { size, decks, rejectedDecks, paved } = snapshot;
  const ground = terrainSampler({ size, terrain });
  const deckHeight = (x, y, base, trustedOnly) => {
    const road = packedRibbonHeight(decks, x, y, base, BASE_TOLERANCE, trustedOnly);
    const height = areaHeight(paved, ground, x, y, base, BASE_TOLERANCE, road, trustedOnly);
    if (!trustedOnly || height === -Infinity) return height;
    return { height, rejected: paved.some(area => area.rejected && contains(area, x, y)) ||
      packedRibbonHeight(rejectedDecks, x, y, base, BASE_TOLERANCE) !== -Infinity };
  };
  return supportQuery(size, unpackWaterLevel(snapshot, ground), deckHeight);
}

function edgeGrid(shapes) {
  const bins = new Map();
  const key = (x, y) => x + y * 1_048_576;
  for (const shape of shapes) for (const ring of shape.rings) {
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const ax = ring[j], ay = ring[j + 1], bx = ring[i], by = ring[i + 1];
      const edge = [ax, ay, bx, by];
      for (let row = Math.floor(Math.min(ay, by) / EDGE_CELL); row <= Math.floor(Math.max(ay, by) / EDGE_CELL); row++) {
        for (let col = Math.floor(Math.min(ax, bx) / EDGE_CELL); col <= Math.floor(Math.max(ax, bx) / EDGE_CELL); col++) {
          const id = key(col, row);
          if (!bins.has(id)) bins.set(id, []);
          bins.get(id).push(edge);
        }
      }
    }
  }
  return function* nearby(west, south, east, north) {
    for (let row = Math.floor(south / EDGE_CELL); row <= Math.floor(north / EDGE_CELL); row++) {
      for (let col = Math.floor(west / EDGE_CELL); col <= Math.floor(east / EDGE_CELL); col++) {
        yield* bins.get(key(col, row)) ?? [];
      }
    }
  };
}

function createWaterSites(tile, footprint) {
  const { size, level, shapes, marine } = footprint;
  const ground = terrainSampler(tile);
  let deckRoads, decks, raised, paved, waterEdges, pavedEdges;
  function roads() {
    if (deckRoads) return deckRoads;
    const { roads } = waterfrontDecks(tile);
    return deckRoads = (tile.roads ?? []).flatMap(source => {
      const road = roads.get(source) ?? source;
      return deckRoad(road) ? [road] : [];
    });
  }
  const deckIndex = () => (decks ??= ribbonIndex(roads()));
  function areas() {
    if (paved) return paved;
    const { areas } = waterfrontDecks(tile);
    return paved = (tile.areas ?? []).flatMap(source => {
      const area = areas.get(source) ?? source;
      if (!(area.cls === AREA.PIER || area.deckFloor !== undefined || area.deckLiftRejected ||
          PAVED_AREAS.has(area.cls))) return [];
      const bounds = ringBounds(area.rings);
      return bounds && footprint.touches(bounds.west, bounds.south, bounds.east, bounds.north)
        ? [{ ...bounds, rings: area.rings, floor: area.deckFloor, rejected: area.deckLiftRejected }] : [];
    });
  }

  const inside = (x, y) => x >= 0 && y >= 0 && x <= size && y <= size;
  // A dry deck alone never changes a placement. A deck bin can already be
  // available after a wet query or when checking a displaced walking side.
  const touches = (west, south, east = west, north = south) => footprint.touches(west, south, east, north) ||
    Boolean(decks?.touches(west, south, east, north));

  function deckHeight(x, y, base, trustedOnly = false) {
    const road = deckIndex().height(x, y, base, BASE_TOLERANCE, trustedOnly);
    const height = areaHeight(areas(), ground, x, y, base, BASE_TOLERANCE, road, trustedOnly);
    if (!trustedOnly || height === -Infinity) return height;
    const rejected = roads().some(road => road.deckLiftRejected) &&
      rejectedIndex().height(x, y, base, BASE_TOLERANCE) !== -Infinity;
    return { height, rejected: rejected || areas().some(area => area.rejected && contains(area, x, y)) };
  }
  let rejected;
  const rejectedIndex = () => (rejected ??= ribbonIndex(roads().filter(road => road.deckLiftRejected)));
  const canPlace = supportQuery(size, level, deckHeight);

  function sitOnDeck(x, y, base, water) {
    if (base < ground(x, y) - BASE_TOLERANCE) return;
    raised ??= ribbonIndex(roads().filter(road => road.waterfrontRaised));
    let height = raised.height(x, y, base, MAX_DECK_LIFT + BASE_TOLERANCE);
    for (const area of areas()) {
      if (area.floor === undefined || !contains(area, x, y)) continue;
      const floor = area.floor + DECK_AREA_LIFT;
      if (floor >= base && (height < base || floor < height)) height = floor;
    }
    if (height > water + DECK_CLEARANCE && height > base) return height;
  }

  function placementHeight(x, y, base) {
    if (!inside(x, y)) return base;
    const water = level(x, y);
    if (water === -Infinity || supported(level, deckHeight, x, y, base, water)) return base;
    return sitOnDeck(x, y, base, water);
  }

  // At most the requested horizontal distance. A projection must land in dry
  // space or on an accessible deck, including near island and pool cut-outs.
  function snap(x, y, base, margin = WALK_SHORE_MARGIN) {
    const seated = placementHeight(x, y, base);
    if (seated !== undefined) return { x, y, h: seated };
    let best, nearest = (margin + EPS) ** 2;
    function candidate(px, py, d = (px - x) ** 2 + (py - y) ** 2) {
      if (d >= nearest || !inside(px, py)) return;
      const water = level(px, py);
      const h = water === -Infinity ? ground(px, py) : deckHeight(px, py, base);
      if (water !== -Infinity && !supported(level, deckHeight, px, py, h, water)) return;
      nearest = d;
      best = { x: px, y: py, h };
    }
    function edge(ax, ay, bx, by) {
      const dx = bx - ax, dy = by - ay, length = Math.hypot(dx, dy);
      if (length < EPS) return;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (length * length)));
      const px = ax + dx * t, py = ay + dy * t;
      const d = (px - x) ** 2 + (py - y) ** 2;
      if (d >= nearest) return;
      const nx = -dy / length * EDGE_INSET, ny = dx / length * EDGE_INSET;
      candidate(px + nx, py + ny, d);
      candidate(px - nx, py - ny, d);
    }
    const west = x - margin, south = y - margin, east = x + margin, north = y + margin;
    waterEdges ??= edgeGrid(shapes);
    pavedEdges ??= edgeGrid(areas());
    for (const edges of [waterEdges, pavedEdges]) {
      for (const [ax, ay, bx, by] of edges(west, south, east, north)) edge(ax, ay, bx, by);
    }
    for (const index of [footprint.ribbons, deckIndex()]) {
      for (const q of index.nearby(west, south, east, north)) {
        for (let i = 0, j = 9; i < 12; j = i, i += 3) edge(q[j], q[j + 1], q[i], q[i + 1]);
      }
    }
    if (marine) {
      const distance = (e, n) => sampleVectorShore(marine.shore, marine.n, e / size, n / size);
      const d = marine.shore && distance(x, y);
      if (d >= 0 && d <= margin + 0.4) {
        const gx = distance(x + 0.1, y) - distance(x - 0.1, y);
        const gy = distance(x, y + 0.1) - distance(x, y - 0.1);
        const norm = Math.hypot(gx, gy);
        if (norm > EPS) candidate(x - gx * (d + 0.005) / norm, y - gy * (d + 0.005) / norm);
      }
      for (let i = 0; i < 16; i++) {
        const angle = i * Math.PI / 8;
        const dx = Math.cos(angle), dy = Math.sin(angle);
        let lo = 0, hi = Math.sqrt(nearest);
        if (level(x + dx * hi, y + dy * hi) !== -Infinity) continue;
        for (let j = 0; j < 8; j++) {
          const mid = (lo + hi) / 2;
          if (level(x + dx * mid, y + dy * mid) === -Infinity) hi = mid;
          else lo = mid;
        }
        candidate(x + dx * hi, y + dy * hi);
      }
    }
    return best;
  }

  function crossesWater(ax, ay, az, bx, by, bz) {
    const west = Math.min(ax, bx), south = Math.min(ay, by), east = Math.max(ax, bx), north = Math.max(ay, by);
    if (!footprint.touches(west, south, east, north)) return false;
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const length = Math.hypot(dx, dy);
    if (length < EPS) return false;
    const delta = Math.min(0.001, 0.002 / length);
    function crossing(x, y, ex, ey) {
      const vx = ex - x, vy = ey - y;
      const det = dx * vy - dy * vx;
      if (Math.abs(det) < EPS) return false;
      const t = ((x - ax) * vy - (y - ay) * vx) / det;
      const u = ((x - ax) * dy - (y - ay) * dx) / det;
      if (t <= 0 || t >= 1 || u < 0 || u > 1) return false;
      const before = Math.max(0, t - delta), after = Math.min(1, t + delta);
      return !canPlace(ax + dx * before, ay + dy * before, az + dz * before) ||
        !canPlace(ax + dx * after, ay + dy * after, az + dz * after);
    }
    waterEdges ??= edgeGrid(shapes);
    for (const [x, y, ex, ey] of waterEdges(west, south, east, north)) {
      if (crossing(x, y, ex, ey)) return true;
    }
    for (const q of footprint.ribbons.nearby(west, south, east, north)) {
      for (let i = 0, j = 9; i < 12; j = i, i += 3) {
        if (crossing(q[i], q[i + 1], q[j], q[j + 1])) return true;
      }
    }
    return false;
  }

  function pack() {
    const packed = footprint.pack();
    packed.decks = deckIndex().pack(footprint.touches);
    packed.rejectedDecks = roads().some(road => road.deckLiftRejected) ? rejectedIndex().pack(footprint.touches) : undefined;
    packed.paved = areas();
    return packed;
  }

  return { canPlace, crossesWater, deckHeight, level, pack, placementHeight, snap, touches };
}

export function waterSites(tile) {
  if (!cache.has(tile)) {
    const footprint = waterFootprint(tile);
    cache.set(tile, footprint && createWaterSites(tile, footprint));
  }
  return cache.get(tile);
}
