import { smooth } from './regions.js';

export const DEEP_WATER = 65;
export const ENCLOSED_BED_Z = -3;
// Virtual attenuation depth in the existing clear-water model. At this
// depth its most transmissive channel lets through less than 1% of the bed.
const ENCLOSED_OPTICAL_DEPTH = 24;
const DEEP_START = 72;
const DEEP_END = 230;
const SUBSTRATE_FADE = 48;
// Effective attenuation of light returned by the synthetic shelf. A modest
// green/blue advantage preserves the gradient without a bright cyan band.
const ABSORPTION = [0.27, 0.22, 0.20];

export function syntheticDepth(shore, slope, beach) {
  const morphology = Math.max(0, Math.min(1, beach));
  const grade = Math.max(0.028, Math.min(0.65, (0.055 + slope * 0.55) * (1 - 0.66 * morphology)));
  return Math.max(0.04, Math.min(DEEP_WATER, Math.max(0, shore) * grade + 36 * smooth(62, 340, shore)));
}

// The optical shelf reaches deep water even on a gently sloping beach. A
// clamped DEM height provides no independent evidence of water thickness.
export function opticalDepth(shore, slope, beach) {
  const bed = syntheticDepth(shore, slope, beach);
  return bed + (DEEP_WATER - bed) * smooth(DEEP_START, DEEP_END, shore);
}

export function seaTransmission(depth, estuary = 0) {
  const visibility = 1 - smooth(SUBSTRATE_FADE, DEEP_WATER, depth);
  return ABSORPTION.map(coefficient => visibility * Math.exp(-coefficient * depth * (1 + 1.16 * estuary)));
}

export function enclosedOpticalDepth(depth, enclosure, tidalWeight) {
  const enclosed = Math.max(smooth(0, 0.42, enclosure), smooth(0.55, 0.85, tidalWeight));
  return depth + Math.max(0, ENCLOSED_OPTICAL_DEPTH - depth) * enclosed;
}

export const depthGLSL = /* glsl */ `
const float DEEP_WATER = ${DEEP_WATER}.0;
float seaDepth(float shore, float slope, float beach) {
  float grade = clamp((0.055 + slope * 0.55) * (1.0 - 0.66 * beach), 0.028, 0.65);
  return clamp(max(0.0, shore) * grade + 36.0 * smoothstep(62.0, 340.0, shore), 0.04, DEEP_WATER);
}
float seaOpticalDepth(float shore, float slope, float beach) {
  return mix(seaDepth(shore, slope, beach), DEEP_WATER, smoothstep(${DEEP_START}.0, ${DEEP_END}.0, shore));
}
float enclosedOpticalDepth(float depth, float enclosure, float tidalWeight) {
  float enclosed = max(smoothstep(0.0, 0.42, enclosure), smoothstep(0.55, 0.85, tidalWeight));
  return depth + max(0.0, ${ENCLOSED_OPTICAL_DEPTH}.0 - depth) * enclosed;
}
vec3 seaTransmission(float depth, float estuary) {
  float visibility = 1.0 - smoothstep(${SUBSTRATE_FADE}.0, DEEP_WATER, depth);
  return visibility * exp(-vec3(${ABSORPTION.join(', ')}) * depth * (1.0 + 1.16 * estuary));
}
`;
