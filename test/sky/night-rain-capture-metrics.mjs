import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { decodePng } from '../../tools/qa/png.mjs';

const controls = new Set(['rossio-night-clear-level', 'belem-night', 'lisboa-rua-augusta-rain', 'braga-rain']);
const rossioRain = new Set(['rossio-night-rain-level', 'rossio-night-storm-level']);
const rossioClear = 'rossio-night-clear-level';
const coefficients = [0.2126, 0.7152, 0.0722];
const rossioGround = [0.18, 0.53, 0.88, 0.94];
const lampHead = [825 / 1280, 289 / 720, 875 / 1280, 334 / 720];
const upperAir = [300 / 1280, 60 / 720, 900 / 1280, 200 / 720];

function luma(frame) {
  const { rgba, width, height } = frame;
  return Float64Array.from({ length: width * height }, (_, i) =>
    coefficients.reduce((sum, weight, c) => sum + weight * rgba[i * 4 + c], 0));
}

function region(width, height, normalized) {
  return normalized.map((value, i) => Math.round(value * (i % 2 ? height : width)));
}

function statistics(values, width, [x0, y0, x1, y1]) {
  const samples = [];
  let total = 0, highPass = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = y * width + x;
      const sample = values[i];
      samples.push(sample);
      total += sample;
      if (y > y0 && y + 1 < y1) highPass += (values[i - width] + values[i + width] - 2 * sample) ** 2;
    }
  }
  samples.sort((a, b) => a - b);
  return {
    mean: total / samples.length, p50: samples[Math.floor(samples.length * 0.50)],
    p95: samples[Math.floor(samples.length * 0.95)], p99: samples[Math.floor(samples.length * 0.99)],
    max: samples.at(-1), verticalHighPass: Math.sqrt(highPass / ((y1 - y0 - 2) * (x1 - x0))),
  };
}

export function reflectionLengths(before, after, width, [x0, y0, x1, y1], minimumGain = 9) {
  const active = new Uint8Array(after.length);
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = y * width + x;
      active[i] = after[i] - before[i] >= minimumGain;
    }
  }
  const lengths = [];
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const start = y * width + x;
      if (!active[start]) continue;
      const stack = [start];
      active[start] = 0;
      let left = x, right = x, top = y, bottom = y, area = 0;
      while (stack.length) {
        const i = stack.pop(), row = Math.floor(i / width), column = i % width;
        left = Math.min(left, column); right = Math.max(right, column);
        top = Math.min(top, row); bottom = Math.max(bottom, row);
        area++;
        // Join short breaks in one vertical streak. Keep separate lanes apart.
        for (let b = Math.max(y0, row - 5); b < Math.min(y1, row + 6); b++) {
          for (let a = Math.max(x0, column - 1); a < Math.min(x1, column + 2); a++) {
            const next = b * width + a;
            if (!active[next]) continue;
            active[next] = 0;
            stack.push(next);
          }
        }
      }
      const length = bottom - top + 1;
      if (length >= 12 && length >= 1.65 * (right - left + 1) && area >= length) lengths.push(length);
    }
  }
  return lengths.sort((a, b) => b - a);
}

export function compareNightRainFrame(name, before, after) {
  const { width, height } = before;
  if (width !== after.width || height !== after.height) throw new Error(`${name} capture sizes differ`);
  let difference = 0;
  for (let i = 0; i < before.rgba.length; i++) {
    if (i % 4 !== 3) difference += Math.abs(before.rgba[i] - after.rgba[i]);
  }
  const meanAbsoluteDifference = difference / (width * height * 3);
  if (!rossioRain.has(name) && name !== rossioClear) return { meanAbsoluteDifference };
  const previous = luma(before), candidate = luma(after);
  const ground = region(width, height, rossioGround);
  const groundStats = {
    meanAbsoluteDifference,
    groundBefore: statistics(previous, width, ground),
    groundAfter: statistics(candidate, width, ground),
  };
  if (name === rossioClear) return groundStats;
  const lamp = region(width, height, lampHead);
  const air = region(width, height, upperAir);
  const lengths = reflectionLengths(previous, candidate, width, ground);
  return {
    ...groundStats,
    airVerticalHighPassBefore: statistics(previous, width, air).verticalHighPass,
    airVerticalHighPassAfter: statistics(candidate, width, air).verticalHighPass,
    lampVerticalHighPassBefore: statistics(previous, width, lamp).verticalHighPass,
    lampVerticalHighPassAfter: statistics(candidate, width, lamp).verticalHighPass,
    reflectionCount: lengths.length, reflectionLengthsPixels: lengths,
    reflectionMeanLengthPixels: lengths.length ? lengths.reduce((sum, length) => sum + length, 0) / lengths.length : 0,
  };
}

async function main(baseline, candidate) {
  if (!baseline || !candidate) throw new Error('Usage: node test/sky/night-rain-capture-metrics.mjs <before> <after>');
  const cameras = JSON.parse(await readFile(new URL('../../tools/qa/cameras/wave30-night-rain.json', import.meta.url), 'utf8'));
  const results = {};
  for (const { name } of cameras) {
    const [before, after] = await Promise.all([baseline, candidate].map(async directory =>
      decodePng(await readFile(join(directory, `${name}.png`)))));
    results[name] = compareNightRainFrame(name, before, after);
    if (controls.has(name) && results[name].meanAbsoluteDifference > 0.1) process.exitCode = 1;
  }
  for (const name of rossioRain) {
    results[name].groundMeanAgainstClear = results[name].groundAfter.mean - results[rossioClear].groundAfter.mean;
  }
  process.stdout.write(JSON.stringify(results, null, 2) + '\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href && !process.env.NODE_TEST_CONTEXT) {
  await main(process.argv[2], process.argv[3]);
}
