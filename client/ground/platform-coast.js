import { COAST_LAND, COAST_SEA, COAST_UNKNOWN } from './coastline.js';
import { platformWaterline, SHELF_DATUM } from './platform-waterline.js';

const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const overlaps = (a, b) => a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;

function edge(a, b) {
  const [x, y] = a, [bx, by] = b;
  return { x, y, bx, by, west: Math.min(x, bx), east: Math.max(x, bx), low: Math.min(y, by), high: Math.max(y, by) };
}

function edgeBounds({ west, east, low, high }) {
  return { minX: west, maxX: east, minY: low, maxY: high };
}

function gridStops(a, b, step, stops) {
  if (a === b) return;
  const low = Math.min(a, b), high = Math.max(a, b);
  for (let line = (Math.floor(low / step) + 1) * step; line < high; line += step) stops.push((line - a) / (b - a));
}

// Compact the synthetic distance edges. The DEM triangles still decide the
// land/sea sign and the shelf's exact geometry.
function simplifyContours(edges, east, north, size) {
  const toleranceSq = 0.5 ** 2;
  const stride = Math.ceil(size * 10_000) + 1;
  const key = (x, y) => Math.round((x - east) * 10_000) * stride + Math.round((y - north) * 10_000);
  const outgoing = new Map(), incoming = new Map();
  const starts = [], ends = [], visited = new Uint8Array(edges.length), output = [];
  for (let i = 0; i < edges.length; i++) {
    const { x, y, bx, by } = edges[i];
    const a = starts[i] = key(x, y), b = ends[i] = key(bx, by);
    outgoing.set(a, outgoing.has(a) ? -1 : i);
    incoming.set(b, incoming.has(b) ? -1 : i);
  }
  function collect(start) {
    const points = [[edges[start].x, edges[start].y]];
    let i = start;
    while (i !== undefined && i >= 0 && !visited[i]) {
      visited[i] = 1;
      points.push([edges[i].bx, edges[i].by]);
      const end = ends[i];
      if (incoming.get(end) !== i) break;
      i = outgoing.get(end);
    }
    return points;
  }
  function simplify(points, first, last) {
    const a = points[first], b = points[last], dx = b[0] - a[0], dy = b[1] - a[1];
    const span = dx ** 2 + dy ** 2;
    let split = 0, worst = toleranceSq;
    for (let i = first + 1; i < last; i++) {
      const x = points[i][0] - a[0], y = points[i][1] - a[1];
      const along = span ? Math.max(0, Math.min(1, (x * dx + y * dy) / span)) : 0;
      const distance = (x - along * dx) ** 2 + (y - along * dy) ** 2;
      if (distance > worst) {
        worst = distance;
        split = i;
      }
    }
    if (split) {
      simplify(points, first, split);
      simplify(points, split, last);
    } else if (span > 1e-12) {
      output.push(edge(a, b));
    }
  }
  for (let i = 0; i < edges.length; i++) {
    if (outgoing.get(starts[i]) !== i || incoming.get(starts[i]) === undefined || incoming.get(starts[i]) < 0) {
      if (visited[i]) continue;
      const points = collect(i);
      simplify(points, 0, points.length - 1);
    }
  }
  for (let i = 0; i < edges.length; i++) {
    if (visited[i]) continue;
    const points = collect(i);
    // Keep at least three sections of a closed ring, even for small pools.
    const last = points.length - 1;
    if (starts[i] === key(...points[last]) && last >= 3) {
      const a = Math.floor(last / 3), b = Math.floor(2 * last / 3);
      simplify(points, 0, a);
      simplify(points, a, b);
      simplify(points, b, last);
    } else {
      simplify(points, 0, last);
    }
  }
  return output;
}

/** Reconcile the render coast with the same datum contour used by the shelf mesh. */
export function platformCoast(index, tile, sourceRaster) {
  const { originX: east, originY: north, size } = tile;
  const tileBox = { minX: east, minY: north, maxX: east + size, maxY: north + size };
  const waterline = platformWaterline(tile, size);
  if (!waterline) return index;
  const original = index.edges(tileBox);
  if (!waterline.beach && !original.size) return index;
  const step = size / (tile.terrain.n - 1);
  const depth = (x, y) => waterline(x - east, y - north) - SHELF_DATUM;
  const changed = new Map(), newEdges = [];
  function add(destination, a, b) {
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 1e-6) destination.push(edge(a, b));
  }
  for (const source of original) {
    const a = [source.x, source.y], b = [source.bx, source.by];
    const ar = a[0] - east, an = a[1] - north, br = b[0] - east, bn = b[1] - north;
    const stops = [0, 1];
    gridStops(ar, br, step, stops);
    gridStops(an, bn, step, stops);
    gridStops(ar + an, br + bn, step, stops);
    stops.sort((x, y) => x - y);
    let start = a, previous = a, before = depth(...a), clipped = false;
    const slices = [];
    for (let i = 1; i < stops.length; i++) {
      if (stops[i] === stops[i - 1]) continue;
      const current = mix(a, b, stops[i]), after = depth(...current);
      if ((before > 0) !== (after > 0)) {
        const crossing = mix(previous, current, before / (before - after));
        if (after > 0) add(slices, start, crossing);
        else start = crossing;
        clipped = true;
      }
      clipped ||= before > 0 || after > 0;
      previous = current;
      before = after;
    }
    if (clipped) {
      if (before <= 0) add(slices, start, b);
      changed.set(source, slices);
    }
  }
  if (!waterline.beach && !changed.size) return index;

  function addContour(a, b) {
    const stops = [0, 1], dx = b[0] - a[0], dy = b[1] - a[1];
    const bounds = edgeBounds(edge(a, b));
    for (const shore of index.edges(bounds)) {
      const sx = shore.bx - shore.x, sy = shore.by - shore.y;
      const cross = dx * sy - dy * sx;
      if (Math.abs(cross) < 1e-9) continue;
      const x = shore.x - a[0], y = shore.y - a[1];
      const u = (x * dy - y * dx) / cross, t = (x * sy - y * sx) / cross;
      if (u >= 0 && u <= 1 && t > 0 && t < 1) stops.push(t);
    }
    stops.sort((x, y) => x - y);
    for (let i = 1; i < stops.length; i++) {
      const t = stops[i - 1], u = stops[i];
      if (index.side(...mix(a, b, (t + u) / 2)) === COAST_LAND) add(newEdges, mix(a, b, t), mix(a, b, u));
    }
  }
  function contour(a, b, c, da, db, dc) {
    if (Math.min(da, db, dc) > 0 || Math.max(da, db, dc) <= 0) return;
    const crossings = [];
    if ((da > 0) !== (db > 0)) crossings[Number(da > 0)] = mix(a, b, da / (da - db));
    if ((db > 0) !== (dc > 0)) crossings[Number(db > 0)] = mix(b, c, db / (db - dc));
    if ((dc > 0) !== (da > 0)) crossings[Number(dc > 0)] = mix(c, a, dc / (dc - da));
    const [exit, enter] = crossings; // Close the dry triangle with land on the left.
    if (Math.hypot(exit[0] - enter[0], exit[1] - enter[1]) > 1e-6) {
      addContour(exit, enter);
    }
  }
  const cells = tile.terrain.n - 1;
  const signs = sourceRaster ? sourceRaster(cells) : index.raster({ ...tileBox, size }, cells);
  const candidates = typeof signs === 'number' ? new Uint8Array(cells ** 2).fill(signs) : signs.slice();
  const cell = value => Math.max(0, Math.min(cells - 1, Math.floor(value / step)));
  for (const { west, east: right, low, high } of original) {
    const minI = cell(west - east), maxI = cell(right - east);
    const minJ = cell(low - north), maxJ = cell(high - north);
    for (let j = minJ; j <= maxJ; j++) candidates.fill(COAST_LAND, j * cells + minI, j * cells + maxI + 1);
  }
  const level = (i, j) => Math.fround(waterline.node(i, j) - SHELF_DATUM);
  let widened = false;
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
    // Cells with a sea centre and no vector crossing are entirely wet.
    if (candidates[j * cells + i] !== COAST_LAND) continue;
    const a = level(i, j), b = level(i + 1, j), c = level(i, j + 1), d = level(i + 1, j + 1);
    if (Math.max(a, b, c, d) <= 0) continue;
    widened = true;
    if (Math.min(a, b, c, d) > 0) continue;
    const x = east + i * step, y = north + j * step;
    const sw = [x, y], se = [x + step, y], nw = [x, y + step], ne = [x + step, y + step];
    contour(sw, se, nw, a, b, c);
    contour(se, ne, nw, b, d, c);
  }
  if (!changed.size && !widened) return index;
  const distanceEdges = simplifyContours(newEdges, east, north, size);

  function revised(value, x, y) {
    return value === COAST_LAND && depth(x, y) > 0 ? COAST_SEA : value;
  }
  return {
    ...index,
    side: (x, y) => revised(index.side(x, y), x, y),
    depth: (x, y) => depth(x, y) > 0 && index.side(x, y) === COAST_LAND ? 0 : index.depth(x, y),
    uniform: box => overlaps(box, tileBox) ? COAST_UNKNOWN : index.uniform(box),
    raster(box, samples) {
      const sides = index.raster(box, samples);
      if (sides === COAST_SEA || !overlaps(box, tileBox)) return sides;
      const output = typeof sides === 'number' ? new Uint8Array(samples ** 2).fill(sides) : sides;
      const delta = box.size / samples;
      const start = (value, origin) => Math.max(0, Math.ceil((value - origin) / delta - 0.5));
      const end = (value, origin) => Math.min(samples, Math.floor((value - origin) / delta - 0.5) + 1);
      const minI = start(east, box.minX), maxI = end(east + size, box.minX);
      const minJ = start(north, box.minY), maxJ = end(north + size, box.minY);
      const di = (box.minX - east) / step, dj = (box.minY - north) / step;
      if (delta === step && Number.isInteger(di) && Number.isInteger(dj)) {
        for (let j = minJ; j < maxJ; j++) for (let i = minI; i < maxI; i++) {
          const k = j * samples + i;
          // A native cell centre is the midpoint of the DEM's shared diagonal.
          if (output[k] === COAST_LAND &&
              waterline.node(i + di + 1, j + dj) + waterline.node(i + di, j + dj + 1) > 2 * SHELF_DATUM) {
            output[k] = COAST_SEA;
          }
        }
        return output;
      }
      for (let j = minJ; j < maxJ; j++) for (let i = minI; i < maxI; i++) {
        const k = j * samples + i;
        output[k] = revised(output[k], box.minX + (i + 0.5) * delta, box.minY + (j + 0.5) * delta);
      }
      return output;
    },
    edges(box) {
      const result = new Set();
      for (const source of index.edges(box)) {
        for (const piece of changed.get(source) ?? [source]) {
          if (overlaps(box, edgeBounds(piece))) result.add(piece);
        }
      }
      for (const piece of distanceEdges) if (overlaps(box, edgeBounds(piece))) result.add(piece);
      return result;
    },
  };
}
