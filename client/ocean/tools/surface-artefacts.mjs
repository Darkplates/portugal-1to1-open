import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const WIDTH = 1280, HEIGHT = 720;
const luminance = (pixels, i) => (54 * pixels[4 * i] + 183 * pixels[4 * i + 1] + 19 * pixels[4 * i + 2]) / 256;

function whiteComponents(frame, reference, masks) {
  const bright = new Uint8Array(WIDTH * HEIGHT);
  for (let i = 0; i < bright.length; i++) {
    // Measure whitewater lift in linear colour on open water. The open-water
    // mask comes from the production shore field and excludes the horizon.
    bright[i] = Number(masks[4 * i] > 127 && luminance(frame, i) - luminance(reference, i) >= 12);
  }
  const pending = new Uint32Array(bright.length);
  let count = 0, largest = 0;
  for (let i = 0; i < bright.length; i++) {
    if (!bright[i]) continue;
    bright[i] = 0;
    pending[0] = i;
    let tail = 1;
    for (let head = 0; head < tail; head++) {
      const current = pending[head], x = current % WIDTH, y = Math.floor(current / WIDTH);
      for (let v = Math.max(0, y - 1); v <= Math.min(HEIGHT - 1, y + 1); v++) {
        for (let u = Math.max(0, x - 1); u <= Math.min(WIDTH - 1, x + 1); u++) {
          const next = v * WIDTH + u;
          if (!bright[next]) continue;
          bright[next] = 0;
          pending[tail++] = next;
        }
      }
    }
    count += Number(tail > 6);
    largest = Math.max(largest, tail);
  }
  return { count, largest };
}

function columnContrast(frame, reference) {
  // The draw is bottom-up. Compare a strip to its two flanks on each
  // foreground row, then require a sustained excess in an 18-pixel window.
  const rows = 90, stride = WIDTH + 1;
  const gain = new Float64Array(rows * stride), valid = new Uint32Array(rows * stride);
  for (let y = 0; y < rows; y++) for (let x = 0; x < WIDTH; x++) {
    const pixel = y * WIDTH + x, cell = y * stride + x;
    const wet = frame[4 * pixel + 3] !== 0;
    const base = reference ? Math.max(6, luminance(reference, pixel)) : 1;
    gain[cell + 1] = gain[cell] + (wet ? luminance(frame, pixel) / base : 0);
    valid[cell + 1] = valid[cell] + Number(wet);
  }
  let contrast = 0, windows = 0;
  for (const width of [6, 12, 24, 36]) for (let x = width; x + 2 * width <= WIDTH; x++) {
    let sum = 0, span = 0;
    const recent = new Float64Array(18);
    for (let y = 0; y < rows; y++) {
      const left = y * stride + x - width, right = left + 3 * width;
      if (valid[right] - valid[left] !== 3 * width) {
        sum = span = 0;
        continue;
      }
      const body = gain[left + 2 * width] - gain[left + width];
      const flanks = gain[right] - gain[left] - body;
      const delta = 2 * body / Math.max(0.01, flanks) - 1;
      const slot = span % recent.length;
      if (span >= recent.length) sum -= recent[slot];
      recent[slot] = delta;
      sum += delta;
      if (++span >= recent.length) {
        windows++;
        contrast = Math.max(contrast, sum / recent.length);
      }
    }
  }
  return { contrast, windows };
}

/** Read the rendered ocean and the same frame with only offshore caps disabled. */
export function measureSurface(file) {
  const frame = readFileSync(file + '.0.rgba');
  const noCaps = readFileSync(file + '.17.rgba');
  const masks = readFileSync(file + '.16.rgba');
  assert.equal(frame.length, WIDTH * HEIGHT * 4);
  assert.equal(noCaps.length, frame.length);
  assert.equal(masks.length, frame.length);
  let openPixels = 0, cliffPixels = 0, cliffFoam = 0;
  for (let i = 0; i < masks.length; i += 4) {
    openPixels += Number(masks[i] > 127);
    if (masks[i + 1] < 128) continue;
    cliffPixels++;
    cliffFoam += Number(masks[i + 2] >= 26);
  }
  return {
    openPixels, ...whiteComponents(frame, noCaps, masks), ...columnContrast(frame, noCaps),
    rawContrast: columnContrast(frame).contrast, cliffPixels, cliffCoverage: cliffFoam / Math.max(1, cliffPixels),
  };
}
