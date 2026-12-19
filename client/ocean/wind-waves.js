import { smooth } from './regions.js';
import { GRAVITY, TAU } from './waves.js';

// Each band fades as a group. Filtering individual wavelengths can leave one
// visible carrier after the rest have fallen below the pixel resolution.
export const WIND_WAVE_BANDS = Object.freeze([
  {
    footprint: [1.15, 3.30],
    // Heading in the east/south frame, wavelength (m), peak slope, phase.
    waves: [
      [18, 8.3, 0.040, 0.63],
      [75, 11.9, 0.038, 4.12],
      [309, 6.1, 0.041, 1.86],
      [341, 9.7, 0.039, 5.59],
    ],
  },
  {
    footprint: [0.20, 0.53],
    waves: [
      [186, 0.94, 0.038, 5.32],
      [53, 1.42, 0.034, 2.28],
      [282, 2.38, 0.036, 3.77],
      [149, 1.88, 0.034, 0.91],
    ],
  },
].map(({ footprint, waves }) => Object.freeze({
  footprint: Object.freeze(footprint),
  waves: Object.freeze(waves.map(Object.freeze)),
})));

const alignmentFloor = 0.87;
export const windWaveAlignment = (cosine) => alignmentFloor + (1 - alignmentFloor) * Math.abs(cosine);
export const windWaveBandWeight = ({ footprint: [start, end] }, pixelMetres) => 1 - smooth(start, end, pixelMetres);

const float = value => value.toFixed(8);
export const windWavesGLSL = /* glsl */ `
vec2 waterWindBand(vec2 p, float time, vec2 heading, vec2 dir, vec4 wave) {
  float phase = dot(dir, p) * wave.x - time * wave.y + wave.w;
  float alignment = ${float(alignmentFloor)} + ${float(1 - alignmentFloor)} * abs(dot(dir, heading));
  return dir * (wave.z * alignment * cos(phase));
}
vec2 waterWindSlopes(vec2 p, float time, float footprint, float wind, vec2 heading) {
  vec2 slope = vec2(0.0);
  ${WIND_WAVE_BANDS.map(({ footprint: [start, end], waves }) => `
  if (footprint < ${float(end)}) {
    slope += (1.0 - smoothstep(${float(start)}, ${float(end)}, footprint)) * (
      ${waves.map(([heading, wavelength, slope, phase]) => {
        const angle = heading * Math.PI / 180;
        const k = TAU / wavelength;
        const direction = [Math.cos(angle), Math.sin(angle)].map(float).join(', ');
        const wave = [k, Math.sqrt(GRAVITY * k), slope, phase].map(float).join(', ');
        return `waterWindBand(p, time, heading, vec2(${direction}), vec4(${wave}))`;
      }).join(' +\n      ')});
  }`).join('')}
  return slope * (0.40 + 0.78 * wind);
}
`;

export const openOceanWindGLSL = /* glsl */ `
vec2 openOceanWindSlopes(vec2 p, float time, float footprint, float wind, vec2 heading, float exposed) {
  // Long wave groups vary the phase and local heading of the small wave field.
  // The gradients stay smooth and their positions are anchored in zone metres.
  if (footprint >= 3.30) return vec2(0.0);
  vec2 crosswind = vec2(-heading.y, heading.x);
  vec2 q = vec2(dot(p, heading), dot(p, crosswind));
  float drift = time * 0.32;
  vec2 warp = heading * (2.7 * sin(dot(q, vec2(0.036, 0.071)) - drift)) +
    crosswind * (1.7 * sin(dot(q, vec2(0.051, -0.024)) + drift * 0.71));
  return waterWindSlopes(p + exposed * warp, time, footprint, wind, heading);
}
`;
