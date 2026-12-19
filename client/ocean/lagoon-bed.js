// Four metres between samples at L0. Require an abrupt raised step
// introduced by the raster cut, in excess of the slope of the source DEM.
export const SLAB_TOP = 0.75;
export const SLAB_STEP = 1;
const EXTRA_STEP = 0.5;

export function terrainGridPositions(heights, n, step) {
  const positions = new Float32Array(heights.length * 3);
  for (let i = 0; i < heights.length; i++) {
    positions[3 * i] = (i % n) * step;
    positions[3 * i + 1] = heights[i];
    positions[3 * i + 2] = -Math.floor(i / n) * step;
  }
  return positions;
}

export function bedCellCentres(n, positions) {
  const centres = new Float32Array(n * n);
  for (let i = 0; i < centres.length; i++) {
    const vertex = i + Math.floor(i / n);
    centres[i] = (positions[3 * (vertex + 1) + 1] + positions[3 * (vertex + n + 1) + 1]) / 2;
  }
  return centres;
}

/** Identify the high side of a raster step and its connected raised wet bed. */
export function raisedSlabCells(n, cells, source, bed, code) {
  let slabs;
  const rise = (i, j) => cells[j * 4] > 127 && bed[i] - bed[j] >=
    Math.max(SLAB_STEP, source[i] - source[j] + EXTRA_STEP);
  const visit = (i, fn) => {
    if (i % n > 0) fn(i - 1);
    if (i % n < n - 1) fn(i + 1);
    if (i >= n) fn(i - n);
    if (i < n * (n - 1)) fn(i + n);
  };
  const pending = [];
  function mark(i) {
    (slabs ??= new Uint8Array(n * n))[i] = 255;
    pending.push(i);
  }
  for (let i = 0; i < bed.length; i++) {
    if (cells[i * 4] !== code || bed[i] < SLAB_TOP) continue;
    let sharp = false;
    visit(i, j => { sharp ||= rise(i, j); });
    if (sharp) mark(i);
  }
  for (let head = 0; head < pending.length; head++) visit(pending[head], j => {
    if (!slabs[j] && cells[j * 4] === code && bed[j] >= SLAB_TOP) mark(j);
  });
  return slabs;
}
