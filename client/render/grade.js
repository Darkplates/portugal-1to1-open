import { clamp } from './settings.js';

export const LUT_NAME = 'Luz de Lisboa';
export const FILTERS = Object.freeze(['luz-de-lisboa', 'neutral', 'atlantic', 'monochrome']);
const LUMA = [0.2126, 0.7152, 0.0722];

export function gradeLisbon(red, green, blue) {
  const luminance = red * LUMA[0] + green * LUMA[1] + blue * LUMA[2];
  const lift = 0.004 * (1 - luminance) ** 3;
  const shadows = 0.20 * luminance * (1 - luminance) ** 8;
  const warmth = 0.16 * luminance ** 2 * (1 - luminance) ** 1.65;
  const white = 0.22 * luminance ** 3 * (1 - luminance);
  const selectiveSaturation = 1 + 0.06 * Math.sin(Math.PI * luminance);
  return [red, green, blue].map((channel, index) => clamp(
    luminance + (channel - luminance) * selectiveSaturation + lift + white +
      shadows * [-1, 0.22, 0.72][index] + warmth * [1, 0.21, -0.82][index], 0, 1,
  ));
}

export function createLisbonLut(size = 32) {
  if (!Number.isInteger(size) || size < 2 || size > 64) throw new RangeError('Invalid LUT edge size');
  const data = new Uint8Array(size ** 3 * 4);
  let offset = 0;
  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        const rgb = gradeLisbon(r / (size - 1), g / (size - 1), b / (size - 1));
        for (const channel of rgb) data[offset++] = Math.round(channel * 255);
        data[offset++] = 255;
      }
    }
  }
  return { name: LUT_NAME, size, data };
}
