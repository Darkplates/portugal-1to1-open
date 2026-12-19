import assert from 'node:assert/strict';
import test from 'node:test';
import { CALCADA_GLSL, pavingCubeDetail, pavingProjectedCubeDetail, ROSSIO_WAVE, rossioBandCoverage } from '../../client/ground/paving.js';

const width = 1280, height = 720;
const focal = height / (2 * Math.tan(67 * Math.PI / 360));
const across = [0.953, 0.303], along = [-0.303, 0.953];
const stonePitch = 0.0625;

// Orthogonal axes of the plaza, using the default FOV and the measured v7
// terrain at the control (9.79 m, rounded to 10 m for the plane).
function groundPoint(column, row, pitch = -0.9, eye = 40) {
  const u = (column - width / 2) / focal;
  const v = (height / 2 - row) / focal;
  const depth = (10 - eye) / (Math.sin(pitch) + v * Math.cos(pitch));
  const east = -4.38 + depth * u;
  const north = 14.69 + depth * (Math.cos(pitch) - v * Math.sin(pitch));
  return [east * across[0] + north * across[1], east * along[0] + north * along[1]];
}

function stonePoint(column, row, pitch, eye) {
  const [x, y] = groundPoint(column, row, pitch, eye);
  return [(x * across[0] + y * along[0]) / stonePitch, (x * across[1] + y * along[1]) / stonePitch];
}

test('Rossio shows cube and joint contrast within 15 m at the 20 m camera', t => {
  let samples = 0, dark = 0, light = 0, squared = 0;
  for (let j = height / 2; j < height; j += 3) for (let i = 0; i < width; i += 3) {
    const column = i + 0.5, row = j + 0.5;
    const point = (x, y) => stonePoint(column + x, row + y, -0.35, 20);
    const [x, y] = point(0, 0);
    if (Math.hypot(x * stonePitch + 4.38, y * stonePitch - 14.69) > 15) continue;
    const [rx, ry] = point(0.5, 0), [lx, ly] = point(-0.5, 0);
    const [bx, by] = point(0, 0.5), [tx, ty] = point(0, -0.5);
    const detail = pavingProjectedCubeDetail(x, y, [rx - lx, ry - ly], [bx - tx, by - ty]);
    dark = Math.min(dark, detail);
    light = Math.max(light, detail);
    squared += detail ** 2;
    samples++;
  }
  const rms = Math.sqrt(squared / samples);
  assert.ok(samples > 15_000);
  assert.ok(rms > 0.0014);
  assert.ok(light - dark > 0.018);
  t.diagnostic(`${samples} samples; detail RMS ${rms.toFixed(5)}, span [${dark.toFixed(5)}, ${light.toFixed(5)}]`);
});

test('close cubes have varied faces and dark joints at world locations', () => {
  const tones = Array.from({ length: 240 }, (_, i) => pavingCubeDetail(i * 0.05, 0.5, 0.05, 0.06));
  assert.ok(Math.min(...tones) < -0.035);
  assert.ok(Math.max(...tones) > 0.025);
  assert.ok(tones.filter(tone => tone > 0.015).length > 40);
});

function hardBand(x, y) {
  const { wavelength, bandPeriod, amplitude, duty } = ROSSIO_WAVE;
  const phase = (y + amplitude * Math.sin(x * 2 * Math.PI / wavelength)) / bandPeriod + duty / 2;
  return Number(phase - Math.floor(phase) < duty);
}

test('Rossio at 40 m confines pigment transitions to the sampled wave edges', t => {
  const offsets = Array.from({ length: 8 }, (_, i) => (i + 0.5) / 8 - 0.5);
  let samples = 0, edgePixels = 0, referenceEdges = 0, errorSum = 0;
  let minStoneSpan = Infinity, maxDetail = 0;
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
    const column = i + 0.5, row = j + 0.5;
    const [x, y] = groundPoint(column, row);
    if (Math.abs(x) > 24 || Math.abs(y) > 77) continue;
    const [rightX, rightY] = groundPoint(column + 0.5, row);
    const [leftX, leftY] = groundPoint(column - 0.5, row);
    const [downX, downY] = groundPoint(column, row + 0.5);
    const [upX, upY] = groundPoint(column, row - 0.5);
    const dx = [rightX - leftX, rightY - leftY];
    const dy = [downX - upX, downY - upY];
    const ink = rossioBandCoverage(x, y, dx, dy);
    const isEdge = ink > 0.01 && ink < 0.99;
    const state = hardBand(x, y);
    let reference = state;
    // Supersample transition pixels and neighbouring pure samples. The
    // four corner tests cheaply discard homogeneous interiors.
    if (isEdge || [-0.5, 0.5].some(a => [-0.5, 0.5].some(b =>
      hardBand(...groundPoint(column + a, row + b)) !== state))) {
      reference = 0;
      for (const a of offsets) for (const b of offsets) {
        reference += hardBand(...groundPoint(column + a, row + b)) / 64;
      }
    }
    edgePixels += Number(isEdge);
    referenceEdges += Number(reference > 0.01 && reference < 0.99);
    errorSum += Math.abs(ink - reference);
    // Invert the plaza rotation to recover the world stone axes.
    const spanX = (Math.abs(dx[0] * across[0] + dx[1] * along[0]) +
      Math.abs(dy[0] * across[0] + dy[1] * along[0])) / stonePitch;
    const spanY = (Math.abs(dx[0] * across[1] + dx[1] * along[1]) +
      Math.abs(dy[0] * across[1] + dy[1] * along[1])) / stonePitch;
    minStoneSpan = Math.min(minStoneSpan, Math.max(spanX, spanY));
    // Check enough phases to cover the boundary rows, seams and interiors.
    if (samples % 256 === 0) {
      maxDetail = Math.max(maxDetail, Math.abs(pavingCubeDetail(x / stonePitch, y / stonePitch, spanX, spanY)));
    }
    samples++;
  }
  const share = edgePixels / samples;
  const referenceShare = referenceEdges / samples;
  assert.ok(samples > 300_000);
  assert.ok(share > 0.01 && share < 0.09);
  assert.ok(Math.abs(share - referenceShare) < 0.003);
  assert.ok(errorSum / samples < 0.004);
  assert.ok(minStoneSpan > 0.5);
  assert.equal(maxDetail, 0);
  t.diagnostic(`${samples} samples; transitional pixels ${(100 * share).toFixed(2)}% ` +
    `vs ${(100 * referenceShare).toFixed(2)}% supersampled; mean coverage error ${(errorSum / samples).toFixed(5)}`);
  t.diagnostic(`Minimum stone footprint ${minStoneSpan.toFixed(3)} pitches/pixel; max stone-detail deviation ${maxDetail}`);
});

test('the exported Mar Largo scale describes complete cycles and crest-to-mean amplitude', () => {
  const { wavelength, bandPeriod, amplitude } = ROSSIO_WAVE;
  const dx = [0.015, 0], dy = [0, 0.01];
  for (const x of [-27.25, -1.6, 3.2, 14.3]) for (const y of [-7.75, -0.8, 0.3, 5]) {
    const ink = rossioBandCoverage(x, y, dx, dy);
    assert.ok(Math.abs(ink - rossioBandCoverage(x + wavelength, y, dx, dy)) < 1e-10);
    assert.ok(Math.abs(ink - rossioBandCoverage(x, y + bandPeriod, dx, dy)) < 1e-10);
  }
  const edge = bandPeriod * ROSSIO_WAVE.duty / 2;
  assert.ok(Math.abs(rossioBandCoverage(wavelength / 4, edge - amplitude, dx, dy) - 0.5) < 1e-10);
  assert.ok(Math.abs(rossioBandCoverage(wavelength * 3 / 4, edge + amplitude, dx, dy) - 0.5) < 1e-10);
  assert.match(CALCADA_GLSL, /pavingFootprint\(wave, dx, dy\)/);
  assert.match(CALCADA_GLSL, /vec2 stoneDx = dFdx\(stones\), stoneDy = dFdy\(stones\);/);
});

test('individual cube joints have no dominant lattice harmonic across an area of Rossio', t => {
  const side = 256, samples = side ** 2;
  const modes = [[0, 1], [1, -0.5], [1, 0.5], [0, 2], [2, 0], [2, 1], [2, -1]];
  const sweep = Array.from({ length: 41 }, (_, i) => (20 + i) / 32);
  const axes = [...sweep.map(k => [k, 0]), ...sweep.map(k => [0, k])];
  const frequencies = [...axes, ...modes, ...[...axes, ...modes].map(([kx, ky]) => [kx + ky / 8, ky - kx / 8])];
  const projection = frequencies.map(() => [0, 0]);
  let sum = 0, squared = 0;
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
    const x = -1400337 + (i + 0.5) / 4, y = -1687486 + (j + 0.5) / 4;
    const detail = pavingCubeDetail(x, y, 0.05, 0.05);
    sum += detail;
    squared += detail ** 2;
    for (let k = 0; k < frequencies.length; k++) {
      const [kx, ky] = frequencies[k];
      const phase = 2 * Math.PI * (kx * x + ky * y);
      projection[k][0] += detail * Math.cos(phase);
      projection[k][1] += detail * Math.sin(phase);
    }
  }
  const rms = Math.sqrt(squared / samples - (sum / samples) ** 2);
  const strengths = projection.map(([r, i]) => 2 * Math.hypot(r, i) / samples / rms);
  const east = Math.max(...strengths.slice(0, sweep.length));
  const north = Math.max(...strengths.slice(sweep.length, axes.length));
  const strongest = Math.max(...strengths);
  assert.ok(rms > 0.020);
  assert.ok(strongest < 0.06);
  t.diagnostic(`${samples} samples; detail RMS ${rms.toFixed(5)}; peak east ${east.toFixed(3)}, ` +
    `north ${north.toFixed(3)}, overall ${strongest.toFixed(3)} × RMS`);
});

for (const [eye, pitch] of [[11.6, -0.35], [14, -0.7], [20, -0.6]]) {
  test(`Rossio at ${eye} m ASL limits horizontal moiré as the projected joints get smaller`, t => {
    const rows = [];
    let squared = 0, samples = 0;
    const point = (column, row) => {
      const [x, y] = stonePoint(column, row, pitch, eye + 0.21);
      return [x - 87518 / stonePitch, y - 105486 / stonePitch];
    };
    for (let j = 360; j < 720; j++) {
      let sum = 0, points = 0;
      for (let i = 220; i < 1060; i += 2) {
        const [x, y] = point(i + 0.5, j + 0.5);
        const [rx, ry] = point(i + 1, j + 0.5), [lx, ly] = point(i, j + 0.5);
        const [bx, by] = point(i + 0.5, j + 1), [tx, ty] = point(i + 0.5, j);
        const detail = pavingProjectedCubeDetail(x, y, [rx - lx, ry - ly], [bx - tx, by - ty]);
        sum += detail;
        squared += detail ** 2;
        points++;
      }
      samples += points;
      rows.push(sum / points);
    }
    const rms = Math.sqrt(squared / samples);
    const line = Math.max(...rows.slice(2).map((value, i) => Math.abs(value - 2 * rows[i + 1] + rows[i])));
    assert.ok(rms > 0.0015 && rms < 0.05);
    assert.ok(line < 0.007);
    t.diagnostic(`${samples} samples; detail RMS ${rms.toFixed(5)}, peak row second difference ${line.toFixed(5)} linear`);
  });
}
