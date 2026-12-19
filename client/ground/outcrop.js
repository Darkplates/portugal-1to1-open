import { LC, ZONE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { groundNoise, smoothstep } from './noise.js';
import { rockRegionWeights } from './rock-surface.js';

const mix = (a, b, t) => a + (b - a) * t;
const mixRGB = (a, b, t) => a.map((channel, i) => mix(channel, b[i], t));
const linearLichen = [0.087, 0.074, 0.057];
const granite = [0.244, 0.224, 0.205];
const quartzite = [0.224, 0.208, 0.195];
const scrub = [0.198, 0.224, 0.101];
const woodland = [0.094, 0.148, 0.080];
const rgb = color => `vec3(${color.join(', ')})`;
const vec = point => `vec2(${point.map(value => value.toFixed(1)).join(', ')})`;
const [sintraSW, sintraNE] = [[-9.51, 38.72], [-9.32, 38.84]].map(([lon, lat]) => project(ZONE.MAINLAND, lon, lat));
const geres = project(ZONE.MAINLAND, -8.095, 41.756);
const CELL_METRES = 19;
const FRACTURE_WARP = 0.88;

function outcropNoise(e, n, scale, footprint) {
  return mix(groundNoise(e * scale, n * scale), 0.5, smoothstep(0.28, 0.92, footprint * scale));
}

function cellHash(i, j) {
  let bits = Math.imul(i, 0x9e3779b1) ^ Math.imul(j, 0x85ebca77);
  bits = Math.imul(bits ^ (bits >>> 16), 0x7feb352d);
  bits = Math.imul(bits ^ (bits >>> 15), 0x846ca68b);
  return (bits ^ (bits >>> 16)) >>> 0;
}

/** Warped Voronoi joint mask in zone metres. The seed lattice is only a search index. */
export function sampleOutcropJoints(e, n, h, footprint = 0) {
  if (footprint >= 2.3) return 0;
  const u = 0.8 * e + 0.6 * n + 0.32 * h, v = -0.6 * e + 0.8 * n - 0.23 * h;
  const x = u / CELL_METRES + FRACTURE_WARP * (groundNoise(u * 0.051 + 17, v * 0.051) - 0.5);
  const y = v / CELL_METRES + FRACTURE_WARP * (groundNoise(u * 0.044, v * 0.044 + 29) - 0.5);
  const i = Math.floor(x), j = Math.floor(y);
  let near = Infinity, next = Infinity;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const seed = cellHash(i + dx, j + dy);
    const a = i + dx + 0.09 + 0.82 * (seed & 0xFFFF) / 65535 - x;
    const b = j + dy + 0.09 + 0.82 * (seed >>> 16) / 65535 - y;
    const distance = a * a + b * b;
    next = Math.min(next, Math.max(near, distance));
    near = Math.min(near, distance);
  }
  const ridge = Math.sqrt(next) - Math.sqrt(near);
  return (1 - smoothstep(0.009, 0.066, ridge)) * (1 - smoothstep(0.26, 2.3, footprint));
}

/** Unlit linear RGB and relief before wetness and terrain lighting. Coordinates and footprint are in metres. */
export function sampleOutcrop({ e, n, h, slope, footprint = 0, coverage = 1, forest = 0, alpineProtected = false }) {
  const macro = outcropNoise(0.8 * e + 0.6 * n, -0.6 * e + 0.8 * n, 0.009, footprint);
  const sheets = outcropNoise(0.6 * e - 0.8 * n + 0.54 * h, 0.8 * e + 0.6 * n - 0.37 * h, 0.028, footprint);
  const interior = smoothstep(0.88, 0.99, coverage);
  const detailFootprint = Math.max(footprint, 6 * (1 - interior));
  const fragments = outcropNoise(e + 41, n + 0.7 * h, 0.23, detailFootprint);
  const grain = outcropNoise(e - 17, n - 36, 1.33, detailFootprint);
  const steep = smoothstep(0.045, 0.48, slope);
  const cracks = sampleOutcropJoints(e, n, h, detailFootprint);
  const coarse = smoothstep(3, 25, footprint);
  const talus = smoothstep(0.41, 0.77, 0.57 * fragments + 0.43 * sheets) *
    (0.50 + 0.50 * smoothstep(0.02, 0.38, slope));
  const lichen = mix(smoothstep(0.43, 0.73, 0.55 * sheets + 0.28 * fragments + 0.17 * grain), 0.23, coarse) *
    (1 - 0.35 * steep);
  const light = 1.03 + 0.37 * (macro - 0.5) + 0.27 * (sheets - 0.5) + 0.14 * (grain - 0.5) -
    0.19 * steep - (0.16 + 0.26 * steep) * (cracks + 0.065 * coarse) - 0.09 * talus;
  const graniteWeight = Math.max(rockRegionWeights(ZONE.MAINLAND, e, n).granite,
    1 - smoothstep(0.65, 1, Math.hypot((e - geres[0]) / 14_000, (n - geres[1]) / 12_000)));
  const stone = mixRGB(mixRGB(quartzite, granite, graniteWeight).map(value => value * Math.max(0.18, light)),
    linearLichen, 0.68 * lichen);
  const growth = (1 - 0.72 * steep) *
    mix(smoothstep(0.48, 0.81, 0.54 * macro + 0.43 * sheets + 0.18 * cracks), 0.12, coarse);
  const plants = mixRGB(scrub, woodland, forest).map(value => value * (0.82 + 0.42 * macro + 0.20 * sheets));
  const color = mixRGB(plants, stone, coverage * (1 - 0.55 * growth));
  const weight = alpineProtected ? smoothstep(0.5, 0.88, coverage) : smoothstep(0, 0.29, coverage);
  return { color, bump: coverage * (0.026 * (grain - 0.5) - 0.055 * cracks - 0.024 * talus),
    weight: weight * smoothstep(20, 40, h), cracks, lichen };
}

// Cubic B-spline with a four-cell support (16 m on the native L0 grid).
function spline(t) {
  const a = (1 - t) ** 3 / 6, d = t ** 3 / 6;
  return [a, 2 / 3 - t * t * (1 - 0.5 * t), 2 / 3 - (1 - t) ** 2 * (0.5 + 0.5 * t), d];
}

/** Evaluate the shader's coverage filter against a row-major rock/woodland classifier. */
export function sampleOutcropCoverage(side, size, x, y, classify, footprint = 0) {
  const u = x / size * side - 0.5, v = y / size * side - 0.5;
  const i = Math.floor(u), j = Math.floor(v), cell = size / side;
  const span = Math.min(0.5, Math.max(9, footprint * 0.5) / cell);
  const weights = t => {
    if (cell <= 8) return spline(t);
    const fraction = smoothstep(0.5 - span, 0.5 + span, t);
    return [0, 1 - fraction, fraction, 0];
  };
  const a = weights(u - i), b = weights(v - j);
  let rock = 0, forest = 0;
  const clampCell = value => Math.max(0, Math.min(side - 1, value));
  for (let row = 0; row < 4; row++) for (let col = 0; col < 4; col++) {
    const weight = a[col] * b[row];
    const kind = classify(clampCell(i + col - 1), clampCell(j + row - 1));
    if (kind === 1) rock += weight;
    if (kind === 2) forest += weight;
  }
  return { rock, forest };
}

const OUTCROP_GLSL = /* glsl */ `
float groundOutcropNoise(vec2 p, float scale, float footprint) {
  return mix(lsNoise(p * scale), 0.5, smoothstep(0.28, 0.92, footprint * scale));
}
uint groundOutcropCellHash(ivec2 cell) {
  uint bits = uint(cell.x) * 0x9e3779b1u ^ uint(cell.y) * 0x85ebca77u;
  bits = (bits ^ (bits >> 16u)) * 0x7feb352du;
  bits = (bits ^ (bits >> 15u)) * 0x846ca68bu;
  return bits ^ (bits >> 16u);
}
float groundOutcropJoints(vec2 p, float h, float footprint) {
  if (footprint >= 2.3) return 0.0;
  vec2 q = vec2(dot(p, vec2(0.8, 0.6)), dot(p, vec2(-0.6, 0.8))) + h * vec2(0.32, -0.23);
  vec2 warp = vec2(lsNoise(q * 0.051 + vec2(17.0, 0.0)), lsNoise(q * 0.044 + vec2(0.0, 29.0))) - 0.5;
  vec2 grid = q / ${CELL_METRES}.0 + ${FRACTURE_WARP} * warp;
  ivec2 cell = ivec2(floor(grid));
  vec2 local = fract(grid);
  vec2 neighbours = vec2(8.0);
  // The difference between the two shortest distances vanishes at cell boundaries.
  for (int j = -1; j <= 1; ++j) for (int i = -1; i <= 1; ++i) {
    ivec2 offset = ivec2(i, j);
    uint seed = groundOutcropCellHash(cell + offset);
    vec2 delta = vec2(offset) + 0.09 + 0.82 * vec2(seed & 65535u, seed >> 16u) / 65535.0 - local;
    float distance2 = dot(delta, delta);
    neighbours.y = min(neighbours.y, max(neighbours.x, distance2));
    neighbours.x = min(neighbours.x, distance2);
  }
  float ridge = sqrt(neighbours.y) - sqrt(neighbours.x);
  return (1.0 - smoothstep(0.009, 0.066, ridge)) * (1.0 - smoothstep(0.26, 2.3, footprint));
}
vec4 groundOutcropSpline(float t) {
  float u = 1.0 - t;
  return vec4(u * u * u / 6.0, 2.0 / 3.0 - t * t * (1.0 - 0.5 * t),
    2.0 / 3.0 - u * u * (1.0 - 0.5 * u), t * t * t / 6.0);
}
vec2 groundOutcropMaskAt(ivec2 cell, int side) {
  vec4 data = lsCoverTexel(cell, side);
  float kind = floor(data.g * 255.0 + 0.5);
  return vec2(floor(data.r * 255.0 + 0.5) == ${LC.ROCK}.0, lsClosedCanopy(kind));
}
vec2 groundOutcropCoverage(float footprint) {
  int side = lsNativeSide > 0.0 ? int(lsNativeSide) : textureSize(lsMask, 0).x;
  vec2 grid = clamp(lsGround.xy / lsTile.z, 0.0, 1.0) * float(side) - 0.5;
  ivec2 cell = ivec2(floor(grid));
  float metres = lsTile.z / float(side);
  if (metres > 8.0) {
    // Keep an 18 m transition even when a native land-cover cell spans 64 m.
    // A wide, grazing pixel may need a larger transition to avoid aliasing.
    float span = min(0.5, max(9.0, footprint * 0.5) / metres);
    vec2 uv = smoothstep(vec2(0.5 - span), vec2(0.5 + span), fract(grid));
    vec2 south = mix(groundOutcropMaskAt(cell, side), groundOutcropMaskAt(cell + ivec2(1, 0), side), uv.x);
    vec2 north = mix(groundOutcropMaskAt(cell + ivec2(0, 1), side),
      groundOutcropMaskAt(cell + 1, side), uv.x);
    return mix(south, north, uv.y);
  }
  vec4 a = groundOutcropSpline(fract(grid.x)), b = groundOutcropSpline(fract(grid.y));
  vec2 result = vec2(0.0);
  for (int j = 0; j < 4; ++j) for (int i = 0; i < 4; ++i) {
    result += groundOutcropMaskAt(cell + ivec2(i, j) - 1, side) * a[i] * b[j];
  }
  return result;
}
vec4 groundOutcropPigment(vec2 p, float h, float slope, float footprint, vec2 cover) {
  vec2 coarseAxes = vec2(dot(p, vec2(0.8, 0.6)), dot(p, vec2(-0.6, 0.8)));
  vec2 sheetAxes = vec2(dot(p, vec2(0.6, -0.8)), dot(p, vec2(0.8, 0.6)));
  float macroValue = groundOutcropNoise(coarseAxes, 0.009, footprint);
  float sheets = groundOutcropNoise(sheetAxes + vec2(0.54, -0.37) * h, 0.028, footprint);
  // Fade fine fragments before they reach the transition into scrub.
  float interior = smoothstep(0.88, 0.99, cover.x);
  float detailFootprint = max(footprint, 6.0 * (1.0 - interior));
  float fragments = groundOutcropNoise(p + vec2(41.0, 0.7 * h), 0.23, detailFootprint);
  float grit = groundOutcropNoise(p - vec2(17.0, 36.0), 1.33, detailFootprint);
  float steep = smoothstep(0.045, 0.48, slope);
  float cracks = groundOutcropJoints(p, h, detailFootprint);
  float coarse = smoothstep(3.0, 25.0, footprint);
  float talus = smoothstep(0.41, 0.77, 0.57 * fragments + 0.43 * sheets) *
    (0.50 + 0.50 * smoothstep(0.02, 0.38, slope));
  float lichen = mix(smoothstep(0.43, 0.73, 0.55 * sheets + 0.28 * fragments + 0.17 * grit), 0.23, coarse) *
    (1.0 - 0.35 * steep);
  float light = 1.03 + 0.37 * (macroValue - 0.5) + 0.27 * (sheets - 0.5) + 0.14 * (grit - 0.5) -
    0.19 * steep - (0.16 + 0.26 * steep) * (cracks + 0.065 * coarse) - 0.09 * talus;
  float granitic = max(groundGraniteRegion(p),
    1.0 - smoothstep(0.65, 1.0, length((p - ${vec(geres)}) / vec2(14000.0, 12000.0))));
  vec3 stone = mix(mix(${rgb(quartzite)}, ${rgb(granite)}, granitic) * max(0.18, light),
    ${rgb(linearLichen)}, 0.68 * lichen);
  float growth = (1.0 - 0.72 * steep) *
    mix(smoothstep(0.48, 0.81, 0.54 * macroValue + 0.43 * sheets + 0.18 * cracks), 0.12, coarse);
  vec3 plants = mix(${rgb(scrub)}, ${rgb(woodland)}, cover.y) * (0.82 + 0.42 * macroValue + 0.20 * sheets);
  return vec4(mix(plants, stone, cover.x * (1.0 - 0.55 * growth)),
    cover.x * (0.026 * (grit - 0.5) - 0.055 * cracks - 0.024 * talus));
}
void groundShadeOutcrops(inout vec3 albedo, inout float bump, float kind, float graniteWeight) {
  vec2 p = lsTile.xy + lsGround.xy;
  vec3 dx = dFdx(lsGround), dy = dFdy(lsGround);
  if (lsMaskEnabled < 0.5 || lsZone != ${ZONE.MAINLAND}.0 || lsTile.w == B_COAST || lsTile.w == B_DOURO ||
      lsGround.z < 20.0 || lsMonsantoWeight(p) > 0.0 ||
      (all(greaterThanEqual(p, ${vec(sintraSW)})) && all(lessThanEqual(p, ${vec(sintraNE)})))) return;
  bool open = kind == C_ROCK || kind == C_GRASS || kind == C_SCRUB;
  if (!open && !lsClosedCanopy(kind)) return;
  bool alpineProtected = graniteWeight > 0.0 && lsAlpineGraniteWeight(p, lsGround.z) > 0.0;
  if (alpineProtected && kind != C_ROCK) return;
  float footprint = max(length(dx), length(dy));
  vec2 cover = groundOutcropCoverage(footprint);
  float weight = (alpineProtected ? smoothstep(0.5, 0.88, cover.x) : smoothstep(0.0, 0.29, cover.x)) *
    smoothstep(20.0, 40.0, lsGround.z);
  if (weight <= 0.0) return;
  vec4 finish = groundOutcropPigment(p, lsGround.z, lsSlope, footprint, cover);
  albedo = mix(albedo, finish.rgb * (1.0 - 0.16 * clamp(lsWet, 0.0, 1.0)), weight);
  bump = mix(bump, finish.a, weight);
}
`;

/** Compose after Landscape's categorical albedo and before its terrain-normal and snow passes. */
export function patchOutcropTerrain(shader) {
  shader.fragmentShader = shader.fragmentShader.replace('void main() {', `${OUTCROP_GLSL}\nvoid main() {`)
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      groundShadeOutcrops(diffuseColor.rgb, lsBump, lsDetailCover.x, lsGraniteWeight);`);
}
