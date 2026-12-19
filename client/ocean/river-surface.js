import { RIVER_SEGMENTS } from './river-reaches.js';
import { WATER_PROFILE } from './water-optics.js';

export const MAX_RIVER_WAKES = 4;

export const riverSurfaceGLSL = /* glsl */ `
uniform vec4 uRiverReach, uRiverSegments[${RIVER_SEGMENTS}];
uniform vec4 uRiverWakes[${MAX_RIVER_WAKES}];
uniform int uRiverWakeCount;
uniform sampler2D uRiverTexture;
uniform mat4 uRiverMatrix;
uniform float uRiverPlanar;

struct RiverField { vec2 downstream; vec2 metres; float weight; };

RiverField riverField(vec2 en, float profile) {
  RiverField field = RiverField(vec2(0.0), vec2(0.0), 0.0);
  if (uRiverReach.x < 0.5 || abs(profile - uRiverReach.y) > 0.5) return field;
  float nearest = uRiverReach.z + 125.0;
  float along = 0.0;
  vec2 heading = vec2(0.0);
  for (int i = 0; i < ${RIVER_SEGMENTS}; ++i) {
    if (float(i) >= uRiverReach.x) break;
    vec4 segment = uRiverSegments[i];
    vec2 delta = en - segment.xy;
    float segmentLength = length(segment.zw);
    vec2 tangent = segment.zw / segmentLength;
    float t = clamp(dot(delta, tangent), 0.0, segmentLength);
    float distanceMetres = length(delta - tangent * t);
    if (distanceMetres < nearest) {
      nearest = distanceMetres;
      field.metres = vec2(along + t, sign(dot(delta, vec2(-tangent.y, tangent.x))) * distanceMetres);
    }
    along += segmentLength;
    // Blend nearby tangents around meanders without flipping the flow at segment joins.
    heading += tangent * (1.0 - smoothstep(uRiverReach.z, uRiverReach.z + 125.0, distanceMetres));
  }
  field.weight = 1.0 - smoothstep(uRiverReach.z, uRiverReach.z + 125.0, nearest);
  if (dot(heading, heading) > 0.00001) field.downstream = normalize(heading);
  return field;
}

vec3 riverCurrent(RiverField field, float time, float footprint) {
  vec2 across = vec2(-field.downstream.y, field.downstream.x);
  // Advect the phase of each streak at 0.65 m/s downstream.
  vec2 metres = field.metres - vec2(0.65 * time, 0.0);
  vec2 a = vec2(0.55, 2.4), b = vec2(0.85, -4.1);
  float p = dot(metres, a), q = dot(metres, b);
  float filterA = 1.0 - smoothstep(0.4, 1.5, footprint);
  float filterB = 1.0 - smoothstep(0.22, 0.95, footprint);
  vec2 slope = a * (0.012 * cos(p) * filterA) + b * (0.004 * cos(q) * filterB);
  return vec3(field.downstream * slope.x + across * slope.y,
    0.052 * sin(p) * filterA + 0.023 * sin(q) * filterB);
}

vec2 riverWake(vec2 en, float time, float footprint) {
  vec2 slope = vec2(0.0);
  for (int i = 0; i < ${MAX_RIVER_WAKES}; ++i) {
    if (i >= uRiverWakeCount) break;
    vec4 wake = uRiverWakes[i];
    vec2 across = vec2(-wake.w, wake.z), delta = en - wake.xy;
    float behind = -dot(delta, wake.zw);
    if (behind < 0.0 || behind > 75.0) continue;
    float side = dot(delta, across);
    float arm = abs(side) - behind * 0.30;
    float edge = 1.0 - smoothstep(0.2, 2.8 + 0.025 * behind, abs(arm));
    float envelope = edge * smoothstep(0.0, 4.0, behind) * (1.0 - smoothstep(12.0, 75.0, behind));
    slope += across * sign(side) * cos(arm * 2.6 - behind * 0.39 + 3.8 * time) * envelope * 0.14;
  }
  return slope * (1.0 - smoothstep(0.3, 1.4, footprint));
}

struct RiverLight { vec3 body; vec3 sky; vec3 planar; vec3 glitter; float fresnel; };

vec4 waterPlaneReflection(vec3 point, vec3 N, float height, float wind, float roughness, float weight) {
  if (weight <= 0.0) return vec4(0.0);
  vec4 clip = uRiverMatrix * vec4(point.x, height, point.z, 1.0);
  if (clip.w <= 0.0) return vec4(0.0);
  vec2 uv = clip.xy / clip.w * 0.5 + 0.5 + N.xz * (0.075 + wind * 0.065);
  vec2 edge = min(uv, 1.0 - uv);
  weight *= 0.88 * smoothstep(0.003, 0.075, min(edge.x, edge.y));
  if (weight <= 0.0) return vec4(0.0);
  vec3 captured = textureLod(uRiverTexture, uv, 0.25 + 36.0 * roughness).rgb;
  return vec4(waterMarineReflection(captured) * weight, weight);
}

RiverLight urbanRiverLight(float profile, float depth, vec3 point, vec3 N, vec3 V, vec3 L,
    vec3 sunColor, vec3 ambient, vec3 fog, float light, float day, float wind, float footprint,
    float range, float streak) {
  waterWeatherNormal = N;
  float fresnel = waterFresnel(dot(N, V));
  vec3 R = reflect(-V, N);
  vec3 sky = waterSkyRadiance(R, L, ambient, fog);
  bool coimbra = abs(profile - ${WATER_PROFILE.MONDEGO}.0) < 0.5;
  float roughness = waterReflectionRoughness(range, footprint) * (coimbra ? 0.42 : 1.0);
  sky = waterRiverReflection(waterFilteredSky(R, L, ambient, fog, sky, roughness));
  float deep = smoothstep(1.0, 8.0, depth);
  vec3 pigment = coimbra ? mix(vec3(0.054, 0.057, 0.030), vec3(0.021, 0.027, 0.015), deep) :
    mix(waterPigment(profile, depth), vec3(0.026, 0.043, 0.036), deep);
  vec3 body = waterBodyLight(pigment, ambient, sunColor, L.y, light, day) * (1.0 + streak);
  vec3 planar = vec3(0.0);
  float planarEnd = coimbra ? 1400.0 : 900.0;
  if (uRiverPlanar > 0.5 && range < planarEnd) {
    float weight = (1.0 - smoothstep(coimbra ? 620.0 : 360.0, planarEnd, range)) *
      (1.0 - smoothstep(coimbra ? 0.85 : 0.35, coimbra ? 3.2 : 2.5, abs(point.y - uRiverReach.w)));
    vec4 captured = waterPlaneReflection(point, N, uRiverReach.w, wind, roughness, weight);
    planar = captured.rgb;
    sky *= 1.0 - captured.a;
  }
  vec3 glitter = sunColor * waterDirectGlitter(N, V, L, light, wind, footprint);
  return RiverLight(body * (1.0 - fresnel), sky * fresnel, planar * fresnel, glitter, fresnel);
}

vec3 riverColor(RiverLight terms) {
  return terms.body + terms.sky + terms.planar + terms.glitter;
}
`;
