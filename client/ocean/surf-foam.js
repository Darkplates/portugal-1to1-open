export const CLIFF_IMPACT_REACH = 24;
export const CLIFF_IMPACT_VIEW = 2100;
export const CLIFF_SURGE_WIDTH = 13;
export const CLIFF_SURGE_FILTER = 16;

export const surfFoamGLSL = /* glsl */ `
float surfNoiseCell(vec2 p) {
  uvec2 cell = uvec2(ivec2(p));
  uint bits = (cell.x * 1597334677u) ^ (cell.y * 3812015801u);
  bits = (bits ^ (bits >> 16u)) * 2246822519u;
  bits = (bits ^ (bits >> 13u)) * 3266489917u;
  return float((bits ^ (bits >> 16u)) >> 8u) * (1.0 / 16777216.0);
}
float surfNoise(vec2 p) {
  vec2 cell = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(surfNoiseCell(cell), surfNoiseCell(cell + vec2(1.0, 0.0)), f.x),
    mix(surfNoiseCell(cell + vec2(0.0, 1.0)), surfNoiseCell(cell + 1.0), f.x), f.y);
}

float islandCliffSurge(vec2 metres, float time, float shore, float slope, float cliff, float swell, float footprint) {
  float rock = cliff * smoothstep(0.55, 1.15, slope) * smoothstep(0.32, 1.2, swell);
  if (rock <= 0.0) return 0.0;
  float group = surfNoise(metres / 17.0 + vec2(3.2, -6.4));
  float pulse = 0.5 + 0.5 * sin(time * 1.45 + group * 7.0);
  float reach = ${CLIFF_SURGE_WIDTH}.0 * mix(0.36, 1.0, mix(group, pulse, 0.55));
  // Integrate the narrow band over the ground footprint at grazing angles.
  float halfPixel = clamp(0.5 * footprint, 0.35, ${CLIFF_SURGE_FILTER / 2}.0);
  float coverage = clamp((reach - shore + halfPixel) / (2.0 * halfPixel), 0.0, 1.0);
  float contact = mix(0.42, 0.83, pulse) * (0.32 + 0.68 * smoothstep(0.18, 0.64, group));
  return rock * coverage * contact;
}

// Whitecaps come from short wind waves. Long swell still supplies the
// geometry, but its crest does not turn an entire gust into whitewater.
float windWhitecaps(vec2 p, vec2 heading, float time, float footprint) {
  const float unresolved = 0.016;
  float filterWeight = smoothstep(0.20, 0.95, footprint);
  if (filterWeight >= 1.0) return unresolved;
  vec2 q = vec2(dot(p, heading) - time * 2.4, dot(p, vec2(-heading.y, heading.x)));
  float packet = surfNoise(q / vec2(5.5, 3.8) + vec2(3.1, -8.7));
  float crest = cos(dot(q, vec2(1.05, 0.29)) + 4.0 * (packet - 0.5));
  float bubbles = smoothstep(0.86, 0.99, crest) * smoothstep(0.64, 0.88, packet);
  return mix(bubbles, unresolved, filterWeight);
}

float stormWindStreak(vec2 advected, float packet, float footprint) {
  // Follow the contours of elongated noise. Varying gradients let strands
  // converge and separate, while the independent cap packets open gaps.
  vec2 lane = vec2(advected.x / 34.0, (advected.y + 3.2 * (packet - 0.5)) / 3.7);
  float band = abs(surfNoise(lane + vec2(2.4, -5.7)) - 0.48);
  return (1.0 - smoothstep(0.024, 0.076, band)) * smoothstep(0.50, 0.76, packet) *
    (1.0 - smoothstep(0.48, 2.8, footprint));
}

// Crest patches follow the wind. The coarse packets bend their axes and
// open gaps, while the independent crest field varies their size and spacing.
float stormWindFoam(vec2 p, vec2 heading, float time, float footprint, float coverage, float spray) {
  if (coverage <= 0.0) return 0.0;
  float filterWeight = smoothstep(0.55, 6.5, footprint);
  if (filterWeight >= 1.0) return coverage;
  vec2 q = vec2(dot(p, heading), dot(p, vec2(-heading.y, heading.x)));
  vec2 advected = q - vec2(time * 3.8, 0.0);
  float packet = surfNoise(advected / vec2(20.0, 7.5));
  vec2 crestPoint = vec2(advected.x, advected.y + 4.4 * (packet - 0.5));
  float crest = surfNoise(crestPoint / vec2(13.7, 4.3) + vec2(6.9, -2.6));
  float limit = 1.0 - 4.7 * coverage;
  // Match the resolved area of the old crest profile before footprint filtering.
  float caps = smoothstep(limit - 0.08, limit + 0.17, packet) * smoothstep(0.56, 0.76, crest) *
    smoothstep(0.0, 0.015, coverage);
  if (spray > 0.0 && footprint < 2.8) {
    float streak = stormWindStreak(advected, packet, footprint);
    caps = max(caps, streak * min(1.0, 4.5 * coverage) * spray);
  }
  return mix(caps, coverage, filterWeight);
}

// Coverage feeds the bubble texture. Opacity also masks resolved foam so
// individual bright bubbles cannot reconnect two separate sets of breakers.
vec2 shoreFoam(vec2 p, vec4 coast, float swell, float calm, float islands,
    vec2 seaNormal, vec2 swellHeading, float footprint, float cliff, float brokenCliffSurf) {
  float shore = coast.x;
  vec2 metres = p + oOrigin;
  const mat2 turn = mat2(0.8, 0.6, -0.6, 0.8);
  // Two independent fields in zone metres persist across atlas pages and
  // floating-origin changes. The incoming wave advances through both fields.
  float groupNoise = surfNoise(metres / 19.0 + vec2(2.7, -4.1));
  float fineNoise = surfNoise(turn * metres / 3.4 + vec2(-7.3, 5.2));
  fineNoise = mix(fineNoise, 0.5, smoothstep(1.1, 3.4, footprint));
  groupNoise = mix(groupNoise, 0.5, smoothstep(5.7, 19.0, footprint));
  float irregularity = mix(groupNoise, fineNoise, 0.44);
  float phase = shoreCarrier(p, shore) + 1.9 * (irregularity - 0.5);
  float depth = seaDepth(shore, coast.y, coast.z);
  float incidence = smoothstep(-0.2, 0.88, -dot(seaNormal, swellHeading));
  float arrival = sin(phase + 0.85);
  float packet = smoothstep(0.25, 0.75, groupNoise + 0.12 * arrival + 0.10 * (incidence - 0.5));
  float gap = smoothstep(0.44, 0.66, fineNoise);
  float edge = smoothstep(0.0, mix(1.3, 3.2, fineNoise), shore);
  float opacity = edge * mix(0.23, 1.0, gap) * mix(0.58, 1.0, packet);

  float width = mix(0.59, 1.49, irregularity) * mix(0.81, 1.16, incidence);
  float shapedShore = shore / width;
  float breaker = (1.0 - smoothstep(0.52, 1.46, depth / max(0.3, swell))) *
    smoothstep(0.22, 1.1, depth) * (1.0 - smoothstep(84.0, SURF_REACH, shore));
  float crest = smoothstep(0.58, 0.95, sin(phase));
  float trail = smoothstep(0.47, 0.97, sin(phase - 0.88));
  float wash = (0.22 + 0.78 * smoothstep(-0.5, 0.88, arrival)) *
    (1.0 - smoothstep(1.5, 4.0 + 10.0 * coast.z, shapedShore));
  float rockWeight = rockShore(coast);
  float impactWidth = mix(5.0, ${CLIFF_IMPACT_REACH}.0, irregularity);
  float rockShoreMetres = shore;
  float rockPackets = 1.0;
  // Break up the seaward tail of rock and impact foam. The shore toe and
  // incoming depth-limited breaker still follow the original carrier.
  float offshore = brokenCliffSurf * smoothstep(8.0, 12.0, shore);
  if (offshore > 0.0 && shore < 46.0 && max(rockWeight, cliff) > 0.0) {
    float pocket = surfNoise(turn * metres / 7.5 + vec2(3.1, 6.7));
    pocket = mix(pocket, 0.5, smoothstep(2.5, 7.5, footprint));
    float shallow = 1.0 - smoothstep(0.7, 2.6, depth / max(0.3, swell));
    rockShoreMetres += offshore * (5.0 + 3.0 * shallow) * (0.5 - pocket);
    rockPackets = mix(1.0, mix(0.15, 1.0, smoothstep(0.41, 0.68, pocket)), offshore);
  }
  float rock = rockWeight * (1.0 - smoothstep(5.5, 24.0, rockShoreMetres / width)) *
    (0.27 + 0.64 * crest) * (0.83 + islands * 0.17);
  float impact = cliff * smoothstep(0.20, 0.95, swell) * (1.0 - smoothstep(2.0, impactWidth, rockShoreMetres)) *
    (0.32 + 0.68 * packet) * (0.48 + 0.52 * smoothstep(-0.15, 0.86, arrival));
  rock *= rockPackets;
  impact *= rockPackets;
  float coverage = (breaker * (crest * 0.90 + trail * 0.29) + wash * coast.z * 0.64 + max(rock, impact)) *
    smoothstep(0.08, 0.8, swell) * (1.0 - 0.95 * calm);
  float concentration = mix(1.58, 2.12, incidence) * (1.0 - 0.18 * coast.z);
  return vec2(clamp(coverage * concentration, 0.0, 0.97), opacity);
}
`;
