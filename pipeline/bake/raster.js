// All grids are row-major by northing. The origin denotes the southwest cell edge.
function rowRange(min, max, origin, step, count) {
  return [Math.max(0, Math.ceil((min - origin) / step - 0.5)),
    Math.min(count, Math.ceil((max - origin) / step - 0.5))];
}

function scanlines(rings, box, grid, subrows, visit) {
  const { x, y, step, n } = grid;
  const dy = step / subrows;
  const [first, end] = rowRange(box.minY, box.maxY, y, dy, n * subrows);
  const edges = [];
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      let [ax, ay] = ring[j], [bx, by] = ring[i];
      if (ay === by) continue;
      if (ay > by) {
        [ax, bx] = [bx, ax];
        [ay, by] = [by, ay];
      }
      const [from, to] = rowRange(ay, by, y, dy, n * subrows);
      if (from < to) edges.push({ from, to, ax, ay, slope: (bx - ax) / (by - ay) });
    }
  }
  edges.sort((a, b) => a.from - b.from);
  const active = [], crossings = [];
  let next = 0;
  for (let row = first; row < end; row++) {
    while (next < edges.length && edges[next].from <= row) active.push(edges[next++]);
    crossings.length = 0;
    const cy = y + (row + 0.5) * dy;
    for (let i = active.length - 1; i >= 0; i--) {
      const edge = active[i];
      if (row >= edge.to) active.splice(i, 1);
      else crossings.push(edge.ax + (cy - edge.ay) * edge.slope);
    }
    crossings.sort((a, b) => a - b);
    for (let i = 1; i < crossings.length; i += 2) {
      const left = Math.max(x, crossings[i - 1]), right = Math.min(x + n * step, crossings[i]);
      if (left < right) visit(row, left, right);
    }
  }
}

export function paintPolygon(rings, box, grid, output, value) {
  scanlines(rings, box, grid, 1, (j, left, right) => {
    const [start, end] = rowRange(left, right, grid.x, grid.step, grid.n);
    output.fill(value, j * grid.n + start, j * grid.n + end);
  });
}

function accumulate(row, left, right, { x, step, n }, subrows, visit) {
  const l = (left - x) / step, r = (right - x) / step;
  const base = Math.floor(row / subrows) * n;
  for (let i = Math.floor(l); i < Math.min(n, Math.ceil(r)); i++) {
    visit(base + i, (Math.min(r, i + 1) - Math.max(l, i)) / subrows);
  }
}

// Fractional horizontal overlap, integrated at eight evenly spaced scanlines per cell.
const COVERAGE_SUBROWS = 8;

export function polygonCoverage(feature, grid, visit) {
  scanlines(feature.rings, feature.box, grid, COVERAGE_SUBROWS,
    (row, left, right) => accumulate(row, left, right, grid, COVERAGE_SUBROWS, visit));
}

export function unionCoverage(features, grid) {
  const rows = new Array(grid.n * COVERAGE_SUBROWS);
  for (const { rings, box } of features) {
    scanlines(rings, box, grid, COVERAGE_SUBROWS, (row, left, right) => {
      (rows[row] ??= []).push([left, right]);
    });
  }
  const coverage = new Float32Array(grid.n * grid.n);
  const add = (i, fraction) => { coverage[i] += fraction; };
  for (let j = 0; j < rows.length; j++) {
    const spans = rows[j];
    if (!spans?.length) continue;
    spans.sort((a, b) => a[0] - b[0]);
    let [left, right] = spans[0];
    for (let i = 1; i < spans.length; i++) {
      const [start, end] = spans[i];
      if (start > right) {
        accumulate(j, left, right, grid, COVERAGE_SUBROWS, add);
        left = start;
        right = end;
      } else {
        right = Math.max(right, end);
      }
    }
    accumulate(j, left, right, grid, COVERAGE_SUBROWS, add);
  }
  return coverage;
}

export function paintStroke(pts, width, grid, output, value) {
  const { x, y, step, n } = grid;
  const radius = width / 2, limit = radius * radius;
  for (let p = 1; p < pts.length; p++) {
    const [ax, ay] = pts[p - 1], [bx, by] = pts[p];
    const dx = bx - ax, dy = by - ay, lengthSq = dx * dx + dy * dy;
    if (lengthSq === 0) continue;
    const [i0, i1] = rowRange(Math.min(ax, bx) - radius, Math.max(ax, bx) + radius, x, step, n);
    const [j0, j1] = rowRange(Math.min(ay, by) - radius, Math.max(ay, by) + radius, y, step, n);
    for (let j = j0; j < j1; j++) {
      const cy = y + (j + 0.5) * step - ay;
      for (let i = i0; i < i1; i++) {
        const cx = x + (i + 0.5) * step - ax;
        const t = Math.max(0, Math.min(1, (cx * dx + cy * dy) / lengthSq));
        if ((cx - dx * t) ** 2 + (cy - dy * t) ** 2 <= limit) output[j * n + i] = value;
      }
    }
  }
}
