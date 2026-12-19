import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_LOOKS, FORZA_LOOKS, LOOKS, NEUTRAL_LOOK, resolveLook } from '../../client/render/looks.js';

test('the golden-hour exposure limits apply in full unless a forza look releases them', () => {
  assert.equal(NEUTRAL_LOOK.goldenMeter, 1);
  for (const quality of ['low', 'medium']) assert.equal(resolveLook(DEFAULT_LOOKS[quality]).goldenMeter, 1, quality);
  for (const quality of ['high', 'ultra']) assert.equal(resolveLook(DEFAULT_LOOKS[quality]).goldenMeter, 0, quality);
  for (const [name, preset] of Object.entries(LOOKS)) {
    if (FORZA_LOOKS.includes(name)) assert.equal(resolveLook(name).goldenMeter, 0, name);
    else assert.equal(Object.hasOwn(preset, 'goldenMeter'), false, name);
  }
  assert.equal(resolveLook({ goldenMeter: 4 }).goldenMeter, 1);
  assert.equal(resolveLook({ goldenMeter: -1 }).goldenMeter, 0);
  assert.equal(resolveLook({ goldenMeter: NaN }).goldenMeter, 1);
});

test('the meter scales its golden factor by the look and nothing else', () => {
  const source = readFileSync(new URL('../../client/render/pipeline.js', import.meta.url), 'utf8');
  assert.match(source, /uGolden: golden \* this\.look\.goldenMeter \}/);
  assert.match(source, /uMeasureCoverage: golden > 0,/);
});
