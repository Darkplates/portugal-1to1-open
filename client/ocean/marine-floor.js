import { coastGLSL } from './atlas.js';
import { DEEP_WATER } from './depth.js';
import { makeGrid } from './grid.js';
import { seaDepthProjectionGLSL, seaViewGLSL } from './horizon.js';

export const MARINE_FLOOR_Z = -DEEP_WATER - 1;
// Linear equivalent of the ground bitmap's LC.SEA base pigment.
export const MARINE_FLOOR_COLOR = /* glsl */ 'vec3(0.019, 0.095, 0.119)';

export function marineFloorGrid() {
  return makeGrid({ cells: 4, step: 6400 });
}

export const marineFloorVertex = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute float aSpacing;
varying vec4 vMarineFloor;
void main() {
  if (aSpacing < 0.0) {
    vMarineFloor = vec4(position, 0.0);
    gl_Position = projectionMatrix * viewMatrix * vMarineFloor;
    #ifdef USE_REVERSEDEPTHBUF
      gl_Position.z = 0.0;
    #else
      gl_Position.z = gl_Position.w;
    #endif
  } else {
    vec3 world = (modelMatrix * vec4(position, 1.0)).xyz;
    vMarineFloor = vec4(world, 1.0);
    gl_Position = projectionMatrix * viewMatrix * vMarineFloor;
  }
  #include <logdepthbuf_vertex>
}
`;

export const marineFloorFragment = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
${coastGLSL}
${seaViewGLSL}
${seaDepthProjectionGLSL}
uniform float uNight, oTide;
varying vec4 vMarineFloor;
void main() {
  vec2 p;
  vec3 ray;
  float distanceToFloor = 0.0;
  // Above water, classify the ray at sea level so a wet floor point
  // farther along the ray cannot fill a dry cell in front of it.
  float height = cameraPosition.y - oTide;
  if (height > 0.0) {
    ray = normalize(seaViewVector(vMarineFloor));
    vec2 seaRay = seaViewHit(height, ray);
    // Keep the opaque floor inside the part of the sea that still has body
    // colour. The sky/sea fade then owns the tangent, even at depth precision
    // limits or when the two grids rasterize different triangles there.
    if (seaRay.x <= 0.0 || seaHorizonAir(ray, seaRay.y) > 0.0) discard;
    float flatDistance = height / -ray.y;
    float distanceToSea = mix(flatDistance, seaRay.x, seaCurvature(flatDistance));
    p = cameraPosition.xz + ray.xz * distanceToSea;
    // Keep the bed below the curved surface along this ray. Flat hardware
    // depth can put the bed in front of it even when both draws cover here.
    distanceToFloor = distanceToSea + (oTide - ${MARINE_FLOOR_Z}.0) / -ray.y;
  } else {
    p = vMarineFloor.xz / max(vMarineFloor.w, 0.000001);
  }
  CoastTile tile = coastTile(coastEN(p));
  if (coastSurfaceOccupancy(coastOccupancy(tile), coastVectorDistance(tile)) < 0.5) discard;
  #include <logdepthbuf_fragment>
  #ifdef USE_LOGDEPTHBUF
    if (height <= 0.0) {
      float viewDepth = 1.0 / max(1e-12, vMarineFloor.w * gl_FragCoord.w);
      gl_FragDepth = min(1.0, log2(1.0 + viewDepth) * logDepthBufFC * 0.5);
    } else gl_FragDepth = seaProjectedDepth(ray, distanceToFloor);
  #else
    gl_FragDepth = height > 0.0 ? seaProjectedDepth(ray, distanceToFloor) : gl_FragCoord.z;
  #endif
  gl_FragColor = vec4(${MARINE_FLOOR_COLOR} * mix(0.75, 0.13, uNight), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
