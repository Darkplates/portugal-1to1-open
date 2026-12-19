import { COVER } from './biomes.js';
import { arrabidaCrownWeight, ARRABIDA_CENTRE } from './canopy.js';
import { ZONE } from '../../shared/enums.js';

export function intersectsMaquis({ zone, originX, originY, size }) {
  if (zone !== ZONE.MAINLAND) return false;
  const east = originX - ARRABIDA_CENTRE[0], north = originY - ARRABIDA_CENTRE[1];
  return east < 11000 && east + size > -11000 &&
    north - 0.14 * (east + size) < 2900 && north + size - 0.14 * east > -2900;
}

export function maquisWeight(zone, e, n, kind) {
  return kind === COVER.FOREST || kind === COVER.SCRUB ? arrabidaCrownWeight(zone, e, n) : 0;
}

// Use a low, continuous canopy in the mapped stands. Filter each scale by
// the pixel footprint so unresolved clumps retain their average cover.
export const MAQUIS_GLSL = /* glsl */ `
float lsMaquisRegion(vec2 p) {
  vec2 q = p - vec2(${ARRABIDA_CENTRE.map(value => value.toFixed(5)).join(', ')});
  vec2 d = vec2(q.x / 11000.0, (q.y - 0.14 * q.x) / 2900.0);
  return 1.0 - smoothstep(0.38, 1.0, dot(d, d));
}
vec4 lsMaquisSurface(vec2 p, float elevation, float slope, float substrate, vec3 dx3, vec3 dy3) {
  // At grazing angles a pixel can span several shrubs along the slope and
  // still resolve them across it. Integrate along the long axis before fading
  // the field according to the width across that axis.
  vec2 dx = dx3.xy, dy = dy3.xy;
  float xWidth = length(dx), yWidth = length(dy);
  vec2 longAxis = xWidth > yWidth ? dx : dy;
  float width = max(xWidth, yWidth);
  float crossWidth = abs(dx.x * dy.y - dx.y * dy.x) / max(width, 0.001);
  const mat2 rotation = mat2(0.83, 0.558, -0.558, 0.83);
  vec2 q = rotation * p;
  vec2 clump = q / 2.4;
  vec2 tap = rotation * longAxis * (0.30 / 2.4);
  float mound = 0.50 * lsNoise(clump) + 0.25 * (lsNoise(clump - tap) + lsNoise(clump + tap));
  float resolved = (1.0 - smoothstep(0.55, 2.7, crossWidth)) * (1.0 - smoothstep(4.0, 12.0, width));
  mound = mix(0.5, mound, resolved);
  float leaf = mix(0.5, lsNoise(p * 0.91), 1.0 - smoothstep(0.19, 1.30, width));
  float crown = smoothstep(0.25, 0.73, 0.88 * mound + 0.12 * leaf);
  float gaps = smoothstep(0.38, 0.82, 1.0 - crown) * resolved;

  // Measure across the bed on the face. Elevation keeps a steep scarp
  // from stretching a narrow plan-view patch into a vertical strip.
  vec2 bed = vec2((p.x + p.y) * 0.707107, (p.y - p.x) * 0.707107 + 1.20 * elevation);
  vec2 warp = vec2(lsNoise(bed / 59.0 + vec2(19.0, 7.0)), lsNoise(bed / 37.0 + vec2(38.0, 61.0)));
  bed += 31.0 * (warp - 0.5);
  float slab = lsNoise(bed / vec2(61.0, 18.0) + vec2(31.0, 13.0));
  float ledge = lsNoise(rotation * bed / vec2(24.0, 11.0) + vec2(67.0, 24.0));
  float faceWidth = max(length(dx3), length(dy3));
  float scree = mix(lsNoise(bed / 5.3 + vec2(42.0, 56.0)), 0.5, smoothstep(0.7, 4.0, faceWidth));
  float rock = 0.48 * slab + 0.35 * ledge + 0.17 * scree;
  float steep = smoothstep(0.14, 0.43, slope);
  float stone = smoothstep(0.70, 0.86, rock + substrate) * steep;
  return vec4(crown, stone, crown * 0.21 + (leaf - 0.5) * 0.08, gaps);
}
`;
