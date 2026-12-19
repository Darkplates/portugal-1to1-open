import { RESERVOIR_SOILS } from '../ocean/lake-shores.js';
import { smoothstep } from './noise.js';

const DRY_FEATHER = 0.01;
const FULL_SUPPLY_FEATHER = 0.10;
const linear = value => ((value / 255 + 0.055) / 1.055) ** 2.4;
const color = rgb => rgb.map(value => linear(value).toFixed(6)).join(', ');

/** Reference for the shader's elevation profile after geometric interpolation. */
export function drawdownWeight(freeboard, height) {
  if (!(height > 0)) return 0;
  return smoothstep(0, Math.min(DRY_FEATHER, height * 0.25), freeboard) *
    (1 - smoothstep(height - Math.min(FULL_SUPPLY_FEATHER, height * 0.5), height, freeboard));
}

export const DRAWDOWN_GLSL = /* glsl */ `
varying vec3 vGroundShore;
varying float vGroundElevation;
void groundDrawdown(inout vec3 albedo) {
  float elevationWidth = fwidth(vGroundElevation);
  float mask = vGroundShore.x;
  if (mask <= 0.0001) return;
  float level = vGroundShore.y / mask;
  float height = abs(vGroundShore.z) / mask;
  float freeboard = vGroundElevation - level;
  if (height <= 0.0001) return;
  float aa = min(height * 0.25, elevationWidth * 0.5);
  float dry = smoothstep(0.0, max(aa, min(${DRY_FEATHER}, height * 0.25)), freeboard);
  float earth = 1.0 - smoothstep(height - max(aa, min(${FULL_SUPPLY_FEATHER}, height * 0.5)), height, freeboard);
  vec3 soil = vGroundShore.z < 0.0 ? vec3(${color(RESERVOIR_SOILS.schist)}) : vec3(${color(RESERVOIR_SOILS.earth)});
  albedo = mix(albedo, soil, clamp(mask, 0.0, 1.0) * dry * earth);
}
`;
