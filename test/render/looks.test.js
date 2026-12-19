import assert from 'node:assert/strict';
import test from 'node:test';
import { LOOKS, LOOK_FIELDS, NEUTRAL_LOOK, resolveLook } from '../../client/render/looks.js';
import { BLOOM_DOWN, BLOOM_UP, DISPLAY } from '../../client/render/shaders.js';

test('the current look resolves to the frozen neutral look', () => {
  assert.deepEqual(resolveLook('current'), NEUTRAL_LOOK);
  assert.ok(Object.isFrozen(NEUTRAL_LOOK) && Object.isFrozen(LOOKS));
  assert.notEqual(resolveLook('current').liftColor, NEUTRAL_LOOK.liftColor);
});

test('every preset only uses known fields and resolves to a full look', () => {
  for (const [name, preset] of Object.entries(LOOKS)) {
    for (const key of Object.keys(preset)) assert.ok(LOOK_FIELDS.includes(key), `${name}: ${key}`);
    assert.deepEqual(Object.keys(resolveLook(name)), LOOK_FIELDS);
  }
  assert.equal(resolveLook('golden').bloomStrength, 1.8);
});

test('plain objects are clamped, unknown keys ignored, bad values fall back', () => {
  const look = resolveLook({ bloomStrength: 99, contrast: -4, vignette: 5, warmth: NaN, bogus: 1,
    liftColor: [2, -1, 0.5], shadowTint: [1, 2] });
  assert.equal(look.bloomStrength, 8);
  assert.equal(look.contrast, 0.5);
  assert.equal(look.vignette, 0.6);
  assert.equal(look.warmth, 0);
  assert.equal('bogus' in look, false);
  assert.deepEqual(look.liftColor, [1, 0, 0.5]);
  assert.deepEqual(look.shadowTint, [0, 0, 0]);
});

test('unknown preset names throw a RangeError', () => {
  assert.throws(() => resolveLook('nope'), RangeError);
  assert.throws(() => resolveLook('__proto__'), RangeError);
  assert.throws(() => resolveLook(5), TypeError);
});

test('shaders expose the look uniforms and are no-ops at neutral defaults', () => {
  for (const name of ['uLookWarmth', 'uLookContrastDelta', 'uLookSaturationDelta', 'uLookLift', 'uLookLiftColor',
    'uLookShadowTint', 'uLookShadowStrength', 'uLookHighlightTint', 'uLookHighlightStrength']) {
    assert.match(DISPLAY, new RegExp(`uniform \\w+ ${name};`));
  }
  assert.match(DISPLAY, /if \(uLookWarmth != 0\.0\)/);
  assert.match(DISPLAY, /if \(uLookContrastDelta != 0\.0\)/);
  assert.match(DISPLAY, /if \(uLookSaturationDelta != 0\.0\)/);
  assert.match(DISPLAY, /if \(uLookLift != 0\.0\)/);
  assert.match(DISPLAY, /uLookShadowStrength > 0\.0 \|\| uLookHighlightStrength > 0\.0/);
  assert.match(BLOOM_DOWN, /smoothstep\(0\.65 \+ uLookThresholdShift, 1\.6 \+ uLookThresholdShift, peak\)/);
  assert.match(BLOOM_DOWN, /float lamps = smoothstep\(0\.28, 0\.76, dot\(color, luma\)\)/);
  assert.match(BLOOM_UP, /clamp\(mix\(0\.73, 0\.62, uNight\) \+ uLookRadius, 0\.3, 0\.95\)/);
  assert.equal(NEUTRAL_LOOK.bloomThreshold, 0.65);
});

test('world-lighting fields are neutral by default, clamped, and present in the preset ladder', () => {
  for (const [key, value] of Object.entries({ ibl: 0, fillScale: 1, fogScale: 1, fogSunTint: 0 })) {
    assert.equal(NEUTRAL_LOOK[key], value);
    assert.equal(resolveLook('current')[key], value);
  }
  const wild = resolveLook({ ibl: 9, fillScale: -1, fogScale: 99, fogSunTint: 5 });
  assert.deepEqual([wild.ibl, wild.fillScale, wild.fogScale, wild.fogSunTint], [2, 0, 4, 1]);
  const bad = resolveLook({ ibl: NaN, fogScale: 'x' });
  assert.equal(bad.ibl, 0);
  assert.equal(bad.fogScale, 1);
  const grade = resolveLook('aaa-grade'), sky = resolveLook('aaa-sky');
  const atmos = resolveLook('aaa-atmos'), golden = resolveLook('forza-golden');
  assert.deepEqual([grade.bloomStrength, grade.bloomThreshold, grade.bloomRadius, grade.saturation, grade.contrast, grade.warmth],
    [2, 0.5, 0.06, 1.1, 1.05, 0.08]);
  assert.deepEqual([grade.ibl, grade.fillScale, grade.fogScale, grade.fogSunTint], [0, 1, 1, 0]);
  assert.deepEqual([sky.ibl, sky.fillScale, sky.shadowTintStrength, sky.shadowTint], [1, 0.45, 0.04, [0.35, 0.55, 0.85]]);
  assert.deepEqual([atmos.fogScale, atmos.fogSunTint, atmos.lift, atmos.liftColor], [1.8, 0.35, 0.015, [1, 0.92, 0.82]]);
  assert.equal(atmos.ibl, 1);
  assert.deepEqual([golden.warmth, golden.highlightTint, golden.highlightTintStrength], [0.25, [1, 0.72, 0.42], 0.06]);
  assert.equal(golden.fogScale, 1.8);
});

test('material fields gloss and specular are neutral by default, clamped, and used by the glossy presets', () => {
  assert.equal(NEUTRAL_LOOK.gloss, 0);
  assert.equal(NEUTRAL_LOOK.specular, 1);
  assert.equal(resolveLook('current').gloss, 0);
  assert.equal(resolveLook('aaa-atmos').gloss, 0);
  assert.equal(resolveLook('aaa-atmos').specular, 1);
  const wild = resolveLook({ gloss: 9, specular: 9 });
  assert.deepEqual([wild.gloss, wild.specular], [1, 3]);
  const low = resolveLook({ gloss: -1, specular: -1 });
  assert.deepEqual([low.gloss, low.specular], [0, 0]);
  const bad = resolveLook({ gloss: NaN, specular: 'x' });
  assert.deepEqual([bad.gloss, bad.specular], [0, 1]);
  const atmos = resolveLook('aaa-atmos'), glossy = resolveLook('glossy');
  const forza = resolveLook('forza-golden'), golden = resolveLook('glossy-golden');
  for (const key of LOOK_FIELDS) {
    if (key === 'gloss' || key === 'specular' || key === 'aoStrength') continue; // glossy presets also raise wide AO
    assert.deepEqual(glossy[key], atmos[key], key);
    if (key !== 'exposureEV') assert.deepEqual(golden[key], forza[key], key);
  }
  assert.deepEqual([glossy.gloss, glossy.specular], [0.55, 1.6]);
  assert.deepEqual([golden.gloss, golden.specular, golden.exposureEV], [0.5, 1.8, -0.15]);
});
