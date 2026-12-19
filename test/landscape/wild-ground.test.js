import assert from 'node:assert/strict';
import test from 'node:test';
import { landscapeTerrainUniforms, patchLandscapeTerrain } from '../../client/landscape/materials.js';
import { WILD_GROUND_GLSL, WILD_GROUND_SWITCH, wildGroundEnabled } from '../../client/landscape/wild-ground.js';
import { standardShader } from '../../client/render/program-audit.mjs';

function patched(flag) {
  const previous = globalThis.PORTUGAL_WILD_GROUND;
  globalThis.PORTUGAL_WILD_GROUND = flag;
  try {
    const shader = standardShader();
    patchLandscapeTerrain(shader, landscapeTerrainUniforms());
    return shader;
  } finally {
    globalThis.PORTUGAL_WILD_GROUND = previous;
  }
}

test('the open-country terrain finish is switchable and leaves the old shader text when off', () => {
  const on = patched(undefined), off = patched(0);
  assert.equal(wildGroundEnabled(), true);
  assert.doesNotMatch(off.fragmentShader, /lsWild/);
  assert.equal(off.uniforms.lsWildOn, undefined);
  assert.equal(on.uniforms.lsWildOn, WILD_GROUND_SWITCH);
  // Removing the inserted chunks gives back the switched-off text exactly.
  const stripped = on.fragmentShader
    .replace(WILD_GROUND_GLSL, '')
    .replace('\n      if (lsMaskEnabled > 0.5) lsWildTone(diffuseColor.rgb, lsDetailCover.x, length(vViewPosition));', '')
    .replace('\n        if (lsMaskEnabled > 0.5) lsDetailHeight += lsWildNear(diffuseColor.rgb, roughnessFactor, lsDetailCover, lsGraniteWeight, lsDistance2);', '');
  assert.equal(on.vertexShader, off.vertexShader);
  assert.equal(stripped, off.fragmentShader);
});

test('the terrain finish is High and Ultra only and has a runtime switch', () => {
  const { fragmentShader } = patched(undefined);
  for (const name of ['lsWildTone', 'lsWildNear']) {
    const body = fragmentShader.match(new RegExp(`\\b(void|float) ${name}\\([^)]*\\) \\{\\n([^\\n]*)`));
    assert.ok(body, name);
    assert.match(body[2], /lsQuality < 1\.5 \|\| lsWildOn < 0\.5/);
  }
  // Ground compacts loops on i, j and l; the finish must not add any.
  assert.doesNotMatch(WILD_GROUND_GLSL, /\bfor\s*\(/);
});
