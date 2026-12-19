import { REGIONAL_CELL_SIZE } from '../../shared/regional-data.js';
import { COAST_LAND, COAST_SEA, indexCoastline } from '../ground/coastline.js';
import { coastBox, coastForTile, coastlineChains, VECTOR_RANGE } from '../ground/coast-source.js';

// Keep the full breaker reach and its normal samples on the vector field.
// The inner 32 m keep the previous sub-metre precision in the same R8 page.
export { VECTOR_RANGE };
export const VECTOR_FINE_RANGE = 32;
export const VECTOR_FINE_CODES = 85;
export const VECTOR_MASK_RANGE = 46;
export const QUAY_MASK_RANGE = 4;

/** Windward coastline overrides the exposed raster landward of the shore. */
export function vectorOccupancy(raster, distance) {
  if (distance === undefined) return raster;
  if (distance <= 0) return 0;
  return distance < VECTOR_MASK_RANGE ? 255 : raster;
}

/** Use the surveyed boundary where the detailed tidal raster straddles a quay. */
export function quayOccupancy(raster, distance, tidal) {
  if ((raster !== 0 && raster !== tidal) || distance === undefined || Math.abs(distance) >= QUAY_MASK_RANGE) return raster;
  return distance > 0 ? tidal : 0;
}
const BIN = 64;
const zones = new Map();
const cell = value => Math.floor(value / BIN);
const key = (x, y) => `${x}/${y}`;

function index(chains, winding = indexCoastline(chains)) {
  const bins = new Map();
  for (const chain of chains) for (let i = 2; i < chain.length; i += 2) {
    const x = chain[i - 2], y = chain[i - 1], dx = chain[i] - x, dy = chain[i + 1] - y;
    const length2 = dx * dx + dy * dy;
    if (!(length2 > 0) || !Number.isFinite(length2)) continue;
    const edge = [x, y, dx, dy, 1 / length2];
    // Break long edges for binning so diagonal coastlines need no bbox-sized index.
    const pieces = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / BIN);
    for (let part = 0; part < pieces; part++) {
      const a = part / pieces, b = (part + 1) / pieces;
      const x0 = x + a * dx, x1 = x + b * dx, y0 = y + a * dy, y1 = y + b * dy;
      for (let v = cell(Math.min(y0, y1)); v <= cell(Math.max(y0, y1)); v++) {
        for (let u = cell(Math.min(x0, x1)); u <= cell(Math.max(x0, x1)); u++) {
          const id = key(u, v);
          let list = bins.get(id);
          if (!list) bins.set(id, list = []);
          if (list.at(-1) !== edge) list.push(edge);
        }
      }
    }
  }
  return { bins, winding };
}

function zoneIndex(zone) {
  if (!zones.has(zone)) zones.set(zone, index(coastlineChains(zone),
    coastForTile({ zone, originX: 0, originY: 0 })?.index));
  return zones.get(zone);
}

function encodeDistance(distance) {
  return distance <= VECTOR_FINE_RANGE ? Math.round(distance * VECTOR_FINE_CODES / VECTOR_FINE_RANGE) :
    VECTOR_FINE_CODES + Math.round((distance - VECTOR_FINE_RANGE) *
      (127 - VECTOR_FINE_CODES) / (VECTOR_RANGE - VECTOR_FINE_RANGE));
}

function decodeDistance(encoded) {
  const magnitude = Math.abs(encoded);
  const metres = magnitude <= VECTOR_FINE_CODES ? magnitude * VECTOR_FINE_RANGE / VECTOR_FINE_CODES :
    VECTOR_FINE_RANGE + (magnitude - VECTOR_FINE_CODES) *
      (VECTOR_RANGE - VECTOR_FINE_RANGE) / (127 - VECTOR_FINE_CODES);
  return Math.sign(encoded) * metres;
}

function treeOf(edges) {
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
  for (const edge of edges) {
    west = Math.min(west, edge.west);
    south = Math.min(south, edge.low);
    east = Math.max(east, edge.east);
    north = Math.max(north, edge.high);
  }
  const bounds = { west, south, east, north };
  if (edges.length <= 8) return { ...bounds, edges: edges.map(({ x, y, bx, by }) => {
    const dx = bx - x, dy = by - y;
    return [x, y, dx, dy, 1 / (dx * dx + dy * dy)];
  }) };
  edges.sort(east - west >= north - south ? (a, b) => a.west + a.east - b.west - b.east :
    (a, b) => a.low + a.high - b.low - b.high);
  const mid = edges.length >> 1;
  return { ...bounds, left: treeOf(edges.slice(0, mid)), right: treeOf(edges.slice(mid)) };
}

function boxDistance({ west, south, east, north }, x, y) {
  const dx = x < west ? west - x : x > east ? x - east : 0;
  const dy = y < south ? south - y : y > north ? y - north : 0;
  return dx * dx + dy * dy;
}

function edgeDistance([ax, ay, dx, dy, inverse], x, y) {
  const px = x - ax, py = y - ay;
  const t = Math.max(0, Math.min(1, (px * dx + py * dy) * inverse));
  const east = px - t * dx, north = py - t * dy;
  return east * east + north * north;
}

function nearest(node, x, y, best, hit) {
  if (node.edges) {
    for (const edge of node.edges) {
      if (edge === hit.edge) continue;
      const squared = edgeDistance(edge, x, y);
      if (squared < best) {
        best = squared;
        hit.edge = edge;
      }
    }
    return best;
  }
  const left = boxDistance(node.left, x, y), right = boxDistance(node.right, x, y);
  if (left <= right) {
    if (left < best) best = nearest(node.left, x, y, best, hit);
    if (right < best) best = nearest(node.right, x, y, best, hit);
  } else {
    if (right < best) best = nearest(node.right, x, y, best, hit);
    if (left < best) best = nearest(node.left, x, y, best, hit);
  }
  return best;
}

function preciseShore({ index, ox, oy }, size, n, step) {
  const edges = Array.from(index.edges(coastBox(ox, oy, size, VECTOR_RANGE + step)))
    .filter(edge => edge.x !== edge.bx || edge.y !== edge.by);
  if (!edges.length) return;
  const tree = treeOf(edges), width = n + 2;
  const sides = index.raster(coastBox(ox, oy, size, step), width);
  const field = new Uint8Array(width ** 2), cap = VECTOR_RANGE ** 2;
  const hit = { edge: undefined };
  for (let j = 0, p = 0; j < width; j++) {
    const y = oy + (j - 0.5) * step;
    hit.edge = undefined;
    for (let i = 0; i < width; i++, p++) {
      const side = typeof sides === 'number' ? sides : sides[p];
      if (side !== COAST_LAND && side !== COAST_SEA) continue;
      const x = ox + (i - 0.5) * step;
      let squared = cap;
      if (boxDistance(tree, x, y) < cap) {
        // The previous texel's winner is a tight upper bound at this texel.
        // The tree still checks every branch that could contain a closer edge.
        if (hit.edge) squared = Math.min(squared, edgeDistance(hit.edge, x, y));
        squared = nearest(tree, x, y, squared, hit);
      }
      field[p] = 128 + (side === COAST_SEA ? 1 : -1) * encodeDistance(Math.sqrt(squared));
    }
  }
  return field;
}

/** Centred signed-distance samples, with one ghost cell on each side for interpolation. */
export function vectorShore(tile, size, n) {
  const step = size / n;
  if (!(step > 0 && step <= 16) || !Number.isFinite(tile.originX + tile.originY)) return undefined;
  const local = tile.coastlines?.length;
  const coast = !local && size <= REGIONAL_CELL_SIZE && coastForTile(tile.size === size ? tile : { ...tile, size });
  if (coast?.precise) return preciseShore(coast, size, n, step);
  const { bins, winding } = local ? index(tile.coastlines) : zoneIndex(tile.zone);
  if (!winding) return undefined;
  const originX = local ? 0 : tile.originX, originY = local ? 0 : tile.originY;
  const reach = VECTOR_RANGE + step;
  const edges = new Set();
  for (let y = cell(originY - reach); y <= cell(originY + size + reach); y++) {
    for (let x = cell(originX - reach); x <= cell(originX + size + reach); x++) {
      for (const edge of bins.get(key(x, y)) ?? []) edges.add(edge);
    }
  }
  if (!edges.size) return undefined;
  const width = n + 2, minX = originX - step, minY = originY - step;
  const firstX = minX + step * 0.5, firstY = minY + step * 0.5;
  const squared = new Float32Array(width ** 2).fill(VECTOR_RANGE ** 2);
  const low = (value, start) => Math.max(0, Math.ceil((value - VECTOR_RANGE - start) / step));
  const high = (value, start) => Math.min(width - 1, Math.floor((value + VECTOR_RANGE - start) / step));
  for (const [ax, ay, dx, dy, inverse] of edges) {
    const minI = low(Math.min(ax, ax + dx), firstX), maxI = high(Math.max(ax, ax + dx), firstX);
    const minJ = low(Math.min(ay, ay + dy), firstY), maxJ = high(Math.max(ay, ay + dy), firstY);
    for (let j = minJ; j <= maxJ; j++) for (let i = minI; i <= maxI; i++) {
      const px = firstX + i * step - ax, py = firstY + j * step - ay;
      const t = Math.max(0, Math.min(1, (px * dx + py * dy) * inverse));
      const p = j * width + i;
      squared[p] = Math.min(squared[p], (px - t * dx) ** 2 + (py - t * dy) ** 2);
    }
  }
  const sides = winding.raster({ minX, minY, maxX: minX + width * step,
    maxY: minY + width * step, size: width * step }, width);
  const field = new Uint8Array(width ** 2);
  for (let p = 0; p < field.length; p++) {
    const side = typeof sides === 'number' ? sides : sides[p];
    if (side !== COAST_LAND && side !== COAST_SEA) continue;
    const sign = side === COAST_SEA ? 1 : -1;
    field[p] = 128 + sign * encodeDistance(Math.sqrt(squared[p]));
  }
  return field;
}

export function sampleVectorShore(field, n, u, v) {
  const width = n + 2;
  const x = u * n + 0.5, y = v * n + 0.5;
  const i = Math.floor(x), j = Math.floor(y), dx = x - i, dy = y - j;
  const a = field[j * width + i], b = field[j * width + i + 1];
  const c = field[(j + 1) * width + i], d = field[(j + 1) * width + i + 1];
  if (!(a && b && c && d)) return undefined;
  return decodeDistance((a * (1 - dx) + b * dx) * (1 - dy) + (c * (1 - dx) + d * dx) * dy - 128);
}
