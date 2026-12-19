// Open-country terrain finish on High and Ultra.
//
// Near the eye the painted landcover colour is split into what the ground is
// actually made of: grass clumps, bare soil with pebbles and forest litter. The
// split uses a height blend (noise plus the detail atlas), so the boundaries are
// broken at the scale of a clump instead of airbrushed, and the result is
// rescaled to the painted mean so it fades out without a ring. At every distance
// a large-scale tone field keeps a hillside from reading as one flat colour.
//
// globalThis.PORTUGAL_WILD_GROUND = 0 restores the previous shader text exactly.

// Runtime multiplier of the finish (1 on, 0 off), shared by every terrain
// material so a same-session A/B can switch it without recompiling.
export const WILD_GROUND_SWITCH = { value: 1 };

export function wildGroundEnabled() {
  const flag = globalThis.PORTUGAL_WILD_GROUND;
  return !(flag === 0 || flag === false || flag === '0');
}

// Radius (m) of the near finish. The detail atlas fades out from 30% of it.
export const WILD_NEAR = Object.freeze({ high: 46, ultra: 60 });
// Strength of the large-scale value and hue variation at all distances.
export const WILD_TONE = Object.freeze({ value: 0.30, hue: 0.16 });
// Greenness band (green over the mean of red and blue) whose soft gradients are
// snapped into ragged patch edges.
export const WILD_EDGE = Object.freeze({ low: 1.08, high: 1.52 });

// Living grass: linear chroma and the luminance knee above which greens are compressed.
export const WILD_GRASS = Object.freeze({ chroma: [0.30, 0.46, 0.10], knee: 0.12 });

// Shrub clumps seen from the air: grid cell, clump radius range and the
// distance band (m) over which they fade in beyond the ground cover.
export const WILD_CLUMP = Object.freeze({ cell: 3.6, radius: [0.55, 1.35], near: [24, 44] });

// Needs lsHash, lsNoise, lsClosedCanopy, the C_/B_ enums, lsTile, lsGround, lsQuality,
// lsDetailMap and lsDetailPhase from the terrain fragment.
export const WILD_GROUND_GLSL = /* glsl */ `
uniform float lsWildOn;
bool lsWildNatural(float kind) {
  return kind == C_GRASS || kind == C_MONTADO || kind == C_HOLM_OAK || kind == C_SCRUB ||
    kind == C_ROCK || kind == C_BURN || kind == C_MARSH || (kind > 0.0 && lsClosedCanopy(kind));
}
vec3 lsWildSoil(float biome) {
  if (biome == B_ALENTEJO) return vec3(0.30, 0.165, 0.085);
  if (biome == B_ALGARVE) return vec3(0.36, 0.20, 0.10);
  if (biome == B_DOURO || biome == B_TRAS_OS_MONTES) return vec3(0.215, 0.15, 0.10);
  if (biome == B_BEIRAS || biome == B_MINHO) return vec3(0.25, 0.215, 0.17);
  if (biome == B_AZORES || biome == B_MADEIRA) return vec3(0.085, 0.067, 0.052);
  return vec3(0.215, 0.155, 0.098);
}
vec3 lsWildStone(float biome) {
  if (biome == B_AZORES || biome == B_MADEIRA) return vec3(0.07, 0.066, 0.062);
  if (biome == B_DOURO || biome == B_TRAS_OS_MONTES) return vec3(0.20, 0.165, 0.13);
  if (biome == B_ALGARVE) return vec3(0.42, 0.37, 0.29);
  return vec3(0.30, 0.29, 0.265);
}

// Living grass chroma (linear, normalised to unit luminance) and the
// luminance above which a green is compressed: painted greens run minty and
// too bright to sit next to the trees.
const vec3 LS_WILD_LUMA = vec3(0.2126, 0.7152, 0.0722);
vec3 lsWildGrass(vec3 c, float amount) {
  float luma = dot(c, LS_WILD_LUMA);
  vec3 grass = vec3(${WILD_GRASS.chroma.join(', ')}) / dot(vec3(${WILD_GRASS.chroma.join(', ')}), LS_WILD_LUMA);
  float capped = luma < ${WILD_GRASS.knee} ? luma : ${WILD_GRASS.knee} + (luma - ${WILD_GRASS.knee}) * 0.45;
  return mix(c, grass * luma, amount) * (capped / max(luma, 1e-4));
}

// Large-scale tone: value and warm/cool hue drift over 25 to 400 m.
void lsWildTone(inout vec3 albedo, float kind, float viewDistance) {
  if (lsQuality < 1.5 || lsWildOn < 0.5 || !lsWildNatural(kind)) return;
  vec2 q = lsTile.xy + lsGround.xy;
  float footprint = max(length(dFdx(lsGround.xy)), length(dFdy(lsGround.xy)));
  float big = lsNoise(q / 389.0 + 3.7);
  float mid = lsNoise(q / 97.0 - 11.3);
  float small = mix(lsNoise(q / 23.0 + 5.1), 0.5, smoothstep(4.0, 14.0, footprint));
  float value = (big - 0.5) * 0.55 + (mid - 0.5) * 0.30 + (small - 0.5) * 0.25;
  float warmth = smoothstep(0.2, 0.8, 0.55 * mid + 0.45 * lsNoise(q / 211.0 + 17.0));
  vec3 hue = mix(vec3(0.90, 1.04, 0.96), vec3(1.10, 0.99, 0.85), warmth);
  albedo *= (1.0 + ${WILD_TONE.value} * value * 2.0) * mix(vec3(1.0), hue, ${WILD_TONE.hue} / 0.16);
  // Pull strong greens towards living grass.
  float green = smoothstep(1.25, 1.7, albedo.g / max(0.5 * (albedo.r + albedo.b), 0.01));
  albedo = mix(albedo, lsWildGrass(albedo, 0.45), green);
  // Break soft painted transitions between green and brown ground into
  // ragged patch edges: inside the transition band the greenness snaps to
  // either side of the band along a noisy threshold. Outside it nothing changes.
  float greenness = albedo.g / max(0.5 * (albedo.r + albedo.b), 0.01);
  float band = (greenness - ${WILD_EDGE.low}) / ${(WILD_EDGE.high - WILD_EDGE.low).toFixed(3)};
  float edgeResolve = 1.0 - smoothstep(0.6, 3.0, footprint);
  if (band > 0.0 && band < 1.0 && edgeResolve > 0.0) {
    float ragged = 0.52 * lsNoise(q * 0.71) + 0.30 * lsNoise(q * 2.3 + 3.1) + 0.18 * lsNoise(q * 6.1 - 7.7);
    float w = 0.05 + 0.08 * footprint;
    float snap = smoothstep(0.5 - w, 0.5 + w, band + (ragged - 0.5) * 0.95);
    float target = mix(greenness, mix(${WILD_EDGE.low}, ${WILD_EDGE.high}, snap), edgeResolve);
    vec3 shifted = albedo * vec3(1.0, target / greenness, 1.0);
    albedo = shifted * dot(albedo, LS_WILD_LUMA) / max(dot(shifted, LS_WILD_LUMA), 1e-4);
  }
  // Scattered dark shrub clumps read from the air on scrub and grazed woodland:
  // one jittered clump per cell, a dark core with a softer rim, present where
  // a mid-scale field allows so they gather in drifts.
  if (kind == C_SCRUB || kind == C_MONTADO || kind == C_HOLM_OAK || kind == C_GRASS) {
    float share = kind == C_SCRUB ? 0.45 : kind == C_GRASS ? 0.14 : 0.30;
    vec2 cq = q / ${WILD_CLUMP.cell.toFixed(2)};
    vec2 cell = floor(cq);
    float pick = lsHash(cell + 17.3);
    vec2 centre = cell + 0.2 + 0.6 * vec2(lsHash(cell + 3.1), lsHash(cell + 9.7));
    float radius = mix(${WILD_CLUMP.radius[0]}, ${WILD_CLUMP.radius[1]}, lsHash(cell + 23.9)) / ${WILD_CLUMP.cell.toFixed(2)};
    float present = step(pick, share * (0.4 + 1.2 * mid));
    float edge = footprint / ${WILD_CLUMP.cell.toFixed(2)};
    float d = length(cq - centre);
    // A dense crown with a soft half-shadow ring around it.
    float core = present * (1.0 - smoothstep(0.72 * radius - edge, 0.72 * radius + edge, d));
    float ring = present * (1.0 - smoothstep(0.72 * radius, radius + edge, d)) * 0.45;
    float resolve = 1.0 - smoothstep(0.4, 2.5, footprint);
    // Unresolved clumps keep their mean darkening. Near the eye the ground
    // cover stands in for them.
    float dark = mix(share * 0.10, max(core * 0.72, ring), resolve) * smoothstep(${WILD_CLUMP.near[0]}.0, ${WILD_CLUMP.near[1]}.0, viewDistance);
    albedo = mix(albedo, albedo * vec3(0.40, 0.50, 0.36), dark);
  }
}

// Near finish. Returns a relief height for the normal perturbation.
float lsWildNear(inout vec3 albedo, inout float roughness, vec3 cover, float granite, float distance2) {
  if (lsQuality < 1.5 || lsWildOn < 0.5) return 0.0;
  float kind = cover.x;
  bool closed = kind > 0.0 && lsClosedCanopy(kind);
  bool stony = kind == C_ROCK || kind == C_BURN;
  if (!lsWildNatural(kind) && granite <= 0.0) return 0.0;
  float range = lsQuality > 2.5 ? ${WILD_NEAR.ultra}.0 : ${WILD_NEAR.high}.0;
  float range2 = range * range;
  if (distance2 >= range2) return 0.0;
  float fade = 1.0 - smoothstep(0.30 * range2, range2, distance2);
  vec2 local = lsGround.xy;
  vec2 dx = dFdx(local), dy = dFdy(local);
  float footprint = max(length(dx), length(dy));
  // Periods are 1/4 and 1/2 of the atlas period so the tile phase stays exact.
  vec2 uvA = local / ${4.75 / 4} + fract(lsDetailPhase.xy * 4.0);
  vec2 uvB = (local / ${4.75 / 2} + fract(lsDetailPhase.xy * 2.0)).yx * vec2(-1.0, 1.0) + 0.41;
  vec4 a = textureGrad(lsDetailMap, uvA, dx / ${4.75 / 4}, dy / ${4.75 / 4});
  vec4 b = textureGrad(lsDetailMap, uvB, (dx / ${4.75 / 2}).yx * vec2(-1.0, 1.0), (dy / ${4.75 / 2}).yx * vec2(-1.0, 1.0));
  float resolve = 1.0 - smoothstep(0.02, 0.09, footprint);
  vec2 q = lsTile.xy + local;
  float dry = clamp(cover.z, 0.0, 1.0);
  float rock = clamp(cover.y, 0.0, 1.0);
  float biome = lsTile.w;

  // Vegetated share of the ground, biased by the painted colour so green
  // blotches become grassy patches and brown ones bare earth.
  float veg = kind == C_GRASS || kind == C_MARSH ? 0.80 : kind == C_SCRUB ? 0.55 :
    kind == C_MONTADO || kind == C_HOLM_OAK ? 0.66 : closed ? 0.22 : stony ? 0.25 : 0.55;
  float greenness = albedo.g / max(0.5 * (albedo.r + albedo.b) + 0.01, 0.02);
  veg = clamp(veg + 0.55 * (greenness - 1.25) - 0.75 * rock - 0.25 * granite, 0.04, 0.96);
  float field = 0.42 * lsNoise(q * 0.43) + 0.22 * lsNoise(q * 1.37 + 5.3) + 0.36 * mix(0.5, a.r, resolve);
  float width = 0.035 + 0.6 * footprint;
  float grass = smoothstep(1.0 - veg - width, 1.0 - veg + width, field);

  // Grass: individual blades darker in their gaps and bright at the tips.
  float blade = mix(0.5, a.r * 0.7 + b.r * 0.3, resolve);
  vec3 grassHue = lsWildGrass(albedo, 0.6);
  vec3 sward = grassHue * mix(vec3(0.62, 0.66, 0.62), vec3(1.08, 1.08, 1.04), blade);
  // Dry tips: straw coloured at the same brightness, never brighter.
  vec3 straw = vec3(0.55, 0.45, 0.22) * dot(sward, LS_WILD_LUMA) / dot(vec3(0.55, 0.45, 0.22), LS_WILD_LUMA);
  sward = mix(sward, straw, 0.6 * dry * smoothstep(0.55, 0.95, blade));

  // Earth: crumbs, pebbles and a few angular stones; litter under canopy.
  vec3 earth = mix(lsWildSoil(biome), albedo * vec3(1.06, 0.92, 0.78), 0.35);
  earth *= 0.80 + 0.45 * mix(0.5, b.g, resolve);
  float pebble = smoothstep(0.72, 0.79, mix(0.0, a.g, resolve)) + smoothstep(0.77, 0.83, mix(0.0, b.b, resolve));
  earth = mix(earth, lsWildStone(biome) * (0.45 + 0.4 * a.b), clamp(pebble, 0.0, 1.0) * 0.7);
  if (closed) {
    bool needles = kind == C_PINE || kind == C_CRYPTOMERIA;
    vec3 duff = needles ? vec3(0.20, 0.105, 0.045) : kind == C_EUCALYPTUS ? vec3(0.25, 0.19, 0.13) : vec3(0.16, 0.10, 0.05);
    float leaf = mix(0.5, b.a, resolve);
    earth = mix(earth, duff * (0.55 + 0.9 * leaf), smoothstep(0.30, 0.55, leaf));
  }
  vec3 result = mix(earth, sward, grass);
  // Keep the painted mean so the finish dissolves into the far colour.
  vec3 mean = mix(mix(lsWildSoil(biome), albedo * vec3(1.06, 0.92, 0.78), 0.35), albedo * 0.93, veg);
  // Mostly a brightness match: a per-channel match would push the green of the
  // sward far past the painted colour wherever earth shows through.
  vec3 ratio = albedo / max(mean, vec3(0.01));
  float lumaRatio = dot(albedo, LS_WILD_LUMA) / max(dot(mean, LS_WILD_LUMA), 0.01);
  result *= mix(vec3(1.0), mix(vec3(lumaRatio), ratio, 0.35), 0.75);
  // Cavities between clumps and under stones.
  float height = grass * (0.35 + 0.65 * blade) + (1.0 - grass) * (0.25 * mix(0.5, b.g, resolve) + 0.6 * clamp(pebble, 0.0, 1.0));
  result *= 0.80 + 0.36 * height;
  albedo = mix(albedo, result, fade);
  roughness = mix(roughness, mix(0.97, 0.86, grass), fade);
  return fade * (height - 0.45) * 0.055;
}
`;
