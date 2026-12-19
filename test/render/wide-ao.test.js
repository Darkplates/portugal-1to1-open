import assert from 'node:assert/strict';
import test from 'node:test';
import { FORZA_LOOKS, LOOKS, LOOK_FIELDS, NEUTRAL_LOOK, resolveLook } from '../../client/render/looks.js';
import { PRESETS, WIDE_AO, wideAoFade, wideAoRadius } from '../../client/render/settings.js';
import * as shader from '../../client/render/shaders.js';

test('wide AO is enabled on High and Ultra only', () => {
  for (const name of ['low', 'medium']) {
    const preset = PRESETS[name];
    assert.deepEqual([preset.wideAoScale, preset.wideAoRange, preset.wideAoDirections, preset.wideAoSteps], [0, 0, 0, 0], name);
  }
  assert.equal(PRESETS.low.aoSamples, 0);
  assert.equal(PRESETS.high.wideAoRange, 900);
  assert.equal(PRESETS.ultra.wideAoRange, 1500);
  for (const name of ['high', 'ultra']) {
    const preset = PRESETS[name];
    assert.ok(preset.wideAoScale > 0 && preset.wideAoScale < preset.aoScale);
    assert.ok(preset.wideAoDirections >= 1 && preset.wideAoDirections <= 4, 'shader loop bound');
    assert.ok(preset.wideAoSteps >= 1 && preset.wideAoSteps <= 8, 'shader loop bound');
  }
  assert.ok(PRESETS.high.wideAoDirections * PRESETS.high.wideAoSteps <= PRESETS.ultra.wideAoDirections * PRESETS.ultra.wideAoSteps);
});

test('the Low and Medium occlusion programs carry no wide-AO code', () => {
  for (const source of [shader.OCCLUSION, shader.BLUR_OCCLUSION, shader.APPLY_OCCLUSION]) {
    assert.doesNotMatch(source, /uWide|wide[A-Z]|Wide/);
  }
  // The contact constants stay exactly as before.
  assert.match(shader.OCCLUSION, /const float radius = 1\.50;/);
  assert.match(shader.OCCLUSION, /1\.0 - smoothstep\(85\.0, 145\.0, distance\)/);
  assert.match(shader.APPLY_OCCLUSION, /min\(0\.74, \(0\.83 \* darkness\.r \+ darkness\.g\) \* diffuseWeight\)/);
});

test('the wide shaders embed the shared radius and fade constants', () => {
  assert.deepEqual(WIDE_AO, { radiusScale: 0.035, minRadius: 3, maxRadius: 30, fadeStart: 0.6 });
  for (const source of [shader.WIDE_OCCLUSION, shader.WIDE_BLUR_OCCLUSION, shader.APPLY_WIDE_OCCLUSION]) {
    assert.match(source, /clamp\(distance \* 0\.035, 3\.0, 30\.0\)/);
    assert.match(source, /smoothstep\(uWideRange \* 0\.6, uWideRange, distance\)/);
  }
  assert.match(shader.APPLY_WIDE_OCCLUSION, /uniform float uWideStrength;/);
  assert.match(shader.WIDE_OCCLUSION, /uniform int uWideDirections;/);
  assert.match(shader.WIDE_OCCLUSION, /uOrthographic\) return;/);
});

test('radius grows with distance between 3 m and 30 m', () => {
  assert.equal(wideAoRadius(0), 3);
  assert.equal(wideAoRadius(50), 3);
  assert.ok(Math.abs(wideAoRadius(100) - 3.5) < 1e-12);
  assert.ok(Math.abs(wideAoRadius(300) - 10.5) < 1e-12);
  assert.equal(wideAoRadius(857.2), 30);
  assert.equal(wideAoRadius(1500), 30);
  for (let d = 0; d < 2000; d += 10) assert.ok(wideAoRadius(d + 10) >= wideAoRadius(d));
});

test('fade is 1 inside 60% of the range, smooth, and 0 at and beyond the range', () => {
  for (const range of [900, 1500]) {
    assert.equal(wideAoFade(0, range), 1);
    assert.equal(wideAoFade(range * 0.6, range), 1);
    assert.ok(Math.abs(wideAoFade(range * 0.8, range) - 0.5) < 1e-12);
    assert.equal(wideAoFade(range, range), 0);
    assert.equal(wideAoFade(range * 3, range), 0);
    let previous = 1;
    for (let d = 0; d <= range; d += range / 100) {
      const value = wideAoFade(d, range);
      assert.ok(value <= previous + 1e-12 && value >= 0);
      previous = value;
    }
  }
  assert.equal(wideAoFade(10, 0), 0);
});

test('aoStrength is a look field, neutral at 1, clamped to 0..2.5', () => {
  assert.equal(NEUTRAL_LOOK.aoStrength, 1);
  assert.ok(LOOK_FIELDS.includes('aoStrength'));
  assert.equal(resolveLook('current').aoStrength, 1);
  assert.equal(resolveLook({ aoStrength: 9 }).aoStrength, 2.5);
  assert.equal(resolveLook({ aoStrength: -3 }).aoStrength, 0);
  assert.equal(resolveLook({ aoStrength: NaN }).aoStrength, 1);
  assert.equal(resolveLook({ aoStrength: '2' }).aoStrength, 1);
  assert.equal(resolveLook({ aoStrength: 0 }).aoStrength, 0);
});

test('only the glossy presets and the forza family change aoStrength', () => {
  for (const [name, preset] of Object.entries(LOOKS)) {
    if (name !== 'forza' && FORZA_LOOKS.includes(name)) {
      // A drawn style keeps city-scale occlusion, at its own weight.
      const { aoStrength } = resolveLook(name);
      assert.ok(aoStrength >= 1.2 && aoStrength <= 2.2, name);
      continue;
    }
    const expected = name === 'forza' ? 2.2 : name === 'glossy' || name === 'glossy-golden' ? 1.4 : 1;
    assert.equal(resolveLook(name).aoStrength, expected, name);
    if (expected === 1) assert.equal(Object.hasOwn(preset, 'aoStrength'), false, name);
  }
});
