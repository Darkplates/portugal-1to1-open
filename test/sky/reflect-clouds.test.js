import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { reflectsClouds } from '../../client/sky/plugin.js';
import { CURTAIN_MIRROR, curtainMirrorReflection } from '../../client/buildings/curtain-mirror.js';

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

test('only High and Ultra march clouds into the reflection environment', () => {
  assert.equal(reflectsClouds('low'), false);
  assert.equal(reflectsClouds('medium'), false);
  assert.equal(reflectsClouds('high'), true);
  assert.equal(reflectsClouds('ultra'), true);
});

test('the reflection dome marches its own cloud buffer and leaves the shared view as it found it', () => {
  const plugin = read('client/sky/plugin.js');
  const hook = plugin.slice(plugin.indexOf('reflect.onBeforeRender'), plugin.indexOf('reflectScene.add(reflect)'));
  assert.match(hook, /if \(!clouds\) return;/);
  assert.match(hook, /pass\(cloudPass,reflectCloud\)/);
  // The cube face borrows the shared view uniforms and the history weight, then hands them back.
  assert.match(hook, /internal\.skyHistoryWeight\.value = 0;/);
  assert.match(hook, /internal\.skyHistoryWeight\.value = historyWeight;/);
  assert.match(hook, /internal\.skyProjectionInverse\.value\.copy\(mainProjectionInverse\)/);
  assert.match(hook, /internal\.skyCameraMatrix\.value\.copy\(mainCameraMatrix\)/);
  assert.match(plugin, /skyCloudBuffer: uniform\(reflectCloud\.texture\)/);
});

test('a reflection with marched clouds drops the overcast stand-in', () => {
  const display = read('client/sky/display.js');
  assert.match(display, /\} else if \(skyCloudsEnabled < 0\.5\) \{/);
});

test('a coated pane leans its sky sample above the horizon band and keeps a mirror finish far away', () => {
  assert.ok(CURTAIN_MIRROR.farRoughness <= 0.1, 'far panes stay sharp enough to carry cloud shapes');
  assert.ok(CURTAIN_MIRROR.f0 > 0.2 && CURTAIN_MIRROR.f0 < 0.6);
  const lift = /float bldLift = ([0-9.]+) \+ abs\(bldRay\.y\) \* \(bldRay\.y >= 0\.0 \? ([0-9.]+) : ([0-9.]+)\);/.exec(curtainMirrorReflection);
  assert.ok(lift, 'the sky sample is lifted');
  const [base, rising, falling] = lift.slice(1).map(Number);
  assert.ok(base >= 0.1 && base <= 0.4, 'a level ray looks into the lower sky, not at the horizon');
  assert.ok(rising > falling && falling > 0, 'a falling ray folds over the horizon, compressed');
  assert.match(curtainMirrorReflection, /normalize\(vec3\(bldRay\.x, bldLift, bldRay\.z\)\)/);
});
