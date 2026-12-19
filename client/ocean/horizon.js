import { smooth } from './regions.js';

// Match the reference radius in the sky atmosphere and display shaders.
export const SKY_GROUND_RADIUS = 6_360_000;

const HAZE_RANGE = [1800, 6200];
const HAZE_ANGLE = [0.018, 0.058];
const HAZE_ALTITUDE = [220, 650];
const HAZE_DAWN = [0.015, 0.09];
const HAZE_DAY = [0.18, 0.30];
const HAZE_STORM = [0.02, 0.32];
const edges = ([a, b]) => [a, b].map(value => value.toFixed(3)).join(', ');

/** Extra clear-air convergence for long rays over the low-sun sea. */
export function seaLowSunHazeWeight(distance, belowDip, height, sunY, storm) {
  return smooth(...HAZE_RANGE, distance) * (1 - smooth(...HAZE_ANGLE, belowDip)) *
    (1 - smooth(...HAZE_ALTITUDE, height)) * smooth(...HAZE_DAWN, sunY) * (1 - smooth(...HAZE_DAY, sunY)) *
    (1 - smooth(...HAZE_STORM, storm));
}

export function seaHorizon(height) {
  const h = Math.max(0, height);
  const distance = Math.sqrt(h * (2 * SKY_GROUND_RADIUS + h));
  return { distance, sinDip: -distance / (SKY_GROUND_RADIUS + h) };
}

/** Near ray/sphere intersection, in metres along a unit view ray. */
export function seaHorizonDistance(height, rayY) {
  const h = Math.max(0, height);
  const { distance } = seaHorizon(h);
  const along = -(SKY_GROUND_RADIUS + h) * rayY;
  if (along < distance) return Infinity;
  if (h === 0) return 0;
  return distance * distance / (along + Math.sqrt(Math.max(0, along * along - distance * distance)));
}

export const seaHorizonGLSL = /* glsl */ `
const float SEA_RADIUS = ${SKY_GROUND_RADIUS}.0;
vec2 seaHorizonRay(float height, float rayY) {
  float radius = SEA_RADIUS + height;
  float tangent2 = height * (2.0 * SEA_RADIUS + height);
  float along = -radius * rayY;
  float dip = -sqrt(tangent2) / radius;
  if (rayY > dip) return vec2(0.0, dip);
  // The equivalent quadratic subtraction loses precision on steeper rays.
  return vec2(tangent2 / max(0.001, along + sqrt(max(0.0, along * along - tangent2))), dip);
}
`;

export const seaViewGLSL = /* glsl */ `
${seaHorizonGLSL}
#ifdef O_SKY_CHUNKS
float seaFoggedHorizonOpacity(vec3 ray, float height, float distance, float density, float scaleHeight);
#endif
// Homogeneous eye-to-point vector. This also handles the projective ring,
// whose world coordinate has w=0 and therefore no camera translation.
vec3 seaViewVector(vec4 point) {
  return point.xyz - cameraPosition * point.w;
}
vec2 seaViewHit(float height, vec3 ray) {
  return seaHorizonRay(max(0.25, height), ray.y);
}
float seaCurvature(float distanceToPlane) {
  return smoothstep(1000.0, 1800.0, distanceToPlane);
}
float seaHorizonAir(vec3 ray, float dip) {
  float clear = 1.0 - smoothstep(0.0, max(0.00012, -0.5 * dip), dip - ray.y);
  #ifdef O_SKY_CHUNKS
  float bank = portugalFogBank(uFogDensity);
  if (bank > 0.0) {
    float distance = seaViewHit(cameraPosition.y-oTide,ray).x;
    float fog = seaFoggedHorizonOpacity(ray,cameraPosition.y,distance,uFogDensity,oFogHeight);
    return mix(clear,fog,bank);
  }
  #endif
  return clear;
}
`;

// Shared by the surface and its underlay. Both must write depth in the
// curved view even though their triangles are projected from flat grids.
export const seaDepthProjectionGLSL = /* glsl */ `
uniform vec2 oDepthProjection;
float seaProjectedDepth(vec3 ray, float distanceToHit) {
  float viewDepth = max(0.001, -(viewMatrix * vec4(ray * distanceToHit, 0.0)).z);
  #ifdef USE_LOGDEPTHBUF
    return min(1.0, log2(1.0 + viewDepth) * logDepthBufFC * 0.5);
  #elif defined(USE_REVERSEDEPTHBUF)
    return clamp(-oDepthProjection.x + oDepthProjection.y / viewDepth, 0.0, 1.0);
  #else
    return clamp(0.5 * (1.0 - oDepthProjection.x + oDepthProjection.y / viewDepth), 0.0, 1.0);
  #endif
}
`;

export const seaHorizonColourGLSL = /* glsl */ `
uniform float oFogBase;
#ifdef O_SKY_CHUNKS
float seaFoggedHorizonOpacity(vec3 ray, float height, float distance, float density, float scaleHeight) {
  vec3 eye = vec3(0.0,height-oFogBase,0.0);
  return portugalLocalFog(eye,eye+ray*distance,density,scaleHeight);
}
#endif
vec3 seaSkyHorizon(vec3 ray, float height, float density, float scaleHeight, float fogScale) {
  #ifdef O_SKY_CHUNKS
  if (uWaterSkyView > 0.5) {
    // In a bank, seaHorizonAir integrates the path to the sea hit and
    // supplies the blend weight. Use the same source colour as the terrain.
    float bank = portugalFogBank(density);
    if (bank >= 1.0) return uFogColor;
    // The view LUT already integrates the whole column along this ray.
    // Keep the fair-weather horizon tint as the dense fog bank lifts.
    vec3 air = portugalSkyDecode(texture2D(tWaterSkyView, portugalSkyAngles(ray, uSunDir)).rgb);
    vec3 color = air + mix(vec3(0.006,0.008,0.013), vec3(0.0015,0.003,0.009), max(0.0, ray.y)) * uNight;
    float haze = seaFoggedHorizonOpacity(ray,height,6300.0,density*fogScale,scaleHeight);
    float veil = haze * (0.86 - 0.48 * smoothstep(0.0, 0.35, ray.y));
    return mix(color, uFogColor, mix(veil,1.0,bank));
  }
  #endif
  return uFogColor;
}
vec3 seaSkyHorizon(vec3 ray, float height, float density, float scaleHeight) {
  return seaSkyHorizon(ray, height, density, scaleHeight, 1.0);
}
// The signed sky LUT below tangency includes rays that terminate on the ground.
// The limiting water radiance converges to the air just above tangency, at the
// same azimuth. Its low-sun band spans the kilometres of air before the tangent.
float seaLowSunHaze(float distanceToSea, float belowDip, float height, float sunY, float storm) {
  return smoothstep(${edges(HAZE_RANGE)}, distanceToSea) *
    (1.0 - smoothstep(${edges(HAZE_ANGLE)}, belowDip)) *
    (1.0 - smoothstep(${edges(HAZE_ALTITUDE)}, height)) *
    smoothstep(${edges(HAZE_DAWN)}, sunY) * (1.0 - smoothstep(${edges(HAZE_DAY)}, sunY)) *
    (1.0 - smoothstep(${edges(HAZE_STORM)}, storm));
}
vec3 seaSkyAboveTangent(vec3 ray, float dip, float height, float density, float scaleHeight) {
  float elevation = dip + clamp(0.48 * (dip - ray.y), 0.0015, 0.012);
  vec2 azimuth = normalize(ray.xz) * sqrt(1.0 - elevation * elevation);
  vec3 airRay = vec3(azimuth.x, elevation, azimuth.y);
  // Match Sky's fair-air fog. The LUT already accounts for the clear air column.
  float fogScale = mix(0.30, 1.0, max(uNight, smoothstep(0.000035, 0.00029, density)));
  return seaSkyHorizon(airRay, height, density, scaleHeight, fogScale);
}
`;
