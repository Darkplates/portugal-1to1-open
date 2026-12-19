import assert from 'node:assert/strict';
import test from 'node:test';
import { coastalEffects, patchCoastalShader } from '../../client/ocean/swash.js';

test('the terrain coast patch shares one bounded atlas read across the fragment probes', t => {
  const shader = {
    uniforms: {},
    vertexShader: '#include <common>\n#include <begin_vertex>',
    fragmentShader: '#include <common>\n#include <roughnessmap_fragment>',
  };
  patchCoastalShader(shader, coastalEffects());
  const { fragmentShader: source, uniforms } = shader;
  const code = source.replace(/\/\/[^\n]*/g, '');
  const loops = [...code.matchAll(/\bfor\s*\(/g)].length;
  t.diagnostic(`${source.length} fragment characters, ${loops} loops`);
  assert.ok(source.length <= 13_600);
  assert.ok(loops <= 4);
  assert.equal(uniforms.oCoastLoopStart.value, 0);
  assert.equal([...code.matchAll(/\bcoastTile\(/g)].length, 2, 'one definition and one lookup');
  assert.equal([...code.matchAll(/\bcoastRaw\(/g)].length, 2, 'one definition and one stencil read');
  assert.doesNotMatch(code, /\b(?:coastSurfaceSample|coastAt|surfExposure)\(/);
});
