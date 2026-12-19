import assert from 'node:assert/strict';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { DOURO_OUTFLOW } from '../../client/ocean/regions.js';
import { riverGlitterTerms } from '../../client/ocean/tools/lighting-reference.mjs';
import { riverSkyReflection, riverTransmission, tidalWaterAt, WATER_PROFILE, waterFresnel }
  from '../../client/ocean/water-optics.js';

const luminance = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const unit = xyz => xyz.map(value => value / Math.hypot(...xyz));

test('grazing estuary water is reflection dominated and darker than the dusk sky', () => {
  const sky = [0.20, 0.27, 0.35];
  const depth = 22;
  const fresnel = waterFresnel(0.035);
  const reflected = luminance(riverSkyReflection(sky)) * fresnel;
  const maxBody = 0.024 * (1 - fresnel);
  const total = reflected + maxBody;
  assert.ok(reflected > 12 * maxBody);
  assert.ok(total > 0.45 * luminance(sky) && total < 0.68 * luminance(sky));
  assert.ok(Math.max(...riverTransmission(depth)) < 0.007);
  assert.ok(Math.min(...riverTransmission(0.6)) > 0.8 - Number.EPSILON);
  assert.ok(waterFresnel(0.65) < fresnel / 15);
});

test('grazing sun and its twilight aureole produce a directional glitter path', () => {
  const N = [0, 1, 0], V = unit([1, 0.033, 0]);
  const low = riverGlitterTerms(N, V, unit([-1, 0.035, 0]), 0.21, 0.35, 1.3);
  const offAxis = riverGlitterTerms(N, V, unit([-0.8, 0.035, 0.6]), 0.21, 0.35, 1.3);
  assert.ok(low.direct > 0.20);
  assert.ok(low.aureole > 0.10);
  assert.ok(offAxis.direct < low.direct * 0.05);
  const twilight = riverGlitterTerms(N, V, unit([-1, -0.006, 0]), 0, 0.35, 1.3);
  assert.equal(twilight.direct, 0);
  assert.ok(twilight.aureole > 0.16);
  assert.deepEqual(riverGlitterTerms(N, V, unit([-1, -0.25, 0]), 0, 0.35, 1.3), {
    direct: 0, aureole: 0,
  });
});

test('Douro outflow follows the inlet and fades downstream without an offshore halo', () => {
  const [outer, nearSea, mouth, inner] = DOURO_OUTFLOW;
  const strength = ([e, n]) => tidalWaterAt(0, e, n).weight;
  const weights = [inner, mouth, nearSea, outer].map(strength);
  for (let i = 1; i < weights.length; i++) assert.ok(weights[i] < weights[i - 1]);
  assert.equal(weights.at(-1), 0);
  assert.equal(tidalWaterAt(0, mouth[0], mouth[1]).profile, WATER_PROFILE.DOURO);
  for (const [e, n, halfWidth] of [nearSea, mouth, inner]) {
    assert.ok(strength([e, n]) > strength([e, n + halfWidth * 0.75]));
    assert.equal(strength([e, n + halfWidth + 10]), 0);
    assert.equal(strength([e, n - halfWidth - 10]), 0);
  }
  for (let e = outer[0] - 100; e <= inner[0]; e += 5) {
    assert.ok(Math.abs(strength([e, 164210]) - strength([e + 5, 164210])) < 0.015);
  }
  assert.equal(strength([...project(0, -8.66345, 41.13975)]), 1);
  assert.deepEqual(tidalWaterAt(0, NaN, 164170), { profile: WATER_PROFILE.FRESH, weight: 0 });
});

test('Tagus optical profile reaches the channel west of Belém and fades before Cascais', () => {
  const [belemE, belemN] = project(0, -9.2125, 38.6905);
  for (const range of [25, 400, 2000, 4500]) {
    const { profile, weight } = tidalWaterAt(0, belemE - range, belemN);
    assert.equal(profile, WATER_PROFILE.TAGUS);
    assert.ok(weight > 0.8);
  }
  assert.equal(tidalWaterAt(0, ...project(0, -9.42960, 38.69190)).weight, 0);
});
