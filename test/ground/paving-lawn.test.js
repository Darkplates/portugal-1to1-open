import assert from 'node:assert/strict';
import test from 'node:test';
import { createGroundMaterials, createTerrainMaterial } from '../../client/ground/materials.js';
import { auditThree, standardShader } from '../../client/render/program-audit.mjs';

test('ordinary calçada resolves centimetre courses at every tier and enables arc detail only at the top tiers', () => {
  const ctx = { THREE: auditThree, settings: { quality: 'low' } };
  const shader = standardShader();
  createGroundMaterials(ctx)['gnd.calcada'].onBeforeCompile(shader);
  for (const [quality, curved] of [['low', 0], ['medium', 0], ['high', 1], ['ultra', 1]]) {
    ctx.settings.quality = quality;
    assert.equal(shader.uniforms.uPavingLaidDetail.value, curved);
  }
  assert.match(shader.fragmentShader, /pavingCubeAxes\(stones \/ 0\.0625\)/);
  assert.match(shader.fragmentShader, /smoothstep\(225\.0, 625\.0, range2\)/);
  assert.match(shader.fragmentShader, /pavingLaidCubes\(stoneFrame, stoneOffset, stonePixel, uPavingLaidDetail, range2\)/);
});

test('the lawn shade bypasses the competing near-relief texture and keeps the existing pasture path', () => {
  const shader = standardShader();
  createTerrainMaterial({ THREE: auditThree }, { width: 512, height: 592 }).onBeforeCompile(shader);
  const detail = shader.fragmentShader.slice(shader.fragmentShader.indexOf('float lsNearTerrain'));
  assert.match(detail, /bool lawn = kind == -1\.0,[\s\S]*?if \(lawn\) return 0\.0;[\s\S]*?textureGrad\(lsDetailMap/);
  const turf = shader.fragmentShader.slice(shader.fragmentShader.indexOf('vec3 turfColour'));
  assert.match(turf, /if \(lawn > 0\.99\)[\s\S]*?zones[\s\S]*?tufts[\s\S]*?return base[\s\S]*?float bladeFade/);
});
