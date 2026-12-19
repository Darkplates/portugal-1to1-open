import { smooth } from './regions.js';

const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;

/** Phenomenological sea state driven by the interpolated local weather. */
export function stormSeaState(air, wind, swell) {
  const speed = clamp(finite(air?.wind, finite(wind)), 0, 40);
  const front = 0.62 * smooth(0.18, 0.68, finite(air?.rain)) * smooth(10, 14, speed);
  const gale = smooth(12, 21, speed);
  const energy = Math.max(smooth(0.08, 0.85, finite(air?.storm)), front, gale);
  // Monahan & Ó Muircheartaigh (1980), robust fit, as a fractional area.
  const caps = energy * smooth(1.9, 4, finite(swell)) * Math.min(0.18, 3.84e-6 * speed ** 3.41);
  const spray = energy * smooth(15, 22, speed);
  return { energy, caps, spray };
}

/** Cloud lighting and wind-driven optical roughness, independent of breaker energy. */
export function stormSeaOptics(cloudCover, wind) {
  const deck = smooth(0.52, 0.71, finite(cloudCover));
  return { deck, chop: deck * smooth(6, 16, finite(wind)) };
}

export const STORM_HORIZON_SCALE = 0.40;
export const STORM_AIR_TINT = [0.96, 1.0, 1.02];

export const stormSeaOpticsGLSL = /* glsl */ `
uniform vec2 oStormOptics; // deck coverage, wind-driven roughness
const vec3 STORM_LUMINANCE = vec3(0.2126, 0.7152, 0.0722);
const vec3 STORM_AIR_TINT = vec3(${STORM_AIR_TINT.map(channel => channel.toFixed(2)).join(', ')});

vec3 stormSkyRadiance(vec3 direction, vec3 ambient, vec3 fog) {
  // The cloud pass is screen-space. Use a broad deck lit by the live sky fill
  // and rain haze for directions outside the camera, including below the limb.
  float horizon = ${STORM_HORIZON_SCALE} * dot(fog, STORM_LUMINANCE);
  float zenith = 0.83 * dot(ambient, STORM_LUMINANCE);
  return STORM_AIR_TINT * mix(horizon, zenith, smoothstep(0.0, 0.72, direction.y));
}

vec3 stormSeaAir(vec3 fog) {
  return STORM_AIR_TINT * (0.63 * dot(fog, STORM_LUMINANCE));
}
`;

const WAVELENGTH = 144;
const PERIOD = 12.4;
const K = 2 * Math.PI / WAVELENGTH;
const HEADING = [0.8, 0.6]; // East/south. Incoming swell from the northwest.
const SKEW = 0.35;
const PEAK = 0.14;

/** Full crest-to-trough height of the shoaling carrier in metres. */
export function breakerHeight(swell, depth, shore, energy, calm, focus = 0) {
  const exposed = 1 - smooth(0.08, 0.65, calm);
  // The regional canyon footprint continues offshore beyond the last
  // coastal atlas page. A wet, unmapped tile uses the deep-water proxy.
  const shoaling = smooth(24, 72, shore) * (1 - smooth(270, 510, shore) * (1 - smooth(0.16, 0.80, focus)));
  return Math.min(19, swell, 0.76 * depth) * smooth(2.6, 5.2, swell) * energy * exposed * shoaling;
}

function waveBands(spacing) {
  return [
    1 - smooth(28, 54, spacing),
    1 - smooth(15, 32, spacing),
    1 - smooth(8, 22, spacing),
  ];
}

/** Same carrier and along-crest modulation used by geometry, foam and spray. */
export function breakerWave(east, north, time, height, spacing = 0) {
  const [long, second, third] = waveBands(spacing);
  const along = -HEADING[1] * east - HEADING[0] * north;
  const phase = K * (HEADING[0] * east - HEADING[1] * north) -
    2 * Math.PI * (time % PERIOD) / PERIOD +
    0.52 * Math.sin(along * 0.031) + 0.34 * Math.sin(along * 0.015 - time * 0.16);
  const group = 0.78 + 0.22 * Math.cos(along * 0.043 + 0.8 * Math.sin(along * 0.012));
  return 0.5 * height * long * group * (Math.cos(phase) +
    second * SKEW * Math.sin(2 * phase) + third * PEAK * Math.cos(3 * phase));
}

export const stormSeaGLSL = /* glsl */ `
uniform vec3 oStormSea; // energy, whitecap fraction, gale spray
const vec2 BREAKER_HEADING = vec2(${HEADING.join(', ')});
const float BREAKER_K = ${K};
float stormExposure(float calm) {
  return 1.0 - smoothstep(0.08, 0.65, calm);
}
float stormFocus(float regionalWeight) {
  return regionalWeight * smoothstep(0.6, 3.0, oFocus);
}
float breakerHeight(float swell, float depth, float shore, float storm, float focus) {
  float shoaling = smoothstep(24.0, 72.0, shore) *
    (1.0 - smoothstep(270.0, 510.0, shore) * (1.0 - smoothstep(0.16, 0.80, focus)));
  return min(19.0, min(swell, 0.76 * depth)) * smoothstep(2.6, 5.2, swell) * storm * shoaling;
}
float breakerPhase(vec2 p) {
  float along = dot(p, vec2(-BREAKER_HEADING.y, BREAKER_HEADING.x));
  return BREAKER_K * dot(p, BREAKER_HEADING) - (TAU_OCEAN / ${PERIOD}) * mod(oTime, ${PERIOD}) +
    0.52 * sin(along * 0.031) + 0.34 * sin(along * 0.015 - oTime * 0.16);
}
vec3 breakerSurface(vec2 p, float height, float spacing, float phase) {
  float longWave = 1.0 - smoothstep(28.0, 54.0, spacing);
  float second = (1.0 - smoothstep(15.0, 32.0, spacing)) * ${SKEW};
  float third = (1.0 - smoothstep(8.0, 22.0, spacing)) * ${PEAK};
  vec2 crossCrest = vec2(-BREAKER_HEADING.y, BREAKER_HEADING.x);
  float along = dot(p, crossCrest);
  float envelope = along * 0.043 + 0.8 * sin(along * 0.012);
  float group = 0.78 + 0.22 * cos(envelope);
  float crossSlope = 0.52 * 0.031 * cos(along * 0.031) +
    0.34 * 0.015 * cos(along * 0.015 - oTime * 0.16);
  float groupSlope = -0.22 * sin(envelope) * (0.043 + 0.8 * 0.012 * cos(along * 0.012));
  float profile = cos(phase) + second * sin(2.0 * phase) + third * cos(3.0 * phase);
  float derivative = -sin(phase) + 2.0 * second * cos(2.0 * phase) - 3.0 * third * sin(3.0 * phase);
  vec2 slope = group * derivative * (BREAKER_HEADING * BREAKER_K + crossCrest * crossSlope) +
    profile * groupSlope * crossCrest;
  return 0.5 * height * longWave * vec3(group * profile, slope);
}
`;
