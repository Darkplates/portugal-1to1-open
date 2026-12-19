import { SURF_REACH, SWASH_REACH } from './waves.js';

const FETCH_STEPS = [24, 80, 225, 450, 750];
export const COAST_GRADIENT_STEP = 8;

/** Whether the local shore normal has a clear path to exposed marine water. */
export function surfExposure(east, north, coast, sample) {
  const signed = field => field.wet ? field.shore : -field.shore;
  const shore = signed(coast);
  if (coast.shelter || coast.tidal || shore < -SWASH_REACH || shore >= SURF_REACH) return 0;
  const dx = signed(sample(east + COAST_GRADIENT_STEP, north)) - signed(sample(east - COAST_GRADIENT_STEP, north));
  const dy = signed(sample(east, north + COAST_GRADIENT_STEP)) - signed(sample(east, north - COAST_GRADIENT_STEP));
  const length = Math.hypot(dx, dy);
  if (length < 0.5) return 0;
  const x = dx / length, y = dy / length;
  const land = Math.max(0, -shore);
  const startE = east + x * land, startN = north + y * land;
  const exposed = field => field.wet && !field.tidal && !field.shelter;
  if (!coast.wet && !exposed(sample(startE + x * COAST_GRADIENT_STEP, startN + y * COAST_GRADIENT_STEP, false))) return 0;
  const clear = (u, v) => FETCH_STEPS.every(distance => {
    return exposed(sample(startE + u * distance, startN + v * distance, false));
  });
  return Number(clear(x, y) || clear((x - y) * Math.SQRT1_2, (x + y) * Math.SQRT1_2) ||
    clear((x + y) * Math.SQRT1_2, (y - x) * Math.SQRT1_2));
}

export const COAST_FETCH_COUNT = FETCH_STEPS.length;
export const coastFetchStepsGLSL = /* glsl */ `
const float FETCH_STEPS[${FETCH_STEPS.length}] = float[${FETCH_STEPS.length}](${FETCH_STEPS.map(step => step.toFixed(1)).join(', ')});
`;

export const surfExposureGLSL = /* glsl */ `${coastFetchStepsGLSL.trimEnd()}
bool exposedFetch(vec2 en, vec2 heading) {
  for (int i = 0; i < ${FETCH_STEPS.length}; i++) {
    if (coastOccupancy(coastTile(en + heading * FETCH_STEPS[i])) < 0.99) return false;
  }
  return true;
}
vec2 exposedSurfNormal(vec2 p, vec4 coast) {
  if (coast.w != 0.0 || coast.x < -SWASH_REACH || coast.x >= SURF_REACH) return vec2(0.0);
  const vec2 dx = vec2(${COAST_GRADIENT_STEP}.0, 0.0), dy = dx.yx;
  vec2 gradient = vec2(coastAt(p + dx).x - coastAt(p - dx).x, coastAt(p + dy).x - coastAt(p - dy).x);
  float magnitude = length(gradient);
  if (magnitude < 0.5) return vec2(0.0);
  vec2 normal = gradient / magnitude;
  vec2 en = coastEN(p + normal * max(0.0, -coast.x));
  vec2 heading = normal * vec2(1.0, -1.0);
  if (coast.x < 0.0 && coastOccupancy(coastTile(en + heading * ${COAST_GRADIENT_STEP}.0)) < 0.99) return vec2(0.0);
  const mat2 turn = mat2(0.70710678, 0.70710678, -0.70710678, 0.70710678);
  return (exposedFetch(en, heading) || exposedFetch(en, turn * heading) || exposedFetch(en, heading * turn)) ? normal : vec2(0.0);
}
float surfExposure(vec2 p, vec4 coast) {
  vec2 normal = exposedSurfNormal(p, coast);
  return step(0.5, dot(normal, normal));
}
`;
