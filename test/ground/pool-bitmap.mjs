import { groundPaintLayers, rasterGroundColors } from '../../client/ground/texture.js';

export function cyan(r, g, b, minValue = 0) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
  if (max / 255 <= minValue || delta <= max * 0.35 || min !== r) return false;
  const hue = 180 + 60 * (b - g) / delta;
  return hue >= 170 && hue <= 200;
}

// Pixel-centre raster reference for the fill commands of this dry coastal fixture.
// The terrain is blended in the same canvas order and at the same opacity.
export function poolBitmap(tile, size = 512, api = { groundPaintLayers, rasterGroundColors }) {
  const rgba = api.rasterGroundColors(tile, size);
  const scale = size / tile.size;
  const paint = new Uint8Array(size ** 2);
  for (const layer of api.groundPaintLayers(tile)) {
    paint.fill(0);
    const color = Number.parseInt(layer.color.slice(1), 16);
    const fill = rings => {
      let south = Infinity, north = -Infinity;
      for (const ring of rings) for (let i = 1; i < ring.length; i += 2) {
        south = Math.min(south, ring[i]);
        north = Math.max(north, ring[i]);
      }
      const xs = [];
      for (let y = Math.max(0, Math.ceil(south * scale - 0.5)); y < Math.min(size, north * scale - 0.5); y++) {
        xs.length = 0;
        const sample = (y + 0.5) / scale;
        for (const ring of rings) for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
          const a = ring[j + 1], b = ring[i + 1];
          if ((a > sample) !== (b > sample)) xs.push(ring[j] + (ring[i] - ring[j]) * (sample - a) / (b - a));
        }
        xs.sort((a, b) => a - b);
        for (let i = 1; i < xs.length; i += 2) {
          const start = Math.max(0, Math.ceil(xs[i - 1] * scale - 0.5));
          const end = Math.min(size, Math.ceil(xs[i] * scale - 0.5));
          if (start < end) paint.fill(1, (size - y - 1) * size + start, (size - y - 1) * size + end);
        }
      }
    };
    if (layer.rings) fill(layer.rings);
    else for (let i = 0; i < layer.quads.length; i += 8) fill([layer.quads.subarray(i, i + 8)]);
    const r = color >>> 16, g = (color >>> 8) & 255, b = color & 255;
    for (let i = 0; i < paint.length; i++) if (paint[i]) {
      rgba[4 * i] = 0.1 * rgba[4 * i] + 0.9 * r;
      rgba[4 * i + 1] = 0.1 * rgba[4 * i + 1] + 0.9 * g;
      rgba[4 * i + 2] = 0.1 * rgba[4 * i + 2] + 0.9 * b;
    }
  }
  return rgba;
}
