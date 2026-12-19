import test from 'node:test';
import assert from 'node:assert/strict';
import { LOOK_PAVING_HOLD, lookPavingGLSL } from '../../client/props/street-light-profile.js';
import { NIGHT_LIGHTS } from '../../client/render/gloss.js';
import { FORZA_LOOKS, LOOKS } from '../../client/render/looks.js';

test('lamp light on paving gives back part of itself only under a look with night lights', () => {
  const glsl = lookPavingGLSL('power');
  assert.match(glsl, /#ifdef LOOK_GLOSS\s+power \*= 1\.0 - [0-9.]+ \* min\(uLookNightLights, 1\.0\);\s+#endif/);
  assert.equal(Number(/1\.0 - ([0-9.]+) \*/.exec(glsl)[1]), LOOK_PAVING_HOLD);
  assert.ok(LOOK_PAVING_HOLD > 0 && LOOK_PAVING_HOLD < 1);
  // A look without night lights leaves uLookNightLights at 0, where the factor is exactly 1.
  assert.equal(LOOKS.current?.nightLights ?? 0, 0);
});

test('under the forza looks, lit paving at night stays near the brightness the lamps were designed for', () => {
  for (const name of FORZA_LOOKS) {
    const look = LOOKS[name];
    const weight = Math.min(look.nightLights, 1);
    const net = (1 - LOOK_PAVING_HOLD * weight) * (1 + NIGHT_LIGHTS.gain * look.nightLights) * 2 ** look.nightExposure;
    assert.ok(net > 0.7 && net < 1.3, `${name}: lit paving is ${net.toFixed(2)} times its designed brightness`);
  }
});
