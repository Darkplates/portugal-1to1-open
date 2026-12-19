import { AREA, LC, ROAD, RF, TILE_SIZE } from '../../shared/enums.js';
import { REGIONAL_CELL_SIZE } from '../../shared/regional-data.js';
import { lakesForTile } from '../ocean/lake-mesh.js';
import { smallRiverPlan } from '../ocean/small-rivers.js';
import { COAST_SEA, COAST_UNKNOWN, indexCoastline } from './coastline.js';
import { isInlandLake } from './inland-shore.js';
import { SHORE_EPSILON } from './waterfront-collision.js';
import { waterfrontShards } from './waterfront-source.js';

export { SHORE_EPSILON };
const BIN = 64;
const FRONTAGE = /\b(?:cais|quay|quai|embankment|ribeira das naus)\b/i;
const RAMP = /\b(?:slipway|boat ramp|rampa de varadouro)\b/i;
const WET = new Set([LC.WATER, LC.SEA, LC.WETLAND]);
const BEACH_PROBES = [0, 1, 4], QUAY_PROBES = [0, 4, 8, 12], ROCK_PROBES = [2, 4, 8];
const SHAPE_BIN = 32;

function indexShapeBounds(shapes, size, reach) {
  const stride = Math.ceil(size / SHAPE_BIN) + 2;
  if (shapes.length < 2 || stride > 128) return () => shapes;
  const bins = new Array(stride ** 2);
  for (const shape of shapes) {
    const minX = Math.max(0, Math.floor((shape.minX - reach) / SHAPE_BIN) + 1);
    const minY = Math.max(0, Math.floor((shape.minY - reach) / SHAPE_BIN) + 1);
    const maxX = Math.min(stride - 1, Math.floor((shape.maxX + reach) / SHAPE_BIN) + 1);
    const maxY = Math.min(stride - 1, Math.floor((shape.maxY + reach) / SHAPE_BIN) + 1);
    for (let j = minY; j <= maxY; j++) for (let i = minX; i <= maxX; i++) {
      (bins[j * stride + i] ??= []).push(shape);
    }
  }
  return (x, y) => {
    const i = Math.floor(x / SHAPE_BIN) + 1, j = Math.floor(y / SHAPE_BIN) + 1;
    return i >= 0 && i < stride && j >= 0 && j < stride ? bins[j * stride + i] : shapes;
  };
}

// Shore classification tests several offsets from the same midpoint. Index
// the bounds expanded by the largest offset so distant shapes need no probes.
function frontageIndex(shapes, size, probes) {
  const candidates = indexShapeBounds(shapes, size, probes.at(-1) + SHORE_EPSILON);
  return (x, y, nx, ny) => {
    const nearby = candidates(x, y);
    if (!nearby) return false;
    for (const shape of nearby) {
      for (const d of probes) if (contains(shape, x + d * nx, y + d * ny)) return true;
    }
    return false;
  };
}

function sameDirectedRing(a, b) {
  if (!a?.length || a.length !== b?.length || a.length % 2) return false;
  for (let offset = 0; offset < b.length; offset += 2) {
    if (!Object.is(a[0], b[offset]) || !Object.is(a[1], b[offset + 1])) continue;
    let i = 2, j = offset + 2;
    while (i < a.length) {
      if (j === b.length) j = 0;
      if (!Object.is(a[i], b[j]) || !Object.is(a[i + 1], b[j + 1])) break;
      i += 2;
      j += 2;
    }
    if (i === a.length) return true;
  }
  return false;
}

function sameWaterBounds(a, b) {
  return a.minX === b.minX && a.minY === b.minY && a.maxX === b.maxX && a.maxY === b.maxY &&
    a.rings.length === b.rings.length && a.rings.every((ring, i) => sameDirectedRing(ring, b.rings[i]));
}

function bounds(rings) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const ring of rings) {
    if (!ring?.length || ring.length % 2) continue;
    for (let i = 0; i + 1 < ring.length; i += 2) {
      minX = Math.min(minX, ring[i]); maxX = Math.max(maxX, ring[i]);
      minY = Math.min(minY, ring[i + 1]); maxY = Math.max(maxY, ring[i + 1]);
    }
  }
  return { minX, minY, maxX, maxY, rings };
}

function contains(shape, x, y) {
  if (x < shape.minX || x > shape.maxX || y < shape.minY || y > shape.maxY) return false;
  if (shape.waterRows && y >= -1 && y <= shape.rowsThrough) {
    const row = shape.waterRows[Math.floor((y + 1) / shape.rowStep)], edges = shape.waterEdges;
    if (!row) return false;
    let inside = false;
    for (let i = 0; i < row.length; i++) {
      const e = row[i];
      if (y < edges[e] || y >= edges[e + 1] || x > edges[e + 7]) continue;
      if (x < edges[e + 6] || x < edges[e + 2] + edges[e + 3] * (y - edges[e + 4]) / edges[e + 5]) inside = !inside;
    }
    return inside;
  }
  let inside = false;
  for (const ring of shape.rings) {
    if (!ring?.length || ring.length % 2) continue;
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const yi = ring[i + 1], yj = ring[j + 1];
      if ((yi > y) !== (yj > y) && x < ring[i] + (ring[j] - ring[i]) * (y - yi) / (yj - yi)) inside = !inside;
    }
  }
  return inside;
}

function indexWaterRows(shape, size) {
  const coordinates = shape.rings.reduce((count, ring) => count + (ring?.length ?? 0), 0);
  if (coordinates <= 64) return;
  // Point-in-water probes are frequent near banks. Keep only the edges that
  // can cross that probe's row, including edges that span several rows.
  const rowsThrough = size + 1, rowCount = 256, rowStep = (size + 2) / rowCount;
  const waterRows = new Array(rowCount + 1);
  const waterEdges = new Float64Array(coordinates * 4);
  let e = 0;
  for (const ring of shape.rings) {
    if (!ring?.length || ring.length % 2) continue;
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const ay = ring[i + 1], by = ring[j + 1];
      if (!Number.isFinite(ay) || !Number.isFinite(by) || ay === by) continue;
      const low = Math.min(ay, by), high = Math.max(ay, by);
      const ax = ring[i], bx = ring[j];
      const start = Math.max(0, Math.floor((low + 1) / rowStep));
      const end = Math.min(rowCount, Math.floor((high + 1) / rowStep));
      const tolerance = 1e-8 + 4 * Number.EPSILON * Math.max(Math.abs(ax), Math.abs(bx));
      if (start > end) continue;
      waterEdges[e] = low; waterEdges[e + 1] = high;
      waterEdges[e + 2] = ax; waterEdges[e + 3] = bx - ax;
      waterEdges[e + 4] = ay; waterEdges[e + 5] = by - ay;
      waterEdges[e + 6] = Math.min(ax, bx) - tolerance; waterEdges[e + 7] = Math.max(ax, bx) + tolerance;
      for (let row = start; row <= end; row++) (waterRows[row] ??= []).push(e);
      e += 8;
    }
  }
  Object.assign(shape, { waterRows, waterEdges, rowsThrough, rowStep });
}

function segment(x, y, bx, by) {
  const length = Math.hypot(bx - x, by - y);
  if (!(length > SHORE_EPSILON) || !Number.isFinite(length)) return;
  const ux = (bx - x) / length, uy = (by - y) / length;
  return { x, y, bx, by, ux, uy, length };
}

function distanceSq({ x, y, ux, uy, length }, px, py) {
  const dx = px - x, dy = py - y;
  const along = Math.max(0, Math.min(length, dx * ux + dy * uy));
  return (dx - along * ux) ** 2 + (dy - along * uy) ** 2;
}

function* segments(points, closed = false, offset = 0, scale = 1) {
  if (!(points?.length >= offset + 4) || (points.length - offset) % 2) return;
  let last = closed ? points.length - 2 : offset;
  for (let i = offset + (closed ? 0 : 2); i < points.length; i += 2) {
    const edge = segment(points[last] * scale, points[last + 1] * scale, points[i] * scale, points[i + 1] * scale);
    if (edge) yield edge;
    last = i;
  }
}

function binKey(i, j) {
  return i + j * 2 ** 20;
}

function addToBins(bins, edge, margin) {
  for (let j = Math.floor((Math.min(edge.y, edge.by) - margin) / BIN);
    j <= Math.floor((Math.max(edge.y, edge.by) + margin) / BIN); j++) {
    for (let i = Math.floor((Math.min(edge.x, edge.bx) - margin) / BIN);
      i <= Math.floor((Math.max(edge.x, edge.bx) + margin) / BIN); i++) {
      const key = binKey(i, j);
      if (!bins.has(key)) bins.set(key, []);
      bins.get(key).push(edge);
    }
  }
}

function indexSnapshot(values, margin, trackBounds = false) {
  if (!Array.isArray(values) || values.length % 4) return;
  const bins = new Map();
  let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
  for (let i = 0; i < values.length; i += 4) {
    const edge = segment(values[i] * 0.01, values[i + 1] * 0.01, values[i + 2] * 0.01, values[i + 3] * 0.01);
    if (!edge) continue;
    addToBins(bins, edge, margin);
    if (trackBounds) {
      west = Math.min(west, edge.x, edge.bx);
      east = Math.max(east, edge.x, edge.bx);
      south = Math.min(south, edge.y, edge.by);
      north = Math.max(north, edge.y, edge.by);
    }
  }
  if (trackBounds) bins.bounds = { west, east, south, north };
  return bins;
}

const surveys = new WeakMap();
function surveyIndex({ data }) {
  if (!surveys.has(data)) surveys.set(data, {
    quays: indexSnapshot(data.quays, 8, true), ramps: indexSnapshot(data.ramps, 1.5),
    beaches: indexSnapshot(data.beaches, 4), banks: indexSnapshot(data.banks, 2),
  });
  return surveys.get(data);
}

function waterfrontSurvey(tile, size) {
  const shards = waterfrontShards({ ...tile, size });
  const ox = tile.originX ?? 0, oy = tile.originY ?? 0;
  const coordinates = size === 512 && shards.find(({ x, y }) =>
    x === Math.floor(ox / REGIONAL_CELL_SIZE) && y === Math.floor(oy / REGIONAL_CELL_SIZE))
    ?.data.coast?.[`${ox / size}_${oy / size}`];
  const coastal = Array.isArray(coordinates) && coordinates.length % 4 === 0 &&
    coordinates.every(Number.isSafeInteger) ? coordinates : undefined;
  if (!shards.length) return { at: () => undefined, indices: [] };
  if (shards.length === 1) {
    const index = surveyIndex(shards[0]);
    return { coastal, at: () => index, indices: [index] };
  }
  const indices = new Map(shards.map(shard => [binKey(shard.x, shard.y), surveyIndex(shard)]));
  return { coastal, at: (x, y) => indices.get(binKey(Math.floor(x / REGIONAL_CELL_SIZE), Math.floor(y / REGIONAL_CELL_SIZE))),
    indices: indices.values() };
}

function near(bins, x, y, radius) {
  const edges = bins?.get(binKey(Math.floor(x / BIN), Math.floor(y / BIN)));
  if (!edges) return false;
  const squared = radius ** 2;
  for (let i = 0; i < edges.length; i++) if (distanceSq(edges[i], x, y) <= squared) return true;
  return false;
}

// Match rendered deck geometry to a surveyed line when PTT1 has stripped tags.
export function mappedQuayAt(tile) {
  const { originX = 0, originY = 0 } = tile;
  const { at, indices } = waterfrontSurvey(tile, tile.size ?? TILE_SIZE[0]);
  let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
  for (const { quays } of indices) {
    if (!quays?.size) continue;
    const box = quays.bounds;
    west = Math.min(west, box.west);
    east = Math.max(east, box.east);
    south = Math.min(south, box.south);
    north = Math.max(north, box.north);
  }
  const query = (x, y) => {
    const e = originX + x, n = originY + y;
    return e >= west - 0.25 && e <= east + 0.25 && n >= south - 0.25 && n <= north + 0.25 && near(at(e, n)?.quays, e, n, 0.25);
  };
  query.hasCandidates = west <= east;
  return query;
}

/** Use the existing waterfront survey to keep engineered shore and mapped sand. */
export function coastalSurveyAt(tile) {
  const { originX = 0, originY = 0, size } = tile;
  const { at } = waterfrontSurvey(tile, size);
  return (x, y) => {
    const east = x + originX, north = y + originY;
    const { quays, ramps, beaches, banks } = at(east, north) ?? {};
    if (near(quays, east, north, 8) || near(ramps, east, north, 1.5) || near(banks, east, north, 2)) return 'engineered';
    if (near(beaches, east, north, 4)) return 'sand';
  };
}

// Clip the real segment, retaining endpoints on grid lines in both cells.
function clip(edge, x, y, step) {
  let lo = 0, hi = edge.length;
  const { ux, uy } = edge;
  if (Math.abs(ux) < 1e-12) {
    if (edge.x < x - SHORE_EPSILON || edge.x > x + step + SHORE_EPSILON) return;
  } else {
    const a = (x - edge.x) / ux, b = (x + step - edge.x) / ux;
    lo = Math.max(lo, Math.min(a, b));
    hi = Math.min(hi, Math.max(a, b));
  }
  if (Math.abs(uy) < 1e-12) {
    if (edge.y < y - SHORE_EPSILON || edge.y > y + step + SHORE_EPSILON) return;
  } else {
    const a = (y - edge.y) / uy, b = (y + step - edge.y) / uy;
    lo = Math.max(lo, Math.min(a, b));
    hi = Math.min(hi, Math.max(a, b));
  }
  if (hi - lo > SHORE_EPSILON) return segment(edge.x + edge.ux * lo, edge.y + edge.uy * lo,
    edge.x + edge.ux * hi, edge.y + edge.uy * hi);
}

// Water areas can overlap (notably the two Tagus relations). Split each
// segment where the polygon arrangement changes before choosing its sides.
function intersectionStops(piece, neighbours, stops) {
  stops[0] = 0;
  stops[1] = piece.length;
  let count = 2;
  for (const other of neighbours) {
    if (other === piece) continue;
    const dx = other.x - piece.x, dy = other.y - piece.y;
    const determinant = piece.ux * other.uy - piece.uy * other.ux;
    if (Math.abs(determinant) > 1e-10) {
      const u = (dx * piece.uy - dy * piece.ux) / determinant;
      const t = (dx * other.uy - dy * other.ux) / determinant;
      if (u >= -SHORE_EPSILON && u <= other.length + SHORE_EPSILON &&
          t > SHORE_EPSILON && t < piece.length - SHORE_EPSILON) count = insertStop(stops, count, t);
    } else if (Math.abs(dx * piece.uy - dy * piece.ux) < SHORE_EPSILON) {
      const start = dx * piece.ux + dy * piece.uy;
      const end = start + other.length * (piece.ux * other.ux + piece.uy * other.uy);
      if (start > SHORE_EPSILON && start < piece.length - SHORE_EPSILON) count = insertStop(stops, count, start);
      if (end > SHORE_EPSILON && end < piece.length - SHORE_EPSILON) count = insertStop(stops, count, end);
    }
  }
  return count;
}

function insertStop(stops, count, t) {
  let i = count;
  while (i > 0 && stops[i - 1] > t) {
    stops[i] = stops[i - 1];
    i--;
  }
  stops[i] = t;
  return count + 1;
}

function hasBoundary(boundaries, piece) {
  for (let i = 0; i < boundaries.length; i++) {
    const other = boundaries[i];
    if (distanceSq(other, piece.x, piece.y) < SHORE_EPSILON ** 2 &&
        distanceSq(other, piece.bx, piece.by) < SHORE_EPSILON ** 2) return true;
  }
  return false;
}

export function waterfrontCells(tile, cells, step, sample) {
  const size = step * cells;
  const { n: coverSize, cls } = tile.landcover ?? {};
  const coverCell = v => Math.max(0, Math.min(coverSize - 1, Math.floor(v * coverSize / size)));
  const landClass = cls && coverSize ? (x, y) => cls[coverCell(y) * coverSize + coverCell(x)] : () => undefined;
  const ox = tile.originX ?? 0, oy = tile.originY ?? 0;
  const survey = waterfrontSurvey(tile, size);
  const coastal = survey.coastal;
  if (!coastal && !tile.coastlines?.length && !tile.areas?.some(area => area.cls === AREA.WATER)) return;
  const chains = tile.coastlines?.length ? tile.coastlines : [];
  if (coastal && !chains.length) {
    for (let i = 0; i < coastal.length; i += 4) chains.push(coastal.slice(i, i + 4).map(value => value / 100));
  }
  // Waterfront refinement probes the same small strip repeatedly. Index
  // the local coastline at tile scale to bound the number of edges per probe.
  const coast = chains.length ? indexCoastline(chains, undefined, 16) : undefined;
  const sea = { level: 0, name: '' };
  const shapes = [], beaches = [], quays = [];
  const river = smallRiverPlan(tile);
  let lakes;
  for (const area of tile.areas ?? []) {
    // The small-river bed follows the rendered water's grade and contour.
    // Its source polygons no longer need flat, fragment-mean quay cuts.
    if (!area.rings?.[0] || river?.areas.has(area)) continue;
    if (area.cls === AREA.PLAZA || area.cls === AREA.FOOTWAY_AREA ||
        area.cls !== AREA.WATER && FRONTAGE.test(area.name ?? '')) {
      const quay = bounds(area.rings);
      indexWaterRows(quay, size);
      quays.push(quay);
    }
    if (![AREA.WATER, AREA.BEACH, AREA.SAND, AREA.WETLAND].includes(area.cls)) continue;
    const shape = bounds(area.rings);
    if (!Number.isFinite(shape.minX) || !Number.isFinite(shape.minY)) continue;
    if (area.cls !== AREA.WATER) {
      indexWaterRows(shape, size);
      beaches.push(shape);
    }
    else if (Number.isFinite(area.z)) {
      // The first shape owns a coincident boundary and all water probes in
      // its footprint. Later copies add identical edges and split points.
      if (shapes.some(other => sameWaterBounds(other, shape))) continue;
      const inlandLake = isInlandLake(area);
      const lake = inlandLake && (lakes ??= lakesForTile(tile)).find(lake => lake.ids.includes(area.id));
      indexWaterRows(shape, size);
      shape.level = lake?.height ?? area.z;
      shape.name = area.name ?? '';
      shape.inlandLake = inlandLake;
      shapes.push(shape);
    }
  }
  if (!shapes.length && !coast) return;
  const waterCandidates = indexShapeBounds(shapes, size, SHORE_EPSILON);
  const nearBeach = frontageIndex(beaches, size, BEACH_PROBES);
  const nearQuay = frontageIndex(quays, size, QUAY_PROBES);

  const frontage = new Map(), ramps = new Map();
  for (const line of tile.roads ?? []) {
    if (line.flags & (RF.BRIDGE | RF.TUNNEL) || line.layer > 0) continue;
    const tags = line.tags ?? {};
    if (tags.man_made === 'slipway' || tags.leisure === 'slipway' || tags.service === 'slipway' ||
        RAMP.test(line.name ?? '')) {
      for (const edge of segments(line.pts)) addToBins(ramps, edge, 3);
    } else if (tags.man_made === 'quay' || tags.man_made === 'embankment' || tags.embankment === 'yes' ||
        tags.barrier === 'embankment' || line.cls === ROAD.WALL || FRONTAGE.test(line.name ?? '')) {
      for (const edge of segments(line.pts)) addToBins(frontage, edge, 16);
    }
  }
  const marineTile = cls?.includes(LC.SEA);
  function waterAt(x, y) {
    const nearby = waterCandidates(x, y);
    if (nearby) for (const shape of nearby) if (contains(shape, x, y)) return shape;
    if (!coast) return;
    const side = coast.side(x, y);
    if (side === COAST_SEA || side === COAST_UNKNOWN && landClass(x, y) === LC.SEA) return sea;
  }
  const n = cells + 1;
  const nodeSides = new Uint8Array(n * n);
  const heights = Number.isInteger(Math.log2(step)) && tile.terrain?.heights?.length === n * n
    ? tile.terrain.heights : undefined;
  function sampleNode(i, j) {
    if (!heights) return sample(i * step, j * step);
    const height = heights[j * n + i];
    return Number.isFinite(height) ? height : 0;
  }
  const inset = value => Math.max(SHORE_EPSILON, Math.min(size - SHORE_EPSILON, value));
  function wetNode(i, j) {
    const key = j * n + i;
    return (nodeSides[key] ||= waterAt(inset(i * step), inset(j * step)) ? 2 : 1) === 2;
  }
  function drySample(x, y) {
    const e = Math.min(cells - 1, Math.floor(x / step)), j = Math.min(cells - 1, Math.floor(y / step));
    const u = x / step - e, v = y / step - j;
    let value = 0, weight = 0;
    for (let dy = 0; dy <= 1; dy++) {
      for (let dx = 0; dx <= 1; dx++) {
        const w = (dx ? u : 1 - u) * (dy ? v : 1 - v);
        if (w <= SHORE_EPSILON || wetNode(e + dx, j + dy)) continue;
        value += w * sampleNode(e + dx, j + dy);
        weight += w;
      }
    }
    return weight ? value / weight : undefined;
  }
  const heightOnLand = (x, y, nx, ny, level) => {
    const westEast = x < SHORE_EPSILON || x > size - SHORE_EPSILON;
    const southNorth = y < SHORE_EPSILON || y > size - SHORE_EPSILON;
    // Both owners of a tile seam reconstruct the cap from their shared row.
    // Inland, reject wet grid contributions to the promenade estimate.
    if (westEast) {
      nx = 0;
      ny = Math.sign(ny);
    }
    if (southNorth) {
      ny = 0;
      nx = Math.sign(nx);
    }
    for (const d of landProbes) {
      const e = Math.max(0, Math.min(size, x + d * nx));
      const n = Math.max(0, Math.min(size, y + d * ny));
      if (waterAt(e, n)) continue;
      const height = drySample(e, n);
      if (height > level + 0.35) return height;
    }
    return sample(x, y);
  };
  const landProbes = [step / 2, step, step / 4];
  const grid = new Map();
  const cell = v => Math.max(0, Math.min(cells - 1, Math.floor(v / step)));
  function add(edge, source) {
    // PTT1 closes water polygons at tile boundaries. Real coastline lines
    // retain their original direction and do not have these closure edges.
    if (source !== sea && [0, size].some(border => Math.abs(edge.x - border) < SHORE_EPSILON &&
        Math.abs(edge.bx - border) < SHORE_EPSILON || Math.abs(edge.y - border) < SHORE_EPSILON &&
        Math.abs(edge.by - border) < SHORE_EPSILON)) return;
    const minY = cell(Math.min(edge.y, edge.by) - SHORE_EPSILON);
    const maxY = cell(Math.max(edge.y, edge.by) + SHORE_EPSILON);
    const minX = cell(Math.min(edge.x, edge.bx) - SHORE_EPSILON);
    const maxX = cell(Math.max(edge.x, edge.bx) + SHORE_EPSILON);
    const narrow = maxX - minX > 2 && maxY - minY > 2 && Math.abs(edge.uy) >= 1e-12;
    for (let j = minY; j <= maxY; j++) {
      let first = minX, last = maxX;
      if (narrow) {
        // A diagonal segment only visits a small horizontal span of each
        // row. Keep both bins at shared edges and retain the same clip below.
        const row = j * step;
        const bottom = (row - edge.y) / edge.uy;
        const top = (row + step - edge.y) / edge.uy;
        const lo = Math.max(0, Math.min(bottom, top)), hi = Math.min(edge.length, Math.max(bottom, top));
        if (hi < lo) continue;
        const left = edge.x + edge.ux * lo, right = edge.x + edge.ux * hi;
        first = Math.max(first, cell(Math.min(left, right) - SHORE_EPSILON));
        last = Math.min(last, cell(Math.max(left, right) + SHORE_EPSILON));
      }
      for (let i = first; i <= last; i++) {
        const piece = clip(edge, i * step, j * step, step);
        if (!piece) continue;
        const key = j * cells + i;
        let pieces = grid.get(key);
        if (!pieces) grid.set(key, pieces = []);
        piece.source = source;
        pieces.push(piece);
      }
    }
  }
  for (const shape of shapes) {
    for (const ring of shape.rings) for (const edge of segments(ring, true)) add(edge, shape);
  }
  for (const chain of chains) for (const edge of segments(chain)) add(edge, sea);
  const stops = [];
  for (const [key, list] of grid) {
    const boundaries = [];
    for (const edge of list) {
      const count = intersectionStops(edge, list, stops);
      for (let i = 1; i < count; i++) {
        const a = stops[i - 1], b = stops[i];
        if (b - a <= SHORE_EPSILON) continue;
        const piece = segment(edge.x + a * edge.ux, edge.y + a * edge.uy,
          edge.x + b * edge.ux, edge.y + b * edge.uy);
        if (!piece || hasBoundary(boundaries, piece)) continue;
        const x = (piece.x + piece.bx) / 2, y = (piece.y + piece.by) / 2;
        const left = waterAt(x - 0.003 * piece.uy, y + 0.003 * piece.ux);
        const right = waterAt(x + 0.003 * piece.uy, y - 0.003 * piece.ux);
        if (Boolean(left) === Boolean(right)) continue;
        const wet = left || right;
        const nx = left ? piece.uy : -piece.uy, ny = left ? -piece.ux : piece.ux;
        const { quays: mappedQuays, ramps: mappedRamps, beaches: mappedBeaches, banks: marineBanks } = survey.at(ox + x, oy + y) ?? {};
        const dry = landClass(x + nx * step, y + ny * step);
        const protectedShore = dry === LC.SAND || dry === LC.WETLAND ||
          nearBeach(x, y, nx, ny) ||
          near(ramps, x, y, 3) || near(mappedRamps, ox + x, oy + y, 1.5) || near(mappedBeaches, ox + x, oy + y, 4);
        const masonry = FRONTAGE.test(edge.source.name) || near(frontage, x, y, 16) ||
          nearQuay(x, y, nx, ny) ||
          near(mappedQuays, ox + x, oy + y, 8);
        const engineeredCoast = edge.source !== sea || masonry || near(marineBanks, ox + x, oy + y, 2);
        const wetClass = landClass(x - nx * step, y - ny * step);
        // A water polygon may describe a cove at a rocky headland. The
        // marine cliff builder owns those natural rock faces.
        const rockyCoast = marineTile && !masonry && ROCK_PROBES.some(d =>
          landClass(x + nx * d, y + ny * d) === LC.ROCK);
        // A natural drawdown shore follows the terrain slope. Cutting it at a
        // fragment's mean DEM height creates a wall above the actual lake plane.
        const active = !protectedShore && !rockyCoast && engineeredCoast && (!wet.inlandLake || masonry) &&
          (masonry || WET.has(wetClass) || !tile.landcover) &&
          heightOnLand(x, y, nx, ny, wet.level) - wet.level >= (masonry ? 0.45 : 1.2);
        const margin = 2 * SHORE_EPSILON;
        const { x: ax, y: ay, bx, by, ux, uy, length } = piece;
        boundaries.push({ x: ax, y: ay, ux, uy, length, nx, ny, level: wet.level, active, masonry,
          start: [ax, ay], end: [bx, by],
          minX: Math.min(ax, bx) - margin, maxX: Math.max(ax, bx) + margin,
          minY: Math.min(ay, by) - margin, maxY: Math.max(ay, by) + margin });
      }
    }
    if (boundaries.length) grid.set(key, boundaries);
    else grid.delete(key);
  }
  return { grid, waterAt, wetNode, heightOnLand };
}
