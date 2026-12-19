import assert from 'node:assert/strict';
import test from 'node:test';
import { patchVolcanicTerrain, volcanicTerrainUniforms } from '../../client/landscape/cliff-lithology.js';
import { landscapeTerrainUniforms, patchLandscapeTerrain } from '../../client/landscape/materials.js';
import { standardShader } from '../../client/render/program-audit.mjs';
import { shaderStats } from '../ground/terrain-compile.mjs';

// These budgets and readbacks pin the terrain shader without the open-country finish.
globalThis.PORTUGAL_WILD_GROUND = 0;

test('Landscape terrain chunks stay within their source and stencil budgets', t => {
  const shader = standardShader();
  const base = shaderStats(shader.fragmentShader);
  patchLandscapeTerrain(shader, landscapeTerrainUniforms());
  patchVolcanicTerrain(shader, volcanicTerrainUniforms());
  const source = shader.fragmentShader;
  const result = shaderStats(source);
  const chars = result.chars - base.chars, tokens = result.tokens - base.tokens, loops = result.loops - base.loops;
  t.diagnostic(`${chars} added characters, ${tokens} added tokens, ${loops} loops`);
  assert.ok(chars <= 78_500);
  assert.ok(tokens <= 24_200);
  assert.ok(loops <= 2);
  assert.doesNotMatch(source, /\blsNativeKind\b/);
  assert.equal((source.match(/\blsEdgePigment\(/g) ?? []).length, 2, 'one definition and one shared stencil call');
});
