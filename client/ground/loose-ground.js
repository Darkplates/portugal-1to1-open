// Coordinates are east, north, and elevation. The rotated lattice wraps at
// integer multiples of 8192 m. The stone silhouette measures slope distance
// from its centre, so a pebble keeps its size even on a steep ground facet.
export function looseGroundGLSL(sand = false) {
  return /* glsl */ `
uint groundAggregateHash(vec2 p) {
  uvec2 i = uvec2(ivec2(floor(p)) & 8191);
  uint h = i.x * 1597334677u ^ i.y * 3812015801u;
  return (h ^ (h >> 16u)) * 0x7feb352du;
}
float groundLooseGrain(vec2 p, vec3 dx, vec3 dy${sand ? '' : ', float gravel'}) {
  const mat2 turn = mat2(2.0, 3.0, -3.0, 2.0);
  vec2 q = turn * p;${sand ? '' : `
  uint h = groundAggregateHash(q);
  vec3 seed = vec3(uvec3(h, h >> 8u, h >> 16u) & 255u) / 255.0;
  vec2 d = fract(q) - 0.5 - 0.52 * (seed.xy - 0.5);
  vec3 face = cross(dx, dy);
  float rise = dot(d, turn * face.xy) / max(max(abs(face.z), 0.1 * length(face)) * sqrt(13.0), 1e-12);
  float radius = mix(0.045, 0.16, seed.z * seed.z) * mix(0.62, 1.0, gravel);
  float chip = 1.0 - smoothstep(0.20, 1.0, (dot(d, d) + rise * rise) / (radius * radius));`}
  float pixel = max(length(dx), length(dy));
  vec2 fine = q * ${sand ? '12.0' : '4.0'};
  vec2 edge = abs(fract(fine) - 0.5);
  float grit = (float(groundAggregateHash(fine) >> 24u) / 255.0 - 0.5) * (1.0 - 2.0 * max(edge.x, edge.y));
  ${sand ? `float ripple = sin(6.2831853 * (2.0 * q.y + 0.40 * grit));
  return 0.43 * grit * (1.0 - smoothstep(0.006, 0.022, pixel))
    + 0.075 * ripple * (1.0 - smoothstep(0.018, 0.11, pixel));` :
    `return grit * (0.43 - 0.15 * gravel) * (1.0 - smoothstep(0.018, 0.065, pixel))
    + chip * (0.22 + 1.65 * (d.x - d.y)) * (1.0 - smoothstep(0.018, 0.11, pixel));`}
}
`;
}

export const LOOSE_GROUND_FADE = '(1.0 - smoothstep(100.0, 900.0, dot(vViewPosition, vViewPosition)))';
