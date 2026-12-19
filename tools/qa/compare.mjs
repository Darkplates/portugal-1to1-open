import { mkdir, readdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePng, encodePng } from './png.mjs';

export const PIXEL_THRESHOLD = 12;
const BLOCK = 8;
const C1 = (0.01 * 255) ** 2, C2 = (0.03 * 255) ** 2;

function luminance(image) {
  const { rgba, width, height } = image;
  const values = new Float32Array(width * height);
  for (let p = 0, i = 0; p < values.length; p++, i += 4) {
    values[p] = (0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2]) * rgba[i + 3] / 255;
  }
  return values;
}

function ssim(a, b, width, height) {
  let score = 0;
  for (let top = 0; top < height; top += BLOCK) {
    for (let left = 0; left < width; left += BLOCK) {
      const bottom = Math.min(height, top + BLOCK), right = Math.min(width, left + BLOCK);
      const count = (bottom - top) * (right - left);
      let sumA = 0, sumB = 0, squaresA = 0, squaresB = 0, cross = 0;
      for (let y = top; y < bottom; y++) {
        for (let i = y * width + left; i < y * width + right; i++) {
          const base = a[i], next = b[i];
          sumA += base;
          sumB += next;
          squaresA += base * base;
          squaresB += next * next;
          cross += base * next;
        }
      }
      const meanA = sumA / count, meanB = sumB / count;
      const varianceA = Math.max(0, squaresA / count - meanA ** 2);
      const varianceB = Math.max(0, squaresB / count - meanB ** 2);
      const covariance = cross / count - meanA * meanB;
      score += count * ((2 * meanA * meanB + C1) * (2 * covariance + C2)) /
        ((meanA ** 2 + meanB ** 2 + C1) * (varianceA + varianceB + C2));
    }
  }
  return Math.max(-1, Math.min(1, score / (width * height)));
}

function highFrequency(values, width, height) {
  if (width < 3 || height < 3) return 0;
  let energy = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let i = y * width + 1; i < (y + 1) * width - 1; i++) {
      const laplacian = 4 * values[i] - values[i - width] - values[i + width] - values[i - 1] - values[i + 1];
      energy += laplacian ** 2;
    }
  }
  return energy / ((width - 2) * (height - 2) * (4 * 255) ** 2);
}

export function compareFrames(baseline, candidate) {
  const { width, height } = baseline;
  if (width !== candidate.width || height !== candidate.height) {
    throw new Error(`Image sizes differ: ${width} × ${height} vs ${candidate.width} × ${candidate.height}`);
  }
  const a = baseline.rgba, b = candidate.rgba, stride = width * 4;
  const rgba = Buffer.allocUnsafe(stride * height * 3);
  let difference = 0, changed = 0;
  for (let y = 0; y < height; y++) {
    const row = y * stride, offset = row * 3;
    rgba.set(a.subarray(row, row + stride), offset);
    rgba.set(b.subarray(row, row + stride), offset + stride);
    for (let x = 0; x < stride; x += 4) {
      const i = row + x, j = offset + 2 * stride + x;
      const alphaA = a[i + 3] / 255, alphaB = b[i + 3] / 255;
      const r = Math.abs(a[i] * alphaA - b[i] * alphaB);
      const g = Math.abs(a[i + 1] * alphaA - b[i + 1] * alphaB);
      const blue = Math.abs(a[i + 2] * alphaA - b[i + 2] * alphaB);
      const peak = Math.max(r, g, blue);
      difference += r + g + blue;
      changed += Number(peak > PIXEL_THRESHOLD);
      rgba[j] = Math.min(255, Math.round(peak * 4));
      rgba[j + 1] = Math.min(255, Math.max(0, Math.round((peak - 32) * 2)));
      rgba[j + 2] = 0;
      rgba[j + 3] = 255;
    }
  }
  const lumaA = luminance(baseline), lumaB = luminance(candidate);
  return {
    metrics: {
      meanAbsoluteDifference: difference / (width * height * 3),
      ssim: ssim(lumaA, lumaB, width, height),
      highFrequencyBaseline: highFrequency(lumaA, width, height),
      highFrequencyCandidate: highFrequency(lumaB, width, height),
      changedPixelShare: changed / (width * height),
    },
    sheet: { width: width * 3, height, rgba },
  };
}

const escape = value => String(value).replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);

function renderReport(compared, issues) {
  const rows = compared.map(({ name, sheet, metrics }) => {
    const { meanAbsoluteDifference, ssim, highFrequencyBaseline, highFrequencyCandidate, changedPixelShare } = metrics;
    return `<article>
  <h2>${escape(name)}</h2>
  <p>Mean RGB difference ${meanAbsoluteDifference.toFixed(3)} · SSIM ${ssim.toFixed(4)} ·
     Changed pixels ${(changedPixelShare * 100).toFixed(2)}% ·
     High-frequency energy ${highFrequencyBaseline.toExponential(3)} → ${highFrequencyCandidate.toExponential(3)}</p>
  <figure>
    <figcaption><span>Baseline</span><span>Candidate</span><span>Difference heat map</span></figcaption>
    <a href="${encodeURIComponent(sheet)}"><img src="${encodeURIComponent(sheet)}" loading="lazy"
      alt="${escape(name)} baseline, candidate and difference heat map"></a>
  </figure>
</article>`;
  }).join('\n');
  return `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Portugal 1:1 visual regression</title>
<style>
body { margin: 0 auto; padding: 1.5rem; max-width: 120rem; background: #101518; color: #e8edef; font: 1rem system-ui; }
a { color: #9ad6ed; } h2 { margin: 0 0 .4rem; } p { margin: .4rem 0 1rem; }
article { margin: 1.5rem 0; padding: 1rem; background: #1d272d; }
figure { margin: 0; } figcaption { display: grid; grid-template-columns: repeat(3, 1fr); margin-bottom: .35rem; }
img { display: block; width: 100%; background: black; }
</style>
<h1>Portugal 1:1 visual regression</h1>
<p>${compared.length} compared · ${issues.length} incomplete · <a href="metrics.json">Metrics JSON</a></p>
<p>Ranked by mean absolute RGB difference. A pixel counts as changed if any RGB channel differs by more than
${PIXEL_THRESHOLD} of 255. Black in the heat map means zero difference.</p>
${issues.length ? `<h2>Incomplete comparisons</h2><ul>${issues.map(
    ({ name, error }) => `<li><strong>${escape(name)}</strong> — ${escape(error)}</li>`,
  ).join('')}</ul>` : ''}
${rows}
</html>\n`;
}

async function screenshots(directory) {
  const files = new Map();
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isFile() || !/\.png$/i.test(entry.name)) continue;
    const name = entry.name.slice(0, -4);
    const key = name.toLowerCase();
    if (files.has(key)) throw new Error(`Duplicate screenshot name: ${join(directory, entry.name)}`);
    files.set(key, entry.name);
  }
  const expected = new Map();
  if (entries.some(entry => entry.isFile() && entry.name === 'summary.json')) {
    const summary = JSON.parse(await readFile(join(directory, 'summary.json'), 'utf8'));
    for (const { camera } of summary.cameras ?? []) expected.set(camera.name.toLowerCase(), camera.name);
  }
  return { files, expected };
}

export async function compareDirectories(baselineDir, candidateDir, outDir) {
  const [baseline, candidate] = await Promise.all([screenshots(baselineDir), screenshots(candidateDir)]);
  await mkdir(outDir, { recursive: true });
  const [outPath, ...inputs] = await Promise.all([outDir, baselineDir, candidateDir].map(path => realpath(path)));
  if (inputs.includes(outPath)) throw new Error('The report directory must be separate from the screenshot directories');
  const compared = [], issues = [];
  const keys = new Set([...baseline.files.keys(), ...candidate.files.keys(),
    ...baseline.expected.keys(), ...candidate.expected.keys()]);
  if (!keys.size) issues.push({ name: 'Inputs', error: 'No PNG screenshots found. Use tour.mjs or capture.mjs --png.' });
  for (const key of [...keys].sort()) {
    const baselineFile = baseline.files.get(key), candidateFile = candidate.files.get(key);
    const firstFile = baselineFile ?? candidateFile;
    const name = firstFile?.slice(0, -4) ?? baseline.expected.get(key) ?? candidate.expected.get(key);
    if (!baselineFile || !candidateFile) {
      const missing = baselineFile ? 'candidate' : candidateFile ? 'baseline' : 'baseline and candidate';
      issues.push({ name, error: `Missing ${missing} PNG` });
      continue;
    }
    try {
      const [a, b] = await Promise.all([
        readFile(join(baselineDir, baselineFile)), readFile(join(candidateDir, candidateFile)),
      ]);
      const { metrics, sheet } = compareFrames(decodePng(a), decodePng(b));
      const file = `${name}-comparison.png`;
      await writeFile(join(outDir, file), encodePng(sheet));
      compared.push({ name, metrics, sheet: file });
    } catch (error) {
      issues.push({ name, error: error.message });
    }
  }
  compared.sort((a, b) => b.metrics.meanAbsoluteDifference - a.metrics.meanAbsoluteDifference ||
    b.metrics.changedPixelShare - a.metrics.changedPixelShare || a.name.localeCompare(b.name));
  const report = { pixelThreshold: PIXEL_THRESHOLD, compared, issues };
  await Promise.all([
    writeFile(join(outDir, 'index.html'), renderReport(compared, issues)),
    writeFile(join(outDir, 'metrics.json'), JSON.stringify(report, null, 2) + '\n'),
  ]);
  return report;
}

async function main([baseline, candidate, out, ...rest]) {
  if (!baseline || !candidate || !out || rest.length) {
    throw new Error('Usage: node tools/qa/compare.mjs <baselineDir> <candidateDir> <outDir>');
  }
  const report = await compareDirectories(baseline, candidate, out);
  console.log(`Compared ${report.compared.length}, incomplete ${report.issues.length}. Report: ${join(out, 'index.html')}`);
  return Number(report.issues.length > 0);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try { process.exitCode = await main(process.argv.slice(2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
