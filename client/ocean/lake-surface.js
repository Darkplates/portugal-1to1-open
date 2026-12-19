import { LAKE_REFLECTION_RANGE } from './lake-planes.js';
import { lakePigmentsGLSL, WATER_PROFILE as P } from './water-optics.js';

export const lakeSurfaceGLSL = /* glsl */ `
uniform vec3 uLakePlane; // elevation, palette family, capture enabled
${lakePigmentsGLSL}

bool waterIsLake(float profile) {
  return abs(profile - ${P.RESERVOIR}.0) < 0.5 || (profile > ${P.CRATER - 0.5} && profile < ${P.ALTO_LINDOSO + 0.5});
}

float pumiceShelf(vec2 p, vec2 start, vec2 end) {
  vec2 axis = end - start;
  vec2 delta = p - start;
  return length(delta - axis * clamp(dot(delta, axis) / dot(axis, axis), 0.0, 1.0));
}

vec3 lakeLight(float profile, float depth, vec2 p, vec3 point, vec3 N, vec3 V, vec3 L,
    vec3 sunColor, vec3 ambient, vec3 fog, float light, float day, float wind, float footprint, float range) {
  waterWeatherNormal = N;
  vec3 pigment = waterLakePigment(profile, depth);
  if (abs(profile - ${P.FOGO}.0) < 0.5) {
    // Wet-side colour at the two mapped pumice beaches (shore chords in zone metres).
    float distanceM = min(pumiceShelf(p, vec2(-7210.0, 23800.0), vec2(-7050.0, 23975.0)),
      pumiceShelf(p, vec2(-6367.0, 22984.0), vec2(-6358.0, 23076.0)));
    pigment = mix(pigment, vec3(0.25, 0.32, 0.21), 0.73 * (1.0 - smoothstep(3.0, 31.0, distanceM)));
  }
  vec3 body = waterBodyLight(pigment, ambient, sunColor, L.y, light, day);
  vec3 R = reflect(-V, N);
  float roughness = waterReflectionRoughness(range, footprint);
  vec3 sky = waterSkyRadiance(R, L, ambient, fog);
  vec3 reflection = waterRiverReflection(waterFilteredSky(R, L, ambient, fog, sky, roughness));
  // The unresolved sky lobe is mixed with low-contrast, water-coloured reflections of the banks.
  if (abs(profile - ${P.VERDE}.0) < 0.5 || abs(profile - ${P.FURNAS}.0) < 0.5) {
    reflection *= mix(vec3(1.0), pigment / max(pigment.r, max(pigment.g, pigment.b)), 0.40);
  }
  vec3 banks = ambient * mix(vec3(0.039, 0.045, 0.037), vec3(0.145, 0.173, 0.125), day);
  reflection = mix(banks, reflection, smoothstep(-0.02, 0.33, R.y));
  float family = abs(profile - ${P.VERDE}.0) < 0.5 ? ${P.AZUL}.0 : profile;
  if (uLakePlane.z > 0.5 && abs(family - uLakePlane.y) < 0.5 && range < ${LAKE_REFLECTION_RANGE}.0) {
    float weight = (1.0 - smoothstep(580.0, ${LAKE_REFLECTION_RANGE}.0, range)) *
      (1.0 - smoothstep(0.65, 6.0, abs(point.y - uLakePlane.x)));
    vec4 capture = waterPlaneReflection(point, N, uLakePlane.x, wind, roughness, weight);
    reflection = reflection * (1.0 - capture.a) + capture.rgb;
  }
  return mix(body, reflection, waterFresnel(dot(N, V))) +
    sunColor * waterDirectGlitter(N, V, L, light, wind, footprint);
}
`;
