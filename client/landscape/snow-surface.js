import { SNOW_REGIONS, snowAt, snowSmooth } from '../sky/snow-climate.js';

const mix = (a, b, t) => a + (b - a) * t;
function noiseCorner(x, y) {
  let hash = Math.imul(x, 1597334677) ^ Math.imul(y, 3812015801);
  hash = Math.imul(hash ^ (hash >>> 16), 0x7feb352d);
  return ((hash ^ (hash >>> 15)) & 0xffffff) / 0xffffff;
}

function noise(e, n) {
  const x = Math.floor(e), y = Math.floor(n);
  const u = snowSmooth(0, 1, e - x), v = snowSmooth(0, 1, n - y);
  return mix(mix(noiseCorner(x, y), noiseCorner(x + 1, y), u),
    mix(noiseCorner(x, y + 1), noiseCorner(x + 1, y + 1), u), v);
}

const patchAt = (e, n) => 1.26 * noise(e * 0.031 + n * 0.018, n * 0.031 - e * 0.018) +
  0.74 * noise(e * 0.124 - n * 0.071, n * 0.124 + e * 0.071) - 1;

/** CPU reference for the shader, with positive hollows and negative crests. */
export function snowCover(climate, { e, n, h, up = 1, facingNorth = 0, hollow = 0 }) {
  if (!climate.active) return 0;
  const [line, depth] = snowAt(climate, e, n);
  if (depth <= 0 || h <= line - 200) return 0;
  const patch = patchAt(e, n);
  const above = h - line + 144 * facingNorth + 84 * hollow + 74 * patch;
  const pack = Math.max(0, depth * snowSmooth(-22, 355, above) * (1 + 0.28 * hollow + 0.24 * patch));
  const slope = snowSmooth(0.52, 0.93, up + 0.12 * snowSmooth(0.09, 0.46, pack));
  return snowSmooth(0.006, 0.090, pack) * slope *
    (1 - 0.58 * snowSmooth(0.18, 1, -hollow) * (1 - 0.62 * snowSmooth(0.10, 0.52, pack)));
}

const region = SNOW_REGIONS;
const number = value => value.toFixed(5);
export const FRESH_SNOW_ALBEDO = Object.freeze([0.85, 0.87, 0.89]);
const UNIFORMS = /* glsl */ `
uniform float lsSnowActive;
uniform vec2 lsSnowOrigin;
varying vec3 lsSnowPosition, lsSnowNormal;
`;

const COVER = /* glsl */ `
uniform float lsSnowZone;
uniform vec3 lsSnowPlain, lsSnowNorth, lsSnowEstrela;
uniform vec3 lsSnowSun;

vec2 lsSnowClimate(vec2 p) {
  if (lsSnowZone != 0.0) return lsSnowPlain.xy;
  float north = smoothstep(${number(region.northStart)}, ${number(region.northFull)}, p.y);
  vec2 offset = (p - vec2(${number(region.estrelaE)}, ${number(region.estrelaN)})) /
    vec2(${number(region.estrelaRadiusE)}, ${number(region.estrelaRadiusN)});
  float estrela = 1.0 - smoothstep(0.46, 1.0, length(offset));
  return mix(mix(lsSnowPlain.xy, lsSnowNorth.xy, north), lsSnowEstrela.xy, estrela);
}
float lsSnowNoiseCorner(ivec2 p) {
  uint hash = uint(p.x) * 1597334677u ^ uint(p.y) * 3812015801u;
  hash = (hash ^ (hash >> 16u)) * 0x7feb352du;
  return float((hash ^ (hash >> 15u)) & 0xffffffu) / 16777215.0;
}
float lsSnowNoise(vec2 p) {
  ivec2 cell = ivec2(floor(p));
  vec2 blend = smoothstep(vec2(0.0), vec2(1.0), fract(p));
  return mix(mix(lsSnowNoiseCorner(cell), lsSnowNoiseCorner(cell + ivec2(1, 0)), blend.x),
    mix(lsSnowNoiseCorner(cell + ivec2(0, 1)), lsSnowNoiseCorner(cell + ivec2(1)), blend.x), blend.y);
}
float lsSnowPatches(vec2 p) {
  vec2 broad = vec2(dot(p, vec2(0.031, 0.018)), dot(p, vec2(-0.018, 0.031)));
  vec2 fine = vec2(dot(p, vec2(0.124, -0.071)), dot(p, vec2(0.071, 0.124)));
  return 1.26 * lsSnowNoise(broad) + 0.74 * lsSnowNoise(fine) - 1.0;
}
float lsSnowWeight(vec2 p, vec3 surface, float hollow, vec2 climate) {
  float drift = lsSnowPatches(p);
  float above = lsSnowPosition.y - climate.x - 144.0 * surface.z + 84.0 * hollow + 74.0 * drift;
  float pack = max(0.0, climate.y * smoothstep(-22.0, 355.0, above) * (1.0 + 0.28 * hollow + 0.24 * drift));
  float slope = smoothstep(0.52, 0.93, surface.y + 0.12 * smoothstep(0.09, 0.46, pack));
  return smoothstep(0.006, 0.090, pack) * slope *
    (1.0 - 0.58 * smoothstep(0.18, 1.0, -hollow) * (1.0 - 0.62 * smoothstep(0.10, 0.52, pack)));
}
vec3 lsDistantSnowAlbedo(vec2 p, vec2 pixel) {
  // Match the broad aerial finish and fade its grain at sub-pixel scale.
  vec2 scale = vec2(6.7, 7.9);
  float detail = 1.0 - smoothstep(0.08, 0.35, length(pixel));
  if (detail <= 0.0) return vec3(0.61, 0.66, 0.71) * 0.96;
  float grain = sin(dot(p, scale)) * cos(dot(p, vec2(-5.4, 8.6)));
  return vec3(0.61, 0.66, 0.71) * (0.96 + 0.04 * grain * detail);
}

float lsSnowBand(vec2 axis, vec2 dx, vec2 dy) {
  // Phase width in radians across the pixel's projected ground footprint.
  float phaseWidth = abs(dot(axis, dx)) + abs(dot(axis, dy));
  return 1.0 - smoothstep(0.55, 1.8, phaseWidth);
}

float lsSnowSparkle(vec2 local, float footprint, float distance, vec3 up, vec3 eye) {
  // Each 0.5 m cell has a world-anchored candidate. Its smooth profile
  // stays inside the cell and fades as its radius approaches a pixel.
  float resolved = (1.0 - smoothstep(0.027, 0.081, footprint)) *
    (1.0 - smoothstep(10.0, 26.0, distance));
  if (resolved <= 0.0) return 0.0;
  vec2 gridOrigin = vec2(lsSnowOrigin.x, -lsSnowOrigin.y) * 2.0;
  vec2 grid = local * 2.0 + fract(gridOrigin);
  ivec2 cell = ivec2(floor(gridOrigin)) + ivec2(floor(grid));
  float seed = lsSnowNoiseCorner(cell);
  if (seed < 0.70) return 0.0;
  vec2 centre = 0.28 + 0.44 * vec2(lsSnowNoiseCorner(cell + ivec2(71, -19)),
    lsSnowNoiseCorner(cell + ivec2(-29, 103)));
  float spot = 1.0 - smoothstep(0.026, 0.154, length(fract(grid) - centre));
  vec3 halfVector = lsSnowSun + eye;
  float facing = dot(up, halfVector * inversesqrt(max(dot(halfVector, halfVector), 0.0001)));
  return spot * resolved * smoothstep(0.35, 0.70, facing) *
    smoothstep(0.12, 0.55, dot(up, lsSnowSun));
}

void lsSnowFinish(vec2 local, vec2 metres, vec2 dx, vec2 dy, vec3 up, float cover, vec3 toEye, mat3 view,
    inout vec3 albedo, inout float roughness, inout vec3 shadingNormal,
    out vec3 snowDiffuseShare, out vec2 snowResponse) {
  snowDiffuseShare = vec3(0.0);
  snowResponse = vec2(0.0);
  if (cover <= 0.0) return;
  vec3 pigment = lsDistantSnowAlbedo(metres, abs(dx) + abs(dy));
  float distance = length(toEye);
  float nearWeight = 1.0 - smoothstep(20.0, 90.0, distance);
  if (nearWeight > 0.0) {
    // Integer cycles per 128 m let the phases use small, continuous
    // world coordinates, including when the floating origin changes.
    const float radians = 6.28318530718 / 128.0;
    const vec2 driftAxis = vec2(8.0, 11.0) * radians;
    const vec2 ridgeAxis = vec2(-21.0, 35.0) * radians;
    const vec2 grainAcross = vec2(352.0, 720.0) * radians;
    const vec2 grainAlong = vec2(-496.0, 352.0) * radians;
    vec2 site = mod(local + mod(vec2(lsSnowOrigin.x, -lsSnowOrigin.y), 128.0), 128.0);
    float driftPhase = dot(site, driftAxis);
    float ridgePhase = dot(site, ridgeAxis) + 0.66 * sin(driftPhase);
    vec2 ridgeSlope = ridgeAxis + 0.66 * cos(driftPhase) * driftAxis;
    float driftFilter = lsSnowBand(driftAxis, dx, dy);
    float ridgeFilter = lsSnowBand(ridgeSlope, dx, dy);
    float drift = sin(driftPhase) * driftFilter;
    float ridges = cos(ridgePhase) * ridgeFilter;
    float grain = 0.068 * sin(dot(site, grainAcross)) * lsSnowBand(grainAcross, dx, dy) +
      0.034 * cos(dot(site, grainAlong)) * lsSnowBand(grainAlong, dx, dy);
    // Preserve full cover and bare ground, feathering only the exposed edge.
    cover += nearWeight * cover * (1.0 - cover) * (0.31 * drift + 0.19 * ridges);
    vec3 fresh = min(vec3(1.0), vec3(${FRESH_SNOW_ALBEDO.join(', ')}) * (1.0 + 0.045 * drift + grain));
    pigment = mix(pigment, fresh, nearWeight);
    // Use the derivatives of the drift and ridge heights in the lit normal.
    vec2 gradient = 0.39 * cos(driftPhase) * driftFilter * driftAxis -
      0.17 * sin(ridgePhase) * ridgeFilter * ridgeSlope;
    vec3 snowNormal = normalize(view * (up - vec3(gradient.x, 0.0, -gradient.y)));
    shadingNormal = normalize(mix(shadingNormal, snowNormal, 0.90 * nearWeight * cover));
    snowResponse.x = 1.0 - smoothstep(8.0, 28.0, distance);
    snowResponse.y = lsSnowSparkle(local, max(length(dx), length(dy)), distance, up, toEye / max(distance, 0.001));
  }
  vec3 snowDiffuse = pigment * cover;
  albedo = mix(albedo, pigment, cover);
  roughness = mix(roughness, 0.91, cover);
  if (snowResponse.x > 0.0) snowDiffuseShare = snowDiffuse / max(albedo, vec3(0.0001));
}

void lsSnowLighting(inout vec3 direct, inout vec3 indirect, vec3 share, vec2 response) {
  // Calibrate the appearance of resolved, sunlit snow under daylight
  // metering. Carry the shadowed direct term through the response, and
  // shoulder the added HDR radiance to preserve highlight headroom.
  const vec3 lumaWeights = vec3(0.2126, 0.7152, 0.0722);
  vec3 snowDirect = direct * share;
  float luma = dot(snowDirect, lumaWeights);
  float sun = smoothstep(0.10, 0.36, luma);
  float lift = luma * 7.3;
  float excess = max(0.0, lift - 3.4);
  float softLift = min(lift, 3.4) + 1.5 * excess / (1.5 + excess);
  vec3 lit = snowDirect * (1.0 + sun * (response.x * softLift / max(luma, 0.0001) + response.y * 1.15));
  // Offset the warm beam and display grade on resolved snow in high
  // daylight. Preserve luminance, low-angle sun and the exposed substrate.
  float daylight = response.x * smoothstep(0.35, 0.68, lsSnowSun.y);
  vec3 white = dot(lit, lumaWeights) * vec3(1.0, 0.995, 1.0495);
  direct += mix(lit, white, daylight * sun) - snowDirect;
  // Where direct light is blocked, emphasize the blue sky contribution
  // at the existing fill luminance, including any environment bounce.
  vec3 snowFill = indirect * share;
  vec3 sky = dot(snowFill, lumaWeights) * vec3(0.75, 1.02, 1.54);
  float shade = daylight * (1.0 - smoothstep(0.04, 0.23, luma));
  indirect += (sky - snowFill) * (0.65 * shade);
}
`;

const TERRAIN = /* glsl */ `
float lsSnowHollow(vec2 dx, vec2 dy) {
  // Divergence of the height gradient in metric space. Positive values are
  // bowls; negative values are exposed convex crests.
  vec2 grade = -lsSnowNormal.xz / max(0.50, lsSnowNormal.y);
  vec2 gx = dFdx(grade), gy = dFdy(grade);
  float area = dx.x * dy.y - dx.y * dy.x;
  if (abs(area) < 0.00001) return 0.0;
  float curvature = (gx.x * dy.y - gy.x * dx.y + gy.y * dx.x - gx.y * dy.x) / area;
  return clamp(curvature * 23.0, -1.0, 1.0);
}
`;

const SCATTER = /* glsl */ `
  bool snowStone = lsGraniteRock(m) || m == M_BOULDER;
  bool snowScrub = m == M_SCRUB || m == M_GRASS;
  bool snowConifer = crown && (m == M_PINE || m == M_CRYPTOMERIA ||
    ((m == M_CANOPY || m == M_CANOPY_DETAIL) && lsIsSnowConifer(k)));
  if (snowStone || snowScrub || snowConifer) {
    vec3 snowNormal = normalize(lsSnowNormal);
    float cover = lsSnowWeight(snowMetres, snowScrub ? vec3(0.0, 1.0, 0.0) : snowNormal, 0.0, snowClimate);
    if (snowScrub) cover *= m == M_GRASS ? 0.87 : smoothstep(0.26, 0.69, lsTor.y) * 0.92;
    if (snowConifer) cover *= smoothstep(0.56, 0.87, snowNormal.y) * (0.23 + 0.21 * variation);
    lsSnowFinish(snowLocal, snowMetres, snowDx, snowDy, snowNormal, cover, cameraPosition - lsSnowPosition,
      mat3(viewMatrix), diffuseColor.rgb, roughnessFactor, normal, lsSnowDiffuseShare, lsSnowResponse);
  }
`;

const TERRAIN_FINISH = /* glsl */ `
  vec3 snowNormal = normalize(lsSnowNormal);
  float cover = lsSnowWeight(snowMetres, snowNormal, snowHollow, snowClimate);
  lsSnowFinish(snowLocal, snowMetres, snowDx, snowDy, snowNormal, cover, cameraPosition - lsSnowPosition,
    mat3(viewMatrix), diffuseColor.rgb, roughnessFactor, normal, lsSnowDiffuseShare, lsSnowResponse);
`;

export function patchSnowSurface(shader, uniforms, { conifer = '' } = {}) {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = UNIFORMS + shader.vertexShader.replace('#include <project_vertex>', `
    lsSnowPosition = vec3(0.0);
    lsSnowNormal = vec3(0.0, 1.0, 0.0);
    if (lsSnowActive > 0.5) {
      vec4 site = vec4(transformed, 1.0);
      vec3 surface = normal;
      #ifdef USE_INSTANCING
        mat3 basis = mat3(instanceMatrix);
        surface = basis * (surface / vec3(dot(basis[0], basis[0]), dot(basis[1], basis[1]), dot(basis[2], basis[2])));
        site = instanceMatrix * site;
      #endif
      lsSnowNormal = normalize(mat3(modelMatrix) * surface);
      lsSnowPosition = (modelMatrix * site).xyz;
    }
    #include <project_vertex>`);
  shader.fragmentShader = UNIFORMS + COVER + (conifer || TERRAIN) +
    shader.fragmentShader
      .replace('#include <lights_physical_fragment>', `
        vec3 lsSnowDiffuseShare = vec3(0.0);
        vec2 lsSnowResponse = vec2(0.0);
        if (lsSnowActive > 0.5) {
          vec2 snowLocal = vec2(lsSnowPosition.x, -lsSnowPosition.z);
          vec2 snowMetres = snowLocal + vec2(lsSnowOrigin.x, -lsSnowOrigin.y);
          vec2 snowDx = dFdx(snowLocal), snowDy = dFdy(snowLocal);
          ${conifer ? '' : 'float snowHollow = lsSnowHollow(snowDx * vec2(1.0, -1.0), snowDy * vec2(1.0, -1.0));'}
          if (lsSnowPosition.y > 850.0) {
            vec2 snowClimate = lsSnowClimate(snowMetres);
            if (snowClimate.y > 0.0 && lsSnowPosition.y > snowClimate.x - 200.0) {
              ${conifer ? SCATTER : TERRAIN_FINISH}
            }
          }
        }
        #include <lights_physical_fragment>`)
      .replace('#include <aomap_fragment>', `
        // The direct term already includes terrain, tor and cloud shadows.
        if (lsSnowResponse.x > 0.0) {
          lsSnowLighting(reflectedLight.directDiffuse, reflectedLight.indirectDiffuse, lsSnowDiffuseShare, lsSnowResponse);
        }
        #include <aomap_fragment>`);
}
