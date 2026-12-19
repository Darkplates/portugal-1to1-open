import assert from 'node:assert/strict';
import { surfFoamGLSL } from '../surf-foam.js';

const probePrelude = /* glsl */ `
const float SURF_REACH = 145.0;
const float TAU_OCEAN = 6.28318530718;
uniform vec2 oOrigin;
float seaDepth(float shore, float slope, float sand) { return shore; }
float rockShore(vec4 coast) { return coast.y; }
float shoreCarrier(vec2 p, float shore) { return shore / 30.0; }
${surfFoamGLSL}
`;

export const windStreakFragment = /* glsl */ `
${probePrelude}
void main() {
  vec2 q = gl_FragCoord.xy * 0.25 + vec2(-17500.0, -36700.0);
  float packet = surfNoise(q / vec2(20.0, 7.5));
  float oldStrand = cos((q.y + 1.4 * sin(q.x * 0.12 + packet * 3.6)) * 1.19 + q.x * 0.14);
  float before = smoothstep(0.50, 0.76, packet) * smoothstep(0.77, 0.99, oldStrand);
  float after = stormWindStreak(q, packet, 0.0);
  float far = stormWindStreak(q, packet, 2.8);
  gl_FragColor = vec4(before, after, far, 1.0);
}
`;

export const WHITECAP_LEVELS = [0.07, 0.10, 0.145, 0.18];

export const whitecapFragment = coverage => /* glsl */ `
${probePrelude}
void main() {
  const float coverage = ${coverage};
  vec2 q = gl_FragCoord.xy * 0.25 + vec2(-17500.0, -36700.0);
  float packet = surfNoise(q / vec2(20.0, 7.5));
  float crest = cos(dot(q, vec2(0.71, 0.28)) + packet * 3.3);
  float limit = 1.0 - 4.7 * coverage;
  float before = smoothstep(limit - 0.08, limit + 0.17, packet) * smoothstep(0.35, 0.97, crest) *
    smoothstep(0.0, 0.015, coverage);
  vec2 heading = vec2(1.0, 0.0);
  float after = stormWindFoam(q, heading, 0.0, 0.0, coverage, 0.0);
  float farError = abs(stormWindFoam(q, heading, 0.0, 6.5, coverage, 1.0) - coverage);
  gl_FragColor = vec4(before, after, farError, 1.0);
}
`;

const SIZE = 1024;
const PERIOD = 21; // W190's 2*pi / 1.19 metres at four samples per metre.

function correlation(pixels, channel, dx, dy) {
  let sumA = 0, sumB = 0, varianceA = 0, varianceB = 0, product = 0;
  for (let y = 0; y < SIZE - dy; y++) for (let x = 0; x < SIZE - dx; x++) {
    const start = 4 * (y * SIZE + x) + channel;
    const a = pixels[start], b = pixels[start + 4 * (dy * SIZE + dx)];
    sumA += a;
    sumB += b;
    varianceA += a * a;
    varianceB += b * b;
    product += a * b;
  }
  const count = (SIZE - dx) * (SIZE - dy);
  return (product - sumA * sumB / count) /
    Math.sqrt((varianceA - sumA ** 2 / count) * (varianceB - sumB ** 2 / count));
}

export function checkWindStreaks(pixels) {
  assert.equal(pixels.length, 4 * SIZE ** 2);
  const totals = [0, 0];
  for (let i = 0; i < pixels.length; i += 4) {
    assert.equal(pixels[i + 2], 0, 'distant streaks fade out');
    assert.equal(pixels[i + 3], 255, 'the field must cover the readback');
    totals[0] += pixels[i];
    totals[1] += pixels[i + 1];
  }
  const mean = totals.map(total => total / (255 * SIZE ** 2));
  const repeat = [0, 1].map(channel => correlation(pixels, channel, 0, PERIOD));
  const along = correlation(pixels, 1, 8, 0);
  const across = correlation(pixels, 1, 0, 8);
  const stats = { mean, crosswindPeriodCorrelation: repeat, along2m: along, across2m: across, samples: SIZE ** 2 };
  assert.ok(repeat[0] > 0.30 && Math.abs(repeat[1]) < 0.12, 'the regular five-metre comb must disappear: ' + JSON.stringify(stats));
  assert.ok(along > 0.65 && along - across > 0.35, 'the strands must be elongated with the wind');
  assert.ok(Math.abs(mean[1] / mean[0] - 1) < 0.25, 'resolved streaks must keep comparable coverage: ' + JSON.stringify(stats));
  return stats;
}

export function checkWhitecaps(pixels, coverage) {
  assert.equal(pixels.length, 4 * SIZE ** 2);
  const totals = [0, 0], occupied = [0, 0];
  for (let i = 0; i < pixels.length; i += 4) {
    assert.equal(pixels[i + 2], 0, 'unresolved whitecaps converge to the input coverage');
    assert.equal(pixels[i + 3], 255, 'the field must cover the readback');
    for (let channel = 0; channel < 2; channel++) {
      totals[channel] += pixels[i + channel];
      occupied[channel] += Number(pixels[i + channel] / 255 > 0.10);
    }
  }
  const mean = totals.map(total => total / (255 * SIZE ** 2));
  const areaAbovePointOne = occupied.map(count => count / SIZE ** 2);
  const stats = { coverage, mean, areaAbovePointOne, samples: SIZE ** 2 };
  for (const [before, after] of [mean, areaAbovePointOne]) {
    assert.ok(Math.abs(after / before - 1) <= 0.10, 'whitecap area must match within 10%: ' + JSON.stringify(stats));
  }
  if (coverage === 0.145) {
    const lags = [2, 4, 6, 8, 9, 10, 12, 16, 20, 22, 24, 28];
    stats.lagMetres = lags;
    stats.along = lags.map(lag => [0, 1].map(channel => correlation(pixels, channel, 4 * lag, 0)));
    stats.across = lags.map(lag => [0, 1].map(channel => correlation(pixels, channel, 0, 4 * lag)));
    // Sample a wavelength and its flanking troughs normal to the old crests.
    stats.normalToOldCrests = [[15, 6], [31, 12], [46, 18]]
      .map(([dx, dy]) => [0, 1].map(channel => correlation(pixels, channel, dx, dy)));
    const [left, peak, right] = stats.normalToOldCrests;
    const prominence = peak.map((value, i) => value - (left[i] + right[i]) / 2);
    assert.ok(prominence[0] > 0.40 && prominence[1] < 0.10 && peak[1] < 0.25,
      'the 8.3 m crest comb must disappear: ' + JSON.stringify(stats));
    assert.ok(stats.along[0][1] > stats.across[0][1] + 0.25, 'whitecaps must be elongated with the wind');
    for (const axis of [stats.along, stats.across]) {
      for (let i = 1; i < lags.length; i++) {
        assert.ok(axis[i][1] - axis[i - 1][1] < 0.12, 'whitecaps must not repeat along either axis');
      }
    }
  }
  return stats;
}
