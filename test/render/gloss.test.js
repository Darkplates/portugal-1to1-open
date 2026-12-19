import assert from 'node:assert/strict';
import test from 'node:test';
import { createGloss, GLOSS_FRAGMENT_GLSL, GLOSS_PARS_GLSL, glossGlazingGLSL, glossValues, patchShaderChunks } from '../../client/render/gloss.js';
import { resolveLook } from '../../client/render/looks.js';

// Minimal slices of the r170 chunks (the real ones come from the CDN build).
const chunks = () => ({
  lights_physical_pars_fragment: 'struct PhysicalMaterial { float roughness; vec3 specularColor; };',
  lights_physical_fragment: 'material.roughness = min( material.roughness, 1.0 );\nmaterial.specularColor = vec3(0.04);',
});

function fakeThree() {
  class Material {
    onBeforeCompile() {}
    customProgramCacheKey() { return this.onBeforeCompile.toString(); }
  }
  return { ShaderChunk: chunks(), Material };
}

test('chunk patch declares the uniforms and guards both overrides', () => {
  const chunk = chunks();
  assert.equal(patchShaderChunks(chunk), true);
  assert.match(chunk.lights_physical_pars_fragment, /uniform float uLookGloss;/);
  assert.match(chunk.lights_physical_pars_fragment, /uniform float uLookSpecDelta;/);
  assert.match(chunk.lights_physical_fragment, /if \(uLookGloss > 0\.0\)/);
  assert.match(chunk.lights_physical_fragment, /max\(material\.roughness \* \(1\.0 - 0\.6 \* uLookGloss\), 0\.12\)/);
  assert.match(chunk.lights_physical_fragment, /if \(uLookSpecDelta != 0\.0\)/);
  assert.match(chunk.lights_physical_fragment, /material\.specularColor \*= /);
  assert.ok(chunk.lights_physical_fragment.startsWith('material.roughness = min'));
  assert.ok(GLOSS_PARS_GLSL.length && GLOSS_FRAGMENT_GLSL.length);
});

test('chunk patch is idempotent and tolerates missing chunks', () => {
  const chunk = chunks();
  patchShaderChunks(chunk);
  const once = { ...chunk };
  patchShaderChunks(chunk);
  assert.deepEqual(chunk, once);
  assert.equal(patchShaderChunks({}), false);
  assert.equal(patchShaderChunks(undefined), false);
});

test('neutral look maps to zero uniforms (GLSL default 0 is neutral)', () => {
  assert.deepEqual(glossValues(resolveLook('current')), { gloss: 0, specDelta: 0 });
  assert.deepEqual(glossValues(resolveLook('glossy')), { gloss: 0.55, specDelta: 0.6000000000000001 });
  assert.deepEqual(glossValues(undefined), { gloss: 0, specDelta: 0 });
});

test('apply updates the shared uniform objects live and every compiled shader receives them', () => {
  const THREE = fakeThree();
  const originalProtoCompile = THREE.Material.prototype.onBeforeCompile;
  const gloss = createGloss(THREE);
  assert.equal(gloss.patched, true);
  gloss.apply(resolveLook('glossy-golden'));
  assert.equal(gloss.uniforms.uLookGloss.value, 0.5);
  assert.ok(Math.abs(gloss.uniforms.uLookSpecDelta.value - 0.8) < 1e-9);

  // Fallback path: a material with no own onBeforeCompile.
  const plain = new THREE.Material();
  const plainShader = { uniforms: {} };
  plain.onBeforeCompile(plainShader);
  assert.equal(plainShader.uniforms.uLookGloss, gloss.uniforms.uLookGloss);

  // Own onBeforeCompile (patched material): wrapper injects, original still runs, key stays distinct.
  const make = (tag, body) => {
    const material = new THREE.Material();
    material.isMeshStandardMaterial = true;
    material.onBeforeCompile = body;
    return material;
  };
  const a = make('a', shader => { shader.fragmentShader = 'a'; });
  const b = make('b', shader => { shader.fragmentShader = 'b!'; });
  const keyA = a.customProgramCacheKey(), keyB = b.customProgramCacheKey();
  gloss.patchMaterial(a);
  gloss.patchMaterial(b);
  gloss.patchMaterial(a);
  assert.notEqual(a.customProgramCacheKey(), b.customProgramCacheKey());
  assert.ok(a.customProgramCacheKey().includes(keyA) && b.customProgramCacheKey().includes(keyB));
  const shader = { uniforms: {}, fragmentShader: '' };
  a.onBeforeCompile(shader);
  assert.equal(shader.fragmentShader, 'a');
  assert.equal(shader.uniforms.uLookSpecDelta, gloss.uniforms.uLookSpecDelta);
  gloss.apply(resolveLook('current'));
  assert.equal(shader.uniforms.uLookGloss.value, 0);

  // Non-lit materials are left alone.
  const basic = new THREE.Material();
  basic.onBeforeCompile = () => {};
  const basicCompile = basic.onBeforeCompile;
  gloss.patchMaterial(basic);
  assert.equal(basic.onBeforeCompile, basicCompile);

  gloss.dispose();
  assert.equal(THREE.Material.prototype.onBeforeCompile, originalProtoCompile);
});

test('render plugin wires gloss into setLook, material preparation and dispose', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../../client/render/plugin.js', import.meta.url), 'utf8');
  assert.match(source, /import \{ createGloss \} from '\.\/gloss\.js'/);
  assert.match(source, /gloss = createGloss\(ctx\.THREE\)/);
  assert.match(source, /gloss\?\.patchMaterial\(material\)/);
  assert.match(source, /gloss\.apply\(pipeline\.look\)/);
  assert.match(source, /gloss\?\.dispose\(\)/);
});

test('glazing hook is guarded, weighted by gloss and exposes a LOOK_GLOSS define', () => {
  const chunk = chunks();
  patchShaderChunks(chunk);
  assert.match(chunk.lights_physical_pars_fragment, /#define LOOK_GLOSS/);
  const glsl = glossGlazingGLSL('bld.glazing');
  assert.match(glsl, /#ifdef LOOK_GLOSS/);
  assert.match(glsl, /if \(uLookGloss > 0\.0\)/);
  assert.match(glsl, /clamp\(bld\.glazing, 0\.0, 1\.0\) \* uLookGloss/);
  assert.match(glsl, /mix\(material\.roughness, 0\.04, lookGlass\)/);
});

test('building facade shader injects the glazing hook after lights_physical_fragment', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../../client/buildings/materials.js', import.meta.url), 'utf8');
  assert.match(source, /import \{ glossGlazingGLSL \} from '\.\.\/render\/gloss\.js'/);
  // The gloss hook now runs inside the glazing surface block, which sets the pane before the mirror reads it.
  assert.match(source, /#include <lights_physical_fragment>\$\{glazingSurface\('bld\.glazing', glossGlazingGLSL\('bld\.glazing'\)\)\}/);
});

test('materials flagged lookGloss=false receive private zero uniforms, with and without own onBeforeCompile', () => {
  const THREE = fakeThree();
  const gloss = createGloss(THREE);
  gloss.apply(resolveLook('glossy-golden'));
  const make = own => {
    const material = new THREE.Material();
    material.isMeshStandardMaterial = true;
    material.userData = { lookGloss: false };
    if (own) material.onBeforeCompile = shader => { shader.fragmentShader = 'own'; };
    return material;
  };
  for (const own of [true, false]) {
    const material = make(own);
    gloss.patchMaterial(material);
    const shader = { uniforms: {}, fragmentShader: '' };
    material.onBeforeCompile(shader);
    if (own) assert.equal(shader.fragmentShader, 'own');
    assert.notEqual(shader.uniforms.uLookGloss, gloss.uniforms.uLookGloss);
    assert.equal(shader.uniforms.uLookGloss.value, 0);
    assert.equal(shader.uniforms.uLookSpecDelta.value, 0);
    assert.ok(material.customProgramCacheKey().endsWith(':look-gloss-off'));
  }
  gloss.dispose();
});

test('vegetation materials carry the lookGloss opt-out flag', async () => {
  const { readFile } = await import('node:fs/promises');
  const read = path => readFile(new URL(`../../client/${path}`, import.meta.url), 'utf8');
  assert.match(await read('props/crown-material.js'), /\(material\.userData \?\?= \{\}\)\.lookGloss = false/);
  assert.match(await read('landscape/materials.js'), /\(material\.userData \?\?= \{\}\)\.lookGloss = false/);
  const ground = await read('ground/materials.js');
  assert.match(ground, /key === .grass.\) \(material\.userData \?\?= \{\}\)\.lookGloss = false/);
  assert.match(ground, /\(this\.userData \?\?= \{\}\)\.lookGloss = false/);
});
