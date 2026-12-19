// Shared helpers for the world-lighting look fields (ibl, fillScale, fogScale, fogSunTint).
// Used by the fallback sky (client/engine/sky.js) and the production sky (client/sky/plugin.js).
import { resolveLook } from '../render/looks.js';

export const WORLD_LOOK_FIELDS = Object.freeze(['ibl', 'fillScale', 'fogScale', 'fogSunTint']);
export const worldLookNeutral = () => ({ ibl: 0, fillScale: 1, fogScale: 1, fogSunTint: 0 });

// Sky fields read only by the production sky (client/sky/plugin.js).
export const SKY_LOOK_FIELDS = Object.freeze(['cumulus', 'cumulusEdge', 'cloudAfterglow', 'cloudBoost', 'sunWarmth', 'sunStrength', 'skyGlow', 'nightFill']);
export const skyLookNeutral = () => ({ cumulus: 0, cumulusEdge: 1, cloudAfterglow: 0, cloudBoost: 0, sunWarmth: 0, sunStrength: 1, skyGlow: 0, nightFill: 1 });

export function applySkyLook(target, nameOrObject) {
  const resolved = resolveLook(nameOrObject);
  for (const key of SKY_LOOK_FIELDS) target[key] = resolved[key];
  return target;
}

const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Key light colour (peak-normalised r,g,b array) with `warmth` extra relative air mass between ~10 and ~55 degrees
// of solar elevation: each channel is raised to 1 + warmth * weight, so the hue follows the real transmittance.
// Below 10 degrees the physical beam is already deep orange and is left alone: warming it again there turns
// sand, paving and pale walls a flat orange-red for the last hour before sunset.
export const SUN_WARMTH_BAND = Object.freeze({ lowStart: 10, lowFull: 22, highFull: 25, highEnd: 55 });
export function warmSunColor(color, elevation, warmth) {
  if (!(warmth > 0)) return color;
  const { lowStart, lowFull, highFull, highEnd } = SUN_WARMTH_BAND;
  const exponent = 1 + warmth * smoothstep(lowStart, lowFull, elevation) * (1 - smoothstep(highFull, highEnd, elevation));
  return color.map(channel => channel ** exponent);
}

// Resolve a preset name or object and copy the four world fields into `target`.
export function applyWorldLook(target, nameOrObject) {
  const resolved = resolveLook(nameOrObject);
  for (const key of WORLD_LOOK_FIELDS) target[key] = resolved[key];
  return target;
}

const luma = ({ r, g, b }) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

// Mix `color` (r,g,b object, mutated) toward the hue of `sun` by `amount` (0..1), keeping the fog's own luminance
// so a bright sun colour tints the haze without brightening it. amount <= 0 leaves the colour untouched.
export function tintFogColor(color, sun, amount) {
  if (!(amount > 0)) return color;
  const sunLuma = luma(sun);
  if (!(sunLuma > 1e-6)) return color;
  const scale = luma(color) / sunLuma, t = Math.min(1, amount);
  color.r += (sun.r * scale - color.r) * t;
  color.g += (sun.g * scale - color.g) * t;
  color.b += (sun.b * scale - color.b) * t;
  return color;
}
