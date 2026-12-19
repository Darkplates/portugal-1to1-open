import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { facadeBayState, facadeSurfacesGLSL } from '../../client/buildings/facade-surfaces.js';
import { auditThree, standardShader } from '../../client/render/program-audit.mjs';

const threeHook = registerHooks({ resolve(specifier, context, next) {
  return specifier === 'three' ? { url: 'data:text/javascript,export%20%7B%7D', shortCircuit: true } : next(specifier, context);
} });
const { createBuildingMaterials } = await import('../../client/buildings/materials.js');
threeHook.deregister();
const renderer = { capabilities: { getMaxAnisotropy: () => 16 } };

function compile(settings, extra = {}) {
  const { 'bld.facade': material } = createBuildingMaterials({ THREE: auditThree, settings, renderer, ...extra });
  const shader = standardShader();
  material.onBeforeCompile(shader);
  return shader;
}

test('facade fx declares one cheap uniform and every effect sits in the street-surface tier', () => {
  const functions = facadeSurfacesGLSL.functions;
  assert.match(functions, /uniform float uBldFacadeFx;/);
  const block = functions.slice(functions.indexOf('vec3 bldFxNoise'), functions.indexOf('float bldSurfaceFade'));
  assert.match(functions, /#ifdef BLD_STREET_SURFACE\n\/\/ Facade render and weathering[\s\S]*float bldFxStreak[\s\S]*?\n#endif\n\s*float bldSurfaceFade/);
  assert.doesNotMatch(block, /\buniform\b|\bfor\s*\(|\bwhile\s*\(|texture/, 'no loops or texture reads');
  for (const name of ['bldFxPlaster', 'bldFxRepaint', 'bldFxWeather', 'bldFxWall', 'bldFxStreak']) assert.match(block, new RegExp(`\\b${name}\\(`));
  // Pure whitewash stays clean, humid lime is halfway.
  assert.match(block, /ALENTEJO_WHITE|style == \d+ \|\| style == \d+ \|\| style == \d+\) return 1\.0/);
});

test('high tiers compile the street surface with the fx wiring and low tiers do not define it', () => {
  const has = (text, pattern) => pattern.test(text);
  for (const quality of ['high', 'ultra']) {
    const text = compile({ quality }).fragmentShader;
    assert.ok(has(text, /^#define BLD_STREET_SURFACE/m), quality);
    assert.ok(has(text, /bldFxWall\(paint,vBldMetres/), quality);
    assert.ok(has(text, /bldWallResponse = relief\*wallField;/), quality);
    assert.ok(has(text, /bldFxStreak\(pane\.x/), quality);
  }
  for (const quality of ['low', 'medium']) assert.ok(!has(compile({ quality }).fragmentShader, /^#define BLD_STREET_SURFACE/m), quality);
});

test('the capture switch defaults to the full effect and is only read in profiling builds', () => {
  const previous = globalThis.__facadeFx;
  try {
    globalThis.__facadeFx = 0;
    assert.equal(compile({ quality: 'high' }).uniforms.uBldFacadeFx.value, 2, 'ignored without a profiler');
    const profiled = compile({ quality: 'high' }, { profile: {} }).uniforms.uBldFacadeFx;
    assert.equal(profiled.value, 0);
    globalThis.__facadeFx = 1;
    assert.equal(profiled.value, 1);
    globalThis.__facadeFx = 7;
    assert.equal(profiled.value, 2, 'clamped');
    delete globalThis.__facadeFx;
    assert.equal(profiled.value, 2, 'defaults to everything on');
  } finally {
    if (previous === undefined) delete globalThis.__facadeFx; else globalThis.__facadeFx = previous;
  }
});

test('bay and repaint state stays deterministic per building, bay and storey', () => {
  const a = facadeBayState(1337, 3, 2, 5.2), b = facadeBayState(1337, 3, 2, 5.2);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, facadeBayState(1337, 4, 2, 5.2));
  assert.notDeepEqual(a, facadeBayState(1338, 3, 2, 5.2));
});
