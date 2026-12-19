import { LC, ZONE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { groundNoise, smoothstep } from '../ground/noise.js';

// Eastern Central Massif. The western Paul da Serra plateau keeps its moorland.
const [E, N] = project(ZONE.MADEIRA, -16.945, 32.754);
const EAST_RADIUS = 3700, NORTH_RADIUS = 4800;
const LOWER = 1400, UPPER = 1580;
const OPEN_COVER = [LC.DEFAULT, LC.GRASS, LC.SCRUB, LC.ROCK];
const BASALT = [0.131, 0.115, 0.132], SCORIA = [0.292, 0.113, 0.079];
const TUFF = [0.363, 0.244, 0.129], HEATH = [0.145, 0.163, 0.068];
const mix = (a, b, t) => a + (b - a) * t;
const filter = (value, width) => mix(value, 0.5, smoothstep(0.25, 0.95, width));

export function intersectsMadeiraSummit({ zone, originX, originY, size }) {
  return zone === ZONE.MADEIRA && originX < E + EAST_RADIUS && originX + size > E - EAST_RADIUS &&
    originY < N + NORTH_RADIUS && originY + size > N - NORTH_RADIUS;
}

export function madeiraSummitWeight(zone, e, n, h, lc) {
  if (zone !== ZONE.MADEIRA || !(h > LOWER) || !OPEN_COVER.includes(lc)) return 0;
  const distance = ((e - E) / EAST_RADIUS) ** 2 + ((n - N) / NORTH_RADIUS) ** 2;
  return smoothstep(LOWER, UPPER, h) * (1 - smoothstep(0.69, 1, distance));
}

// Continuous coverage drives both ground pigment and the existing scrub instances.
const heath = (pocket, grain, slope, rock, channel) =>
  smoothstep(0.59, 0.82, 0.77 * pocket + 0.23 * grain - 0.17 * slope - 0.10 * rock + 0.13 * channel) *
  (1 - smoothstep(0.09, 0.32, slope));

// A swarm of steep sheets, offset independently across strike and
// interrupted along strike. Coordinates are absolute zone metres.
function intrusion(e, n, slope, warp, footprint) {
  const across = (0.8 * e - 0.6 * n) / 280;
  const cell = Math.floor(across);
  const distance = Math.abs(across - cell - 0.18 - 0.64 * groundNoise(cell, 17)) * 280;
  return (1 - smoothstep(1.6, 4.8 + footprint, distance)) * smoothstep(0.19, 0.38, slope) *
    smoothstep(0.28, 0.52, warp) * (1 - smoothstep(2, 10, footprint));
}

/** CPU reference of the terrain finish, before light and wetness. */
export function sampleMadeiraSummit(e, n, h, lc, slope, footprint = 0, channel = 0) {
  const warp = groundNoise(e * 0.0031, n * 0.0031);
  const bed = h + 0.044 * e - 0.026 * n + 34 * warp;
  const strike = 0.009 * e + 0.006 * n;
  const dyke = intrusion(e, n, slope, warp, footprint);
  const grain = filter(groundNoise(e * 0.84 + 51, n * 0.84 + 51), footprint * 0.84);
  const veining = filter(mix(groundNoise(bed * 0.047, strike),
    groundNoise(bed * 0.137, strike * 2.3 + warp), 0.31 + 0.27 * warp), footprint * 0.15);
  const warmth = smoothstep(0.32, 0.63, veining);
  const ochre = smoothstep(0.51, 0.75, 0.77 * veining + 0.23 * warp);
  const flow = smoothstep(0.12, 0.69, channel);
  const erosion = flow * smoothstep(0.055, 0.27, slope);
  const fan = flow - erosion;
  const plants = heath(filter(groundNoise(e * 0.035 - 19, n * 0.035 - 19), footprint * 0.035),
    grain, slope, Number(lc === LC.ROCK), channel);
  const color = BASALT.map((basalt, i) => {
    const stone = mix(mix(basalt, SCORIA[i], warmth), TUFF[i], ochre * 0.76);
    const rock = mix(mix(stone, basalt * 0.59, 0.64 * erosion), basalt * 0.51, dyke);
    const scree = mix(rock, 0.185 + 0.063 * grain, fan * 0.83);
    return mix(scree, HEATH[i] * (0.78 + 0.48 * grain), plants) * (0.84 + 0.32 * grain);
  });
  return { plants, color, dyke };
}

export function madeiraSummitHeath(e, n, lc, slope, channel = 0) {
  return heath(groundNoise(e * 0.035 - 19, n * 0.035 - 19),
    groundNoise(e * 0.84 + 51, n * 0.84 + 51), slope, Number(lc === LC.ROCK), channel);
}

// Trim operator spacing only in the emitted source to fit the settled terrain budget.
const vector = values => `vec3(${values.map(value => value.toFixed(3)).join(', ')})`;
export const MADEIRA_SUMMIT_GLSL = /* glsl */ `
float lsMadeiraSummitWeight(vec2 p, float h, vec4 cover) {
  vec2 code = round(cover.rg * 255.0);
  if (!(code.y == C_GRASS || code.y == C_SCRUB || code.y == C_ROCK) ||
      !(${OPEN_COVER.map(lc => `code.x == ${lc}.0`).join(' || ')})) return 0.0;
  vec2 q = (p - vec2(${E.toFixed(4)}, ${N.toFixed(4)})) / vec2(${EAST_RADIUS}.0, ${NORTH_RADIUS}.0);
  return smoothstep(${LOWER}.0, ${UPPER}.0, h) * (1.0 - smoothstep(0.69, 1.0, dot(q, q)));
}
vec4 lsMadeiraSummit(vec2 p, float h, float slope, vec4 cover, float span, float dh, float channel) {
  vec3 basalt = ${vector(BASALT)};
  float warp = lsNoise(p * 0.0031);
  float bed = h + dot(p, vec2(0.044, -0.026)) + 34.0 * warp;
  float strike = dot(p, vec2(0.009, 0.006));
  float vein = mix(lsNoise(vec2(bed * 0.047, strike)),
    lsNoise(vec2(bed * 0.137, strike * 2.3 + warp)), 0.31 + 0.27 * warp);
  vein = mix(vein, 0.5, smoothstep(0.25, 0.95, max(span * 0.15, dh * 0.10)));
  float across = dot(p, vec2(0.8, -0.6)) / 280.0;
  float dist = abs(fract(across) - 0.18 - 0.64 * lsHash(vec2(floor(across), 17.0))) * 280.0;
  float dyke = (1.0 - smoothstep(1.6, 4.8 + span, dist)) * smoothstep(0.19, 0.38, slope) *
    smoothstep(0.28, 0.52, warp) * (1.0 - smoothstep(2.0, 10.0, span));
  float grain = groundGraniteNoise(p + 60.714286, 0.84, span);
  float pocket = groundGraniteNoise(p - 542.857143, 0.035, span);
  float warmth = smoothstep(0.32, 0.63, vein);
  float ochre = smoothstep(0.51, 0.75, 0.77 * vein + 0.23 * warp);
  float flow = smoothstep(0.12, 0.69, channel);
  float erosion = flow * smoothstep(0.055, 0.27, slope);
  float fan = flow - erosion;
  float plants = smoothstep(0.59, 0.82, 0.77 * pocket + 0.23 * grain - 0.17 * slope -
    0.10 * float(round(cover.r * 255.0) == ${LC.ROCK}.0) + 0.13 * channel) * (1.0 - smoothstep(0.09, 0.32, slope));
  vec3 stone = mix(mix(basalt, ${vector(SCORIA)}, warmth), ${vector(TUFF)}, ochre * 0.76);
  stone = mix(mix(stone, basalt * 0.59, 0.64 * erosion), basalt * 0.51, dyke);
  vec3 pigment = mix(mix(stone, vec3(0.185 + 0.063 * grain), fan * 0.83),
    ${vector(HEATH)} * (0.78 + 0.48 * grain), plants);
  return vec4(pigment * (0.84 + 0.32 * grain),
    (grain - 0.5) * 0.083 + (vein - 0.5) * 0.045 - 0.12 * erosion);
}
`.replace(/ *([,+*/=]) */g, '$1');
