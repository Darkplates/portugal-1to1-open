import assert from 'node:assert/strict';
import test from 'node:test';
import { compareLighting, linearLuminance, lowerFrameLighting } from '../../tools/qa/lighting-metrics.mjs';

function frame(rows) {
  return {
    width: rows[0].length, height: rows.length,
    rgba: Uint8Array.from(rows.flat(1).flatMap(colour => [...colour, 255])),
  };
}

test('lighting percentiles rank visible pixels by linear luminance in the lower 60%', () => {
  const blue = [0, 0, 255], red = [255, 0, 0], grey = [100, 100, 100], white = [255, 255, 255];
  const rows = [[white], [white], [red], [grey], [blue]];
  const above = lowerFrameLighting(frame(rows));
  assert.deepEqual([above.p10.rgb, above.p50.rgb, above.p90.rgb], [blue, grey, red]);
  assert.ok(Math.abs(above.spread - (0.2126 - 0.0722)) < 1e-10);
  assert.deepEqual(lowerFrameLighting(frame(rows.toReversed()), { bottomUp: true }), above);
  assert.deepEqual(lowerFrameLighting(frame([[red]])).p90.rgb, red);
});

test('PNG comparisons report whole-frame deltas and median luminance of matching wall rectangles', () => {
  const dark = [50, 50, 50], light = [120, 120, 120], sun = [220, 160, 110];
  const before = frame([[dark, dark], [dark, dark], [light, dark], [light, dark], [light, dark]]);
  const after = frame([[dark, dark], [dark, dark], [sun, dark], [sun, dark], [sun, dark]]);
  const walls = { lit: [0, 2, 1, 3], shade: [1, 2, 1, 3] };
  const metrics = compareLighting(before, after, walls);
  assert.equal(metrics.peakRgbDelta, 100);
  assert.equal(metrics.meanRgbDelta, 15);
  assert.equal(metrics.walls.candidate.sunlit.pixels, 3);
  assert.equal(metrics.walls.candidate.shadowed.pixels, 3);
  assert.equal(metrics.walls.candidate.ratio, linearLuminance(after.rgba, 16) / linearLuminance(after.rgba, 20));
  assert.ok(metrics.walls.candidate.ratio > metrics.walls.baseline.ratio);
  assert.ok(metrics.spreadRatio > 1);
  assert.throws(() => compareLighting(before, after, { ...walls, shade: [1, 1, 1, 2] }), /lower 60%/);
  assert.throws(() => compareLighting(before, frame([[dark]])), /identical viewport dimensions/);
});
