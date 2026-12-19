import { smooth } from './regions.js';
import { waterDiffuseFill, waterSolarFill } from './water-optics.js';

const TWILIGHT_START = 0.12;
const TWILIGHT_END = -0.07;
const TIDAL_MARGIN = 0.10;
const SHELF_DEPTH = 24;
const ESTUARY_EXTINCTION = 1.16;
const SEA_DIFFUSE = [0.38, 0.85];
const SEA_BOUNCE = 0.24;
const SEA_BEAM = 0.55;

/** RGB irradiance multiplier for the water column, before pigment and Fresnel. */
export function seaBodyLight(ambient, light, sunHeight, sunReach = 1) {
  const diffuse = waterDiffuseFill(ambient);
  const solar = waterSolarFill(light, sunHeight) * sunReach;
  const ambientGain = SEA_DIFFUSE[0] + (SEA_DIFFUSE[1] - SEA_DIFFUSE[0]) * diffuse;
  return ambient.map(channel => channel * ambientGain + SEA_BOUNCE * diffuse + SEA_BEAM * solar);
}

/** Weight of the low-light coastal optics over the daytime and storm model. */
export function shoreTwilightWeight(sunY, storm, tidal) {
  return (1 - smooth(TWILIGHT_END, TWILIGHT_START, sunY)) *
    (1 - storm) * (1 - smooth(0, TIDAL_MARGIN, tidal));
}

/** Visible fraction of the shelf pigment in low light, by optical depth in metres. */
export function shoreBottomVisibility(depth, estuary) {
  return 1 - smooth(0, SHELF_DEPTH, depth * (1 + ESTUARY_EXTINCTION * estuary));
}

export const shoreLightGLSL = /* glsl */ `
vec3 seaBodyLight(vec3 ambient, float diffuseFill, float solarFill) {
  return ambient * mix(${SEA_DIFFUSE.join(', ')}, diffuseFill) +
    vec3(${SEA_BOUNCE} * diffuseFill + ${SEA_BEAM} * solarFill);
}
float shoreTwilightWeight(float sunY, float storm, float tidal) {
  return (1.0 - smoothstep(${TWILIGHT_END}, ${TWILIGHT_START}, sunY)) *
    (1.0 - storm) * (1.0 - smoothstep(0.0, ${TIDAL_MARGIN}, tidal));
}
float shoreBottomVisibility(float depth, float estuary) {
  return 1.0 - smoothstep(0.0, ${SHELF_DEPTH}.0, depth * (1.0 + ${ESTUARY_EXTINCTION} * estuary));
}
`;
