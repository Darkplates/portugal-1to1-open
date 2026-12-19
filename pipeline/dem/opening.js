export const OPENING_RADIUS = 3;

function extreme(input, width, height, choose) {
  const narrow = new Float32Array(input.length);
  const wide = new Float32Array(input.length);
  const result = new Float32Array(input.length);
  for (let row = 0; row < height; row++) {
    const start = row * width;
    for (let x = 0; x < width; x++) {
      const i = start + x;
      narrow[i] = choose(
        input[start + Math.max(0, x - 2)], input[start + Math.max(0, x - 1)], input[i],
        input[start + Math.min(width - 1, x + 1)], input[start + Math.min(width - 1, x + 2)],
      );
      wide[i] = choose(narrow[i], input[start + Math.max(0, x - 3)],
        input[start + Math.min(width - 1, x + 3)]);
    }
  }
  for (let row = 0; row < height; row++) {
    const start = row * width;
    const a = Math.max(0, row - 3) * width;
    const b = Math.max(0, row - 2) * width;
    const c = Math.max(0, row - 1) * width;
    const e = Math.min(height - 1, row + 1) * width;
    const f = Math.min(height - 1, row + 2) * width;
    const g = Math.min(height - 1, row + 3) * width;
    for (let x = 0; x < width; x++) {
      result[start + x] = choose(input[a + x], narrow[b + x], narrow[c + x],
        wide[start + x], narrow[e + x], narrow[f + x], input[g + x]);
    }
  }
  return result;
}

/** Erode and dilate with the exact radius-three lattice disc (29 samples). */
export function openHeights(input, width, height) {
  if (!(input instanceof Float32Array) || !Number.isInteger(width) || !Number.isInteger(height) ||
      width < 1 || height < 1 || width * height !== input.length) {
    throw new RangeError('Incorrect dimensions for morphological opening');
  }
  return extreme(extreme(input, width, height, Math.min), width, height, Math.max);
}
