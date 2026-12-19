import assert from 'node:assert/strict';
import test from 'node:test';
import { createTerrainMaterial } from '../../client/ground/materials.js';
import { auditThree, standardShader } from '../../client/render/program-audit.mjs';
import { shaderStats } from './terrain-compile.mjs';

// The budget pins the terrain shader without the landscape open-country finish.
globalThis.PORTUGAL_WILD_GROUND = 0;

test('composed terrain colour shader stays within the GLSL source and loop budgets', t => {
  const ctx = { THREE: auditThree };
  const layouts = [
    { height: 256, key: 'gnd.terrain', chars: 104_000, loops: 13 },
    { height: 336, key: 'gnd.terrain:settled', chars: 117_000, loops: 16 },
    { height: 464, key: 'gnd.terrain:settled', chars: 117_000, loops: 16 },
  ];
  const programs = [];
  for (const { height, key, chars, loops } of layouts) {
    const material = createTerrainMaterial(ctx, { width: 256, height });
    const shader = standardShader();
    material.onBeforeCompile(shader);
    const source = shader.fragmentShader;
    const stats = shaderStats(source);
    t.diagnostic(`${height}: ${JSON.stringify(stats)}`);
    assert.ok(stats.chars <= chars, `${key}: ${stats.chars} fragment characters, budget ${chars}`);
    assert.ok(stats.loops <= loops, `${key}: ${stats.loops} fragment loops, budget ${loops}`);
    assert.equal(material.customProgramCacheKey(), key);
    assert.equal(shader.uniforms.uGroundLoopStart.value, 0);
    assert.match(source, /switch \(int\(kind\)\)/);
    assert.match(source, /vec4 readout = coastRaw\(source, raster\);/);
    assert.match(source, /vec2 gradient = distances.xz - distances.yw;/);
    assert.match(source, /filtered = mix\(mix\(taps\[0\], taps\[1\]/);
    assert.match(source, /vec4 upland = lsAlpineGranite\(/);
    assert.match(source, /vec4 field = blend \* textureGrad\(lsDetailMap, uv,/);
    assert.doesNotMatch(source, /\blsDetailTriplanar\(/);
    assert.doesNotMatch(source, /vec3 calcadaColour\(/);
    programs.push(source);
  }
  assert.equal(programs[1], programs[2], 'frontage rows must reuse the settled program');
});
