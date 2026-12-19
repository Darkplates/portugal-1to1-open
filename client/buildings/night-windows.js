import { portoBayCount } from './porto.js';

// The high bit of the compact bay count identifies curtain walls.
export const NIGHT_CURTAIN = 32768;

export function nightBayCount(width, bayWidth, porto = false, curtain = false) {
  if (curtain) return Math.ceil(width / 1.52);
  if (porto) return portoBayCount(width);
  return Math.max(1, Math.floor(width / Math.max(bayWidth, 1) + 0.5));
}

// The near shader also uses this hash for the appearance of an individual bay.
export const buildingHashGLSL = `
float bldHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
`;

export const nightWindowsGLSL = `
float bldRoomHash(vec2 cell, float seed, float width, bool curtain) {
  return bldHash(curtain ? cell + seed * 31.0 :
    vec2(cell.x + seed * 31.0 + width, cell.y + seed * 71.0));
}

float bldRoomThreshold(float hour, bool curtain) {
  float late = smoothstep(0.0, 3.0, hour) * (1.0 - smoothstep(5.0, 7.0, hour));
  return (curtain ? 0.77 : 0.69) + 0.15 * late;
}

vec3 bldRoomLight(float randomness) {
  return vec3(1.0, 0.60 + randomness * 0.15, 0.29 + randomness * 0.22) * (0.58 + 0.68 * randomness);
}

vec2 bldRoomGrid(float bay, float elevation, float floorH, float groundH) {
  return vec2(bay, elevation < groundH ? elevation / groundH : 1.0 + (elevation - groundH) / floorH);
}

vec3 bldPointTier(vec2 grid, vec2 extent, vec2 pixel, float stride, float seed, float width,
    float threshold, bool curtain) {
  // Keep the edge groups within the real facade, including one-storey houses.
  vec2 start = floor(grid / stride) * stride;
  vec2 span = min(vec2(stride), extent - start);
  if (any(lessThanEqual(span, vec2(0.0)))) return vec3(0.0);
  vec2 centre = start + span * vec2(0.5, 0.55);
  vec2 room = min(floor(centre), ceil(extent) - 1.0);
  float randomness = bldRoomHash(room, seed, width, curtain);
  if (randomness < threshold) return vec3(0.0);
  // Unit-integral tent. It widens to catch subpixel apertures while keeping
  // dark gaps. A coarser tier takes over before the footprint fills the cell.
  vec2 radius = clamp(0.68 * pixel / span, vec2(0.20, 0.24), vec2(0.49, 0.44));
  vec2 pulse = max(vec2(0.0), 1.0 - abs(grid - centre) / (span * radius));
  float coverage = pulse.x * pulse.y / (radius.x * radius.y);
  return (curtain ? vec3(1.0, 0.63, 0.33) * 1.2 : bldRoomLight(randomness)) * coverage;
}

vec3 bldRoomPoints(vec2 grid, vec2 extent, vec2 pixel, float seed, float width, float hour, bool curtain) {
  if (grid.y < 0.0 || grid.y >= extent.y || grid.x < 0.0 || grid.x >= extent.x) return vec3(0.0);
  float footprint = max(pixel.x, pixel.y);
  float stride = exp2(floor(log2(max(1.0, footprint / 0.60))));
  float blend = smoothstep(0.60, 1.20, footprint / stride);
  float threshold = bldRoomThreshold(hour, curtain);
  vec3 points = bldPointTier(grid, extent, pixel, stride, seed, width, threshold, curtain);
  if (blend > 0.0) {
    points = mix(points, bldPointTier(grid, extent, pixel, stride * 2.0, seed, width, threshold, curtain), blend);
  }
  return points;
}

vec3 bldNightAlbedo(float night) {
  return mix(vec3(1.0), vec3(0.34, 0.43, 0.60), night);
}
`;

