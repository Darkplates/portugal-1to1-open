import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateCameras } from './cameras.mjs';
import { decodePng } from './png.mjs';

const linear = Array.from({ length: 256 }, (_, byte) => {
  const c = byte / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

export function linearLuminance(rgba, offset) {
  return 0.2126 * linear[rgba[offset]] + 0.7152 * linear[rgba[offset + 1]] +
    0.0722 * linear[rgba[offset + 2]];
}

export function lowerFrameLighting({ width, height, rgba }, { bottomUp = false } = {}) {
  const count = width * Math.max(1, Math.floor(height * 0.6));
  const start = bottomUp ? 0 : width * height - count;
  const pixels = new Uint32Array(count);
  const luma = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    pixels[i] = i;
    luma[i] = linearLuminance(rgba, (start + i) * 4);
  }
  pixels.sort((a, b) => luma[a] - luma[b]);
  function percentile(q) {
    const i = pixels[Math.ceil(q * count) - 1];
    const offset = (start + i) * 4;
    return { rgb: Array.from(rgba.subarray(offset, offset + 3)), luminance: luma[i] };
  }
  const [p10, p50, p90] = [0.1, 0.5, 0.9].map(percentile);
  return { p10, p50, p90, spread: p90.luminance - p10.luminance };
}

export function wallLighting({ width, height, rgba }, { lit, shade }) {
  function sample(rect) {
    if (!Array.isArray(rect) || rect.length !== 4 || !rect.every(Number.isInteger)) {
      throw new Error('Expected wall rectangle [x, y, width, height] in pixels');
    }
    const [x, y, w, h] = rect;
    if (x < 0 || y < height - Math.max(1, Math.floor(height * 0.6)) ||
        w <= 0 || h <= 0 || x + w > width || y + h > height) {
      throw new Error('Wall rectangle must be inside the lower 60% of the frame');
    }
    const luminance = new Float64Array(w * h);
    for (let j = 0, i = 0; j < h; j++) {
      for (let k = 0; k < w; k++, i++) luminance[i] = linearLuminance(rgba, ((y + j) * width + x + k) * 4);
    }
    luminance.sort();
    return { pixels: luminance.length, median: luminance[Math.floor((luminance.length - 1) / 2)] };
  }
  const sunlit = sample(lit), shadowed = sample(shade);
  return { sunlit, shadowed, ratio: shadowed.median > 0 ? sunlit.median / shadowed.median : null };
}

export function compareLighting(before, after, wallRects) {
  if (before.width !== after.width || before.height !== after.height) {
    throw new Error('Lighting comparisons require identical viewport dimensions');
  }
  const baseline = lowerFrameLighting(before);
  const candidate = lowerFrameLighting(after);
  let rgbDelta = 0, peakRgbDelta = 0;
  for (let p = 0; p < before.rgba.length; p += 4) {
    for (let c = 0; c < 3; c++) {
      const delta = Math.abs(before.rgba[p + c] - after.rgba[p + c]);
      rgbDelta += delta;
      peakRgbDelta = Math.max(peakRgbDelta, delta);
    }
  }
  return {
    baseline, candidate, meanRgbDelta: rgbDelta / (before.width * before.height * 3), peakRgbDelta,
    spreadRatio: baseline.spread > 0 ? candidate.spread / baseline.spread : null,
    ...(wallRects && { walls: { baseline: wallLighting(before, wallRects), candidate: wallLighting(after, wallRects) } }),
  };
}

async function main([cameras, baseline, candidate, wallFile, ...rest]) {
  if (!cameras || !baseline || !candidate || rest.length) {
    throw new Error('Usage: node tools/qa/lighting-metrics.mjs <cameras.json> <baselineDir> <candidateDir> [wall-rectangles.json]');
  }
  const shots = validateCameras(JSON.parse(await readFile(cameras, 'utf8')));
  const walls = wallFile ? JSON.parse(await readFile(wallFile, 'utf8')) : {};
  const names = new Set(shots.map(shot => shot.name));
  if (!walls || typeof walls !== 'object' || Array.isArray(walls) ||
      Object.entries(walls).some(([name, value]) => !names.has(name) || !value || typeof value !== 'object')) {
    throw new Error('Expected wall rectangles keyed by camera name');
  }
  const report = [];
  for (const { name } of shots) {
    const buffers = await Promise.all([baseline, candidate].map(dir => readFile(join(dir, name + '.png'))));
    const [before, after] = buffers.map(decodePng);
    report.push({ name, ...compareLighting(before, after, Object.hasOwn(walls, name) ? walls[name] : undefined) });
  }
  console.log(JSON.stringify(report, null, 2));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try { await main(process.argv.slice(2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
