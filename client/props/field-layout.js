import { hash32 } from '../../shared/hash.js';

const random = (...seed) => hash32(...seed) / 4294967296;

export const FIELD_MODELS = Object.freeze({
  STRIP: 'island-field-strip',
  WIND_BREAK: 'island-cryptomeria',
});
// Walls and hedges share a draw. Their physical dimensions also select the surface.
export const MAX_WALL_WIDTH = 1.5;
export const MIN_PITTOSPORUM_HEIGHT = 2;

// Rectangles in the parcel frame. Column phases vary between rows.
export function visitPastureCells({ minX, minY, maxX, maxY }, seed, visitCell) {
  const depth = 67 + 63 * random(seed, 1);
  const rowPhase = depth * random(seed, 2);
  const rowAt = index => index * depth + rowPhase + 12 * (random(seed, index, 3) - 0.5);
  const firstRow = Math.floor((minY - rowPhase) / depth) - 1;
  const lastRow = Math.ceil((maxY - rowPhase) / depth);
  for (let row = firstRow; row <= lastRow; row++) {
    const south = rowAt(row), north = rowAt(row + 1);
    if (north < minY || south > maxY) continue;
    const width = 55 + 45 * random(seed, row, 5);
    const phase = width * random(seed, row, 6);
    const columnAt = index => index * width + phase + 10 * (random(seed, row, index, 7) - 0.5);
    const firstColumn = Math.floor((minX - phase) / width) - 1;
    const lastColumn = Math.ceil((maxX - phase) / width);
    for (let col = firstColumn; col <= lastColumn; col++) {
      const west = columnAt(col), east = columnAt(col + 1);
      if (east > minX && west < maxX) visitCell(west, south, east, north);
    }
  }
}

export function corralGrid({ minX, minY, maxX, maxY }, seed, coarse) {
  const scale = coarse ? 3 : 1;
  const width = (4.8 + 3.9 * random(seed, 9)) * scale;
  const depth = (4.0 + 2.8 * random(seed, 10)) * scale;
  const phaseX = random(seed, 11) * width, phaseY = random(seed, 12) * depth;
  const west = Math.floor((minX - phaseX) / width) * width + phaseX;
  const south = Math.floor((minY - phaseY) / depth) * depth + phaseY;
  return {
    west, south, width, depth,
    cols: Math.ceil((maxX - west) / width), rows: Math.ceil((maxY - south) / depth),
  };
}

// Each side belongs to the union if either neighbouring cell is retained.
export function visitCorralEdges({ west, south, width, depth, cols, rows }, cells, retained, visit) {
  for (const alongX of [true, false]) {
    const lines = alongX ? rows : cols, span = alongX ? cols : rows;
    const rowStep = alongX ? cols : 1, colStep = alongX ? 1 : cols;
    const origin = alongX ? west : south, step = alongX ? width : depth;
    const lineOrigin = alongX ? south : west, lineStep = alongX ? depth : width;
    for (let line = 0; line <= lines; line++) {
      let start = -1;
      for (let i = 0; i <= span; i++) {
        const index = line * rowStep + i * colStep;
        const before = line > 0 && cells[index - rowStep];
        const after = line < lines && cells[index];
        if (i < span && (before > 0 && before <= retained || after > 0 && after <= retained)) {
          if (start < 0) start = i;
        } else if (start >= 0) {
          visit(lineOrigin + line * lineStep, origin + start * step, origin + i * step, alongX);
          start = -1;
        }
      }
    }
  }
}

// Merge shared sides and contiguous runs before placing meshes. Keep the union
// of the sides: deduplicating by full edge alone would double staggered junctions.
export function visitEnclosureEdges(cells, visit) {
  const horizontal = new Map(), vertical = new Map();
  function side(lines, at, from, to) {
    if (!lines.has(at)) lines.set(at, []);
    lines.get(at).push([from, to]);
  }
  for (const [west, south, east, north] of cells) {
    side(horizontal, south, west, east);
    side(horizontal, north, west, east);
    side(vertical, west, south, north);
    side(vertical, east, south, north);
  }
  function runs(lines, along) {
    for (const [at, spans] of lines) {
      spans.sort((a, b) => a[0] - b[0]);
      let [start, end] = spans[0];
      for (let i = 1; i < spans.length; i++) {
        const [from, to] = spans[i];
        if (from <= end) end = Math.max(end, to);
        else {
          visit(at, start, end, along);
          start = from;
          end = to;
        }
      }
      visit(at, start, end, along);
    }
  }
  runs(horizontal, true);
  runs(vertical, false);
}

// Join the contour pieces from individual DEM triangles before instancing them.
// Most endpoints have two incident pieces. At a saddle, end the run instead of
// choosing an arbitrary continuation through the junction.
export function visitContourRuns(pieces, tolerance, visit) {
  const nodes = new Map(), edges = [];
  function nodeAt(x, y) {
    const key = Math.round(x * 100) + ',' + Math.round(y * 100);
    if (!nodes.has(key)) nodes.set(key, { x, y, edges: [] });
    return nodes.get(key);
  }
  for (const [x, y, u, v] of pieces) {
    const a = nodeAt(x, y), b = nodeAt(u, v);
    if (a === b) continue;
    const edge = { a, b, walked: false };
    a.edges.push(edge);
    b.edges.push(edge);
    edges.push(edge);
  }
  function walk(edge, start) {
    let node = start;
    const run = [start];
    while (edge && !edge.walked) {
      edge.walked = true;
      node = edge.a === node ? edge.b : edge.a;
      run.push(node);
      edge = node.edges.length === 2 ? node.edges.find(next => !next.walked) : undefined;
    }
    let first = 0;
    for (let last = 2; last < run.length; last++) {
      const a = run[first], b = run[last];
      const dx = b.x - a.x, dy = b.y - a.y, span = Math.hypot(dx, dy);
      let straight = span < 32 && span > 0;
      for (let i = first + 1; straight && i < last; i++) {
        const x = run[i].x - a.x, y = run[i].y - a.y;
        straight = Math.abs(x * dy - y * dx) <= tolerance * span;
      }
      if (straight) continue;
      const end = run[last - 1];
      visit([a.x, a.y, end.x, end.y]);
      first = last - 1;
    }
    const a = run[first], b = run.at(-1);
    visit([a.x, a.y, b.x, b.y]);
  }
  for (const node of nodes.values()) {
    if (node.edges.length !== 2) for (const edge of node.edges) if (!edge.walked) walk(edge, node);
  }
  for (const edge of edges) if (!edge.walked) walk(edge, edge.a);
}
