import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createGloss, GLASS_MIRROR, glassMirrorF0, patchShaderChunks, SSR_FRAGMENT_GLSL } from '../../client/render/gloss.js';
import { LOOK_FIELDS, LOOKS, NEUTRAL_LOOK, FORZA_LOOKS, resolveLook } from '../../client/render/looks.js';
import { cubeUvDefines, DEFAULT_ENVIRONMENT_HEIGHT, DEFAULT_PASSES, PASS_NAMES, PRESETS, SSR_ROUGHNESS }
  from '../../client/render/settings.js';
import * as shader from '../../client/render/shaders.js';

// Minimal slices of the r170 chunks (the real ones come from the CDN build).
const chunks = (withOpaque = true) => ({
  lights_physical_pars_fragment: 'struct PhysicalMaterial { float roughness; vec3 specularColor; };',
  lights_physical_fragment: 'material.roughness = min( material.roughness, 1.0 );',
  ...(withOpaque ? { opaque_fragment: '#ifdef OPAQUE\ndiffuseColor.a = 1.0;\n#endif\ngl_FragColor = vec4( outgoingLight, diffuseColor.a );' } : {}),
});

test('SSR presets are zero on Low and Medium and set on High and Ultra', () => {
  for (const name of ['low', 'medium']) {
    const { ssrScale, ssrSteps, ssrDistance } = PRESETS[name];
    assert.deepEqual([ssrScale, ssrSteps, ssrDistance], [0, 0, 0], name);
  }
  assert.deepEqual([PRESETS.high.ssrScale, PRESETS.high.ssrSteps, PRESETS.high.ssrDistance], [0.5, 24, 120]);
  assert.deepEqual([PRESETS.ultra.ssrScale, PRESETS.ultra.ssrSteps, PRESETS.ultra.ssrDistance], [0.5, 40, 220]);
  for (const name of ['high', 'ultra']) assert.ok(PRESETS[name].ssrSteps <= 40, 'shader loop bound');
});

test('High joins Ultra on TAA, keeps its SMAA step count for the aa toggle, and sharpens a little more', () => {
  assert.equal(PRESETS.high.aa, 'TAA');
  assert.equal(PRESETS.ultra.aa, 'TAA');
  assert.equal(PRESETS.low.aa, 'SMAA');
  assert.equal(PRESETS.medium.aa, 'SMAA');
  assert.equal(PRESETS.high.smaaSteps, 12);
  assert.equal(PRESETS.high.sharpen, 0.09);
  assert.equal(PRESETS.low.sharpen, 0.03);
  assert.equal(PRESETS.medium.sharpen, 0.045);
});

test('reflections is a default-on pass', () => {
  assert.ok(PASS_NAMES.includes('reflections'));
  assert.equal(DEFAULT_PASSES.reflections, true);
});

test('the reflection look field is neutral at 1, clamped to 0..3, and only forza raises it', () => {
  assert.equal(NEUTRAL_LOOK.reflection, 1);
  assert.ok(LOOK_FIELDS.includes('reflection'));
  assert.equal(resolveLook('current').reflection, 1);
  assert.equal(resolveLook({ reflection: 9 }).reflection, 3);
  assert.equal(resolveLook({ reflection: -1 }).reflection, 0);
  assert.equal(resolveLook({ reflection: NaN }).reflection, 1);
  assert.equal(resolveLook({ reflection: '2' }).reflection, 1);
  for (const [name, preset] of Object.entries(LOOKS)) {
    // The drawn styles are forza with a style on top, so they carry its value.
    assert.equal(resolveLook(name).reflection, FORZA_LOOKS.includes(name) ? 1.6 : 1, name);
    if (!FORZA_LOOKS.includes(name)) assert.equal(Object.hasOwn(preset, 'reflection'), false, name);
  }
});

test('the reflectance write is gated by uSsrOn, OPAQUE, STANDARD and LOOK_GLOSS and encodes 1 - r', () => {
  const chunk = chunks();
  assert.equal(patchShaderChunks(chunk), true);
  assert.match(chunk.lights_physical_pars_fragment, /uniform float uSsrOn;/);
  const opaque = chunk.opaque_fragment;
  assert.ok(opaque.startsWith('#ifdef OPAQUE\ndiffuseColor.a = 1.0;'), 'original chunk text is untouched');
  assert.match(opaque, /#if defined\( OPAQUE \) && defined\( STANDARD \) && defined\( LOOK_GLOSS \) && ! defined\( USE_TRANSMISSION \)/);
  assert.match(opaque, /gl_FragColor\.a = 1\.0 - uSsrOn \* \(1\.0 - smoothstep\( 0\.06, 0\.55, material\.roughness \)\);/);
  assert.ok(opaque.indexOf('gl_FragColor = vec4') < opaque.indexOf('gl_FragColor.a'), 'writes after the colour');
  assert.equal(SSR_ROUGHNESS.mirror, 0.06);
  assert.equal(SSR_ROUGHNESS.matte, 0.55);
  assert.ok(SSR_FRAGMENT_GLSL.includes(`${SSR_ROUGHNESS.mirror.toFixed(2)}, ${SSR_ROUGHNESS.matte.toFixed(2)}`));
  const once = { ...chunk };
  patchShaderChunks(chunk);
  assert.deepEqual(chunk, once, 'idempotent');
  // A build without opaque_fragment still gets the gloss patch.
  const bare = chunks(false);
  assert.equal(patchShaderChunks(bare), true);
  assert.equal(bare.opaque_fragment, undefined);
});

test('uSsrOn is shared, off by default, and private and zero for lookGloss opt-outs', () => {
  class Material {
    onBeforeCompile() {}
    customProgramCacheKey() { return this.onBeforeCompile.toString(); }
  }
  const THREE = { ShaderChunk: chunks(), Material };
  const gloss = createGloss(THREE);
  assert.equal(gloss.uniforms.uSsrOn.value, 0);
  const plain = new Material();
  const shared = { uniforms: {} };
  plain.onBeforeCompile(shared);
  assert.equal(shared.uniforms.uSsrOn, gloss.uniforms.uSsrOn);
  const vegetation = new Material();
  vegetation.isMeshStandardMaterial = true;
  vegetation.userData = { lookGloss: false };
  gloss.patchMaterial(vegetation);
  const off = { uniforms: {} };
  vegetation.onBeforeCompile(off);
  assert.notEqual(off.uniforms.uSsrOn, gloss.uniforms.uSsrOn);
  gloss.uniforms.uSsrOn.value = 1;
  assert.equal(off.uniforms.uSsrOn.value, 0);
  gloss.dispose();
});

test('the reflections shader declares its inputs, reads the cube-UV environment and bounds its loops', () => {
  const source = shader.REFLECTIONS;
  for (const name of ['tScene', 'tHistory', 'tEnvironment', 'tDepth', 'uProjection', 'uInverseViewProjection',
    'uPreviousViewProjection', 'uCameraWorld', 'uEnvironmentRotation', 'uEnvironmentIntensity', 'uSteps', 'uDistance',
    'uStrength', 'uGlassF0', 'uFrame', 'uHasEnvironment']) assert.match(source, new RegExp(`\\buniform [\\w ]+ ${name};`), name);
  assert.match(source, /#include <cube_uv_reflection_fragment>/);
  assert.match(source, /#ifdef ENVMAP_TYPE_CUBE_UV/);
  assert.match(source, /textureCubeUV\(tEnvironment, world, roughness\)/);
  assert.match(source, /float coded = texelFetch\(tScene, coord, 0\)\.a;\s*bool glass = coded < -0\.5;\s*float reflectance = glass \? 1\.0 : coded < 0\.0 \? 0\.0 : 1\.0 - coded;\s*if \(reflectance < 0\.02\) return;/);
  assert.match(source, /if \(depth >= 1\.0\) return;/);
  assert.match(source, /for \(int i = 0; i < 40; i\+\+\)/);
  assert.match(source, /for \(int j = 0; j < 8; j\+\+\)/);
  assert.match(source, /0\.04 \+ 0\.96 \* pow\(1\.0 - facing, 5\.0\)/);
  assert.match(source, /\(hitColor - environment\) \* \(confidence \* fresnel \* reflectance \* uStrength\)/);
  assert.match(source, /gl_FragCoord\.xy \+ 5\.588238 \* uFrame/);
  assert.match(source, /uPreviousViewProjection \* vec4\(world\.xyz \/ world\.w, 1\.0\)/);
  assert.match(shader.APPLY_REFLECTIONS, /uniform sampler2D tReflection;/);
  assert.match(shader.APPLY_REFLECTIONS, /sum \/= max\(weightSum, 0\.02\);/);
});

test('the Low and Medium programs carry no reflection code', () => {
  for (const [name, source] of Object.entries(shader)) {
    if (name === 'REFLECTIONS' || name === 'APPLY_REFLECTIONS' || typeof source !== 'string') continue;
    assert.doesNotMatch(source, /uSsrOn|tReflection|reflectance/, name);
  }
});

test('cube-UV defines follow three: 1024 px PMREM -> maxMip 8, texel 1/768 by 1/1024', () => {
  const defines = cubeUvDefines(DEFAULT_ENVIRONMENT_HEIGHT);
  assert.equal(DEFAULT_ENVIRONMENT_HEIGHT, 1024);
  assert.deepEqual(Object.keys(defines), ['ENVMAP_TYPE_CUBE_UV', 'CUBEUV_TEXEL_WIDTH', 'CUBEUV_TEXEL_HEIGHT', 'CUBEUV_MAX_MIP']);
  assert.equal(defines.CUBEUV_MAX_MIP, '8.0');
  assert.equal(defines.CUBEUV_TEXEL_WIDTH, 1 / 768);
  assert.equal(defines.CUBEUV_TEXEL_HEIGHT, 1 / 1024);
  // Small cubes keep three's 7 * 16 texel minimum face width.
  assert.equal(cubeUvDefines(256).CUBEUV_TEXEL_WIDTH, 1 / (3 * 112));
  assert.equal(cubeUvDefines(256).CUBEUV_MAX_MIP, '6.0');
});

test('the render plugin hands the shared uSsrOn uniform to the pipeline', async () => {
  const source = await readFile(new URL('../../client/render/plugin.js', import.meta.url), 'utf8');
  assert.match(source, /pipeline\.reflectance = gloss\.uniforms\.uSsrOn/);
});

test('window glass is swapped for its real mirror image: the pane marks its share and the composite replaces it', () => {
  // The pane's Fresnel weight is shared by the facade material and the reflections pass.
  assert.ok(GLASS_MIRROR.f0 > 0.04 && GLASS_MIRROR.f0 < 0.5);
  assert.equal(glassMirrorF0(NEUTRAL_LOOK), GLASS_MIRROR.f0);
  assert.equal(glassMirrorF0({ gloss: 1 }), GLASS_MIRROR.f0 * (1 + GLASS_MIRROR.gloss));
  assert.equal(glassMirrorF0(undefined), GLASS_MIRROR.f0);
  const march = shader.REFLECTIONS;
  // Glass: hit * pane Fresnel * confidence in rgb, confidence * share in alpha; the look can only weaken the swap.
  assert.match(march, /float swap = confidence \* min\(uStrength, 1\.0\);/);
  assert.match(march, /float pane = uGlassF0 \+ \(1\.0 - uGlassF0\) \* pow\(1\.0 - facing, 5\.0\);/);
  assert.match(march, /fragColor = vec4\(image, swap \* clamp\(-1\.0 - coded, 0\.0, 1\.0\)\);/);
  // Every other surface writes a zero alpha, so the composite adds its delta exactly as before.
  assert.match(march, /fragColor = vec4\(result, 0\.0\);/);
  const composite = shader.APPLY_REFLECTIONS;
  assert.match(composite, /return coded < -0\.5 \? 2\.0 : coded < 0\.0 \? 0\.0 : 1\.0 - coded;/);
  assert.match(composite, /color \* \(1\.0 - clamp\(sum\.a, 0\.0, 1\.0\)\) \+ sum\.rgb/);
  // The bounce pass reads the same alpha as a diffuse weight: a pane (negative alpha) scatters nothing.
  assert.match(shader.BOUNCE, /\* clamp\(scene\.a, 0\.0, 1\.0\);/);
});
