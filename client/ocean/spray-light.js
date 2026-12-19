import { STORM_HORIZON_SCALE } from './storm-sea.js';

function luminance(color) {
  return 0.2126 * (color.r ?? color.x) + 0.7152 * (color.g ?? color.y) + 0.0722 * (color.b ?? color.z);
}

/** Update the linear diffuse and direct terms shared by both spray draws. */
export function updateSprayLight(uniforms, deck) {
  const ambient = uniforms.uSkyAmbient.value;
  const sun = uniforms.uSunColor.value;
  const grey = Math.max(0, luminance(ambient));
  const horizon = STORM_HORIZON_SCALE * luminance(uniforms.uFogColor.value);
  const overcast = Math.min(grey, Math.max(0, 0.94 * horizon));
  const tint = 0.32 * (1 - deck);
  const fill = 0.29 * grey * (1 - deck) + overcast * deck;
  uniforms.oSprayFill.value.set(
    fill + tint * Math.max(0, ambient.x),
    fill + tint * Math.max(0, ambient.y),
    fill + tint * Math.max(0, ambient.z),
  );
  uniforms.oSprayDeckLift.value = 2.05 * grey * deck;

  const intensity = Math.min(4, Math.max(0, uniforms.uSunIntensity.value));
  const beam = 0.11 * intensity;
  uniforms.oSprayBeam.value.set(beam * (sun.r ?? sun.x), beam * (sun.g ?? sun.y), beam * (sun.b ?? sun.z));
}

export const sprayLightGLSL = /* glsl */ `
uniform vec3 oSprayFill, oSprayBeam;
uniform float oSprayDeckLift;
varying vec3 vSprayLight;
vec3 sprayLight(vec3 position, float width) {
  vec3 fill = oSprayFill;
  if (oSprayDeckLift <= 0.0 && uSunIntensity <= 0.0) return fill;
  vec3 ray = position - cameraPosition;
  float inverseDistance = inversesqrt(max(dot(ray, ray), 0.0001));
  // Use the top of the sprite to fade the extra fill before it can spill
  // onto the horizon. Downward views of the breakers retain the lift.
  float depression = (-ray.y - 0.5 * width) * inverseDistance;
  fill += vec3(oSprayDeckLift * smoothstep(0.004, 0.021, depression));
  if (uSunIntensity <= 0.0) return fill;
  float facing = max(0.0, dot(ray, uSunDir) * inverseDistance);
  float forward = facing * facing;
  return fill + oSprayBeam * (0.30 + 0.70 * forward * forward);
}
`;
