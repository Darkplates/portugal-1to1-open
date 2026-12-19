import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createGloss, NIGHT_LIGHTS, NIGHT_LIGHTS_FRAGMENT_GLSL, nightLightsValue, patchShaderChunks } from '../../client/render/gloss.js';
import { DEFAULT_LOOKS, FORZA_LOOKS, LOOKS, NEUTRAL_LOOK, resolveLook } from '../../client/render/looks.js';

const NIGHT_FIELDS = { nightExposure: 0, nightFill: 1, nightBloom: 1, nightLights: 0 };

test('night look fields are neutral by default, clamped, and only the High and Ultra default sets them', () => {
  for (const [key, value] of Object.entries(NIGHT_FIELDS)) {
    assert.equal(NEUTRAL_LOOK[key], value, key);
    for (const quality of ['low', 'medium']) assert.equal(resolveLook(DEFAULT_LOOKS[quality])[key], value, key);
  }
  const wild = resolveLook({ nightExposure: 9, nightFill: -1, nightBloom: 99, nightLights: -3 });
  assert.deepEqual([wild.nightExposure, wild.nightFill, wild.nightBloom, wild.nightLights], [2, 0, 4, 0]);
  for (const quality of ['high', 'ultra']) {
    const look = resolveLook(DEFAULT_LOOKS[quality]);
    assert.ok(look.nightExposure > 0 && look.nightFill > 1 && look.nightBloom > 1 && look.nightLights > 0, quality);
  }
  // Every other preset keeps the night exactly as it was.
  for (const [name, preset] of Object.entries(LOOKS)) {
    // The drawn styles are forza with a style on top, so they keep its night.
    if (FORZA_LOOKS.includes(name)) continue;
    for (const key of Object.keys(NIGHT_FIELDS)) assert.equal(Object.hasOwn(preset, key), false, `${name}: ${key}`);
  }
});

test('the night-lights hook is appended to aomap_fragment, guarded, and a no-op at zero weight', () => {
  const chunk = {
    lights_physical_pars_fragment: 'struct PhysicalMaterial { float roughness; };',
    lights_physical_fragment: 'material.roughness = 1.0;',
    aomap_fragment: '#ifdef USE_AOMAP\n#endif',
  };
  patchShaderChunks(chunk);
  assert.ok(chunk.aomap_fragment.startsWith('#ifdef USE_AOMAP\n#endif'));
  assert.ok(chunk.aomap_fragment.endsWith(NIGHT_LIGHTS_FRAGMENT_GLSL));
  assert.match(chunk.lights_physical_pars_fragment, /uniform float uLookNightLights;/);
  assert.match(NIGHT_LIGHTS_FRAGMENT_GLSL, /#if defined\( LOOK_GLOSS \)/);
  assert.match(NIGHT_LIGHTS_FRAGMENT_GLSL, /if \(uLookNightLights > 0\.0\)/);
  assert.match(NIGHT_LIGHTS_FRAGMENT_GLSL, /totalEmissiveRadiance = max\(mix\(vec3\(lookEmission\), totalEmissiveRadiance, lookChroma\), 0\.0\)/);
  const once = chunk.aomap_fragment;
  patchShaderChunks(chunk);
  assert.equal(chunk.aomap_fragment, once);
  // A build without the chunk still patches the others.
  const bare = { lights_physical_pars_fragment: 'a', lights_physical_fragment: 'b' };
  assert.equal(patchShaderChunks(bare), true);
  assert.equal('aomap_fragment' in bare, false);
});

// Reference of the GLSL transform, used to pin the behaviour the captures were tuned on.
function nightLights(emission, weight) {
  const luminance = 0.2126 * emission[0] + 0.7152 * emission[1] + 0.0722 * emission[2];
  const t = Math.min(1, Math.max(0, (luminance - NIGHT_LIGHTS.chromaLow) / (NIGHT_LIGHTS.chromaHigh - NIGHT_LIGHTS.chromaLow)));
  const chroma = 1 + NIGHT_LIGHTS.warmth * weight * t * t * (3 - 2 * t);
  return emission.map(value => Math.max(0, luminance + (value - luminance) * chroma) * (1 + NIGHT_LIGHTS.gain * weight));
}

test('night lights brighten every source, keep grey sources grey and dim pools on paving at their own chroma', () => {
  assert.deepEqual(nightLights([1, 0.6, 0.3], 0), [1, 0.6, 0.3]);
  const grey = nightLights([0.5, 0.5, 0.5], 1);
  assert.ok(grey.every(value => Math.abs(value - 0.5 * (1 + NIGHT_LIGHTS.gain)) < 1e-12));
  // A lit room: brighter and warmer (the blue falls relative to the red).
  const room = [1, 0.66, 0.4], lit = nightLights(room, 1);
  assert.ok(lit[0] > room[0] && lit[2] / lit[0] < room[2] / room[0]);
  // A dim amber pool on paving keeps its hue ratio.
  const pool = [0.2, 0.1, 0.04], lamp = nightLights(pool, 1);
  assert.ok(Math.abs(lamp[2] / lamp[0] - pool[2] / pool[0]) < 1e-12);
});

test('the night-lights weight is the look field times the night factor, shared with opted-out materials', () => {
  assert.equal(nightLightsValue(resolveLook('current'), 0), 0);
  assert.equal(nightLightsValue({ nightLights: 1 }, 1), 0);
  assert.equal(nightLightsValue({ nightLights: 1 }, 0.25), 0.75);
  assert.equal(nightLightsValue({ nightLights: 9 }, 0), 2);
  assert.equal(nightLightsValue(undefined, 0), 0);

  class Material {
    onBeforeCompile() {}
    customProgramCacheKey() { return this.onBeforeCompile.toString(); }
  }
  const gloss = createGloss({ ShaderChunk: { lights_physical_pars_fragment: 'a', lights_physical_fragment: 'b' }, Material });
  gloss.apply(resolveLook('forza'));
  assert.equal(gloss.uniforms.uLookNightLights.value, 0);
  gloss.setDaylight(0, 0);
  assert.equal(gloss.uniforms.uLookNightLights.value, resolveLook('forza').nightLights);
  const vegetation = new Material();
  vegetation.isMeshStandardMaterial = true;
  vegetation.userData = { lookGloss: false };
  gloss.patchMaterial(vegetation);
  const shader = { uniforms: {} };
  vegetation.onBeforeCompile(shader);
  assert.equal(shader.uniforms.uLookNightLights, gloss.uniforms.uLookNightLights);
  gloss.apply(resolveLook('current'));
  assert.equal(gloss.uniforms.uLookNightLights.value, 0);
  gloss.dispose();
});

test('the production sky scales its fill with the look\'s night fill and the night factor', async () => {
  const plugin = await readFile(new URL('../../client/sky/plugin.js', import.meta.url), 'utf8');
  assert.match(plugin, /const nightFill = \(\) => 1 \+ \(skyLook\.nightFill - 1\) \* uniforms\.uNight\.value;/);
  assert.match(plugin, /skyLight\.intensity = hemisphereBase \* look\.fillScale \* nightFill\(\);/);
  assert.match(plugin, /\(look\.ibl > 0 \? look\.ibl \* light\.diffuse : environmentIntensity\) \* nightFill\(\)/);
  // A new look re-derives the lighting on the next update, which applies its night fill.
  assert.match(plugin, /applySkyLook\(skyLook, nameOrObject\);[^}]*lastWeather = null;/);
});
