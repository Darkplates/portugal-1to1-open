import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { openSeaDetailGLSL } from '../open-sea-detail.js';
import { surfFoamGLSL } from '../surf-foam.js';

const WIDTH = 1280, HEIGHT = 720, WINDOW = 128;
const CROP = [760, 560];
const GLITTER_CROP = [605, 540];
const FOAM_SIZE = 1024;
const FOAM_STEP = 0.25;
export const OPEN_SEA_BASELINE = 'c57965a';

export function baselineOpenSeaFragment(candidate, baseline) {
  // Isolate W282 even if the working tree already contains W280's depth
  // and atlas changes. Restore only the four edited fragments from HEAD.
  const spans = [
    ['  float exposedDetail', '  if (roughSea > 0.0) detail'],
    ['  float glitter =', '  vec2 foamUV ='],
    ['    float capCoverage =', '    float surfCoverage ='],
  ];
  let restored = candidate.replace(openSeaDetailGLSL, '');
  const section = (shader, start, end) => {
    const main = shader.indexOf('\nvoid main() {');
    const first = shader.indexOf(start, main);
    const last = shader.indexOf(end, first);
    assert.ok(main >= 0 && first > main && last > first, `Missing GLSL anchor ${start}`);
    return shader.slice(first, last);
  };
  for (const [start, end] of spans) {
    const baseStart = start === '  float exposedDetail' ? '  vec2 detail = openOceanWindSlopes' :
      start === '  float glitter =' ? '  float a2 = rough' : start;
    restored = restored.replace(section(restored, start, end), section(baseline, baseStart, end));
  }
  return restored;
}

export function openSeaProbeFragment(source) {
  const changes = [
    ['  vec2 heading = windDirection();', `  float actualFootprint = footprint;
  if (oProbeTerm == 20 || oProbeTerm == 21) footprint = max(footprint, 0.64);
  vec2 heading = windDirection();`],
    ['  if (roughSea > 0.0) detail', `  footprint = actualFootprint;
  if (oProbeTerm == 19 || oProbeTerm == 22) detail = vec2(0.0);
  if (roughSea > 0.0) detail`],
    ['  vec2 foamUV =', `  if (oProbeTerm == 24) {
    gl_FragColor = vec4(float(shore <= 90.0), float(max(calm, abs(coastProfile(rasterOccupancy))) >= 0.30),
      float(dist >= 6200.0), 1.0);
    return;
  }
  if (oProbeTerm >= 16) {
    float reflected = dot(mix(body, reflection, fresnel) + uSunColor * highlight, vec3(0.2126, 0.7152, 0.0722));
    if (oProbeTerm == 17 || oProbeTerm == 21 || oProbeTerm == 22)
      gl_FragColor = vec4(vec3(sqrt(highlight) * 0.48), 1.0);
    else if (oProbeTerm == 18) gl_FragColor = vec4(detail * 3.0 + 0.5, footprint / 2.0, 1.0);
    else gl_FragColor = vec4(vec3(reflected * 3.0), 1.0);
    return;
  }
  vec2 foamUV =`],
  ];
  const main = source.indexOf('\nvoid main() {');
  let body = source.slice(main);
  for (const [anchor, replacement] of changes) {
    assert.ok(body.includes(anchor), `Missing GLSL anchor ${anchor}`);
    body = body.replace(anchor, replacement);
  }
  return 'uniform int oProbeTerm;\n' + source.slice(0, main) + body;
}

export const openSeaFoamProbeFragment = /* glsl */ `
${surfFoamGLSL.split('// Crest patches follow the wind.')[0]}
${openSeaDetailGLSL}
void main() {
  vec2 p = vec2(-11231.0, 1952.0) + gl_FragCoord.xy * ${FOAM_STEP};
  vec2 heading = vec2(1.0, 0.0);
  float reference = windWhitecaps(p, heading, 13.0, 0.0);
  float revised = exposedSeaWhitecaps(p, heading, 13.0, 0.0);
  float residual = abs(exposedSeaWhitecaps(p, heading, 13.0, 6.5) - 0.016);
  gl_FragColor = vec4(reference, revised, residual, 1.0);
}
`;

function patchMetrics(pixels, channel) {
  const count = FOAM_SIZE * FOAM_SIZE;
  const mask = new Uint8Array(count);
  const queue = new Uint32Array(count);
  let mean = 0, visible = 0;
  for (let i = 0; i < count; i++) {
    mean += pixels[4 * i + channel];
    visible += mask[i] = Number(pixels[4 * i + channel] > 25);
  }
  const areas = [], widths = [];
  for (let i = 0; i < count; i++) {
    if (!mask[i]) continue;
    queue[0] = i;
    mask[i] = 0;
    let tail = 1, xSum = 0, ySum = 0, xx = 0, yy = 0, xy = 0, edge = false;
    for (let head = 0; head < tail; head++) {
      const current = queue[head], x = current % FOAM_SIZE, y = Math.floor(current / FOAM_SIZE);
      xSum += x;
      ySum += y;
      xx += x * x;
      yy += y * y;
      xy += x * y;
      edge ||= x === 0 || y === 0 || x === FOAM_SIZE - 1 || y === FOAM_SIZE - 1;
      for (let v = Math.max(0, y - 1); v <= Math.min(FOAM_SIZE - 1, y + 1); v++) {
        for (let u = Math.max(0, x - 1); u <= Math.min(FOAM_SIZE - 1, x + 1); u++) {
          const next = v * FOAM_SIZE + u;
          if (!mask[next]) continue;
          mask[next] = 0;
          queue[tail++] = next;
        }
      }
    }
    if (edge || tail < 4) continue;
    const vx = xx / tail - (xSum / tail) ** 2, vy = yy / tail - (ySum / tail) ** 2;
    const cv = xy / tail - xSum * ySum / tail ** 2;
    // Equivalent minor diameter of a filled ellipse from its second moments.
    widths.push(4 * FOAM_STEP * Math.sqrt(Math.max(0, (vx + vy - Math.hypot(vx - vy, 2 * cv)) / 2)));
    areas.push(tail * FOAM_STEP ** 2);
  }
  const quartiles = samples => {
    samples.sort((a, b) => a - b);
    return [0.25, 0.50, 0.75].map(rank => samples[Math.floor(rank * samples.length)]);
  };
  return { mean: mean / (255 * count), visible: visible / count, patches: areas.length,
    areaQuartiles: quartiles(areas), widthQuartiles: quartiles(widths) };
}

export function checkOpenSeaFoam(pixels) {
  assert.equal(pixels.length, FOAM_SIZE ** 2 * 4);
  const before = patchMetrics(pixels, 0), after = patchMetrics(pixels, 1);
  let residual = 0;
  for (let i = 2; i < pixels.length; i += 4) residual = Math.max(residual, pixels[i]);
  // The storm path still takes its independent W194 fraction. The clear
  // mask multiplies the same capStrength at every wind speed.
  const windCoverage = wind => {
    const x = Math.min(1, Math.max(0, (wind - 3.5) / 19.5));
    const strength = x * x * (3 - 2 * x) * 0.6;
    return [before.mean * strength, after.mean * strength];
  };
  const result = { before, after, capCoverage: [windCoverage(10.5), windCoverage(22)], residual };
  console.log('Open-sea whitecaps:', JSON.stringify(result));
  assert.equal(residual, 0, 'the 6.5 m footprint returns the existing coverage');
  assert.ok(after.patches > 40, 'the mask includes enough complete patches for quartiles');
  assert.ok(after.areaQuartiles[2] / after.areaQuartiles[0] >= 3, 'patch areas must span at least a factor of three');
  assert.ok(after.widthQuartiles[2] / after.widthQuartiles[0] >= 1.6, 'remove the population of single-width strokes');
  assert.ok(after.widthQuartiles[1] > 1.2, 'the typical whitecap must have a resolved interior');
  assert.ok(before.areaQuartiles[2] / before.areaQuartiles[0] < 3, 'HEAD must fail the patch area spread');
  assert.ok(before.widthQuartiles[2] / before.widthQuartiles[0] < 1.6, 'the baseline must reproduce single-width ticks');
  assert.ok(Math.abs(after.mean / before.mean - 1) <= 0.20, 'mean resolved foam must stay within 20% of HEAD');
  return result;
}

function crop(pixels, [left, top], channel) {
  const window = new Float64Array(WINDOW ** 2);
  for (let y = 0; y < WINDOW; y++) for (let x = 0; x < WINDOW; x++) {
    const i = ((HEIGHT - 1 - top - y) * WIDTH + left + x) * 4;
    assert.equal(pixels[i + 3], 255, 'the spectral window must be entirely over water');
    window[y * WINDOW + x] = pixels[i + channel];
  }
  return window;
}

function fft(real, imag) {
  for (let i = 1, j = 0; i < WINDOW; i++) {
    let bit = WINDOW >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [real[i], real[j]] = [real[j], real[i]];
      [imag[i], imag[j]] = [imag[j], imag[i]];
    }
  }
  for (let size = 2; size <= WINDOW; size *= 2) {
    for (let first = 0; first < WINDOW; first += size) for (let j = 0; j < size / 2; j++) {
      const a = first + j, b = a + size / 2, angle = -2 * Math.PI * j / size;
      const c = Math.cos(angle), s = Math.sin(angle);
      const r = real[b] * c - imag[b] * s, i = real[b] * s + imag[b] * c;
      real[b] = real[a] - r;
      imag[b] = imag[a] - i;
      real[a] += r;
      imag[a] += i;
    }
  }
}

function spectrum(samples, minimumFrequency = 4) {
  const power = new Float64Array(samples.length);
  const real = new Float64Array(samples.length), imag = new Float64Array(samples.length);
  const r = new Float64Array(WINDOW), i = new Float64Array(WINDOW);
  const mean = samples.reduce((sum, value) => sum + value, 0) / samples.length;
  const taper = Array.from({ length: WINDOW }, (_, x) => 0.5 - 0.5 * Math.cos(2 * Math.PI * x / (WINDOW - 1)));
  for (let row = 0; row < WINDOW; row++) {
    const start = row * WINDOW;
    for (let x = 0; x < WINDOW; x++) r[x] = (samples[start + x] - mean) * taper[x] * taper[row];
    i.fill(0);
    fft(r, i);
    real.set(r, start);
    imag.set(i, start);
  }
  for (let x = 0; x < WINDOW; x++) {
    for (let y = 0; y < WINDOW; y++) {
      r[y] = real[y * WINDOW + x];
      i[y] = imag[y * WINDOW + x];
    }
    fft(r, i);
    for (let y = 0; y < WINDOW; y++) power[y * WINDOW + x] = r[y] ** 2 + i[y] ** 2;
  }
  let total = 0, fineEnergy = 0, peak = 0, frequency = [];
  for (let y = 0; y < WINDOW; y++) for (let x = 0; x < WINDOW; x++) {
    const kx = x <= WINDOW / 2 ? x : x - WINDOW;
    const ky = y <= WINDOW / 2 ? y : y - WINDOW;
    const radius = Math.hypot(kx, ky);
    if (radius < minimumFrequency || radius > 56) continue;
    total += power[y * WINDOW + x];
    if (radius >= 8) fineEnergy += power[y * WINDOW + x];
    let group = 0;
    for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) {
      const neighbour = Math.hypot(kx + u, ky + v);
      if (neighbour >= minimumFrequency && neighbour <= 56) {
        group += power[((y + v + WINDOW) % WINDOW) * WINDOW + (x + u + WINDOW) % WINDOW];
      }
    }
    if (group > peak) {
      peak = group;
      frequency = [kx, ky];
    }
  }
  return { fraction: peak / total, frequency, periodPixels: WINDOW / Math.hypot(...frequency),
    fineRms: Math.sqrt(fineEnergy) / (WINDOW ** 2) };
}

function glitterRecurrence(samples) {
  // Remove the broad glint envelope before measuring recurring bright cells.
  const field = samples.map((value, i) => {
    const x = i % WINDOW, y = Math.floor(i / WINDOW);
    let local = 0, count = 0;
    for (let v = Math.max(0, y - 4); v <= Math.min(WINDOW - 1, y + 4); v++) {
      for (let u = Math.max(0, x - 4); u <= Math.min(WINDOW - 1, x + 4); u++) {
        local += samples[v * WINDOW + u];
        count++;
      }
    }
    return value - local / count;
  });
  const extent = 36;
  const grid = new Map();
  for (let dy = -extent; dy <= extent; dy++) for (let dx = -extent; dx <= extent; dx++) {
    let ab = 0, aa = 0, bb = 0;
    for (let y = Math.max(0, -dy); y < Math.min(WINDOW, WINDOW - dy); y++) {
      for (let x = Math.max(0, -dx); x < Math.min(WINDOW, WINDOW - dx); x++) {
        const a = field[y * WINDOW + x], b = field[(y + dy) * WINDOW + x + dx];
        ab += a * b;
        aa += a * a;
        bb += b * b;
      }
    }
    grid.set(dy * (2 * extent + 1) + dx, aa && bb ? ab / Math.sqrt(aa * bb) : 0);
  }
  let peak = 0, lag = [];
  for (let y = -extent + 1; y < extent; y++) for (let x = -extent + 1; x < extent; x++) {
    const radius = Math.hypot(x, y);
    if (radius < 4 || radius > extent - 1) continue;
    const key = y * (2 * extent + 1) + x, value = grid.get(key);
    if (value <= peak) continue;
    const neighbours = [-1, 0, 1].flatMap(v => [-1, 0, 1].filter(u => u || v)
      .map(u => grid.get(key + v * (2 * extent + 1) + u)));
    if (neighbours.some(other => other > value)) continue;
    peak = value;
    lag = [x, y];
  }
  return { peak, lag, contrast: Math.sqrt(field.reduce((sum, value) => sum + value * value, 0) / field.length) };
}

function carrierCorrelation(a, b) {
  const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;
  const meanA = mean(a), meanB = mean(b);
  let aa = 0, bb = 0, ab = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] - meanA, y = b[i] - meanB;
    aa += x * x;
    bb += y * y;
    ab += x * y;
  }
  return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
}

export function checkOpenSeaSurface(directory, site) {
  const get = (side, term, window = CROP, channel = 0) =>
    crop(readFileSync(join(directory, `${site}-${side}.bin.${term}.rgba`)), window, channel);
  const slope = get('before', 18, CROP, 2);
  const sides = ['before', 'after'];
  const fineSignals = sides.map(side => {
    const noFine = get(side, 20);
    return get(side, 16).map((value, i) => value - noFine[i]);
  });
  const result = {
    footprintMetres: [Math.min(...slope) * 2 / 255, Math.max(...slope) * 2 / 255],
    stripes: sides.map(side => spectrum(get(side, 16))),
    fineStripes: fineSignals.map(signal => spectrum(signal, 6)),
    legacyCarrierCorrelation: carrierCorrelation(...fineSignals),
    withoutWindNormals: spectrum(get('before', 19)),
    withoutFineBand: spectrum(get('before', 20)),
    glitter: sides.map(side => glitterRecurrence(get(side, 17, GLITTER_CROP))),
    glitterWithoutFineBand: glitterRecurrence(get('before', 21, GLITTER_CROP)),
    glitterWithoutWindNormals: glitterRecurrence(get('before', 22, GLITTER_CROP)),
  };
  console.log(site, 'surface patterns:', JSON.stringify(result));
  const [beforeStripes, afterStripes] = result.stripes;
  assert.ok(beforeStripes.fraction > 0.08, 'HEAD must reproduce an isolated peak in the surface shading');
  assert.ok(afterStripes.fraction <= 0.08, 'no neighbourhood may hold more than 8% of the shading spectrum');
  assert.ok(result.fineStripes[0].fineRms >= 0.10 && Math.abs(result.legacyCarrierCorrelation) <= 0.25,
    'the exposed surface must lose the measurable legacy fine-carrier pattern');
  const [beforeGlitter, afterGlitter] = result.glitter;
  assert.ok(beforeGlitter.peak > 0.25, 'HEAD must reproduce repeating glitter cells');
  assert.ok(afterGlitter.peak <= 0.25 && afterGlitter.contrast >= 1,
    'separate glitter peaks must not repeat, while the resolved sparks retain contrast');
  return result;
}

export function checkOpenSeaGuards(directory, site) {
  const get = (side, term) => readFileSync(join(directory, `${site}-${side}.bin.${term}.rgba`));
  const mask = get('before', 24), before = get('before', 0), after = get('after', 0);
  const regions = [
    { region: 'shore ≤ 90 m', pixels: 0, changed: 0 },
    { region: 'protected fetch ≥ 0.30', pixels: 0, changed: 0 },
    { region: 'horizon ≥ 6.2 km', pixels: 0, changed: 0 },
  ];
  for (let i = 0; i < mask.length; i += 4) {
    if (!mask[i + 3]) continue;
    const delta = Math.max(Math.abs(before[i] - after[i]), Math.abs(before[i + 1] - after[i + 1]),
      Math.abs(before[i + 2] - after[i + 2]));
    for (let j = 0; j < regions.length; j++) {
      if (!mask[i + j]) continue;
      regions[j].pixels++;
      regions[j].changed += Number(delta > 1);
    }
  }
  console.log(site, 'protected water:', JSON.stringify(regions));
  for (const { region, pixels, changed } of regions) {
    assert.ok(changed <= pixels * 0.001, `${site}: changed protected water in ${region}`);
  }
}
