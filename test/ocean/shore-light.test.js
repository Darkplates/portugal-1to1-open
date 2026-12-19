import assert from 'node:assert/strict';
import test from 'node:test';
import { solarPosition } from '../../client/engine/solar.js';
import { diffuseSkyLight, solarLightAt } from '../../client/sky/atmosphere.js';
import { opticalDepth } from '../../client/ocean/depth.js';
import { seaBodyLight, shoreBottomVisibility, shoreTwilightWeight } from '../../client/ocean/shore-light.js';
import { smooth } from '../../client/ocean/regions.js';
import { waterSolarFill } from '../../client/ocean/water-optics.js';

test('the clear lagoon body follows daylight monotonically through civil twilight', t => {
  const luma = (rgb, pigment) => 0.2126 * rgb[0] * pigment[0] +
    0.7152 * rgb[1] * pigment[1] + 0.0722 * rgb[2] * pigment[2];
  const pigment = [0.017, 0.088, 0.085];
  const measure = elevation => {
    const ambient = diffuseSkyLight(elevation, 0.16, 0, 0, true).ambient;
    const height = Math.sin(elevation * Math.PI / 180);
    const beam = solarLightAt(80, elevation, elevation, 1, 0.16);
    const light = Math.min(beam.intensity, 2.7) * smooth(-8, 3, elevation) * smooth(-0.035, 0.055, height);
    return luma(seaBodyLight(ambient, light, height), pigment);
  };
  const values = Array.from({ length: 23 }, (_, step) => measure(10 - step));
  assert.ok(values.every((value, i) => i === 0 || value <= values[i - 1]));
  const noon = measure(74.63);
  assert.ok(measure(-4.17) / noon <= 0.11);
  assert.ok(measure(-11.35) / noon <= 0.03);
  assert.equal(waterSolarFill(2.7, -0.02), 0);
  t.diagnostic('Body luma, +10 to −12 degrees: ' + values.map(value => value.toFixed(5)).join(' '));
});

test('the Foz optics retain daytime light and smoothly give way to twilight and night', () => {
  const atFoz = time => solarPosition(41.149, -8.676, new Date(`2026-12-04T${time}:00Z`)).direction[1];
  assert.equal(shoreTwilightWeight(atFoz('13:00'), 0, 0), 0);
  assert.equal(shoreTwilightWeight(atFoz('17:30'), 0, 0), 1);
  assert.equal(shoreTwilightWeight(atFoz('21:00'), 0, 0), 1);
  let previous = 1;
  for (let i = -10; i <= 20; i++) {
    const weight = shoreTwilightWeight(i / 100, 0, 0);
    assert.ok(weight <= previous && previous - weight < 0.08);
    previous = weight;
  }
});

test('the coastal correction yields smoothly to the estuary and storm optics', () => {
  assert.equal(shoreTwilightWeight(-0.1, 1, 0), 0);
  assert.equal(shoreTwilightWeight(-0.1, 0, 1), 0);
  assert.equal(shoreTwilightWeight(-0.1, 0, 0.1), 0);
  assert.equal(shoreTwilightWeight(-0.1, 0, 0.05), 0.5);
  assert.equal(shoreTwilightWeight(-0.1, 0.5, 0.05), 0.25);
});

test('the low-light bottom tint fades by optical depth with a continuous cross-shore gradient', () => {
  assert.equal(shoreBottomVisibility(0, 0), 1);
  assert.equal(shoreBottomVisibility(12, 0), 0.5);
  assert.equal(shoreBottomVisibility(24, 0), 0);
  assert.equal(shoreBottomVisibility(65, 0), 0);
  assert.ok(shoreBottomVisibility(12, 0.5) < shoreBottomVisibility(12, 0));
  for (const [slope, beach] of [[0.08, 1], [0.2, 0.5], [0.7, 0]]) {
    const weight = shore => shoreBottomVisibility(opticalDepth(shore, slope, beach), 0);
    let previous = weight(0);
    let lastVisible = 0;
    for (let metres = 1; metres <= 250; metres++) {
      const current = weight(metres);
      assert.ok(current <= previous && previous - current < 0.049);
      if (current > 0) lastVisible = metres;
      previous = current;
    }
    assert.ok(lastVisible > 30 && lastVisible < 180);
  }
});
