import { AREA, LC, TILE_SIZE } from '../../shared/enums.js';
import { cells, isPrepared, prepare, prepareSync } from '../../shared/regional-data.js';
import { MeshBatch } from '../ground/buffers.js';
import { isBasinFeature, WATER_PROFILE } from './water-optics.js';
import { buildBasins } from './basins.js';

export const LAKE_MESH_KEY = 'ocean.lake';
export const LAKE_WATER_TYPE = 3;
export const LAKE_SHORE_STEP = 4;
export const LAKE_SHORE_RANGE = 16;
// The L3 outline uses a 128 m interior lattice. Shared boundaries still
// sample every 4 m where they cross the 16 m optical fringe.
const INTERIOR_STEPS = [4, 16, 32, 128];
// Twice the largest rendered terrain spacing at each level, with the
// inland-shore pass's 80 m minimum reach.
const SHORE_PREPARE_REACH = [80, 128, 1024, 4096];
export const LAKE_BED_CLEARANCE = 1.25;
export const LAKE_SURFACE_CLEARANCE = 0.20;

function outlines(features) {
  const result = [];
  // Only separate polygon features can contribute shared perimeter edges.
  // The source rings within one feature are its outer ring and disjoint holes.
  const edges = new Map();
  const merge = features.length > 1;
  for (const rings of features) for (const ring of rings) {
    function segment(x, y, u, v) {
      if (x === u && y === v) return;
      if (merge && edges.delete(`${u},${v}/${x},${y}`)) return;
      const a = x / 10, b = y / 10, c = u / 10, d = v / 10;
      const dx = c - a, dy = d - b;
      const edge = [a, b, c, d, dx, dy, 1 / (dx * dx + dy * dy)];
      if (merge) edges.set(`${x},${y}/${u},${v}`, edge);
      else result.push(edge);
    }
    let e = ring[0], n = ring[1];
    for (let i = 2; i < ring.length; i += 2) {
      const nextE = e + ring[i], nextN = n + ring[i + 1];
      segment(e, n, nextE, nextN);
      e = nextE;
      n = nextN;
    }
    segment(e, n, ring[0], ring[1]);
  }
  return merge ? [...edges.values()] : result;
}

function boundsOf(features) {
  const bounds = [Infinity, Infinity, -Infinity, -Infinity];
  for (const rings of features) for (const ring of rings) {
    let e = 0, n = 0;
    for (let i = 0; i < ring.length; i += 2) {
      e += ring[i];
      n += ring[i + 1];
      bounds[0] = Math.min(bounds[0], e / 10);
      bounds[1] = Math.min(bounds[1], n / 10);
      bounds[2] = Math.max(bounds[2], e / 10);
      bounds[3] = Math.max(bounds[3], n / 10);
    }
  }
  return bounds;
}

const decoded = new WeakMap();

function lakeBox({ originX, originY, size, level }, margin) {
  const side = size ?? TILE_SIZE[level];
  if (!(side >= LAKE_SHORE_STEP) || !Number.isFinite(originX + originY + margin)) return;
  return { minX: originX - margin, minY: originY - margin,
    maxX: originX + side + margin, maxY: originY + side + margin };
}

export function prepareLakes(tile, signal) {
  const size = tile.size ?? TILE_SIZE[tile.level];
  const n = Math.min(tile.landcover?.n ?? 128, 128);
  const box = lakeBox(tile, Math.max(SHORE_PREPARE_REACH[tile.level] ?? 80, 2 * size / n));
  if (box) return prepare('lakes', tile.zone, box, signal);
}

function localLakes(zone, box) {
  // Synchronous Node probes and existing Ground tests can read their local
  // fixtures on demand. Browsers rely on the worker's asynchronous prepare.
  if (globalThis.process?.getBuiltinModule && !isPrepared('lakes', zone, box)) prepareSync('lakes', zone, box);
  const groups = new Map();
  for (const { data } of cells('lakes', zone, box)) {
    if (!Array.isArray(data)) return [];
    for (const row of data) {
      if (!Array.isArray(row) || row.length !== 4) return [];
      const [id, part, total, text] = row;
      if (!Number.isSafeInteger(id) || !Number.isSafeInteger(part) || !Number.isSafeInteger(total) ||
        part < 0 || part >= total || total > 192 || typeof text !== 'string') return [];
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id)[part] = row;
    }
  }
  const result = [];
  for (const [, parts] of [...groups].sort(([a], [b]) => a - b)) {
    const head = parts[0];
    if (!head || parts.length !== head[2] || parts.filter(Boolean).length !== head[2]) continue;
    let lake = decoded.get(head);
    if (!lake) {
      try {
        const [profile, datum, ids, features] = JSON.parse(parts.map(part => part[3]).join(''));
        if (!Number.isFinite(datum) || !Array.isArray(ids) || !Array.isArray(features)) return [];
        lake = { zone, profile, height: Math.fround(datum + LAKE_SURFACE_CLEARANCE), ids,
          features, bounds: boundsOf(features) };
      } catch {
        return [];
      }
      decoded.set(head, lake);
    }
    result.push(lake);
  }
  return result;
}

function indexEdges(edges, start = 0, end = edges.length) {
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
  for (let i = start; i < end; i++) {
    const edge = edges[i];
    west = Math.min(west, edge[0], edge[2]);
    south = Math.min(south, edge[1], edge[3]);
    east = Math.max(east, edge[0], edge[2]);
    north = Math.max(north, edge[1], edge[3]);
  }
  if (end - start <= 8) return { west, south, east, north, edges, start, end };
  const axis = east - west > north - south ? 0 : 1;
  const pivot = axis === 0 ? west + east : south + north;
  let middle = start;
  for (let i = start; i < end; i++) {
    const edge = edges[i];
    if (edge[axis] + edge[axis + 2] >= pivot) continue;
    edges[i] = edges[middle];
    edges[middle++] = edge;
  }
  // Keep the hierarchy bounded even for long, overlapping segments.
  const minimum = (end - start) >> 3;
  if (middle - start < minimum || end - middle < minimum) middle = (start + end) >> 1;
  return { west, south, east, north,
    left: indexEdges(edges, start, middle), right: indexEdges(edges, middle, end) };
}

function distanceSquared(node, x, y) {
  const dx = Math.max(node.west - x, x - node.east, 0);
  const dy = Math.max(node.south - y, y - node.north, 0);
  return dx * dx + dy * dy;
}

function segmentDistanceSquared(edge, x, y) {
  const u = x - edge[0], v = y - edge[1], dx = edge[4], dy = edge[5];
  const t = Math.max(0, Math.min(1, (u * dx + v * dy) * edge[6]));
  const e = u - t * dx, n = v - t * dy;
  return e * e + n * n;
}

// Vertex queries have a 32 m cap. Index only segments within reach of
// each bin rather than testing a broader swath of the shoreline.
const BIN_SIZE = 2 * LAKE_SHORE_RANGE;
const bin = value => Math.floor(value / BIN_SIZE);
const binKey = (x, y) => x + 65536 * y;

function edgeIndex(lake) {
  if (lake.index) return lake.index;
  const edges = outlines(lake.features);
  const root = indexEdges(edges);
  const bands = new Map(), bins = new Map();
  for (const edge of edges) {
    const [a, b, c, d] = edge;
    const south = Math.min(b, d), north = Math.max(b, d);
    for (let j = bin(south); j <= bin(north); j++) {
      if (!bands.has(j)) bands.set(j, []);
      bands.get(j).push(edge);
    }
    const west = bin(Math.min(a, c) - BIN_SIZE), east = bin(Math.max(a, c) + BIN_SIZE);
    for (let j = bin(south - BIN_SIZE); j <= bin(north + BIN_SIZE); j++) {
      for (let i = west; i <= east; i++) {
        const key = binKey(i, j);
        if (!bins.has(key)) bins.set(key, []);
        bins.get(key).push(edge);
      }
    }
  }
  return lake.index = Object.assign(root, { bands, bins });
}

function lakeContains(root, x, y, rows, rowLimit) {
  // The mesher reuses horizontal rows. Cache their ray crossings so the
  // nearest-edge search can prune the rest of the outline independently.
  let hits = rows.get(y);
  if (!hits) {
    hits = [];
    const edges = root.bands.get(bin(y));
    if (edges) for (const edge of edges) {
      const b = edge[1], d = edge[3];
      if ((b > y) !== (d > y)) hits.push(edge[0] + (y - b) * edge[4] / edge[5]);
    }
    hits.sort((a, b) => a - b);
    if (Number.isInteger(y)) {
      if (rows.size >= rowLimit) rows.delete(rows.keys().next().value);
      rows.set(y, hits);
    }
  }
  let low = 0, high = hits.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (hits[mid] <= x) low = mid + 1;
    else high = mid;
  }
  return (hits.length - low) % 2 !== 0;
}

function nearestEdge(node, x, y, squared) {
  if (node.edges) {
    for (let i = node.start; i < node.end; i++) {
      squared = Math.min(squared, segmentDistanceSquared(node.edges[i], x, y));
    }
    return squared;
  }
  const left = distanceSquared(node.left, x, y), right = distanceSquared(node.right, x, y);
  if (left <= right) {
    if (left < squared) squared = nearestEdge(node.left, x, y, squared);
    if (right < squared) squared = nearestEdge(node.right, x, y, squared);
  } else {
    if (right < squared) squared = nearestEdge(node.right, x, y, squared);
    if (left < squared) squared = nearestEdge(node.left, x, y, squared);
  }
  return squared;
}

function nearestDistance(root, x, y, limit) {
  let squared = limit * limit;
  if (distanceSquared(root, x, y) < squared) {
    const edges = root.bins.get(binKey(bin(x), bin(y)));
    if (edges) for (const edge of edges) {
      squared = Math.min(squared, segmentDistanceSquared(edge, x, y));
    }
    // The local bins contain every segment within this radius. Only
    // queries with a longer reach and no close hit need the hierarchy.
    if (squared > BIN_SIZE * BIN_SIZE) squared = nearestEdge(root, x, y, squared);
  }
  return Math.sqrt(squared);
}

function shoreDistance(root, x, y, limit, rows, rowLimit) {
  const distance = nearestDistance(root, x, y, limit);
  return lakeContains(root, x, y, rows, rowLimit) ? distance : -distance;
}

/** Signed Euclidean distance in zone metres. Positive is inside the lake. */
export function lakeShoreDistance(lake, x, y, limit = Infinity) {
  return shoreDistance(edgeIndex(lake), x, y, limit, lake.rows ??= new Map(), 1024);
}

export function lakesForTile(tile, margin = 0) {
  const box = lakeBox(tile, margin);
  if (!box) return [];
  return localLakes(tile.zone, box).filter(lake => {
    const [west, south, east, north] = lake.bounds;
    return west < box.maxX && east > box.minX && south < box.maxY && north > box.minY;
  });
}

function writeLake(writer, lake, tile, size) {
  const { originX, originY } = tile;
  const fogo = lake.profile === WATER_PROFILE.FOGO;
  const shoreStep = fogo ? 1 : LAKE_SHORE_STEP;
  const targetStep = INTERIOR_STEPS[tile.level] ?? LAKE_SHORE_STEP;
  // Signed distance is 1-Lipschitz. Within a one-metre square, the
  // barycentric mean of distances to any of its vertices is at most
  // its circumradius. Subtract that bound before interpolating at Fogo.
  const guard = fogo ? shoreStep * Math.SQRT1_2 + 0.0001 : 0;
  const width = size / shoreStep + 1;
  const vertices = new Map();
  const gridWidth = size / targetStep + 1;
  const gridVertices = tile.level >= 2 ? new Uint32Array(gridWidth ** 2) : null;
  const gridSamples = gridVertices && new Float64Array(gridVertices.length);
  const leaves = [];
  const rows = new Array(width), columns = new Array(width);
  const root = edgeIndex(lake), crossingRows = new Map();
  const distance = (x, y, limit) => shoreDistance(root, x + originX, y + originY, limit, crossingRows, Infinity);
  const keyOf = (x, y) => (x + y * width) / shoreStep;
  const gridKey = (x, y) => (x + y * gridWidth) / targetStep;
  function vertex(x, y, d) {
    if (gridVertices && x % targetStep === 0 && y % targetStep === 0) {
      const key = gridKey(x, y);
      let i = gridVertices[key];
      if (i === 0) {
        i = writer.vertex(x, y, lake.height, 0, 1, 0, d, LAKE_WATER_TYPE, lake.profile) + 1;
        gridVertices[key] = i;
      }
      return i - 1;
    }
    const key = keyOf(x, y);
    let i = vertices.get(key);
    if (i === undefined) {
      i = writer.vertex(x, y, lake.height, 0, 1, 0, d, LAKE_WATER_TYPE, lake.profile);
      vertices.set(key, i);
    }
    return i;
  }
  const cap = d => Math.min(LAKE_SHORE_RANGE, d - guard);
  const samples = new Map();
  function sample(x, y) {
    if (gridSamples && x % targetStep === 0 && y % targetStep === 0) {
      const key = gridKey(x, y);
      return gridSamples[key] || (gridSamples[key] = cap(distance(x, y, LAKE_SHORE_RANGE * 2)));
    }
    const key = keyOf(x, y);
    let d = samples.get(key);
    if (d === undefined) {
      d = cap(distance(x, y, LAKE_SHORE_RANGE * 2));
      samples.set(key, d);
    }
    return d;
  }
  function add(points, row, start, end) {
    const line = points[row / shoreStep] ??= [];
    line.push(start, end);
  }
  function leaf(x, y, step, centre) {
    const right = x + step, top = y + step;
    leaves.push(x, y, step, centre);
    add(rows, y, x, right);
    add(rows, top, x, right);
    add(columns, x, y, top);
    add(columns, right, y, top);
  }
  function split(x, y, step) {
    const half = step * 0.5;
    const radius = Math.SQRT2 * half;
    const e = originX + x + half, n = originY + y + half;
    const inside = lakeContains(root, e, n, crossingRows, Infinity);
    const reach = LAKE_SHORE_RANGE + guard + radius;
    const edgeDistance = nearestDistance(root, e, n, inside ? reach : radius);
    if (!inside && edgeDistance >= radius) return;
    const d = inside ? edgeDistance : -edgeDistance;
    if (d >= reach) {
      leaf(x, y, step, LAKE_SHORE_RANGE);
    } else {
      // The boundary uses the same sampling distance even where an L0 tile
      // touches a retained ancestor of its neighbour.
      const boundary = x === 0 || y === 0 || x + step === size || y + step === size;
      const crossesFogoShore = fogo && d <= radius + guard;
      const maxStep = crossesFogoShore ? shoreStep : boundary ? LAKE_SHORE_STEP : targetStep;
      if (step <= maxStep) {
        leaf(x, y, step, cap(d));
      } else {
        split(x, y, half);
        split(x + half, y, half);
        split(x, y + half, half);
        split(x + half, y + half, half);
      }
    }
  }
  split(0, 0, size);
  for (const points of [rows, columns]) for (let axis = 0; axis < points.length; axis++) {
    const line = points[axis];
    if (!line) continue;
    const sorted = Uint16Array.from(line).sort();
    let unique = 1;
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i] !== sorted[unique - 1]) sorted[unique++] = sorted[i];
    }
    points[axis] = sorted.subarray(0, unique);
  }

  const rimX = [], rimY = [], rimD = [], rimIndex = [];
  function rimEdge(lines, axis, from, to, horizontal) {
    const line = lines[axis / shoreStep];
    const start = lowerBound(line, from), end = lowerBound(line, to);
    const direction = from < to ? 1 : -1;
    for (let i = start; i !== end; i += direction) {
      rimX.push(horizontal ? line[i] : axis);
      rimY.push(horizontal ? axis : line[i]);
    }
  }
  for (let leaf = 0; leaf < leaves.length; leaf += 4) {
    const x = leaves[leaf], y = leaves[leaf + 1], step = leaves[leaf + 2], centre = leaves[leaf + 3];
    const right = x + step, top = y + step;
    const deep = centre === LAKE_SHORE_RANGE && step > targetStep;
    rimX.length = rimY.length = 0;
    // A regular interior cell cannot have hanging nodes unless its neighbour
    // was forced below target spacing by the tile edge or the Fogo cut.
    if (step === shoreStep || (!fogo && step === targetStep &&
        x > step && y > step && right < size - step && top < size - step)) {
      rimX.push(x, right, right, x);
      rimY.push(y, y, top, top);
    } else {
      rimEdge(rows, y, x, right, true);
      rimEdge(columns, right, y, top, false);
      rimEdge(rows, top, right, x, true);
      rimEdge(columns, x, top, y, false);
    }
    let wet = false;
    for (let i = 0; i < rimX.length; i++) {
      const d = deep ? LAKE_SHORE_RANGE : sample(rimX[i], rimY[i]);
      rimD[i] = d;
      if (d > 0) wet = true;
    }
    const simpleQuad = rimX.length === 4 && (step === shoreStep || deep ||
      Math.abs(centre - (rimD[1] + rimD[3]) * 0.5) <= 1);
    if (simpleQuad) {
      if (!wet) continue;
      const sw = vertex(x, y, rimD[0]), se = vertex(right, y, rimD[1]);
      const ne = vertex(right, top, rimD[2]), nw = vertex(x, top, rimD[3]);
      if (rimD[0] > 0 || rimD[1] > 0 || rimD[3] > 0) writer.triangle(sw, se, nw);
      if (rimD[1] > 0 || rimD[2] > 0 || rimD[3] > 0) writer.triangle(se, ne, nw);
    } else {
      if (centre <= 0 && !wet) continue;
      const middle = vertex((x + right) * 0.5, (y + top) * 0.5, centre);
      for (let i = 0; i < rimX.length; i++) rimIndex[i] = vertex(rimX[i], rimY[i], rimD[i]);
      for (let i = 0, j = rimX.length - 1; i < rimX.length; j = i++) {
        if (centre > 0 || rimD[j] > 0 || rimD[i] > 0) writer.triangle(middle, rimIndex[j], rimIndex[i]);
      }
    }
  }
}

function lowerBound(sorted, value) {
  let low = 0, high = sorted.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (sorted[middle] < value) low = middle + 1;
    else high = middle;
  }
  return low;
}

export function buildLakeMeshes(tile, candidates = lakesForTile(tile)) {
  const basins = buildBasins(tile);
  if (!candidates.length) return basins;
  const size = tile.size ?? TILE_SIZE[tile.level];
  const batch = new MeshBatch(tile);
  const writer = batch.get('gnd.water');
  for (const lake of candidates) writeLake(writer, lake, tile, size);
  return [...batch.finish().map(mesh => ({ ...mesh, key: LAKE_MESH_KEY })), ...basins];
}

export function isReplacedLake(area, candidates) {
  return area.cls === AREA.WATER &&
    (isBasinFeature(area) || candidates.some(lake => lake.ids.includes(area.id)));
}

/** Lower the flat render bed inside the vector shore, keeping elevated banks and the collision grid. */
export function lowerLakeFloor(positions, tile, candidates = lakesForTile(tile)) {
  let lowered = positions;
  for (const lake of candidates) {
    const [west, south, east, north] = lake.bounds;
    const bed = lake.height - LAKE_BED_CLEARANCE;
    for (let i = 0; i < positions.length; i += 3) {
      const h = positions[i + 1];
      if (!(h > bed && h <= lake.height)) continue;
      const x = tile.originX + positions[i], y = tile.originY - positions[i + 2];
      if (x <= west || x >= east || y <= south || y >= north) continue;
      const d = lakeShoreDistance(lake, x, y, 4);
      if (d <= 0) continue;
      if (lowered === positions) lowered = positions.slice();
      lowered[i + 1] = Math.min(lowered[i + 1], h + Math.min(1, d * 0.25) * (bed - h));
    }
  }
  return lowered;
}

/** Remove the old raster's bluish shore spill around managed lake outlines. */
export function lakeLandcover(tile, landcover) {
  const { n, cls } = landcover ?? {};
  if (!cls?.includes(LC.WATER)) return landcover;
  const step = (tile.size ?? TILE_SIZE[tile.level]) / n;
  // Two cells cover the source raster and bilinear ground texture footprint.
  const radius = 2 * step;
  const candidates = lakesForTile(tile, radius);
  if (!candidates.length) return landcover;
  let result = cls;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const key = j * n + i;
    if (cls[key] !== LC.WATER) continue;
    const x = tile.originX + (i + 0.5) * step, y = tile.originY + (j + 0.5) * step;
    if (!candidates.some(lake => lakeShoreDistance(lake, x, y, radius + 1) >= -radius)) continue;
    if (result === cls) result = cls.slice();
    result[key] = LC.DEFAULT;
  }
  return result === cls ? landcover : { n, cls: result };
}
