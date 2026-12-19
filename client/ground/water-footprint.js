import { AREA, LANDCOVER_N, LC, RF, ROAD } from '../../shared/enums.js';
import { sampleVectorShore, vectorOccupancy, vectorShore } from '../ocean/coast-vector.js';
import { lakesForTile } from '../ocean/lake-mesh.js';
import { coastShelterForTile, ESTUARY_AREAS, isShelteredSeaTile, PORT_BASINS } from '../ocean/regions.js';
import { isReservoirFeature } from '../ocean/water-optics.js';
import { lateralX, lateralY, offsetPolyline } from './lines.js';
import { renderLandcover } from './offshore.js';
import { hasSidewalk, roadWidth } from './styles.js';
import { terrainSampler, tileSize } from './terrain.js';

const cache = new WeakMap();
const WATER_AREAS = new Set([AREA.WATER, AREA.SWIMMING_POOL]);
export const WATER_RIBBON_LIFT = 0.065;
export const DECK_ROAD_LIFT = 0.05;
export const SIDEWALK_WIDTH = 1.6;
export const MAX_DECK_LIFT = 1.5;
const EPS = 0.0001;
const SEA_CELL = 1, TIDAL_CELL = 2, INLAND_SEA_CELL = 3;

export function isWaterway(road) {
  return road.cls >= ROAD.RIVER && road.cls <= ROAD.DRAIN && !(road.flags & RF.TUNNEL);
}

function reachesTidalHeight(heights) {
  for (let i = 0; i < (heights?.length ?? 0); i++) if (heights[i] <= 2.5) return true;
  return false;
}

function marineSource(tile, size) {
  const baked = tile.landcover?.cls;
  const bakedSea = baked?.includes(LC.SEA);
  const ambiguous = !bakedSea && (baked?.includes(LC.DEFAULT) || baked?.includes(LC.ROCK));
  const { n, cls } = (ambiguous ? renderLandcover(tile) : tile.landcover) ?? {};
  if (!cls) return;
  const hasSea = bakedSea || cls.includes(LC.SEA);
  const tidalCandidate = cls.includes(LC.WATER) && reachesTidalHeight(tile.terrain?.heights);
  if (!hasSea && !tidalCandidate) return;
  const { originX = 0, originY = 0 } = tile;
  const shelter = tile.zone === 0 ? coastShelterForTile(originX, originY, size) : undefined;
  const inland = [], sheltered = [];
  for (const area of tile.areas ?? []) {
    let group;
    if (area.cls === AREA.SWIMMING_POOL || area.cls === AREA.WATER && isReservoirFeature(area)) group = inland;
    else if (area.cls === AREA.MARINA || ESTUARY_AREAS.has(area.id)) group = sheltered;
    if (!group) continue;
    const bounds = ringBounds(area.rings);
    if (bounds) group.push({ ...bounds, rings: area.rings });
  }
  for (const ring of PORT_BASINS[tile.zone] ?? []) {
    const rings = [ring.map((value, i) => value - (i % 2 ? originY : originX))];
    const bounds = ringBounds(rings);
    if (bounds?.east >= 0 && bounds?.north >= 0 && bounds?.west <= size && bounds?.south <= size) {
      sheltered.push({ ...bounds, rings });
    }
  }
  const ground = terrainSampler(tile);
  const step = size / n;
  function isSheltered(x, y, sea) {
    return sheltered.some(shape => contains(shape, x, y)) || shelter?.(originX + x, originY + y, sea);
  }
  function hasShelteredCells(clsValue) {
    for (let i = cls.indexOf(clsValue); i !== -1; i = cls.indexOf(clsValue, i + 1)) {
      if (isSheltered((i % n + 0.5) * step, (Math.floor(i / n) + 0.5) * step, clsValue === LC.SEA)) return true;
    }
    return false;
  }
  const fullySheltered = shelter && isShelteredSeaTile(originX, originY, size);
  const canBeSheltered = shelter || sheltered.length;
  let shore, shoreReady = fullySheltered || n !== LANDCOVER_N;
  let modes;
  function cellMode(i) {
    const value = cls[i];
    if (value !== LC.SEA && !(tidalCandidate && value === LC.WATER)) return 0;
    if (value === LC.SEA && !inland.length) return SEA_CELL;
    modes ??= new Uint8Array(cls.length);
    if (modes[i]) return modes[i] - 1;
    const x = (i % n + 0.5) * step, y = (Math.floor(i / n) + 0.5) * step;
    const dry = inland.some(shape => contains(shape, x, y));
    const mode = value === LC.SEA ? (dry ? INLAND_SEA_CELL : SEA_CELL) :
      !dry && ground(x, y) <= 2.5 && (fullySheltered || isSheltered(x, y, false)) ? TIDAL_CELL : 0;
    modes[i] = mode + 1;
    return mode;
  }
  return { n, cellMode, get shore() {
    if (!shoreReady) {
      if (!(canBeSheltered && hasSea && hasShelteredCells(LC.SEA))) {
        shore = vectorShore(tile, size, n);
        if (shore && canBeSheltered && tidalCandidate && hasShelteredCells(LC.WATER)) shore = undefined;
      }
      shoreReady = true;
    }
    return shore;
  } };
}

function waterFootprintSource(tile) {
  const size = tileSize(tile);
  let areas = (tile.areas ?? []).filter(area => WATER_AREAS.has(area.cls));
  const roads = (tile.roads ?? []).filter(isWaterway);
  const sea = Boolean(tile.sea);
  const marine = !sea && marineSource(tile, size);
  if (!areas.length && !marine && !roads.length && !sea) return;
  if (areas.some(area => area.cls === AREA.WATER)) {
    const lakes = lakesForTile(tile);
    if (lakes.length) {
      areas = areas.map(area => {
        const lake = area.cls === AREA.WATER && lakes.find(candidate => candidate.ids.includes(area.id));
        return lake ? { ...area, z: lake.height, lake: true } : area;
      });
    }
  }
  return { size, terrain: tile.terrain, areas, roads, marine, sea };
}

export function ringBounds(rings) {
  if (!rings?.length || !rings.every(ring => ring.length >= 6 && ring.length % 2 === 0 &&
      ring.every(Number.isFinite))) return;
  const outer = rings[0];
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
  for (let i = 0; i < outer.length; i += 2) {
    west = Math.min(west, outer[i]);
    east = Math.max(east, outer[i]);
    south = Math.min(south, outer[i + 1]);
    north = Math.max(north, outer[i + 1]);
  }
  if (west < east && south < north) return { west, south, east, north };
}

export function contains(shape, x, y) {
  if (x < shape.west || x > shape.east || y < shape.south || y > shape.north) return false;
  if (shape.cls === AREA.WATER && shape.rings[0]?.length >= 128) {
    let index = waterRows.get(shape.rings);
    if (index === undefined) waterRows.set(shape.rings, index = indexWaterRows(shape.rings));
    if (index) {
      // Ocean's tile lattice repeatedly crosses each integer northing.
      // Cache the intersections themselves for these bounded rows.
      if (Number.isInteger(y) && y >= 0 && y <= 512) {
        let hits = index.integerRows[y];
        if (hits === undefined) {
          hits = [];
          const edges = index.bands.get(Math.floor(y / 8));
          for (let i = 0; i < (edges?.length ?? 0); i += 4) {
            const ay = edges[i], by = edges[i + 1];
            if ((ay > y) !== (by > y)) hits.push(edges[i + 2] + edges[i + 3] * (y - ay) / (by - ay));
          }
          index.integerRows[y] = hits;
        }
        let inside = false;
        for (let i = 0; i < hits.length; i++) if (x < hits[i]) inside = !inside;
        return inside;
      }
      const edges = index.bands.get(Math.floor(y / 8));
      let inside = false;
      for (let i = 0; i < (edges?.length ?? 0); i += 4) {
        const ay = edges[i], by = edges[i + 1];
        if ((ay > y) !== (by > y) && x < edges[i + 2] + edges[i + 3] * (y - ay) / (by - ay)) inside = !inside;
      }
      return inside;
    }
  }
  let inside = false;
  for (const ring of shape.rings) {
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const y1 = ring[i + 1], y2 = ring[j + 1];
      if ((y1 > y) !== (y2 > y) && x < ring[i] + (ring[j] - ring[i]) * (y - y1) / (y2 - y1)) inside = !inside;
    }
  }
  return inside;
}

const waterRows = new WeakMap();

function indexWaterRows(rings) {
  const rows = new Map();
  for (const ring of rings) for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const ay = ring[i + 1], by = ring[j + 1];
    if (Math.abs(by - ay) > 512) return null;
    if (ay === by || !Number.isFinite(ay) || !Number.isFinite(by)) continue;
    const ax = ring[i], dx = ring[j] - ax;
    for (let row = Math.floor(Math.min(ay, by) / 8); row <= Math.floor(Math.max(ay, by) / 8); row++) {
      if (!rows.has(row)) rows.set(row, []);
      rows.get(row).push(ay, by, ax, dx);
    }
  }
  return { bands: rows, integerRows: [] };
}

function triangleHeight(quad, a, b, c, x, y) {
  const dx = x - quad[a], dy = y - quad[a + 1];
  const bx = quad[b] - quad[a], by = quad[b + 1] - quad[a + 1];
  const cx = quad[c] - quad[a], cy = quad[c + 1] - quad[a + 1];
  const det = bx * cy - by * cx;
  if (Math.abs(det) < EPS) return -Infinity;
  const u = (dx * cy - dy * cx) / det, v = (bx * dy - by * dx) / det;
  return u >= -EPS && v >= -EPS && u + v <= 1 + EPS
    ? quad[a + 2] + u * (quad[b + 2] - quad[a + 2]) + v * (quad[c + 2] - quad[a + 2]) : -Infinity;
}

const binSize = 16;
const binKey = (x, y) => x + y * 1_048_576;

function quadHeight(quad, offset, x, y) {
  return Math.max(triangleHeight(quad, offset, offset + 3, offset + 6, x, y),
    triangleHeight(quad, offset, offset + 6, offset + 9, x, y));
}

function bestHeight(height, best, base, tolerance) {
  if (!Number.isFinite(base)) return Math.max(height, best);
  const delta = Math.abs(height - base);
  return delta <= tolerance && (delta < Math.abs(best - base) ||
    delta === Math.abs(best - base) && height > best) ? height : best;
}

export function packedRibbonHeight(packed, x, y, base, tolerance, trustedOnly = false) {
  if (!packed) return -Infinity;
  const { coordinates, ranges, offsets } = packed;
  const key = binKey(Math.floor(x / binSize), Math.floor(y / binSize));
  let low = 0, high = ranges.length / 3;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (ranges[mid * 3] < key) low = mid + 1;
    else high = mid;
  }
  const bin = low * 3;
  if (ranges[bin] !== key) return -Infinity;
  let best = -Infinity;
  for (let i = ranges[bin + 1]; i < ranges[bin + 2]; i++) {
    const offset = offsets[i];
    if (trustedOnly && !coordinates[offset + 12]) continue;
    best = bestHeight(quadHeight(coordinates, offset, x, y), best, base, tolerance);
  }
  return best;
}

export function ribbonIndex(roads, water = false) {
  const bins = new Map();
  for (const road of roads) {
    const { pts, z } = road;
    if (!pts || !z || z.length * 2 !== pts.length) continue;
    let valid = true;
    for (let i = 0; i < z.length; i++) {
      if (Number.isFinite(pts[i * 2]) && Number.isFinite(pts[i * 2 + 1]) && Number.isFinite(z[i])) continue;
      valid = false;
      break;
    }
    if (!valid) continue;
    const half = roadWidth(road, water ? 'water' : 'road') / 2;
    const offsets = [-half, half];
    if (!water && hasSidewalk(road, -1)) offsets.unshift(-half - SIDEWALK_WIDTH);
    if (!water && hasSidewalk(road, 1)) offsets.push(half + SIDEWALK_WIDTH);
    const lift = water ? WATER_RIBBON_LIFT : DECK_ROAD_LIFT;
    const { sections } = offsetPolyline(pts, z, Math.max(-offsets[0], offsets.at(-1)));
    const trusted = Number(Boolean(road.deckLiftRejected || road.flags & RF.BRIDGE));
    let prev = [], next = [];
    for (const section of sections) {
      for (let i = 0; i < offsets.length; i++) {
        const offset = offsets[i], at = i * 3;
        next[at] = lateralX(section, offset);
        next[at + 1] = lateralY(section, offset);
        next[at + 2] = section.h + (Math.abs(offset) > half ? 0.20 : lift);
      }
      if (prev.length) for (let i = 3; i < next.length; i += 3) {
        const j = i - 3;
        const ax = prev[j], ay = prev[j + 1], bx = next[j], by = next[j + 1];
        const cx = next[i], cy = next[i + 1], dx = prev[i], dy = prev[i + 1];
        const quad = [ax, ay, prev[j + 2], bx, by, next[j + 2], cx, cy, next[i + 2], dx, dy, prev[i + 2], trusted];
        const west = Math.min(ax, bx, cx, dx), east = Math.max(ax, bx, cx, dx);
        const south = Math.min(ay, by, cy, dy), north = Math.max(ay, by, cy, dy);
        for (let y = Math.floor(south / binSize); y <= Math.floor(north / binSize); y++) {
          for (let x = Math.floor(west / binSize); x <= Math.floor(east / binSize); x++) {
            const key = binKey(x, y);
            let list = bins.get(key);
            if (!list) bins.set(key, list = []);
            list.push(quad);
          }
        }
      }
      const swap = prev;
      prev = next;
      next = swap;
    }
  }
  return {
    height(x, y, base, tolerance, trustedOnly = false) {
      let height = -Infinity;
      for (const quad of bins.get(binKey(Math.floor(x / binSize), Math.floor(y / binSize))) ?? []) {
        if (trustedOnly && !quad[12]) continue;
        height = bestHeight(quadHeight(quad, 0, x, y), height, base, tolerance);
      }
      return height;
    },
    touches(west, south, east, north) {
      if (!bins.size) return false;
      for (let row = Math.floor(south / binSize); row <= Math.floor(north / binSize); row++) {
        for (let col = Math.floor(west / binSize); col <= Math.floor(east / binSize); col++) {
          if (bins.has(binKey(col, row))) return true;
        }
      }
      return false;
    },
    *nearby(west, south, east, north) {
      for (let row = Math.floor(south / binSize); row <= Math.floor(north / binSize); row++) {
        for (let col = Math.floor(west / binSize); col <= Math.floor(east / binSize); col++) {
          yield* bins.get(binKey(col, row)) ?? [];
        }
      }
    },
    pack(touches) {
      const positions = [], byQuad = new Map(), ranges = [], offsets = [];
      for (const key of [...bins.keys()].sort((a, b) => a - b)) {
        const start = offsets.length;
        for (const quad of bins.get(key)) {
          let offset = byQuad.get(quad);
          if (offset === undefined) {
            const [ax, ay, , bx, by, , cx, cy, , dx, dy] = quad;
            offset = !touches || touches(Math.min(ax, bx, cx, dx), Math.min(ay, by, cy, dy),
              Math.max(ax, bx, cx, dx), Math.max(ay, by, cy, dy)) ? positions.length : -1;
            byQuad.set(quad, offset);
            if (offset >= 0) positions.push(...quad);
          }
          if (offset >= 0) offsets.push(offset);
        }
        if (offsets.length > start) ranges.push(key, start, offsets.length);
      }
      if (!positions.length) return;
      return { coordinates: Float64Array.from(positions), ranges: Int32Array.from(ranges), offsets: Uint32Array.from(offsets) };
    },
  };
}

function marineQueries(size, marine) {
  const { n, cellMode } = marine;
  const index = coordinate => Math.min(n - 1, Math.max(0, Math.floor(coordinate / size * n)));
  return {
    wet(x, y) {
      const mode = cellMode(index(y) * n + index(x));
      if (mode === TIDAL_CELL) return true;
      if (mode === INLAND_SEA_CELL) return false;
      const { shore } = marine;
      if (!shore) return mode === SEA_CELL;
      const u = Math.max(0, Math.min(1, x / size)), v = Math.max(0, Math.min(1, y / size));
      const distance = sampleVectorShore(shore, n, u, v);
      if (mode === SEA_CELL) return vectorOccupancy(255, distance) >= 128;
      return distance > 0 && vectorOccupancy(0, distance) >= 128;
    },
    touches(west, south, east, north) {
      if (west === east && south === north) return this.wet(west, south);
      const { shore } = marine;
      const stride = n + 2;
      for (let row = index(south); row <= index(north); row++) {
        for (let col = index(west); col <= index(east); col++) {
          const mode = cellMode(row * n + col);
          if (mode === SEA_CELL || mode === TIDAL_CELL) return true;
          if (!shore || mode === INLAND_SEA_CELL) continue;
          // A grid cell overlaps the interpolation quads of its nine centred samples.
          for (let j = row; j <= row + 2; j++) for (let i = col; i <= col + 2; i++) {
            if (shore[j * stride + i] > 128) return true;
          }
        }
      }
      return false;
    },
  };
}

function waterLevel(sea, shapes, ribbonHeight, marine, ground) {
  return (x, y, trustedOnly = false) => {
    if (sea) return 0;
    // Ocean keeps L0 terrain above 2.5 m, even in a marine raster cell.
    // A precise inland water polygon can still cover this position.
    if (marine && ground(x, y) <= 2.5 && marine.wet(x, y)) return 0;
    let height = -Infinity;
    for (const shape of shapes) {
      if ((!trustedOnly || !shape.inferred) && contains(shape, x, y)) height = Math.max(height, shape.height);
    }
    return height === -Infinity && !trustedOnly ? ribbonHeight(x, y) : height;
  };
}

export function unpackWaterLevel({ size, sea, shapes, ribbons, marine }, ground) {
  const queries = marine && marineQueries(size, { ...marine,
    cellMode: i => (marine.modes[i >>> 2] >>> ((i & 3) * 2)) & 3 });
  return waterLevel(sea, shapes, (x, y) => packedRibbonHeight(ribbons, x, y), queries, ground);
}

function createWaterFootprint(source) {
  const { size, sea, areas, roads, marine } = source;
  const ground = terrainSampler(source);
  const shapes = areas.flatMap(area => {
    const bounds = ringBounds(area.rings);
    if (!bounds) return [];
    const ring = area.rings[0];
    return [{ ...bounds, rings: area.rings, height: Number.isFinite(area.z) ? area.z : ground(ring[0], ring[1]),
      inferred: area.cls === AREA.WATER && !area.lake }];
  });
  let ribbons;
  const getRibbons = () => (ribbons ??= ribbonIndex(roads, true));
  const queries = marine && marineQueries(size, marine);
  function touches(west, south, east, north) {
    return sea || shapes.some(shape => west <= shape.east && east >= shape.west &&
      south <= shape.north && north >= shape.south) ||
      roads.length > 0 && getRibbons().touches(west, south, east, north) ||
      Boolean(queries?.touches(west, south, east, north));
  }
  return {
    level: waterLevel(sea, shapes, (x, y) => roads.length ? getRibbons().height(x, y) : -Infinity, queries, ground),
    upperLevel({ west, south, east, north }) {
      if (sea) return 0;
      if (roads.length && getRibbons().touches(west, south, east, north)) return Infinity;
      let upper = marine ? 0 : -Infinity;
      for (const shape of shapes) {
        if (west <= shape.east && east >= shape.west && south <= shape.north && north >= shape.south) {
          upper = Math.max(upper, shape.height);
        }
      }
      return upper;
    },
    touches, shapes, get ribbons() { return getRibbons(); }, marine, size,
    pack() {
      const packed = { size, sea, shapes, ribbons: roads.length ? getRibbons().pack() : undefined };
      if (marine) {
        const { n, shore, cellMode } = marine;
        const modes = new Uint8Array(Math.ceil(n * n / 4));
        for (let i = 0; i < n * n; i++) modes[i >>> 2] |= cellMode(i) << ((i & 3) * 2);
        packed.marine = { n, shore, modes };
      }
      return packed;
    },
  };
}

export function waterFootprint(tile) {
  if (!cache.has(tile)) {
    const source = waterFootprintSource(tile);
    cache.set(tile, source && createWaterFootprint(source));
  }
  return cache.get(tile);
}
