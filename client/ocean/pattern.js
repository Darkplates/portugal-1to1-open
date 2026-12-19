import { hash32 } from '../../shared/hash.js';

function periodicNoise(columns, rows, seed) {
  const grid = Float32Array.from({ length: columns * rows }, (_, i) => hash32(i, seed) / 4294967296);
  const read = (x, y) => grid[((y % rows + rows) % rows) * columns + (x % columns + columns) % columns];
  const mix = (a, b, t) => a + (b - a) * t;
  const fade = t => t * t * (3 - 2 * t);
  return (u, v) => {
    const x = u * columns, y = v * rows;
    const ix = Math.floor(x), iy = Math.floor(y);
    const tx = fade(x - ix), ty = fade(y - iy);
    return mix(mix(read(ix, iy), read(ix + 1, iy), tx), mix(read(ix, iy + 1), read(ix + 1, iy + 1), tx), ty);
  };
}

// Pack the open swash strands into the existing map. The red channel keeps
// its histogram-equalized bubble priority for wakes and sheltered or rocky surf.
export function foamPattern(size = 128) {
  const count = 11;
  const points = Array.from({ length: count ** 2 }, (_, i) => [
    0.12 + 0.76 * hash32(i, 41) / 4294967296,
    0.12 + 0.76 * hash32(i, 73) / 4294967296,
  ]);
  const rank = new Uint8Array(size ** 2);
  const histogram = new Uint32Array(256);
  const rgba = new Uint8Array(size ** 2 * 4);
  const warp = periodicNoise(3, 5, 815);
  const packets = periodicNoise(5, 7, 217);
  const threads = periodicNoise(8, 13, 679);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = (i + 0.5) * count / size, y = (j + 0.5) * count / size;
    const ix = Math.floor(x), iy = Math.floor(y);
    let first = Infinity, second = Infinity;
    for (let v = iy - 1; v <= iy + 1; v++) for (let u = ix - 1; u <= ix + 1; u++) {
      const p = points[((v + count) % count) * count + (u + count) % count];
      const d = (u + p[0] - x) ** 2 + (v + p[1] - y) ** 2;
      if (d < first) {
        second = first;
        first = d;
      } else second = Math.min(second, d);
    }
    const index = j * size + i;
    const k = Math.round(255 * Math.max(0, 1 - (Math.sqrt(second) - Math.sqrt(first)) * 0.93));
    rank[index] = k;
    histogram[k]++;
    rgba[index * 4 + 1] = Math.round(255 * Math.max(0, 1 - first));
    const u = (i + 0.5) / size, v = (j + 0.5) / size;
    const bend = warp(u, v) - 0.5;
    const packet = packets(u + bend * 0.16, v + bend * 0.12);
    const filament = threads(u, v + bend * 0.23 + (packet - 0.5) * 0.10);
    const strand = Math.max(0, 1 - Math.abs(filament - 0.55) * (4.8 - 2.4 * packet));
    rgba[index * 4 + 2] = Math.round(255 * strand * (0.32 + 0.68 * packet));
    rgba[index * 4 + 3] = 255;
  }
  let total = 0;
  for (let i = 0; i < histogram.length; i++) {
    const countAtRank = histogram[i];
    histogram[i] = Math.round((total + countAtRank * 0.5) * 255 / rank.length);
    total += countAtRank;
  }
  for (let i = 0; i < rank.length; i++) rgba[i * 4] = histogram[rank[i]];
  return rgba;
}
