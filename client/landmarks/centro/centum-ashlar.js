import { mulberry32 } from '../../../shared/hash.js';
import { linearToSrgb, srgbToLinear, stoneMipmaps } from '../stone-texture.js';

const SIZE = 128;
const COURSES = 4;
const BLOCKS = 5;
const REPEAT_WIDTH = 5.60;
const REPEAT_HEIGHT = 2.64;
export const UPPER_COURSE = 7.78;
let mipmaps;

export function centumStoneUV(station, height) {
  const coursedHeight = height + Math.max(0, height - UPPER_COURSE) * .70;
  return [station / REPEAT_WIDTH, coursedHeight / REPEAT_HEIGHT];
}

// Warm feldspar, neutral quartz and dark mineral grain over staggered ashlar.
// The relief belongs in the joints; the stone faces stay within a light range.
export function centumAshlarMipmaps() {
  if (mipmaps) return mipmaps;
  const random = mulberry32(269008441);
  const rows = Array.from({ length: COURSES }, (_, row) => {
    const shift = (row % 2) * .5 + (random() - .5) * .36;
    return Array.from({ length: BLOCKS }, (_, i) => ({
      start: (i + shift + (random() - .5) * .50 + BLOCKS) % BLOCKS * SIZE / BLOCKS,
      tone: 176 + random() * 38,
      warmth: random(),
    })).sort((a, b) => a.start - b.start);
  });
  const grain = stoneMipmaps('granite', SIZE)[0].data;
  let samples = new Float32Array(SIZE * SIZE * 3);
  const courseHeight = SIZE / COURSES;
  for (let y = 0; y < SIZE; y++) {
    const row = rows[Math.floor(y / courseHeight)];
    const v = (y + .5) % courseHeight;
    const bed = Math.min(v, courseHeight - v) * REPEAT_HEIGHT / SIZE;
    for (let x = 0; x < SIZE; x++) {
      const u = x + .5;
      const after = row.findIndex(block => block.start > u);
      const next = after < 0 ? 0 : after;
      const block = row[(next + BLOCKS - 1) % BLOCKS];
      const head = Math.min((u - block.start + SIZE) % SIZE,
        (row[next].start - u + SIZE) % SIZE) * REPEAT_WIDTH / SIZE;
      const joint = Math.max(0, 1 - Math.min(head, bed) / .037);
      const arris = 4 * Math.max(0, 1 - Math.min(head, bed) / .10) * (1 - joint);
      const index = y * SIZE + x;
      const mineral = (grain[index * 4] - 202) * .55 + (random() + random() - 1) * 9;
      const tone = block.tone + mineral + arris - 49 * joint;
      const warm = block.warmth;
      samples[index * 3] = srgbToLinear(tone + 2 + 8 * warm);
      samples[index * 3 + 1] = srgbToLinear(tone);
      samples[index * 3 + 2] = srgbToLinear(tone - 5 - 24 * warm);
    }
  }
  mipmaps = [];
  for (let size = SIZE; size >= 1; size /= 2) {
    const data = new Uint8Array(size * size * 4);
    for (let i = 0; i < size * size; i++) {
      for (let c = 0; c < 3; c++) data[i * 4 + c] = Math.round(linearToSrgb(samples[i * 3 + c]));
      data[i * 4 + 3] = 255;
    }
    mipmaps.push({ data, width: size, height: size });
    if (size === 1) break;
    const reduced = new Float32Array(size * size * 3 / 4);
    for (let y = 0; y < size; y += 2) for (let x = 0; x < size; x += 2) {
      const source = (y * size + x) * 3;
      const target = (y / 2 * size / 2 + x / 2) * 3;
      for (let c = 0; c < 3; c++) {
        const i = source + c, rowStride = size * 3;
        reduced[target + c] = (samples[i] + samples[i + 3] + samples[i + rowStride] + samples[i + rowStride + 3]) / 4;
      }
    }
    samples = reduced;
  }
  return mipmaps;
}
