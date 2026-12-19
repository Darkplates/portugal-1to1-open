import test from 'node:test';
import assert from 'node:assert/strict';
import * as shader from '../../client/render/shaders.js';
import { glazingMirror } from '../../client/buildings/glazing.js';

test('a pane keeps contact occlusion off its mirror image', () => {
  const apply = shader.APPLY_OCCLUSION;
  // The resolve reads the scene alpha once and recognises the pane marker in it.
  assert.equal(apply.split('texture(tColor, vUv)').length - 1, 1);
  assert.match(apply, /float pane = step\(scene\.a, -0\.5\);/);
  // The contact term itself is unchanged; a pane only scales the result to zero.
  assert.match(apply, /min\(0\.74, \(0\.83 \* darkness\.r \+ darkness\.g\) \* diffuseWeight\) \* \(1\.0 - pane\);/);
  assert.match(apply, /fragColor = vec4\(color \* \(1\.0 - obscurance\), 1\.0\);/);
});

test('the pane marker the resolve relies on is the one the glazing writes', () => {
  // Every ordinary surface writes 0..1 into the scene alpha, so only a pane can fall below -0.5.
  assert.match(glazingMirror('bld.glazing'), /gl_FragColor\.a = -1\.0 - clamp\(bldMirrored, 0\.0, 1\.0\);/);
  // It is written only while the reflections pass runs, so tiers without that pass are untouched.
  assert.match(glazingMirror('bld.glazing'), /uSsrOn > 0\.5/);
});

test('the sampling and filter programs are unchanged by the pane rule', () => {
  for (const source of [shader.OCCLUSION, shader.BLUR_OCCLUSION]) assert.doesNotMatch(source, /pane/);
});
