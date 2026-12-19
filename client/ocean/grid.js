// All ring boundaries share vertices. Every coarse edge facing the previous
// ring has a midpoint for the two fine cells, eliminating T-junction cracks.
export const QUALITY = Object.freeze({
  low: Object.freeze({ cells: 24, step: 5, waves: 3, detail: 1, reflection: 0, stride: 0, spray: 0, depth: 0.30 }),
  medium: Object.freeze({ cells: 32, step: 3.5, waves: 5, detail: 2, reflection: 0, stride: 0, spray: 0, depth: 0.40 }),
  high: Object.freeze({ cells: 40, step: 2.5, waves: 6, detail: 3, reflection: 0.34, stride: 3, spray: 27, depth: 0.50 }),
  ultra: Object.freeze({ cells: 48, step: 1.75, waves: 8, detail: 4, reflection: 0.50, stride: 2, spray: 39, depth: 0.65 }),
});

export function makeGrid({ cells, step }, reach = 8192) {
  const positions = [], spacing = [], indices = [];
  const lookup = new Map(), half = cells / 2, hole = half / 2;
  let cell = step;
  function vertex(x, z, s) {
    const key = `${x},${z}`;
    const known = lookup.get(key);
    if (known !== undefined) return known;
    const i = spacing.length;
    lookup.set(key, i);
    positions.push(x, 0, z);
    spacing.push(s);
    return i;
  }
  for (let ring = 0, s = step; ; ring++, s *= 2) {
    for (let z = -half; z < half; z++) {
      for (let x = -half; x < half; x++) {
        const inner = ring > 0;
        if (inner && x >= -hole && x < hole && z >= -hole && z < hole) continue;
        // Clockwise in x/z gives an upward face in three.js coordinates.
        const a = vertex(x * s, z * s, s), b = vertex(x * s, (z + 1) * s, s);
        const c = vertex((x + 1) * s, (z + 1) * s, s), d = vertex((x + 1) * s, z * s, s);
        const alongZ = inner && z >= -hole && z < hole;
        const alongX = inner && x >= -hole && x < hole;
        if (alongZ && x === hole) {
          const m = vertex(x * s, (z + 0.5) * s, s);
          indices.push(a, m, d, m, b, c, m, c, d);
        } else if (alongZ && x === -hole - 1) {
          const m = vertex((x + 1) * s, (z + 0.5) * s, s);
          indices.push(a, b, m, b, c, m, a, m, d);
        } else if (alongX && z === -hole - 1) {
          const m = vertex((x + 0.5) * s, (z + 1) * s, s);
          indices.push(a, b, m, a, m, d, m, c, d);
        } else if (alongX && z === hole) {
          const m = vertex((x + 0.5) * s, z * s, s);
          indices.push(a, b, m, b, c, m, m, c, d);
        } else indices.push(a, b, c, a, c, d);
      }
    }
    if (half * s >= reach) {
      cell = s;
      break;
    }
  }
  // The final ring shares every finite boundary edge. Its outer vertices
  // have homogeneous w=0 in the vertex shader, so it ends at the sea horizon.
  const radius = half * cell;
  const boundary = [];
  for (let i = 0; i < cells; i++) boundary.push([-radius, (i - half) * cell]);
  for (let i = 0; i < cells; i++) boundary.push([(i - half) * cell, radius]);
  for (let i = 0; i < cells; i++) boundary.push([radius, (half - i) * cell]);
  for (let i = 0; i < cells; i++) boundary.push([(half - i) * cell, -radius]);
  const edge = boundary.map(([x, z]) => lookup.get(`${x},${z}`));
  const horizon = boundary.map(([x, z]) => vertex(x * 2, z * 2, -1));
  for (let i = 0; i < edge.length; i++) {
    const next = (i + 1) % edge.length;
    indices.push(edge[i], horizon[i], horizon[next], edge[i], horizon[next], edge[next]);
  }
  return {
    positions: Float32Array.from(positions), spacing: Float32Array.from(spacing),
    indices: Uint32Array.from(indices),
  };
}
