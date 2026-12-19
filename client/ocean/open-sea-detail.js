// Exposed-water fragment detail in absolute east/south metres.
export const openSeaDetailGLSL = /* glsl */ `
float openSeaDetailWeight(float shore, float calm, float roughSea) {
  return smoothstep(90.0, 155.0, shore) * (1.0 - smoothstep(0.06, 0.30, calm)) *
    (1.0 - smoothstep(0.05, 0.40, roughSea));
}

vec2 seaGradientCorner(vec2 cell, vec2 offset) {
  float radius = max(0.0, 0.5 - dot(offset, offset));
  float angle = 6.28318531 * surfNoiseCell(cell);
  vec2 gradient = vec2(cos(angle), sin(angle));
  float squared = radius * radius;
  return squared * radius * (radius * gradient - 8.0 * dot(gradient, offset) * offset);
}

// Analytic slope of compact gradient kernels on a triangular grid. Random
// gradients remove the carrier frequency and keep neighbouring cells smooth.
vec2 seaGradient(vec2 p) {
  const float skew = 0.36602540;
  const float unskew = 0.21132487;
  vec2 cell = floor(p + (p.x + p.y) * skew);
  vec2 a = p - cell + (cell.x + cell.y) * unskew;
  vec2 side = a.x > a.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  return 32.0 * (seaGradientCorner(cell, a) +
    seaGradientCorner(cell + side, a - side + unskew) +
    seaGradientCorner(cell + 1.0, a - 1.0 + 2.0 * unskew));
}

vec2 seaRippleBand(vec2 p, vec2 heading, float scale) {
  vec2 across = vec2(-heading.y, heading.x);
  vec2 q = vec2(dot(p, heading), dot(p, across)) / scale;
  vec2 slope = seaGradient(q * vec2(1.0, 0.72));
  return slope.x * heading + 0.72 * slope.y * across;
}

vec2 exposedSeaSlopes(vec2 p, float time, float footprint, float wind, vec2 heading) {
  vec2 slope = vec2(0.0);
  if (footprint < 3.30) {
    float resolved = 1.0 - smoothstep(1.15, 3.30, footprint);
    slope = 0.065 * resolved * seaRippleBand(p - time * 3.2 * heading, heading, 9.0);
  }
  if (footprint < 0.62) {
    vec2 oblique = vec2(0.60 * heading.x - 0.80 * heading.y, 0.80 * heading.x + 0.60 * heading.y);
    float resolved = 1.0 - smoothstep(0.19, 0.62, footprint);
    slope += 0.057 * resolved * seaRippleBand(p - time * 1.5 * oblique + vec2(41.0, -23.0), oblique, 2.2);
  }
  return slope * (0.40 + 0.78 * wind);
}

float seaSpecularLobe(float nh, float roughness) {
  float a2 = roughness * roughness;
  float den = nh * nh * (a2 - 1.0) + 1.0;
  return min(13.0, a2 / max(0.000001, 3.14159265 * den * den));
}

float seaFacetGlitter(vec3 normal, vec3 halfVector, float nh, float roughness, vec2 p,
    vec2 heading, float time, float footprint, float exposed) {
  float lobe = seaSpecularLobe(nh, roughness);
  float resolved = exposed * (1.0 - smoothstep(0.12, 0.52, footprint)) * smoothstep(0.90, 0.97, nh);
  if (resolved <= 0.0) return lobe;
  vec2 ripple = seaRippleBand(p - heading * time * 0.92 + vec2(19.0, 53.0), heading, 0.86);
  vec3 facet = normalize(normal - vec3(ripple.x, 0.0, ripple.y) * (0.035 + 0.42 * roughness));
  float sparkle = seaSpecularLobe(max(0.0, dot(facet, halfVector)), roughness * 0.68);
  return mix(lobe, sparkle, 0.76 * resolved);
}

float openSeaFoamPatch(vec2 q, vec2 cell, float time, float footprint) {
  float seed = surfNoiseCell(cell);
  float age = fract(time * mix(0.15, 0.26, seed) + seed * 13.0);
  float life = smoothstep(0.0, 0.11, age) * (1.0 - smoothstep(0.40, 0.98, age));
  vec2 placement = vec2(surfNoiseCell(cell + vec2(13.0, 37.0)), surfNoiseCell(cell + vec2(-29.0, 17.0)));
  vec2 local = q - (cell + 0.5) * 11.0 - (placement - 0.5) * 6.4 - vec2(age * 1.7, 0.0);
  float size = mix(0.45, 1.40, placement.y * placement.y);
  float width = size * mix(1.65, 3.25, placement.x);
  if (abs(local.y) > width * 1.35 || abs(local.x) > 5.0) return 0.0;
  // Only steep groups produce a cap. The region drifts slower than each front.
  float group = surfNoise(cell * vec2(0.31, 0.54) - vec2(time * 0.025, 0.0));
  float breaking = smoothstep(0.16, 0.56, group + 0.31 * (seed - 0.5));
  if (breaking <= 0.0 || life <= 0.0) return 0.0;
  float cross = local.y / width;
  float ragged = mix(surfNoise(vec2(local.x / 1.25, local.y / 0.71) + cell * 7.31), 0.5,
    smoothstep(0.18, 0.82, footprint));
  float front = local.x / size + 0.65 * (1.0 - cross * cross) + (ragged - 0.5) * 0.85;
  float lip = smoothstep(-0.49, 0.04, front) * (1.0 - smoothstep(0.33, 1.08, front));
  float wake = smoothstep(0.0, 0.57, front) * (1.0 - smoothstep(0.59, 2.94, front));
  float edge = 1.0 - smoothstep(0.65, 1.18, abs(cross) + (ragged - 0.50) * 0.34);
  float white = lip * mix(0.52, 1.0, ragged) * (1.0 - smoothstep(0.30, 0.76, age));
  float residue = wake * mix(0.24, 0.73, ragged);
  return min(1.0, 1.15 * max(white, residue) * life * breaking * edge);
}

float exposedSeaWhitecaps(vec2 p, vec2 heading, float time, float footprint) {
  // Keep the existing unresolved coverage. The resolved clear-weather caps
  // are smaller than the storm patches and filter out sooner.
  const float unresolved = 0.016;
  if (footprint >= 2.4) return unresolved;
  vec2 q = vec2(dot(p, heading) - time * 2.4, dot(p, vec2(-heading.y, heading.x)));
  vec2 cell = floor(q / 11.0);
  vec2 stepToNeighbour = step(0.5, fract(q / 11.0)) * 2.0 - 1.0;
  float foam = openSeaFoamPatch(q, cell, time, footprint);
  foam = max(foam, openSeaFoamPatch(q, cell + vec2(stepToNeighbour.x, 0.0), time, footprint));
  foam = max(foam, openSeaFoamPatch(q, cell + vec2(0.0, stepToNeighbour.y), time, footprint));
  foam = max(foam, openSeaFoamPatch(q, cell + stepToNeighbour, time, footprint));
  return mix(foam, unresolved, smoothstep(0.28, 2.4, footprint));
}
`;
