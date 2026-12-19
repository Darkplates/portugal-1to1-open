import { smoothstep } from '../ground/noise.js';

const EIGHTH_TURN = Math.SQRT1_2;
const DISTANCE = [1, EIGHTH_TURN, 1, EIGHTH_TURN, 1, EIGHTH_TURN, 1, EIGHTH_TURN];
const FLOW = Float32Array.from({ length: 29 }, (_, area) => smoothstep(2, 28, area));

/** Route runoff down the steepest neighbouring DEM sample, then mark the convergent channels. */
export function summitDrainage({ n, heights }, size, maxSegments = 64) {
  // Keep the field bounded at every LOD. Interior samples are shared with the
  // decoded height grid. Stop drainage at the tile perimeter and at local pits.
  const stride = Math.max(1, Math.ceil((n - 1) / maxSegments));
  const side = Math.floor((n - 1) / stride) + 1;
  if (side < 3 || (side - 1) * stride !== n - 1 || heights?.length !== n * n) return undefined;
  const length = side * side, step = size / (side - 1);
  const elevation = new Float32Array(length);
  let high = false;
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const h = heights[(y * n + x) * stride];
    elevation[y * side + x] = h;
    high ||= h > 1400;
  }
  if (!high) return undefined;
  const offsets = [1, side + 1, side, side - 1, -1, -side - 1, -side, 1 - side];
  const targets = new Uint16Array(length), incoming = new Uint8Array(length);
  const queue = new Uint16Array(length), area = new Uint16Array(length);
  const concavity = new Float32Array(length), pixels = new Uint8Array(length);
  for (let y = 1; y < side - 1; y++) for (let x = 1; x < side - 1; x++) {
    const at = y * side + x, current = elevation[at];
    if (current < 1370) continue;
    let best = 0, direction = -1;
    for (let d = 0; d < offsets.length; d++) {
      const drop = (current - elevation[at + offsets[d]]) * DISTANCE[d];
      if (drop > best) {
        best = drop;
        direction = d;
      }
    }
    if (direction === -1) continue;
    const to = at + offsets[direction];
    targets[at] = to + 1;
    incoming[to]++;
    const across = offsets[(direction + 2) % 8];
    const curvature = (0.5 * (elevation[at + across] + elevation[at - across]) - current) / step;
    concavity[at] = curvature * DISTANCE[direction];
  }
  let head = 0, tail = 0;
  area.fill(1);
  for (let at = 0; at < length; at++) if (incoming[at] === 0) queue[tail++] = at;
  while (head < tail) {
    const at = queue[head++], to = targets[at] - 1;
    if (to < 0) continue;
    area[to] += area[at];
    if (--incoming[to] === 0) queue[tail++] = to;
    const flow = FLOW[Math.min(28, area[at])];
    const valley = smoothstep(-0.035, 0.21, concavity[at]);
    // Concavity keeps the upper forks visible before they collect a large
    // catchment. Convex spurs yield even when a long slope drains across them.
    pixels[at] = Math.round(255 * valley * (0.30 * valley + 0.70 * flow));
  }
  // Debris spreads laterally where a confined channel loses gradient.
  // Read only the original field so the fans are independent of scan order.
  const channels = pixels.slice();
  for (let at = 0; at < length; at++) {
    const to = targets[at] - 1;
    if (to < 0 || channels[at] < 80 || area[at] < 8) continue;
    const dx = to % side - at % side, dy = Math.trunc(to / side) - Math.trunc(at / side);
    const grade = (elevation[at] - elevation[to]) / (step * Math.hypot(dx, dy));
    const spread = channels[at] * (1 - smoothstep(0.28, 0.85, grade));
    if (!spread) continue;
    for (let k = -2; k <= 2; k++) {
      const x = to % side - k * dy, y = Math.trunc(to / side) + k * dx;
      if (x <= 0 || x >= side - 1 || y <= 0 || y >= side - 1) continue;
      const i = y * side + x;
      if (elevation[i] <= elevation[at] + step * 0.14)
        pixels[i] = Math.max(pixels[i], Math.round(spread * (0.83 - 0.26 * Math.abs(k))));
    }
  }
  return { side, pixels };
}

export function summitChannelAt(field, size, x, y) {
  if (!field) return 0;
  const { side, pixels } = field;
  const u = x * (side - 1) / size, v = y * (side - 1) / size;
  if (!(u > 0 && u < side - 1 && v > 0 && v < side - 1)) return 0;
  const i = Math.floor(u), j = Math.floor(v), a = j * side + i;
  const row = k => pixels[k] + (pixels[k + 1] - pixels[k]) * (u - i);
  return (row(a) * (1 - (v - j)) + row(a + side) * (v - j)) / 255;
}

// lsDrainage holds the first atlas row and field width in samples.
// Bilinear reconstruction between DEM nodes fades to zero on shared
// edges because upstream catchments can extend outside either tile.
export const SUMMIT_DRAINAGE_GLSL = /* glsl */ `
uniform vec2 lsDrainage;
float lsFlow(int at) {
  int stride = textureSize(lsMask, 0).x * 4;
  vec4 rgba = texelFetch(lsMask, ivec2((at % stride) / 4, int(lsDrainage.x) + at / stride), 0);
  return rgba[at % 4];
}
float lsSummitChannel(vec2 local, float span) {
  if (lsDrainage.y < 3.0) return 0.0;
  float last = lsDrainage.y - 1.0;
  vec2 p = clamp(local / lsTile.z, 0.0, 1.0) * last;
  int w = int(lsDrainage.y);
  ivec2 cell = min(ivec2(p), ivec2(w - 2));
  int at = cell.y * w + cell.x;
  vec2 f = p - vec2(cell);
  float channel = mix(mix(lsFlow(at), lsFlow(at + 1), f.x),
    mix(lsFlow(at + w), lsFlow(at + w + 1), f.x), f.y);
  return channel * (1.0 - smoothstep(0.65, 1.8, span * last / lsTile.z));
}
`;
