import { coastGLSL } from './atlas.js';
import { depthGLSL } from './depth.js';
import { seaDepthProjectionGLSL, seaHorizonColourGLSL, seaViewGLSL } from './horizon.js';
import { surfExposureGLSL } from './surf-exposure.js';
import { CLIFF_IMPACT_REACH, CLIFF_IMPACT_VIEW, surfFoamGLSL } from './surf-foam.js';
import { ESTUARIES, REGIONS } from './regions.js';
import { WATER_PROFILE, waterAtmosphereGLSL, waterOpticsGLSL, waterRegionsGLSL } from './water-optics.js';
import { riverSurfaceGLSL } from './river-surface.js';
import { ESTUARY_SWELL_LOSS, MAX_IMPULSES, SURF_PERIOD, SURF_REACH, SWASH_REACH } from './waves.js';
import { openOceanWindGLSL, windWavesGLSL } from './wind-waves.js';
import { openSeaDetailGLSL } from './open-sea-detail.js';
import { stormSeaGLSL } from './storm-sea.js';
import { sprayLightGLSL } from './spray-light.js';
import { shoreLightGLSL } from './shore-light.js';
import { ESTUARY_LIGHT_END, ESTUARY_LIGHT_FULL, estuaryLightGLSL, MARINA_LAMP_START, marinaLightsGLSL } from './marina-lights.js';

const coastalUniformsGLSL = /* glsl */ `
const float TAU_OCEAN = 6.28318530718;
const float SURF_PERIOD = ${SURF_PERIOD};
const float SURF_REACH = ${SURF_REACH}.0;
const float SWASH_REACH = ${SWASH_REACH}.0;
uniform float oTime, oTide, oSwell, oFocus, oZone, oPreset;
uniform vec2 oAlgarve;
uniform vec4 oRegionA[${REGIONS.length}], oRegionB[${REGIONS.length}];
`;

const coastalWavesGLSL = /* glsl */ `
float regionWeight(int i, vec2 p) {
  vec4 a = oRegionA[i], b = oRegionB[i];
  vec2 en = (p - a.xy) * vec2(1.0, -1.0);
  if (max(abs(en.x), abs(en.y)) >= a.z) return 0.0;
  vec2 radius = vec2(dot(en, b.xy), dot(en, vec2(-b.y, b.x))) / a.zw;
  return 1.0 - smoothstep(b.z, 1.0, length(radius));
}
// Estuary, Nazaré focus, volcanic islands, south Algarve exposure.
vec4 seaRegion(vec2 p) {
  float estuary = 0.0, nazare = 0.0, islands = step(0.5, oZone);
  if (oPreset >= 0.0) return vec4(oPreset == 1.0 ? 1.0 : 0.0, oPreset == 2.0 ? 1.0 : 0.0,
    oPreset == 3.0 ? 1.0 : 0.0, oPreset == 4.0 ? 1.0 : 0.0);
  if (islands == 0.0) {
    for (int i = 0; i < ${ESTUARIES.length}; i++) estuary = max(estuary, regionWeight(i, p));
    nazare = regionWeight(${ESTUARIES.length}, p);
  }
  vec2 delta = (p - oAlgarve) * vec2(1.0, -1.0);
  float algarve = (1.0 - islands) * smoothstep(-4000.0, 18000.0, delta.x) *
    (1.0 - smoothstep(-9000.0, 6500.0, delta.y));
  return vec4(estuary, nazare, islands, algarve);
}
float seaSwell(vec4 region, float shelter) {
  return (oSwell + oFocus * region.y) * (1.0 - 0.66 * region.w) * (1.0 - 0.975 * max(0.0, shelter));
}
float shoreCarrier(vec2 p, float shore) {
  vec2 worldXZ = p + oOrigin;
  float along = sin(dot(worldXZ, vec2(0.008, 0.006))) * 0.17 +
    sin(dot(worldXZ, vec2(-0.014, 0.011))) * 0.12;
  float travel = 2.7 * (sqrt(max(shore, 0.0) + 2.0) - 1.41421356) + 0.055 * max(shore, 0.0);
  return (TAU_OCEAN / SURF_PERIOD) * (travel + mod(oTime, SURF_PERIOD)) + along;
}
// One impulse reaches the shoreline at the carrier crest, runs up and drains.
// Returns the current dry-side reach and the high-water mark, in metres.
vec2 swashReach(vec2 p, vec4 coast, float swell, float estuary) {
  float age = fract((shoreCarrier(p, 0.0) - 0.22 * TAU_OCEAN) / TAU_OCEAN);
  float impulse = smoothstep(0.0, 0.19, age) * (1.0 - smoothstep(0.19, 0.72, age));
  float runup = min(18.0, (1.4 + 3.6 * sqrt(swell)) / (1.0 + coast.y * 6.0)) *
    smoothstep(0.065, 0.56, swell) * (1.0 - 0.75 * estuary);
  float tideReach = clamp(oTide / max(0.08, coast.y), -8.0, 8.0);
  return max(vec2(0.0), vec2(runup * impulse, runup + 1.7) + tideReach);
}
`;

export const coastalMotionGLSL = /* glsl */ `${coastalUniformsGLSL.trimEnd()}
${coastGLSL}
${surfExposureGLSL}
${coastalWavesGLSL.trimStart()}`;

export const swashMotionGLSL = coastalUniformsGLSL + coastalWavesGLSL;

export const commonGLSL = /* glsl */ `
${coastalMotionGLSL}
uniform float uNight, uSunIntensity, uWindSpeed, uCloudCover, uFogDensity, uWetness;
uniform vec2 uWindDir;
uniform vec3 uSunDir, uSunColor, uSkyAmbient, uFogColor;
${depthGLSL}
float seaEstuary(float regional, float profile) {
  return oPreset < 0.0 ? max(regional, -0.90 * profile) : regional;
}
float shoreHeight(vec2 p, vec4 coast, float swell, float estuary) {
  if (coast.x <= 0.0) return 0.0;
  float shore = max(0.0, coast.x), depth = seaDepth(shore, coast.y, coast.z);
  float phase = shoreCarrier(p, shore);
  float envelope = (1.0 - smoothstep(52.0, SURF_REACH, shore)) * smoothstep(0.04, 0.52, depth) *
    (0.52 + 0.48 * coast.z) * (1.0 - 0.88 * estuary);
  float amp = min(0.42 * depth, swell * 0.53 / max(0.76, pow(depth, 0.18))) * envelope;
  return amp * (sin(phase) - 0.25 * cos(phase * 2.0));
}
float rockShore(vec4 coast) {
  return (1.0 - coast.z) * smoothstep(0.18, 0.43, coast.y);
}
float hashOcean(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
vec2 windDirection() {
  return normalize(length(uWindDir) > 0.01 ? uWindDir : vec2(0.70, 0.71));
}
`;

const impulsesGLSL = /* glsl */ `
uniform vec4 oImpulseA[${MAX_IMPULSES}]; // relative east / south, age, strength
uniform vec4 oImpulseB[${MAX_IMPULSES}]; // radius
uniform int oImpulseCount;
// x: ripple height, yz: slope, w: splash crown and fading foam
vec4 impulseAt(vec2 p) {
  vec4 result = vec4(0.0);
  for (int i = 0; i < ${MAX_IMPULSES}; i++) {
    if (i >= oImpulseCount) break;
    vec4 a = oImpulseA[i];
    vec2 delta = p - a.xy;
    float r = length(delta), radius = oImpulseB[i].x, age = a.z;
    float dr = r - radius * 0.36 - age * 2.25;
    if (abs(dr) > radius + age * 0.42 + 0.8) continue;
    float phase = dr * 9.0;
    float scale = a.w * exp(-age * 1.25 - (dr * dr) / (radius * radius + age * 0.17));
    result.x += scale * sin(phase);
    result.yz += delta / max(0.05, r) * (scale * cos(phase) * 9.0);
    result.w += abs(scale) * (0.42 + 3.2 * (1.0 - smoothstep(0.10, 0.65, age))) *
      smoothstep(0.1, 0.9, cos(phase));
  }
  return result;
}
`;

const swellGeometryGLSL = /* glsl */ `
uniform vec4 oWaveA[8], oWaveB[8];
float longWaveAmplitude(float shore, float depth, float swell, float estuary) {
  float shoreBlend = (1.0 - smoothstep(25.0, SURF_REACH, shore)) * 0.94;
  return swell * (1.0 - ${ESTUARY_SWELL_LOSS} * estuary) * smoothstep(0.0, 2.7, depth) * (1.0 - shoreBlend);
}
void longWaveSurface(vec2 base, float spacing, float shore, float amp, out vec3 displacement, out vec3 normal) {
  displacement = vec3(0.0);
  normal = vec3(0.0, 1.0, 0.0);
  for (int i = 0; i < O_WAVE_COUNT; i++) {
    vec4 a = oWaveA[i], b = oWaveB[i];
    float wavelength = TAU_OCEAN / a.z;
    float height = amp * b.x * (1.0 - smoothstep(wavelength * 0.12, wavelength * 0.34, spacing));
    float phase = a.z * dot(base, a.xy) + b.z;
    float s = sin(phase), c = cos(phase);
    float q = b.y * smoothstep(3.0, 30.0, shore) / max(1.0, amp * 0.45);
    displacement.xz += q * height * a.xy * c;
    displacement.y += height * s;
    normal.xz -= height * a.z * a.xy * c;
    normal.y -= q * height * a.z * s;
  }
}
`;

export const surfaceVertex = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
${commonGLSL}
${impulsesGLSL}
${stormSeaGLSL}
${swellGeometryGLSL}
attribute float aSpacing;
varying vec4 vOceanPoint;
varying vec3 vNormalOcean;
varying vec4 vRegion;
void main() {
  if (aSpacing < 0.0) {
    vOceanPoint = vec4(position.x, 0.0, position.z, 0.0);
    vNormalOcean = vec3(0.0, 1.0, 0.0);
    vRegion = vec4(0.0);
    gl_Position = projectionMatrix * viewMatrix * vOceanPoint;
    #ifdef USE_REVERSEDEPTHBUF
      gl_Position.z = 0.0;
    #else
      gl_Position.z = gl_Position.w;
    #endif
  } else {
    vec3 p = (modelMatrix * vec4(position, 1.0)).xyz;
    vec2 base = p.xz;
    vec4 region = seaRegion(base);
    bool nearGeometry = aSpacing < 18.0 || (oStormSea.x > 0.0 && aSpacing < 54.0);
    vec4 coast = nearGeometry ? coastAt(base) : DEEP_COAST;
    // The fragment applies the filtered atlas profile. Pass geographic
    // weights alone so a vertex cannot carry a coastal tint past the mask.
    vRegion = region;
    region.x = seaEstuary(region.x, coast.w);
    float swell = seaSwell(region, coast.w);
    float shore = max(0.0, coast.x), depth = seaDepth(shore, coast.y, coast.z);
    float amp = longWaveAmplitude(shore, depth, swell, region.x);
    float breaker = 0.0, background = 1.0;
    if (oStormSea.x > 0.0 && coast.x > 0.0 && aSpacing < 54.0) {
      float exposed = stormExposure(max(region.x, coast.w));
      breaker = breakerHeight(swell, depth, shore, oStormSea.x * exposed, stormFocus(region.y));
      background -= 0.78 * breaker / max(0.3, swell) * (1.0 - smoothstep(28.0, 54.0, aSpacing));
    }
    vec3 displacement, normal;
    longWaveSurface(base, aSpacing, shore, amp * background, displacement, normal);
    if (breaker > 0.0) {
      vec2 metres = base + oOrigin;
      vec3 wave = breakerSurface(metres, breaker, aSpacing, breakerPhase(metres));
      displacement.y += wave.x;
      normal.xz -= wave.yz;
    }
    if (shore < SURF_REACH && coast.x > 0.0 && aSpacing < 15.0 && surfExposure(base, coast) > 0.0) {
      float weight = (1.0 - smoothstep(3.0, 15.0, aSpacing)) * background;
      float h = shoreHeight(base, coast, swell, region.x);
      displacement.y += h * weight;
      if (weight > 0.0) {
        const float d = 2.0;
        vec2 px = base + vec2(d, 0.0), py = base + vec2(0.0, d);
        vec4 cx = coastAt(px), cy = coastAt(py);
        normal.xz -= vec2(shoreHeight(px, cx, swell, region.x) - h,
          shoreHeight(py, cy, swell, region.x) - h) * (weight / d);
        vec2 gs = vec2(cx.x, cy.x) - shore;
        float crest = smoothstep(0.14, 0.69, h / max(0.10, 0.44 * depth));
        float lip = crest * coast.z * (1.0 - region.x * 0.8) * weight * smoothstep(1.0, 7.0, shore);
        displacement.xz -= gs * (min(1.9, swell * 0.28) * lip / max(0.5, length(gs)));
        displacement.y += lip * 0.10;
      }
    }
    if (oImpulseCount > 0 && aSpacing < 4.0 && coast.x > 0.0) displacement.y += impulseAt(base).x;
    p += displacement + vec3(0.0, oTide, 0.0);
    vOceanPoint = vec4(p, 1.0);
    vNormalOcean = normalize(normal);
    gl_Position = projectionMatrix * viewMatrix * vOceanPoint;
  }
  #include <logdepthbuf_vertex>
}
`;

export const surfaceFragment = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
${commonGLSL}
${impulsesGLSL}
uniform sampler2D oFoamPattern, oReflection, tCloudShadow;
uniform sampler2D tAerialPerspective;
uniform mat4 oReflectionMatrix, uCloudShadowMatrix;
uniform float oPlanar, oCloudMap, oAerialEnabled, oFogHeight;
uniform vec4 oWaveA[8], oWaveB[8];
varying vec4 vOceanPoint;
varying vec3 vNormalOcean;
varying vec4 vRegion;
/* OCEAN_SKY_CHUNKS */
${waterRegionsGLSL}
${waterOpticsGLSL}
#define O_OCEAN_SURFACE
${waterAtmosphereGLSL}
${windWavesGLSL}
${openOceanWindGLSL}
${riverSurfaceGLSL}
${seaViewGLSL}
${seaDepthProjectionGLSL}
${seaHorizonColourGLSL}
${surfFoamGLSL}
${openSeaDetailGLSL}
${stormSeaGLSL}

${shoreLightGLSL}
${marinaLightsGLSL}
${estuaryLightGLSL}

float cloudLight(vec3 p) {
  float fallback = 1.0 - uCloudCover * 0.45;
  if (oCloudMap < 0.5) return 1.0 - uCloudCover * 0.45;
  #ifdef O_SKY_CHUNKS
    vec2 uv = (uCloudShadowMatrix * vec4(p, 1.0)).xy;
    vec2 edge = min(uv, 1.0 - uv);
    return mix(fallback, portugalCloudShadow(tCloudShadow, uCloudShadowMatrix, p),
      smoothstep(0.0, 0.08, min(edge.x, edge.y)));
  #else
  vec4 h = uCloudShadowMatrix * vec4(p, 1.0);
  vec2 uv = h.xy / max(h.w, 0.0001);
  vec2 edge = min(uv, 1.0 - uv);
  return mix(fallback, texture(tCloudShadow, clamp(uv, 0.0, 1.0)).r,
    smoothstep(0.0, 0.12, min(edge.x, edge.y)));
  #endif
}
float foamMask(vec2 p, vec2 dx, vec2 dy, float coverage, float footprint) {
  float priority = textureGrad(oFoamPattern, p / 8.0, dx / 8.0, dy / 8.0).r;
  #if O_DETAIL > 2
  const mat2 turn = mat2(0.8, 0.6, -0.6, 0.8);
  float finer = textureGrad(oFoamPattern, turn * p / 3.4, turn * dx / 3.4, turn * dy / 3.4).r;
  priority = mix(priority, finer, 0.25);
  float percentile = clamp(1.0 - coverage, 0.0, 1.0);
  float threshold = percentile < 0.16667 ? sqrt(0.375 * percentile) : percentile > 0.83333 ?
    1.0 - sqrt(0.375 * (1.0 - percentile)) : 0.75 * percentile + 0.125;
  #else
  float threshold = 1.0 - coverage;
  #endif
  float aa = clamp(0.018 + footprint * 0.065, 0.018, 0.18);
  float lace = smoothstep(threshold - aa, threshold + aa, priority);
  return mix(lace, coverage, smoothstep(0.07, 0.64, footprint)) * smoothstep(0.0, 0.06, coverage);
}
float foamStrands(vec2 p, vec2 dx, vec2 dy, vec2 axis, float coverage, float footprint) {
  // Match the mean of the resolved marbling as the footprint grows.
  float unresolved = 0.23 * coverage * coverage;
  if (footprint >= 1.6) return unresolved;
  mat2 along = mat2(axis.x, -axis.y, axis.y, axis.x);
  vec2 period = vec2(34.0, 13.0);
  float strand = textureGrad(oFoamPattern, (along * p) / period, (along * dx) / period, (along * dy) / period).b;
  float shoulder = 0.70 - coverage * 0.38;
  float lobe = smoothstep(shoulder, shoulder + 0.24, strand);
  return mix(lobe * min(0.85, 1.6 * coverage), unresolved, smoothstep(0.22, 1.6, footprint));
}
float surfPattern(vec2 uv, vec2 dx, vec2 dy, vec2 heading, float coverage, float footprint,
    float profile, float calm, float impulseShare, float sand, float storm, float rockDistance, float time) {
  bool exposed = profile == 0.0 && calm < 0.25 && impulseShare < 0.5;
  bool strands = exposed && (sand > 0.35 || storm > 0.08);
  float contact = 0.0;
  if (exposed && !strands && rockDistance > 0.0) {
    // The carrier supplies the incoming pulse. Shear the drifting strands
    // across the wind as the returning wash pulls away from the contact line.
    contact = 1.0 - smoothstep(0.6, 4.5, rockDistance);
    uv += vec2(-heading.y, heading.x) * (0.32 * sin(time * 1.35 - rockDistance * 0.65));
    strands = true;
  }
  float trails = strands ? foamStrands(uv, dx, dy, heading, coverage, footprint) :
    foamMask(uv, dx, dy, coverage, footprint);
  return mix(trails, coverage, contact * (0.65 + 0.35 * trails));
}
void main() {
  vec3 toPoint = seaViewVector(vOceanPoint);
  float homogeneousDistance = max(0.001, length(toPoint));
  vec3 ray = toPoint / homogeneousDistance;
  vec3 V = -ray;
  float dist = min(6000000.0, homogeneousDistance / max(0.000001, vOceanPoint.w));
  bool horizon = vOceanPoint.w < 0.99999;
  vec3 surface = horizon ? cameraPosition - V * dist : vOceanPoint.xyz;
  float height = cameraPosition.y - oTide;
  float curved = height > 0.0 ? seaCurvature(dist) : 0.0;
  float horizonAir = 0.0;
  float seaDip = 0.0;
  if (curved > 0.0) {
    vec2 seaRay = seaViewHit(height, ray);
    if (seaRay.x <= 0.0 && curved >= 1.0) discard;
    if (seaRay.x > 0.0) {
      seaDip = seaRay.y;
      horizonAir = curved * seaHorizonAir(ray, seaRay.y);
      dist = mix(dist, seaRay.x, curved);
      surface = cameraPosition - V * dist;
    }
  }
  vec2 base = surface.xz;
  vec2 dx = dFdx(base), dy = dFdy(base);
  float footprint = max(length(dx), length(dy));
  vec2 en = coastEN(surface.xz);
  vec2 riverPixel = fwidth(en);
  float riverFootprint = max(riverPixel.x, riverPixel.y);
  CoastTile tile = coastTile(en);
  float vectorBank = coastVectorDistance(tile);
  float rasterOccupancy = coastOccupancy(tile);
  float occupancy = coastSurfaceOccupancy(rasterOccupancy, vectorBank);
  if (occupancy < 0.5) discard;
  #include <logdepthbuf_fragment>
  #ifdef USE_LOGDEPTHBUF
    if (horizon || curved > 0.0) gl_FragDepth = seaProjectedDepth(ray, dist);
  #else
    gl_FragDepth = curved > 0.0 ? seaProjectedDepth(ray, dist) : gl_FragCoord.z;
  #endif
  vec4 region = clamp(vRegion, 0.0, 1.0);
  if (dist > 2000.0) region = mix(region, seaRegion(surface.xz), smoothstep(2000.0, 4000.0, dist));
  // Filter the optical shelf and water type on the same grid. The hard mask
  // still decides where water draws, including the edges of dry terrain.
  float coastalDetail = 1.0 - smoothstep(750.0, 1200.0, dist);
  vec4 coast = DEEP_COAST;
  float enclosure = 0.0;
  if (coastalDetail > 0.0) {
    coast = coastSurfaceSample(en, enclosure);
    coast.x = coastShoreDistance(coast.x, vectorBank);
    coast = mix(DEEP_COAST, coast, coastalDetail);
    enclosure *= coastalDetail;
  }
  region.x = seaEstuary(region.x, coast.w);
  float swell = seaSwell(region, coast.w);
  float shelter = max(0.0, coast.w);
  float calm = max(region.x, shelter);
  // Use the hard profile too, including when the optical shelf fades to deep water.
  float profile = coastProfile(rasterOccupancy);
  float stormFetch = stormExposure(max(calm, abs(profile)));
  float exposedStorm = oStormSea.x * stormFetch;
  float stormChop = oStormOptics.y * stormFetch;
  float roughSea = max(exposedStorm, stormChop);
  float shore = max(0.0, coast.x);
  float depth = seaDepth(shore, coast.y, coast.z);
  float wind = smoothstep(3.5, 23.0, uWindSpeed);
  vec4 impulse = vec4(0.0);
  if (oImpulseCount > 0 && dist < 150.0) impulse = impulseAt(base);
  vec2 heading = windDirection();
  vec2 windPoint = base + oOrigin;
  float exposedDetail = openSeaDetailWeight(shore, max(calm, abs(profile)), roughSea);
  vec2 detail = vec2(0.0);
  if (exposedDetail < 1.0) {
    detail = openOceanWindSlopes(windPoint, oTime, footprint, wind, heading,
      1.0 - smoothstep(0.05, 0.42, calm));
  }
  if (exposedDetail > 0.0) {
    detail = mix(detail, exposedSeaSlopes(windPoint, oTime, footprint, wind, heading), exposedDetail);
  }
  detail += impulse.yz;
  if (roughSea > 0.0) detail *= 1.0 + 1.15 * roughSea;
  detail *= 1.0 - shelter * 0.9;
  if (oRain > 0.0) detail += rainSlope(windPoint, oTime, footprint);
  vec3 N = normalize(vNormalOcean - vec3(detail.x, 0.0, detail.y));
  float day = 1.0 - clamp(uNight, 0.0, 1.0);
  bool below = !gl_FrontFacing;
  vec3 L = normalize(uSunDir + vec3(0.0, 0.00001, 0.0));
  float light = clamp(uSunIntensity, 0.0, 2.7) * day * smoothstep(-0.035, 0.055, L.y);
  float sunReach = cloudLight(surface);
  vec3 ambient = max(uSkyAmbient, vec3(0.01, 0.014, 0.02));
  // Harbour walls shelter waves. The same cloud deck still lights the basin.
  float basin = below ? 0.0 : smoothstep(0.0, 0.65, coast.w + profile * (1.0 - coastalDetail));
  float basinDeck = oStormOptics.x * basin;
  // Fetch controls swell, never cloud illumination. Sheltered channels
  // receive the same sky even when no Atlantic breakers reach them.
  float overcast = below ? oStormOptics.x * stormFetch : max(basinDeck, waterDeck());
  vec2 tidal = oPreset < 0.0 ? waterTidalProfile(oZone, en) : vec2(2.0, float(oPreset == 1.0));
  float opticalDepth = enclosedOpticalDepth(seaOpticalDepth(shore, coast.y, coast.z), enclosure, tidal.y);
  float marina = 0.0;
  if (!below && shelter > 0.0 && coastProfile(rasterOccupancy) > 0.0) {
    // Keep the calibrated river and lagoon optics in their tidal cores and
    // the Tagus mouth. Feather the mirror on the basin side of its entrance.
    float tidalOptics = max(smoothstep(0.15, 0.42, max(region.x, tidal.y)),
      oZone < 0.5 && oPreset < 0.0 ? smoothstep(0.005, 0.045, waterTagusOutlet(en)) : 0.0);
    marina = smoothstep(0.0, 0.65, shelter) * (1.0 - tidalOptics);
  }
  float shoreTwilight = below ? 0.0 : shoreTwilightWeight(L.y, max(oStormOptics.x, oStormSea.x), tidal.y);
  float twilight = 1.0 - smoothstep(-0.035, 0.04, L.y);
  float shelteredTwilight = calm * twilight * (1.0 - tidal.y);
  float screenedTwilight = shelteredTwilight * (1.0 - marina);
  float shelfLight = mix(0.68, 1.0, smoothstep(-0.15, -0.07, L.y)) * (1.0 - 0.55 * screenedTwilight);
  vec3 shoreLight = 0.42 * ambient * shelfLight + uSunColor * (0.12 * light * sunReach);
  vec3 deep = mix(vec3(0.013, 0.044, 0.082), vec3(0.006, 0.027, 0.078), region.z);
  deep = mix(deep, vec3(0.017, 0.088, 0.085), region.w);
  vec3 sand = mix(vec3(0.15, 0.24, 0.21), vec3(0.27, 0.29, 0.20), coast.z);
  sand = mix(sand, vec3(0.029, 0.045, 0.051), region.z * rockShore(coast));
  sand = mix(sand, vec3(0.133, 0.143, 0.069), region.x);
  vec3 transmitted = seaTransmission(opticalDepth, region.x);
  float diffuseFill = waterDiffuseFill(ambient);
  float solarFill = waterSolarFill(light, L.y) * sunReach;
  vec3 bodyLight = seaBodyLight(ambient, diffuseFill, solarFill);
  vec3 body = mix(deep, sand, transmitted) * bodyLight;
  if (shoreTwilight > 0.0 && opticalDepth < DEEP_WATER) {
    // Both the water column and the seabed respond to the available light.
    // The shelf keeps its depth-dependent twilight transition.
    vec3 shelf = shoreLight * shoreBottomVisibility(opticalDepth, region.x);
    vec3 twilightBody = deep * bodyLight + (sand - deep) * shelf;
    body = mix(body, twilightBody, shoreTwilight);
  }
  // In sheltered water the twilight reflection supplies the visible colour.
  // Reduce the chroma of the residual diffuse fill without changing its luma.
  body = mix(body, vec3(dot(body, STORM_LUMINANCE)), 0.80 * screenedTwilight);
  if (overcast > 0.0) {
    vec3 pigment = mix(vec3(0.12, 0.21, 0.18), vec3(0.18, 0.28, 0.22), transmitted);
    vec3 illumination = vec3(dot(ambient, STORM_LUMINANCE)) +
      uSunColor * (0.50 * light * sunReach * max(0.0, L.y));
    body = mix(body, pigment * illumination, overcast);
  }
  if (below) N = -N;
  float nv = clamp(dot(N, V), 0.0, 1.0);
  float fresnel = waterFresnel(nv);
  // Resolve more of the directional sky return into the reflected lobe in
  // still water. The increase in the Fresnel mix spends less on transmission.
  fresnel = mix(fresnel, min(1.0, fresnel * 1.30), marina * twilight);
  if (stormChop > 0.0 && !below) {
    // At grazing angles a pixel includes tilted facets as well as the mean normal.
    fresnel = mix(fresnel, waterFresnel(sqrt(mix(nv * nv, 1.0, 0.10))), stormChop * 0.72);
  }
  // Below-horizon reflected facets meet the sky at a grazing angle. Filter
  // that lookup over the same angular footprint used by the rough reflection.
  vec3 R = reflect(-V, N);
  float reflectionRoughness = waterReflectionRoughness(dist, footprint);
  if (roughSea > 0.0) reflectionRoughness += 0.32 * roughSea;
  reflectionRoughness *= 1.0 - 0.74 * marina;
  reflectionRoughness += 0.14 * oRain;
  vec3 skyRay = R;
  float blur = 0.004 + 0.55 * reflectionRoughness;
  skyRay.y = 0.5 * (R.y + sqrt(R.y * R.y + blur * blur));
  vec3 skyReflection = vec3(0.0);
  if (overcast < 1.0) {
    waterCloudShare = mix(WATER_SEA_CLOUD_SHARE, 1.0, max(calm, marina));
    vec3 sky = waterSkyRadiance(normalize(skyRay), L, ambient, ambient * 0.62);
    vec3 reflectedSky = waterFilteredSky(R, L, ambient, ambient * 0.62, sky, reflectionRoughness);
    waterCloudShare = 1.0;
    // At low sun a calm mirror retains the dim sky radiance directly.
    skyReflection = mix(waterMarineReflection(reflectedSky), reflectedSky, marina * twilight);
    // Keep the existing bank screen for tidal water outside tagged basins.
    float skyScreen = 1.0 - smoothstep(0.02, 0.52, skyRay.y);
    skyReflection *= 1.0 - 0.66 * screenedTwilight * skyScreen;
  }
  if (overcast > 0.0) {
    vec3 deckSky = stormSkyRadiance(normalize(skyRay), ambient, uFogColor);
    skyReflection = mix(skyReflection, waterMarineReflection(deckSky), overcast);
  }
  vec3 reflection = skyReflection;
  #if O_PLANAR > 0
  if (oPlanar > 0.0 && overcast < 1.0 && !below && dist < 1400.0) {
    vec4 clip = oReflectionMatrix * vec4(surface.x, oTide, surface.z, 1.0);
    if (clip.w > 0.0) {
      vec2 uv = clip.xy / clip.w * 0.5 + 0.5 + N.xz * (0.068 + wind * 0.045) * (1.0 - 0.60 * marina);
      vec2 edge = min(uv, 1.0 - uv);
      float fade = smoothstep(0.0, 0.16, min(edge.x, edge.y)) *
        (1.0 - smoothstep(240.0, 1400.0, dist)) * smoothstep(0.018, 0.13, nv) *
        (1.0 - smoothstep(8.0, 28.0, opticalDepth));
      if (fade > 0.0) reflection = mix(reflection,
        waterMarineReflection(textureLod(oReflection, clamp(uv, 0.0, 1.0), 40.0 * reflectionRoughness).rgb),
        fade * oPlanar * (1.0 - max(overcast, 0.98 * exposedStorm)) * (1.0 - 0.58 * marina * twilight));
    }
  }
  #endif
  vec3 H = normalize(V + L + vec3(0.0, 0.00001, 0.0));
  float nh = max(dot(N, H), 0.0);
  float rough = 0.025 + wind * (0.11 - 0.085 * calm) +
    clamp(uWetness, 0.0, 1.0) * 0.021 + min(0.065, footprint * 0.017);
  if (roughSea > 0.0) rough += 0.29 * roughSea;
  float glitter = seaFacetGlitter(N, H, nh, rough, windPoint, heading, oTime, footprint,
    below || light <= 0.0 ? 0.0 : exposedDetail);
  float highlight = glitter *
    (0.07 + 0.45 * fresnel) * light * sunReach * smoothstep(-0.05, 0.12, dot(N, L));
  vec2 foamUV = base + oOrigin - heading * mod(oTime, 1000.0) * 0.34;
  float foam = 0.0;
  float surfLace = 0.0;
  float surge = 0.0;
  float impulseShare = 0.0;
  bool cliffRange = vectorBank > 0.0 && vectorBank < ${CLIFF_IMPACT_REACH}.0 && dist < ${CLIFF_IMPACT_VIEW}.0;
  if (dist < 1800.0 || cliffRange) {
    vec2 surf = vec2(0.0);
    float rockDistance = 0.0;
    float foamFade = 1.0 - smoothstep(750.0, 1800.0, dist);
    float surfFade = foamFade;
    if ((coast.x > 0.0 && shore < SURF_REACH) || cliffRange) {
      vec4 breaker = vec4(cliffRange ? vectorBank : coast.x, coast.yz, coastProfile(rasterOccupancy));
      vec2 normal = exposedSurfNormal(base, breaker);
      if (dot(normal, normal) > 0.5) {
        float cliff = 0.0;
        if (cliffRange && breaker.z < 0.5) {
          // Read the backing ground even when the sea tile has no bathymetry.
          // At distance, look past the flattened foot of the coarse DEM.
          float coarse = smoothstep(750.0, 1200.0, dist);
          vec2 bank = coastEN(base - normal * (vectorBank + mix(12.0, 52.0, coarse)));
          CoastTile bankTile = coastTile(bank);
          vec4 backing = coastRaw(bankTile, coastOccupancy(bankTile));
          float rock = 1.0 - max(breaker.z, backing.z);
          float slope = max(breaker.y, backing.y);
          cliff = rock * smoothstep(0.24, 0.70, slope);
          breaker.yz = mix(breaker.yz, backing.yz, coarse);
          float cliffFade = 1.0 - smoothstep(1500.0, ${CLIFF_IMPACT_VIEW}.0, dist);
          surfFade = mix(surfFade, max(surfFade, cliffFade), smoothstep(0.05, 0.55, cliff));
          if (region.z > 0.5) surge = islandCliffSurge(base + oOrigin, oTime, vectorBank, slope, cliff, swell, footprint) * cliffFade;
        }
        float brokenCliffSurf = (1.0 - smoothstep(0.08, 0.45, roughSea)) *
          (1.0 - smoothstep(0.05, 0.55, region.y));
        surf = shoreFoam(base, breaker, swell, calm, region.z, normal, oWaveA[0].xy, footprint, cliff, brokenCliffSurf);
        if (max(cliff, rockShore(breaker)) > 0.0) rockDistance = breaker.x;
      }
    }
    float capStrength = wind * smoothstep(0.65, 2.2, swell) * smoothstep(14.0, 70.0, shore) *
      (1.0 - abs(coast.w)) * (1.0 - 0.97 * calm);
    float capCoverage = 0.0;
    if (capStrength > 0.0 && foamFade > 0.0) {
      if (exposedDetail < 1.0) capCoverage = windWhitecaps(windPoint, heading, oTime, footprint);
      if (exposedDetail > 0.0) capCoverage = mix(capCoverage,
        exposedSeaWhitecaps(windPoint, heading, oTime, footprint), exposedDetail);
      capCoverage *= capStrength;
    }
    float surfCoverage = clamp(surf.x + impulse.w, 0.0, 0.97);
    if (surfCoverage > 0.0) {
      impulseShare = impulse.w / max(0.000001, surf.x + impulse.w);
      float lace = surfPattern(foamUV, dx, dy, heading, surfCoverage, footprint,
        profile, calm, impulseShare, coast.z, exposedStorm, rockDistance, oTime);
      surfLace = lace * mix(surf.y, 1.0, impulseShare) * surfFade;
    }
    surfLace = max(surfLace, surge);
    foam = capCoverage * 0.60 * foamFade;
  }
  if (exposedStorm > 0.0 && !below && dist < 4700.0) {
    float stormCaps = oStormSea.y * stormFetch * smoothstep(12.0, 70.0, shore);
    float caps = stormWindFoam(windPoint, heading, oTime, footprint, stormCaps, oStormSea.z);
    foam = max(foam, caps * (1.0 - smoothstep(1850.0, 4700.0, dist)));
    float breaker = breakerHeight(swell, depth, shore, exposedStorm, stormFocus(region.y));
    if (breaker > 0.0) {
      float phase = breakerPhase(windPoint);
      float foamNoise = surfNoise(windPoint / vec2(12.0, 8.0) - heading * oTime * 0.12);
      foamNoise = mix(foamNoise, 0.5, smoothstep(2.0, 10.0, footprint));
      float crest = smoothstep(0.55, 0.96, cos(phase - 0.29));
      float spill = smoothstep(0.34, 0.88, cos(phase + 0.57));
      float coverage = smoothstep(0.65, 4.8, breaker) *
        (crest * mix(0.41, 0.96, foamNoise) + spill * (0.08 + 0.42 * foamNoise));
      float foamAtLip = foamStrands(foamUV, dx, dy, BREAKER_HEADING, min(0.96, coverage), footprint);
      foam = max(foam, foamAtLip * (1.0 - smoothstep(760.0, 1350.0, dist)));
    }
  }
  float foamOvercast = exposedStorm * smoothstep(0.45, 0.86, uCloudCover);
  float stormFill = dot(ambient, STORM_LUMINANCE) * mix(2.02, 4.54, smoothstep(-0.055, 0.10, L.y));
  float foamFill = mix(0.14 * diffuseFill + 0.60 * solarFill, stormFill, smoothstep(0.18, 0.78, foamOvercast));
  vec3 foamLight = vec3(0.79, 0.85, 0.84) * (ambient * 0.55 + vec3(foamFill) + uSunColor * light * 0.095);
  if (foamOvercast > 0.0) foamLight *= 1.0 - 0.25 * foamOvercast;
  // Only the share above the existing wind and storm caps is shoreline foam.
  float shoreLace = max(0.0, surfLace - foam) * (1.0 - impulseShare);
  foam = max(foam, surfLace);
  vec3 color = mix(body, reflection, fresnel) + uSunColor * highlight;
  // A tidal dock can use the calibrated river optics in clear weather.
  // Under the deck keep its weather-lit marine reflection and haze.
  float tidalWeight = tidal.y * (1.0 - max(marina, overcast));
  if (!below && tidalWeight > 0.0) {
    vec3 riverNormal = normalize(vec3(-detail.x, 1.0, -detail.y));
    vec3 river = waterRadiance(tidal.x, opticalDepth, riverNormal, V, L,
      uSunColor, ambient, uFogColor, light * sunReach, day, wind, riverFootprint,
      waterEstuarySky(tidal.x, en.x), reflectionRoughness);
    RiverField channel = riverField(en, tidal.x);
    if (channel.weight > 0.0) {
      vec3 current = riverCurrent(channel, oTime, footprint);
      vec2 slope = 0.66 * detail + (current.xy + riverWake(en, oTime, footprint)) * vec2(1.0, -1.0);
      vec3 channelNormal = normalize(vec3(-slope.x, 1.0, -slope.y));
      RiverLight channelLight = urbanRiverLight(tidal.x, opticalDepth, surface, channelNormal, V, L,
        uSunColor, ambient, uFogColor, light * sunReach, day, wind, footprint, dist, current.z);
      river = mix(river, riverColor(channelLight), channel.weight);
    }
    color = mix(color, river, tidalWeight);
  }
  vec3 marinaGlitter = vec3(0.0);
  float estuaryGlitter = 0.0;
  if (!below && height > 0.06 && height < ${ESTUARY_LIGHT_END}.0 && uNight > ${MARINA_LAMP_START} &&
      oPreset < 0.0 && tidal.x == ${WATER_PROFILE.TAGUS}.0 && coastProfile(rasterOccupancy) <= 0.0) {
    estuaryGlitter = (1.0 - smoothstep(${ESTUARY_LIGHT_FULL}.0, ${ESTUARY_LIGHT_END}.0, height)) * smoothstep(0.06, 0.24, tidal.y);
  }
  if ((marina > 0.0 || estuaryGlitter > 0.0) && oMarinaLightCount > 0.0) {
    marinaGlitter = marinaLampGlitter(base, ray, dx, dy, fresnel, coastProfile(rasterOccupancy) > 0.0, marina, estuaryGlitter);
  }
  #if O_PLANAR > 0
  if (estuaryGlitter > 0.0) marinaGlitter += estuaryShoreGlitter(base, ray, detail, fresnel, dist,
    estuaryGlitter * smoothstep(${MARINA_LAMP_START}, 0.97, uNight));
  #endif
  color += marinaGlitter;
  float tidalFoam = 1.0 - smoothstep(0.10, 0.65, tidal.y);
  float foamStrength = max(tidalFoam, clamp(impulse.w, 0.0, 1.0));
  color = mix(color, foamLight, foam * 0.91 * foamStrength);
  if (shoreTwilight > 0.0 && shoreLace > 0.0) {
    vec3 twilightFoam = vec3(0.79, 0.85, 0.84) * shoreLight;
    color += (twilightFoam - foamLight) * (shoreLace * 0.91 * foamStrength * shoreTwilight);
  }
  if (below) {
    float windowAmount = smoothstep(0.61, 0.73, nv);
    color = mix(deep * 1.25 + vec3(0.005, 0.012, 0.012), reflection * 0.70, windowAmount);
    color = mix(color, foamLight * 0.49, foam * 0.60);
  }
  vec3 fogColor = waterMarineFog(skyReflection, ambient);
  vec3 deckAir = stormSeaAir(uFogColor);
  color = waterAtmosphere(color, -V, dist, surface, cameraPosition, uSunDir,
    fogColor, uFogDensity, tAerialPerspective, oAerialEnabled, oFogHeight, vec4(deckAir, overcast));
  if (horizonAir > 0.0) {
    vec3 horizonColor = deckAir;
    if (overcast < 1.0) {
      vec3 clearHorizon = seaSkyHorizon(-V, cameraPosition.y, uFogDensity, oFogHeight);
      horizonColor = mix(clearHorizon, deckAir, overcast);
    }
    color = mix(color, horizonColor, horizonAir);
  }
  #ifdef O_SKY_CHUNKS
  if (!below && seaDip < 0.0 && uWaterSkyView > 0.5) {
    float belowDip = seaDip - ray.y;
    float haze = seaLowSunHaze(dist, belowDip, height, L.y, max(overcast, exposedStorm));
    if (haze > 0.0) {
      vec3 horizon = seaSkyAboveTangent(ray, seaDip, cameraPosition.y, uFogDensity, oFogHeight);
      color = mix(color, horizon, haze);
    }
  }
  #endif
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const sprayVertex = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
${commonGLSL}
${sprayLightGLSL}
uniform float oPointScale, oSprayRadius;
varying float vOpacity, vSeed;
void main() {
  vec3 p = (modelMatrix * vec4(position, 1.0)).xyz;
  vec2 seed = floor((p.xz + oOrigin) / 4.0 + 0.1);
  float random = hashOcean(seed);
  p.xz += vec2(hashOcean(seed + 11.0), hashOcean(seed + 71.0)) * 3.8;
  vec4 coast = coastAt(p.xz);
  vSeed = random;
  vOpacity = 0.0;
  vSprayLight = vec3(0.0);
  gl_PointSize = 1.0;
  gl_Position = vec4(2.0, 0.0, 0.0, 1.0);
  float edge = max(abs(position.x), abs(position.z));
  float sprayWindow = 1.0 - smoothstep(oSprayRadius - 18.0, oSprayRadius - 2.0, edge);
  if (sprayWindow > 0.0 && coast.x > 0.0 && coast.x < 108.0 && surfExposure(p.xz, coast) > 0.0) {
    vec4 region = seaRegion(p.xz);
    region.x = seaEstuary(region.x, coast.w);
    float rock = rockShore(coast) * (1.0 - smoothstep(5.0, 26.0, coast.x));
    float depth = seaDepth(coast.x, coast.y, coast.z);
    float swell = seaSwell(region, coast.w) * (1.0 - 0.88 * region.x);
    float phase = shoreCarrier(p.xz, coast.x);
    float age = fract((phase - 1.25) / TAU_OCEAN) * SURF_PERIOD;
    float life = 0.50 + 0.98 * random + rock * 0.52;
    float beachBreak = coast.z * smoothstep(0.22, 0.62, depth) *
      (1.0 - smoothstep(0.52, 1.38, depth / max(swell, 0.3)));
    if (max(rock, beachBreak) > 0.10 && age < life && random > 0.37 && swell > 0.58) {
      vec2 grad = vec2(coastAt(p.xz + vec2(2.0, 0.0)).x, coastAt(p.xz + vec2(0.0, 2.0)).x) - coast.x;
      vec2 towardLand = -grad / max(0.1, length(grad));
      p.xz += towardLand * (age * (0.8 + 1.6 * random)) +
        windDirection() * uWindSpeed * (age * age * 0.06);
      float rise = max(0.0, age * (2.6 + random * min(swell, 7.0) + 4.8 * rock) - 4.4 * age * age);
      p.y = oTide + 0.22 + rise + shoreHeight(p.xz, coast, swell, region.x);
      vec4 view = viewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * view;
      float width = (0.16 + 0.66 * age) * (0.7 + random * 0.66 + rock * 0.54);
      vSprayLight = sprayLight(p, width);
      gl_PointSize = clamp(width * oPointScale / max(-view.z, 1.0), 1.0, 40.0);
      vOpacity = smoothstep(0.0, 0.09, age) * (1.0 - smoothstep(0.45 * life, life, age)) *
        smoothstep(0.58, mix(2.35, 1.35, rock), swell) * max(rock, beachBreak) *
        sprayWindow * (1.0 - smoothstep(48.0, 95.0, length(p.xz - cameraPosition.xz)));
    }
  }
  #include <logdepthbuf_vertex>
}
`;

export const stormSprayVertex = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
${commonGLSL}
${stormSeaGLSL}
${swellGeometryGLSL}
${sprayLightGLSL}
uniform float oPointScale, oStormSprayStep, oStormSprayRadius;
varying float vOpacity, vSeed;
void main() {
  vec3 p = (modelMatrix * vec4(position, 1.0)).xyz;
  vec2 seed = floor((p.xz + oOrigin) / oStormSprayStep + 0.1);
  float random = hashOcean(seed + 83.0);
  p.xz += (vec2(hashOcean(seed + 19.0), hashOcean(seed + 53.0)) - 0.5) * oStormSprayStep * 0.94;
  vec2 metres = p.xz + oOrigin;
  float dist = length(p - cameraPosition);
  float visibility = (1.0 - smoothstep(oStormSprayRadius - 125.0, oStormSprayRadius - 25.0, dist)) *
    (1.0 - smoothstep(oStormSprayRadius - 60.0, oStormSprayRadius - 14.0, max(abs(position.x), abs(position.z))));
  vSeed = random;
  vOpacity = 0.0;
  vSprayLight = vec3(0.0);
  gl_PointSize = 1.0;
  gl_Position = vec4(2.0, 0.0, 0.0, 1.0);
  if (visibility > 0.0) {
    vec4 coast = coastAt(p.xz), region = seaRegion(p.xz);
    region.x = seaEstuary(region.x, coast.w);
    float exposed = stormExposure(max(region.x, coast.w));
    if (coast.x > 32.0 && exposed > 0.0) {
      float swell = seaSwell(region, coast.w);
      float depth = seaDepth(coast.x, coast.y, coast.z);
      float breaker = breakerHeight(swell, depth, coast.x, oStormSea.x * exposed, stormFocus(region.y));
      float focused = smoothstep(2.2, 8.5, breaker);
      float phase = breakerPhase(metres);
      // Falling phase crosses the leading lip first. Offshore events start
      // later and thinner, when the dominant wind-driven crest passes.
      float offshorePhase = oWaveA[0].z * dot(p.xz, oWaveA[0].xy) + oWaveB[0].z;
      float age = fract(mix(1.57 - offshorePhase, 0.54 - phase, step(1.9, breaker)) / TAU_OCEAN) * SURF_PERIOD;
      float life = mix(0.72, 2.4, focused) * (0.66 + random * 0.68);
      if (age < life && random > mix(0.73, 0.13, focused)) {
        // Anchor at the passing lip, from which the particles drift downwind.
        float launch = age * (TAU_OCEAN / SURF_PERIOD);
        float spacing = max(2.5, exp2(floor(log2(max(1.0, dist / 50.0)))) * 2.5);
        float background = 1.0 - 0.78 * breaker / max(0.3, swell) * (1.0 - smoothstep(28.0, 54.0, spacing));
        vec3 displacement, normal;
        longWaveSurface(p.xz, spacing, coast.x, longWaveAmplitude(coast.x, depth, swell, region.x) *
          background, displacement, normal);
        float lip = breakerSurface(metres, breaker, spacing, phase + launch).x;
        vec2 drift = windDirection() * (uWindSpeed * age * (0.27 + 0.34 * age));
        p.xz += drift + BREAKER_HEADING * (focused * age * 5.0);
        float rise = age * mix(2.1 + 1.9 * random, 7.5 + 6.5 * random, focused) - 2.9 * age * age;
        p.y = oTide + lip + displacement.y + 0.4 + max(0.0, rise);
        vec4 view = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * view;
        float width = mix(1.1 + 2.1 * age, 2.2 + 5.4 * age, focused) * (0.80 + 0.50 * random);
        vSprayLight = sprayLight(p, width);
        gl_PointSize = clamp(width * oPointScale / max(-view.z, 1.0), 1.0, 62.0);
        vOpacity = visibility * exposed * oStormSea.z * smoothstep(2.1, 5.7, swell) *
          smoothstep(0.0, 0.15, age) * (1.0 - smoothstep(life * 0.46, life, age)) *
          (0.60 + 0.40 * focused) * exp(-uFogDensity * dist * 1.7);
      }
    }
  }
  #include <logdepthbuf_vertex>
}
`;

export const sprayFragment = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec3 vSprayLight;
varying float vOpacity, vSeed;
void main() {
  if (vOpacity <= 0.001) discard;
  #include <logdepthbuf_fragment>
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float edge = max(0.0, 1.0 - dot(q, q));
  float ridge = q.y + (vSeed - 0.5) * (0.50 * q.x - 0.32);
  float density = max(0.0, 1.0 - (0.46 * q.x * q.x + 2.7 * ridge * ridge));
  float alpha = vOpacity * edge * edge * (0.13 + 0.38 * density);
  gl_FragColor = vec4(vSprayLight, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const underwaterVertex = /* glsl */ `
varying vec2 vUVWater;
void main() {
  vUVWater = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const underwaterFragment = /* glsl */ `
uniform sampler2D oSceneDepth;
uniform mat4 oInverseProjection, oInverseView;
uniform float oEyeWater, oTime, oTurbidity, oCameraFar, oReverseDepth, uNight;
uniform vec3 uSunColor, uSkyAmbient;
varying vec2 vUVWater;
void main() {
  vec2 ndc = vUVWater * 2.0 - 1.0;
  float depth = texture(oSceneDepth, vUVWater).r;
  depth = mix(depth, 1.0 - depth, oReverseDepth);
  vec4 ray = oInverseProjection * vec4(ndc, 0.0, 1.0);
  vec3 viewDir = normalize(ray.xyz);
  vec3 dir = normalize((oInverseView * vec4(viewDir, 0.0)).xyz);
  float below = oEyeWater - cameraPosition.y;
  float lens = mix(step(0.0, below), smoothstep(-0.009, 0.009, below - dir.y * 0.06),
    1.0 - smoothstep(0.015, 0.045, abs(below)));
  if (lens < 0.001) discard;
  float distanceM = 110.0;
  if (depth < 0.99999) {
    #ifdef USE_LOGDEPTHBUF
      distanceM = (exp2(depth * log2(oCameraFar + 1.0)) - 1.0) / max(-viewDir.z, 0.0001);
    #else
      vec4 fromEye = oInverseProjection * vec4(ndc, depth * 2.0 - 1.0, 1.0);
      distanceM = length(fromEye.xyz) / max(abs(fromEye.w), 0.00001);
    #endif
  }
  if (dir.y > 0.0001) distanceM = min(distanceM, max(0.06, below) / dir.y + 0.16);
  float scatter = 1.0 - exp(-max(0.0, distanceM) * mix(0.095, 0.19, oTurbidity));
  float skyward = smoothstep(-0.22, 0.95, dir.y);
  vec3 cool = mix(vec3(0.014, 0.061, 0.087), vec3(0.052, 0.18, 0.20), skyward);
  vec3 green = mix(vec3(0.025, 0.072, 0.054), vec3(0.10, 0.18, 0.11), skyward);
  vec2 q = dir.xz / max(0.24, dir.y + 0.38);
  float shafts = pow(max(0.0, cos(q.x * 26.0 + q.y * 13.0 + sin(q.y * 8.0) + oTime * 0.7)), 5.0);
  vec3 color = mix(cool, green, oTurbidity) * exp(-max(0.0, below) * 0.039) *
    (uSkyAmbient * 0.40 + 0.3 + 0.7 * (1.0 - uNight));
  color += shafts * skyward * smoothstep(0.1, 2.0, below) * uSunColor * (1.0 - uNight) * 0.047;
  gl_FragColor = vec4(color, lens * scatter);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
