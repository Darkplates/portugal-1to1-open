import assert from 'node:assert/strict';
import test from 'node:test';
import { LOOK_FIELDS, LOOKS, NEUTRAL_LOOK, FORZA_LOOKS, resolveLook } from '../../client/render/looks.js';
import { DEFAULT_PASSES, PASS_NAMES, PRESETS, SCATTER, scatterDensity, scatterPhase } from '../../client/render/settings.js';
import * as shader from '../../client/render/shaders.js';

test('scatter presets are zero on Low and Medium and set on High and Ultra', () => {
  for (const name of ['low', 'medium']) {
    const { scatterScale, scatterSteps, scatterRange } = PRESETS[name];
    assert.deepEqual([scatterScale, scatterSteps, scatterRange], [0, 0, 0], name);
  }
  assert.deepEqual([PRESETS.high.scatterScale, PRESETS.high.scatterSteps, PRESETS.high.scatterRange], [0.25, 12, 220]);
  assert.deepEqual([PRESETS.ultra.scatterScale, PRESETS.ultra.scatterSteps, PRESETS.ultra.scatterRange], [0.5, 20, 400]);
  for (const name of ['high', 'ultra']) assert.ok(PRESETS[name].scatterSteps <= 24, `${name}: shader loop bound`);
});

test('scatter is a default-on pass', () => {
  assert.ok(PASS_NAMES.includes('scatter'));
  assert.equal(DEFAULT_PASSES.scatter, true);
});

test('the scatter look field is neutral at 1, clamped to 0..4, and only forza raises it', () => {
  assert.equal(NEUTRAL_LOOK.scatter, 1);
  assert.ok(LOOK_FIELDS.includes('scatter'));
  assert.equal(resolveLook('current').scatter, 1);
  assert.equal(resolveLook({ scatter: 9 }).scatter, 4);
  assert.equal(resolveLook({ scatter: -1 }).scatter, 0);
  assert.equal(resolveLook({ scatter: NaN }).scatter, 1);
  assert.equal(resolveLook({ scatter: '2' }).scatter, 1);
  for (const [name, preset] of Object.entries(LOOKS)) {
    // The drawn styles are forza with a style on top, so they carry its value.
    assert.equal(resolveLook(name).scatter, FORZA_LOOKS.includes(name) ? 0.8 : 1, name);
    if (!FORZA_LOOKS.includes(name)) assert.equal(Object.hasOwn(preset, 'scatter'), false, name);
  }
});

test('the density is clear air plus the scene fog, both scaled by the look weight', () => {
  assert.deepEqual(scatterDensity(0, 1), [SCATTER.base, 0]);
  assert.deepEqual(scatterDensity(undefined, 1), [SCATTER.base, 0]);
  assert.deepEqual(scatterDensity(NaN, 1), [SCATTER.base, 0]);
  assert.deepEqual(scatterDensity(-1, 1), [SCATTER.base, 0]);
  const [clear, fog] = scatterDensity(0.0027, 1);
  assert.equal(clear, SCATTER.base);
  assert.ok(Math.abs(fog - SCATTER.fogGain * 0.0027) < 1e-15);
  assert.ok(fog > clear, 'a fog weather outweighs the clear-air term');
  assert.deepEqual(scatterDensity(0.0027, 0), [0, 0]);
  assert.deepEqual(scatterDensity(0.0027, 2), [2 * clear, 2 * fog]);
  assert.deepEqual(scatterDensity(0.0027, NaN), [0, 0]);
  // Fog at a clear Portuguese day (about 2e-5) hardly changes the clear-air term.
  assert.ok(scatterDensity(2.3e-5, 1)[1] < 0.05 * SCATTER.base);
});

test('the phase function is a normalised forward lobe', () => {
  assert.ok(scatterPhase(1) > 5 * scatterPhase(0));
  assert.ok(scatterPhase(0) > scatterPhase(-1));
  assert.ok(scatterPhase(-1) > 0);
  let integral = 0;
  const n = 4000;
  for (let i = 0; i < n; i++) integral += scatterPhase(-1 + 2 * (i + 0.5) / n) * (2 / n) * 2 * Math.PI;
  assert.ok(Math.abs(integral - 1) < 1e-3, `integral ${integral}`);
});

test('the scatter shaders declare their inputs, use constant cascade indices, share the constants and bound their loop', () => {
  const source = shader.SUN_SCATTER;
  for (const name of ['tDepth', 'w13CascadeCount', 'w13SunView', 'w13DistantShadowFade', 'w13SliceEnds', 'uCameraWorld',
    'uSunRadiance', 'uDensity', 'uTargetSize', 'uSteps', 'uRange', 'uFrame']) {
    assert.match(source, new RegExp(`\\buniform [\\w ]+ ${name};`), name);
  }
  assert.match(source, /uniform mat4 w13ShadowFromView\[4\];/);
  assert.match(source, /uniform sampler2D w13ShadowMaps\[4\];/);
  assert.match(source, /uniform vec3 w13ShadowParams\[4\];/);
  assert.match(source, /#include <packing>/, 'unpackRGBAToDepth');
  for (let i = 0; i < 4; i++) assert.match(source, new RegExp(`texture\\(w13ShadowMaps\\[${i}\\]`), `cascade ${i}`);
  assert.doesNotMatch(source, /w13ShadowMaps\[[a-z]/i, 'sampler arrays take constant indices only');
  assert.match(source, /for \(int i = 0; i < 24; i\+\+\)/);
  assert.match(source, /float z = end \* u \* u;/, 'quadratic step spacing');
  assert.match(source, /fragColor = vec4\(0\.0, 0\.0, 0\.0, sceneDistance\)/, 'alpha carries the distance');
  for (const [name, value] of Object.entries({ BASE_HEIGHT: SCATTER.baseHeight, ANISOTROPY: SCATTER.anisotropy,
    LOBE_SHARE: SCATTER.lobeShare, SKY_SHARE: SCATTER.skyShare })) {
    const text = Number.isInteger(value) ? `${value}.0` : String(value);
    assert.ok(source.includes(`const float ${name} = ${text};`), name);
  }
  const composite = shader.APPLY_SCATTER;
  for (const name of ['tColor', 'tScatter', 'tDepth']) assert.match(composite, new RegExp(`\\buniform [\\w ]+ ${name};`), name);
  assert.match(composite, /for \(int i = 0; i < 4; i\+\+\)/, 'four nearest texels');
  assert.match(composite, /nearestGap/, 'nearest-depth fallback on silhouettes');
});

test('the Low and Medium programs carry no scatter code', () => {
  for (const [name, source] of Object.entries(shader)) {
    if (['SUN_SCATTER', 'APPLY_SCATTER'].includes(name) || typeof source !== 'string') continue;
    assert.doesNotMatch(source, /tScatter|uSunRadiance|w13ShadowMaps/, name);
  }
});
