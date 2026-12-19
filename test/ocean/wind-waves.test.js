import assert from 'node:assert/strict';
import test from 'node:test';
import { reflectionRoughness } from '../../client/ocean/water-optics.js';
import { GRAVITY, TAU, swellSnapshot } from '../../client/ocean/waves.js';
import { WIND_WAVE_BANDS, windWaveAlignment, windWaveBandWeight } from '../../client/ocean/wind-waves.js';

test('estuary wind sea retains four crossing headings per band as shorter waves become unresolved', () => {
  const waves = WIND_WAVE_BANDS.flatMap(band => band.waves);
  assert.ok(waves.length >= 8);
  for (const { waves: band } of WIND_WAVE_BANDS) {
    const headings = band.map(([degrees]) => degrees % 180).sort((a, b) => a - b);
    for (let i = 0; i < headings.length; i++) {
      const gap = (headings[(i + 1) % headings.length] - headings[i] + 180) % 180;
      assert.ok(gap >= 25 && gap <= 70, `directional gap ${gap}°`);
    }
  }
  for (const [, wavelength] of waves) {
    const period = TAU / Math.sqrt(GRAVITY * TAU / wavelength);
    assert.ok(period < 3, `wind wave period ${period} s`);
  }
  assert.equal(windWaveBandWeight(WIND_WAVE_BANDS[1], 0.53), 0);
  assert.equal(windWaveBandWeight(WIND_WAVE_BANDS[0], 0.53), 1);
  assert.equal(windWaveBandWeight(WIND_WAVE_BANDS[0], 3.30), 0);
  assert.ok(swellSnapshot(2.4, 1, 512, 0.12, 0, 0).height < 0.08);
  assert.equal(swellSnapshot(2.4, 0).height, 2.4);
});

test('no resolved wind wave supplies more than 35 percent of slope variance', () => {
  for (const band of WIND_WAVE_BANDS) {
    for (const wave of band.waves) {
      // Worst case for this wave: full alignment, every other wave at its
      // minimum. The common band weight cancels even with partial filtering.
      const peakVariance = (wave[2] * windWaveAlignment(1)) ** 2 / 2;
      const otherVariance = band.waves.filter(component => component !== wave)
        .reduce((sum, component) => sum + (component[2] * windWaveAlignment(0)) ** 2 / 2, 0);
      assert.ok(peakVariance / (peakVariance + otherVariance) <= 0.35);
    }
  }
});

test('reflection filter widens with distance and the pixel footprint before saturating', () => {
  assert.equal(reflectionRoughness(20, 0.1), 0);
  for (const footprint of [0.1, 1, 8, 24]) {
    const spreads = [75, 100, 400, 1000, 1400, 2400, 2600]
      .map(distance => reflectionRoughness(distance, footprint));
    assert.ok(spreads.every((radius, index) => !index || radius > spreads[index - 1]));
  }
  assert.ok(reflectionRoughness(400, 4) > reflectionRoughness(400, 1));
  assert.ok(Math.abs(reflectionRoughness(100_000, 24) - 0.11) < 1e-12);
});
