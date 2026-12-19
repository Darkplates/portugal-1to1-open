// Maximum tilt is about 12 degrees. Leave the steeper part of a slope
// to burial, so a tor's courses still read as broadly horizontal.
const MAX_GRADE = 0.22;
const CORNER = Math.SQRT2 - 1;
const SOLE = [[1, CORNER], [CORNER, 1], [-CORNER, 1], [-1, CORNER],
  [-1, -CORNER], [-CORNER, -1], [CORNER, -1], [1, -CORNER]];

/** Place the sole below the triangulated terrain throughout its footprint. */
export function graniteSeat(sample, gridStep, x, y, width, depth, burial, radius = 0.46 * Math.max(width, depth)) {
  const span = Math.min(4, radius);
  const h = sample(x, y);
  let east = (sample(x + span, y) - sample(x - span, y)) / (2 * span);
  let north = (sample(x, y + span) - sample(x, y - span)) / (2 * span);
  const limit = MAX_GRADE / Math.max(MAX_GRADE, Math.hypot(east, north));
  east *= limit;
  north *= limit;
  const buried = h - burial;
  let support = h;
  const west = (x - radius) / gridStep, eastEdge = (x + radius) / gridStep;
  const south = (y - radius) / gridStep, northEdge = (y + radius) / gridStep;
  function probe(u, v) {
    support = Math.min(support, sample(u, v) - east * (u - x) - north * (v - y));
  }
  // Flat or smoothly tilted ground often has enough burial already. Accept
  // this cheaper bound before finding the precise intersections.
  fast: for (let j = Math.floor(south); j <= Math.ceil(northEdge); j++) {
    for (let i = Math.floor(west); i <= Math.ceil(eastEdge); i++) {
      probe(i * gridStep, j * gridStep);
      if (support < buried + 0.025) break fast;
    }
  }
  if (support >= buried + 0.025) return { h: buried, east, north };
  support = h;
  // The octagon encloses the sole at every yaw and LOD. The minima of
  // terrain minus plane occur at grid vertices and facet-edge crossings.
  for (let j = Math.ceil(south); j <= Math.floor(northEdge); j++) {
    for (let i = Math.ceil(west); i <= Math.floor(eastEdge); i++) {
      const u = i * gridStep, v = j * gridStep;
      if (Math.abs(u - x) + Math.abs(v - y) <= radius * Math.SQRT2) probe(u, v);
    }
  }
  function crossings(a, b, x0, y0, dx, dy) {
    if (Math.abs(a - b) < 1e-8) return;
    for (let i = Math.floor(Math.min(a, b) / gridStep) + 1; i * gridStep < Math.max(a, b); i++) {
      const t = (i * gridStep - a) / (b - a);
      probe(x0 + t * dx, y0 + t * dy);
    }
  }
  for (let i = 0; i < SOLE.length; i++) {
    const [u, v] = SOLE[i], [s, t] = SOLE[(i + 1) % SOLE.length];
    const x0 = x + radius * u, y0 = y + radius * v, x1 = x + radius * s, y1 = y + radius * t;
    const dx = x1 - x0, dy = y1 - y0;
    probe(x0, y0);
    crossings(x0, x1, x0, y0, dx, dy);
    crossings(y0, y1, x0, y0, dx, dy);
    crossings(x0 + y0, x1 + y1, x0, y0, dx, dy);
  }
  return { h: Math.min(buried, support - 0.025), east, north };
}

// Three course proportions share a model and draw, including in the depth pass.
export function graniteHeightScale(seed) {
  return 1 + 0.1 * (Math.min(Math.floor(3 * seed), 2) - 1);
}

/** Row-major, orthogonal rotation and scale for a seated rock. */
export function graniteBasis(yaw, width, height, depth, east, north) {
  const up = 1 / Math.hypot(east, 1, north);
  const nx = -east * up, nz = north * up;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const along = nx * c - nz * s, across = nx * s + nz * c;
  const d = 1 + up;
  return [
    (c - nx * along / d) * width, nx * height, (s - nx * across / d) * depth,
    -along * width, up * height, -across * depth,
    (-s - nz * along / d) * width, nz * height, (c - nz * across / d) * depth,
  ];
}
