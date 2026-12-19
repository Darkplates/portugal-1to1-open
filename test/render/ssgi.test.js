import assert from 'node:assert/strict';
import test from 'node:test';
import { LOOK_FIELDS, LOOKS, NEUTRAL_LOOK, FORZA_LOOKS, resolveLook } from '../../client/render/looks.js';
import { BOUNCE, bounceFade, bounceRadius, DEFAULT_PASSES, PASS_NAMES, PRESETS } from '../../client/render/settings.js';
import * as shader from '../../client/render/shaders.js';

test('GI presets are zero on Low and Medium and set on High and Ultra', () => {
  for (const name of ['low', 'medium']) {
    const { giScale, giRays, giSteps } = PRESETS[name];
    assert.deepEqual([giScale, giRays, giSteps], [0, 0, 0], name);
  }
  assert.deepEqual([PRESETS.high.giScale, PRESETS.high.giRays, PRESETS.high.giSteps], [0.5, 4, 8]);
  assert.deepEqual([PRESETS.ultra.giScale, PRESETS.ultra.giRays, PRESETS.ultra.giSteps], [0.5, 6, 10]);
  for (const name of ['high', 'ultra']) {
    assert.ok(PRESETS[name].giRays <= 8 && PRESETS[name].giSteps <= 12, `${name}: shader loop bounds`);
  }
});

test('bounce is a default-on pass', () => {
  assert.ok(PASS_NAMES.includes('bounce'));
  assert.equal(DEFAULT_PASSES.bounce, true);
});

test('the bounce look field is neutral at 1, clamped to 0..3, and only forza raises it', () => {
  assert.equal(NEUTRAL_LOOK.bounce, 1);
  assert.ok(LOOK_FIELDS.includes('bounce'));
  assert.equal(resolveLook('current').bounce, 1);
  assert.equal(resolveLook({ bounce: 9 }).bounce, 3);
  assert.equal(resolveLook({ bounce: -1 }).bounce, 0);
  assert.equal(resolveLook({ bounce: NaN }).bounce, 1);
  assert.equal(resolveLook({ bounce: '2' }).bounce, 1);
  for (const [name, preset] of Object.entries(LOOKS)) {
    // The drawn styles are forza with a style on top, so they carry its value.
    assert.equal(resolveLook(name).bounce, FORZA_LOOKS.includes(name) ? 1.4 : 1, name);
    if (!FORZA_LOOKS.includes(name)) assert.equal(Object.hasOwn(preset, 'bounce'), false, name);
  }
});

test('the gather radius grows with distance between its limits, and the bounce is full to 250 m and gone at 600 m', () => {
  assert.equal(bounceRadius(0), BOUNCE.minRadius);
  assert.equal(bounceRadius(BOUNCE.minRadius / BOUNCE.radiusScale / 2), BOUNCE.minRadius);
  assert.ok(Math.abs(bounceRadius(100) - Math.max(BOUNCE.minRadius, 100 * BOUNCE.radiusScale)) < 1e-12);
  assert.equal(bounceRadius(2000), BOUNCE.maxRadius);
  assert.ok(BOUNCE.minRadius >= 2 && BOUNCE.maxRadius <= 30);
  for (let d = 0; d < 1000; d += 10) assert.ok(bounceRadius(d + 10) >= bounceRadius(d));
  assert.equal(bounceFade(0), 1);
  assert.equal(bounceFade(250), 1);
  assert.ok(Math.abs(bounceFade(425) - 0.5) < 1e-12);
  assert.equal(bounceFade(600), 0);
  assert.equal(bounceFade(5000), 0);
  for (let d = 0; d < 800; d += 10) assert.ok(bounceFade(d + 10) <= bounceFade(d));
});

test('the bounce shaders declare their inputs, share the constants, read the cube-UV environment and bound their loops', () => {
  const source = shader.BOUNCE;
  for (const name of ['tScene', 'tHistory', 'tEnvironment', 'tDepth', 'uProjection', 'uInverseViewProjection',
    'uPreviousViewProjection', 'uCameraWorld', 'uEnvironmentRotation', 'uEnvironmentIntensity', 'uRays', 'uSteps',
    'uFrame', 'uHasEnvironment']) assert.match(source, new RegExp(`\\buniform [\\w ]+ ${name};`), name);
  assert.match(source, /#include <cube_uv_reflection_fragment>/);
  assert.match(source, /environmentRadiance\(n, 1\.0\)/, 'ambient irradiance at maximum roughness');
  assert.match(source, /clamp\(scene\.rgb \/ ambient, 0\.0, ALBEDO_MAX\)/);
  assert.match(source, /for \(int i = 0; i < 8; i\+\+\)/);
  assert.match(source, /for \(int k = 0; k < 12; k\+\+\)/);
  assert.match(source, /uPreviousViewProjection \* vec4\(world\.xyz \/ world\.w, 1\.0\)/);
  assert.match(source, /int phase = int\(mod\(uFrame, 4\.0\)\)/, 'the traced pixel rotates through the 2x2 block');
  assert.match(source, /fragColor = vec4\(bounce, dist\)/, 'alpha carries the linear distance');
  for (const [name, value] of Object.entries({ RADIUS_SCALE: BOUNCE.radiusScale, MIN_RADIUS: BOUNCE.minRadius,
    MAX_RADIUS: BOUNCE.maxRadius, BOUNCE_K: BOUNCE.k, HIT_CAP: BOUNCE.cap, ALBEDO_MAX: BOUNCE.albedoMax,
    FADE_END: BOUNCE.fadeEnd })) {
    const text = Number.isInteger(value) ? `${value}.0` : String(value);
    assert.ok(source.includes(`const float ${name} = ${text};`), name);
  }
  const composite = shader.APPLY_BOUNCE;
  for (const name of ['tColor', 'tBounce', 'uStrength', 'uDaylight']) assert.match(composite, new RegExp(`\\buniform [\\w ]+ ${name};`), name);
  assert.ok(composite.includes(`const float FADE_START = ${BOUNCE.fadeStart}.0;`));
  assert.ok(composite.includes(`const float FADE_END = ${BOUNCE.fadeEnd}.0;`));
  assert.match(composite, /for \(int y = -1; y <= 1; y\+\+\)/, '3x3 blur-upsample');
  const blur = shader.BLUR_BOUNCE;
  for (const name of ['tBounce', 'uDirection']) assert.match(blur, new RegExp(`\\buniform [\\w ]+ ${name};`), name);
  assert.match(blur, /for \(int i = 1; i <= 4; i\+\+\)/, 'nine taps');
  assert.match(blur, /abs\(texel\.a - middle\.a\)/, 'the stored distance is the edge-stopping reference');
  // Glass writes a negative marker in alpha (-1 - share), so the weight is clamped to the unit range.
  assert.match(source, /\* clamp\(scene\.a, 0\.0, 1\.0\);/, 'polished surfaces (alpha = 1 - reflectance) scatter less');
});

test('the Low and Medium programs carry no bounce code', () => {
  for (const [name, source] of Object.entries(shader)) {
    if (['BOUNCE', 'BLUR_BOUNCE', 'APPLY_BOUNCE'].includes(name) || typeof source !== 'string') continue;
    assert.doesNotMatch(source, /tBounce|uRays|BOUNCE_K/, name);
  }
});
