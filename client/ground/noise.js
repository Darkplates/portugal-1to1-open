const fract = value => value - Math.floor(value);
const mix = (a, b, t) => a + (b - a) * t;

export function smoothstep(lo, hi, value) {
  const t = Math.max(0, Math.min(1, (value - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
}

function valueHash(x, y) {
  x = fract(x * 0.1031);
  y = fract(y * 0.1031);
  const offset = x * (y + 33.33) + y * (x + 33.33) + x * (x + 33.33);
  return fract((x + y + 2 * offset) * (x + offset));
}

/** CPU reference for the value noise used by the ground and landscape shaders. */
export function groundNoise(x, y, period = 0) {
  const tx = smoothstep(0, 1, fract(x)), ty = smoothstep(0, 1, fract(y));
  let x0 = Math.floor(x), y0 = Math.floor(y), x1 = x0 + 1, y1 = y0 + 1;
  if (period > 0) {
    x0 = ((x0 % period) + period) % period;
    y0 = ((y0 % period) + period) % period;
    x1 = (x0 + 1) % period;
    y1 = (y0 + 1) % period;
  }
  return mix(mix(valueHash(x0, y0), valueHash(x1, y0), tx),
    mix(valueHash(x0, y1), valueHash(x1, y1), tx), ty);
}
