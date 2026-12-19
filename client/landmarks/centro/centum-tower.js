import { UPPER_COURSE, centumStoneUV } from './centum-ashlar.js';
import { edgeFrame } from './w237-geometry.js';

// In OSM ring order. Door and window dimensions are visual estimates in
// metres from the W288 datum, with centres as fractions of the mapped wall.
// The SIPA elevation inventory gives the arrangement in each register.
const ELEVATIONS = [
  { // Southeast
    openings: [
      [.15, 1.18, -1.33, 2.45], [.50, 1.89, -1.33, 2.90], [.82, 1.32, -1.33, 2.54],
      [.32, .54, -.25, .48], [.67, .49, -.21, .46],
      [.15, 1.19, 4.12, 6.40], [.50, 1.65, 4.06, 6.48], [.82, 1.10, 4.32, 6.44],
      [.32, 1.21, 5.03, 6.43], [.67, 1.21, 5.03, 6.43],
    ],
    crown: [[0, 11.77], [.105, 11.53], [.17, 10.77], [.20, 9.11], [.275, 9.71],
      [.30, 11.10], [.432, 10.94], [.468, 8.97], [.548, 9.39], [.58, 11.41],
      [.724, 11.13], [.757, 9.48], [.83, 10.12], [.87, 11.61], [.955, 12]],
  },
  { // Northeast
    openings: [
      [.21, 1.18, -1.33, 2.27], [.50, 1.47, -1.33, 2.92], [.79, 1.10, -1.33, 2.36],
      [.12, .54, 2.91, 3.46], [.36, .51, 2.91, 3.46], [.64, .54, 3.01, 3.55], [.89, .51, 2.88, 3.43],
      [.23, 1.62, 4.96, 6.53], [.50, 1.60, 4.19, 6.53], [.77, 1.60, 4.94, 6.53],
    ],
    crown: [[0, 12], [.15, 11.56], [.195, 9.25], [.267, 9.88], [.30, 11.15],
      [.445, 10.89], [.469, 8.81], [.555, 9.45], [.59, 11.46],
      [.715, 11.10], [.751, 9.38], [.83, 9.89], [.864, 11.29], [.94, 11.48]],
  },
  { // Northwest
    openings: [
      [.18, 1.25, -1.33, 2.42], [.53, 2.10, -1.33, 2.89], [.83, .83, .81, 2.55],
      [.34, .61, .10, .93], [.70, .69, 2.05, 2.95],
      [.16, 1.22, 4.24, 6.36], [.51, 1.72, 4.04, 6.47], [.85, 1.17, 4.28, 6.42],
      [.29, 1.26, 4.89, 6.44], [.69, 1.30, 4.97, 6.44],
    ],
    crown: [[0, 11.48], [.21, 10.92], [.243, 9.13], [.313, 9.61], [.345, 11.43],
      [.453, 11.05], [.472, 8.84], [.554, 9.31], [.583, 11.67],
      [.632, 10.98], [.654, 8.88], [.729, 9.45], [.758, 10.97], [.90, 11.21]],
  },
  { // Southwest
    openings: [
      [.18, 1.21, -1.33, 2.32], [.50, 1.50, -1.33, 2.83], [.81, 1.10, -1.33, 2.52],
      [.26, .63, 2.94, 3.46], [.57, .51, 3.08, 3.65], [.86, .59, 2.83, 3.46],
      [.22, 1.59, 4.92, 6.48], [.50, 1.64, 4.08, 6.53], [.78, 1.58, 4.92, 6.48],
      [.21, .77, 8.72, 10.30], [.50, .81, 8.20, 10.33], [.79, .79, 8.70, 10.19],
    ],
    crown: [[0, 11.21], [.14, 11.44], [.333, 11.07], [.449, 11.41],
      [.59, 11.08], [.704, 11.48], [.875, 11.35], [.944, 11.77]],
  },
];

const WALL_THICKNESS = 1.39;
function wallFace(g, a, b, innerA, innerB, elevation, base, phase) {
  const width = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [dx, dz] = [(b[0] - a[0]) / width, (b[1] - a[1]) / width];
  const outer = (s, y) => [a[0] + dx * s, y, a[1] + dz * s];
  // Splay the reveals into the mitred inner ring so bays near the corners
  // still have a positive width on the interior face.
  const inner = (s, y) => [innerA[0] + (innerB[0] - innerA[0]) * s / width, y,
    innerA[1] + (innerB[1] - innerA[1]) * s / width];
  const uv = (s, y) => centumStoneUV(s + phase, y);
  function masonry(left, right, bottom, top) {
    const footprint = [[left, bottom], [right, bottom], [right, top], [left, top]];
    const mapped = footprint.map(([s, y]) => uv(s, y));
    g.quad('stone', ...footprint.map(([s, y]) => outer(s, y)), mapped);
    g.quad('stone', ...footprint.reverse().map(([s, y]) => inner(s, y)), mapped.reverse());
  }
  function pier(left, right, low, high) {
    if (low < UPPER_COURSE && high > UPPER_COURSE) {
      masonry(left, right, low, UPPER_COURSE);
      low = UPPER_COURSE;
    }
    if (high > low) masonry(left, right, low, high);
  }
  function bed(left, right, height, underside = false) {
    const vertices = [outer(left, height), outer(right, height), inner(right, height), inner(left, height)];
    const mapped = [uv(left, height), uv(right, height),
      uv(right, height + WALL_THICKNESS), uv(left, height + WALL_THICKNESS)];
    if (underside) { vertices.reverse(); mapped.reverse(); }
    g.quad('stone', ...vertices, mapped);
  }
  function jamb(s, low, high, facesLeft) {
    const vertices = [outer(s, low), inner(s, low), inner(s, high), outer(s, high)];
    const mapped = [uv(s, low), uv(s + WALL_THICKNESS, low), uv(s + WALL_THICKNESS, high), uv(s, high)];
    if (facesLeft) { vertices.reverse(); mapped.reverse(); }
    g.quad('stone', ...vertices, mapped);
  }

  function windowLintel(left, right, head) {
    // Broad ashlar heads over the rectangular upper lights interrupt the
    // finer courses. The outer few centimetres of the reveal drop to the
    // bottom of the lintel, leaving the deep opening and the hall behind it.
    const reveal = (s, y) => {
      const a = outer(s, y), b = inner(s, y);
      return a.map((v, i) => v + (b[i] - v) * 0.22);
    };
    const sill = head - 0.16;
    g.quad('stone', outer(left, sill), outer(right, sill), outer(right, head), outer(left, head),
      [uv(left, sill), uv(right, sill), uv(right, head), uv(left, head)]);
    g.quad('stone', outer(left, sill), reveal(left, sill), reveal(right, sill), outer(right, sill),
      [uv(left, sill), uv(left, sill + 0.3), uv(right, sill + 0.3), uv(right, sill)]);
    g.quad('stone', reveal(right, sill), reveal(left, sill), reveal(left, head), reveal(right, head),
      [uv(right, sill), uv(left, sill), uv(left, head), uv(right, head)]);
  }

  const holes = elevation.openings.map(([t, span, low, high]) =>
    [t * width - span / 2, t * width + span / 2, Math.max(low, base), high])
    .sort((a, b) => a[2] - b[2]);
  const crown = elevation.crown.map(([s, height]) => [s * width, height]);
  const stops = [...new Set([width, ...crown.map(c => c[0]), ...holes.flatMap(h => h.slice(0, 2))])]
    .sort((a, b) => a - b);
  let step = 0;
  for (let i = 1; i < stops.length; i++) {
    const left = stops[i - 1], right = stops[i];
    if (left === crown[step + 1]?.[0]) step++;
    const top = crown[step][1], centre = (left + right) / 2;
    let bottom = base;
    for (const [from, to, sill, lintel] of holes) {
      if (centre <= from || centre >= to) continue;
      pier(left, right, bottom, sill);
      bottom = lintel;
    }
    pier(left, right, bottom, top);
    bed(left, right, top);
  }
  for (const [left, right, sill, lintel] of holes) {
    if (sill > base) bed(left, right, sill);
    bed(left, right, lintel, true);
    jamb(left, sill, lintel, false);
    jamb(right, sill, lintel, true);
    if (sill > 3.9 && lintel < 6.6) windowLintel(left, right, lintel);
  }
  for (let i = 1; i < crown.length; i++) {
    const [station, height] = crown[i], previous = crown[i - 1][1];
    jamb(station, Math.min(height, previous), Math.max(height, previous), height > previous);
  }
}

export function centumTower(g, tower) {
  const ring = tower.rings[0];
  const normals = ring.map(([x, z], i) => {
    const [endX, endZ] = ring[(i + 1) % ring.length];
    const length = Math.hypot(endX - x, endZ - z);
    return [(endZ - z) / length, (x - endX) / length];
  });
  const inside = ring.map(([x, z], i) => {
    const [dx, dz] = normals.at(i - 1), [u, v] = normals[i];
    const miter = WALL_THICKNESS / (1 + dx * u + dz * v);
    return [x + (dx + u) * miter, z + (dz + v) * miter];
  });
  for (const [i, a] of ring.entries()) {
    const j = (i + 1) % ring.length;
    wallFace(g, a, ring[j], inside[i], inside[j], ELEVATIONS[i], tower.foot, i * 2.19);
  }
}

export function centumDetail(g, tower, tier) {
  if (tier === 2) return;
  const ring = tower.rings[0];
  for (const i of [0, 2, 3]) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const width = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const face = edgeFrame(g, a, b, 0);
    for (const [start, end] of [[.075, .36], [.40, .72], [.77, .98]]) {
      face.box('trim', width * ((start + end) / 2 - .5), 3.87, .04, width * (end - start), .145, .19);
    }
    if (tier === 0 && i !== 3) {
      for (const [t, height] of [[.267, 2.32], [i === 0 ? .602 : .633, 1.65]]) {
        face.box('trim', width * (t - .5), .21, .01, .30, height, .14);
      }
    }
  }
  // Ember s2 r80: dressed granite sills under every upper opening and
  // granite lintels over the main and top register lights, following
  // the surveyed opening rows on all four elevations.
  for (const [i, elevation] of ELEVATIONS.entries()) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const width = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const face = edgeFrame(g, a, b, 0);
    for (const [t, span, low, high] of elevation.openings) {
      if (low > 0.5) {
        face.box('trim', width * (t - .5), low - .14, .09, span + .28, .14, .20);
      }
      if (high >= 4) {
        face.box('trim', width * (t - .5), high, .09, span + .30, .16, .20);
      }
    }
  }
}
