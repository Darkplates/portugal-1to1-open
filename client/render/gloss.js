// Global "gloss" and "specular" look overrides for every physical/standard material.
//
// Both are applied in the shader chunk that finalises the PhysicalMaterial struct (lights_physical_fragment),
// i.e. after every module's own roughness logic (roughnessFactor edits, glazing, facade maps...). Nothing in the
// material modules changes.
//
//   uLookGloss       0 = neutral. roughness' = max(roughness * (1 - 0.6 * gloss), 0.12)   (only when gloss > 0)
//   uLookSpecDelta   0 = neutral. specularColor *= 1 + delta  (delta = specular - 1; only when delta != 0)
//   uSsrOn           0 = neutral. 1 while the pipeline renders the scene for screen-space reflections: opaque standard
//                    materials then write `1 - reflectance` to the scene alpha (see SSR_FRAGMENT_GLSL).
//   uLookAmbient     0 = neutral. Share of the sky fill (hemisphere light and image-based irradiance) whose hue is replaced
//                    by uLookAmbientTint at equal luminance (see AMBIENT_FRAGMENT_GLSL). Stands in for the sunlight a
//                    street bounces back into its own shade, which the blue sky dome alone does not carry.
//   uLookNightLights 0 = neutral. The look's nightLights times the night factor: raises the gain and the warmth of
//                    all emitted light (see NIGHT_LIGHTS_FRAGMENT_GLSL).
//
// Neutral is encoded as 0 on purpose: a program that declares the uniform but whose material never received it
// (not registered, or compiled before registration) reads GLSL's default 0 and therefore renders exactly as before.
// The uniform objects are shared by every material, so one write updates the whole scene live.

export const GLOSS_ROUGHNESS_SCALE = 0.6;
export const GLOSS_ROUGHNESS_FLOOR = 0.12;

const PARS_CHUNK = 'lights_physical_pars_fragment';
const FRAGMENT_CHUNK = 'lights_physical_fragment';
const MARK = '// look-gloss';
const OPAQUE_CHUNK = 'opaque_fragment';
const SSR_MARK = '// look-ssr';
const AMBIENT_CHUNK = 'lights_fragment_end';
const AMBIENT_MARK = '// look-ambient';
const NIGHT_CHUNK = 'aomap_fragment';
const NIGHT_MARK = '// look-night-lights';

// Hue the ambient is pulled toward: warm white under a clear sun (light bounced off paving and walls), neutral white
// when the sun is hidden (an overcast deck is not blue either). Luminance weights are Rec. 709.
export const AMBIENT_SUN_TINT = Object.freeze([1.10, 1.0, 0.84]);
export const AMBIENT_SUN_REFERENCE = 2.4;

export const GLOSS_GLAZING_ROUGHNESS = 0.04;
export const GLOSS_GLAZING_SPECULAR = 1.5;

// Mirror glass of the High and Ultra glazing tier. f0 is the reflectance of the pane at normal incidence (a coated
// double-glazed unit, well above the 4% of one bare surface), gloss the share the look's gloss adds to it. The facade
// shader and the reflections pass read the same numbers, so the screen-space image that replaces the schematic street
// in a pane carries exactly the Fresnel weight the material gave that street.
export const GLASS_MIRROR = Object.freeze({ f0: 0.19, gloss: 0.7, roughness: 0.045 });

export function glassMirrorF0(look) {
  const gloss = Number.isFinite(look?.gloss) ? look.gloss : 0;
  return GLASS_MIRROR.f0 * (1 + GLASS_MIRROR.gloss * gloss);
}

// LOOK_GLOSS lets a material module guard its own hook (see glossGlazingGLSL) so that it still compiles when the
// chunks were not patched (the uniforms would then be undeclared).
export const GLOSS_PARS_GLSL = `${MARK}
#define LOOK_GLOSS
uniform float uLookGloss;
uniform float uLookSpecDelta;
uniform float uSsrOn;
uniform float uLookAmbient;
uniform vec3 uLookAmbientTint;
uniform float uLookNightLights;
`;

// Window glass hook for the building facade shader. Insert right after `#include <lights_physical_fragment>`, i.e.
// after the global override above. `weight` is a float GLSL expression (the shader's glazing weight, 0..1).
// Pushes roughness toward a mirror and strengthens the specular colour by weight * gloss. Exact no-op at gloss 0.
export function glossGlazingGLSL(weight) {
  return `
#ifdef LOOK_GLOSS
if (uLookGloss > 0.0) {
  float lookGlass = clamp(${weight}, 0.0, 1.0) * uLookGloss;
  material.roughness = mix(material.roughness, ${GLOSS_GLAZING_ROUGHNESS.toFixed(2)}, lookGlass);
  material.specularColor *= 1.0 + ${GLOSS_GLAZING_SPECULAR.toFixed(1)} * lookGlass;
}
#endif
`;
}

export const GLOSS_FRAGMENT_GLSL = `
${MARK}
if (uLookGloss > 0.0) {
  material.roughness = max(material.roughness * (1.0 - ${GLOSS_ROUGHNESS_SCALE.toFixed(1)} * uLookGloss), ${GLOSS_ROUGHNESS_FLOOR.toFixed(2)});
}
if (uLookSpecDelta != 0.0) {
  material.specularColor *= max(1.0 + uLookSpecDelta, 0.0);
}
`;

// Screen-space reflections read the reflectance of each pixel from the alpha of the HDR scene target, encoded as
// `alpha = 1 - r` so that everything that does not write it (custom ShaderMaterials, Lambert, Basic, transparent
// materials, programs compiled without this chunk) reads r = 0. Appended to opaque_fragment, i.e. after every module's
// own hook and after the global gloss override, so r follows the FINAL material.roughness (glazing, wet paving, car
// paint...). Gated by STANDARD (physical shader only), OPAQUE (no blending), LOOK_GLOSS (the uniform exists)
// and the uSsrOn uniform, which the pipeline sets to 1 only while it renders the scene for a High/Ultra frame that
// will run the reflections pass. At uSsrOn = 0 the alpha is exactly 1.0, as before. A material opting out of the look
// (userData.lookGloss === false: vegetation, terrain) gets a private uSsrOn of 0.
// Keep the ramp in step with SSR_ROUGHNESS in settings.js (mirror 0.06, matte 0.55).
export const SSR_FRAGMENT_GLSL = `
${SSR_MARK}
#if defined( OPAQUE ) && defined( STANDARD ) && defined( LOOK_GLOSS ) && ! defined( USE_TRANSMISSION )
gl_FragColor.a = 1.0 - uSsrOn * (1.0 - smoothstep( 0.06, 0.55, material.roughness ));
#endif
`;

// Prepended to lights_fragment_end, i.e. after the hemisphere light and the image-based irradiance were gathered and
// before they reach the BRDF. Luminance is kept, so exposure and contrast stay where the look put them; only the hue of
// the fill moves. Exact no-op at uLookAmbient = 0. LOOK_GLOSS restricts it to the physical shader (the uniforms exist).
export const AMBIENT_FRAGMENT_GLSL = `${AMBIENT_MARK}
#if defined( LOOK_GLOSS ) && defined( RE_IndirectDiffuse )
if (uLookAmbient > 0.0) {
  const vec3 lookLuma = vec3(0.2126, 0.7152, 0.0722);
  irradiance = mix(irradiance, dot(irradiance, lookLuma) * uLookAmbientTint, uLookAmbient);
  iblIrradiance = mix(iblIrradiance, dot(iblIrradiance, lookLuma) * uLookAmbientTint, uLookAmbient);
}
#endif
`;

// Artificial light at full weight (uLookNightLights = 1): emission is scaled by 1 + gain, and the chroma of bright
// sources by up to 1 + warmth around their own luminance. Bright warm sources (lit rooms, shop interiors) otherwise
// wash out to cream under the AgX night tone curve; the extra chroma keeps tungsten rooms amber and cooler rooms
// white, so the per-room colour differences read. Dim sources such as lamp pools on paving are already saturated
// and keep their chroma: the boost ramps in over the emitted luminance [chromaLow, chromaHigh]. A grey source keeps
// its colour.
export const NIGHT_LIGHTS = Object.freeze({ gain: 0.5, warmth: 0.7, chromaLow: 0.3, chromaHigh: 0.9 });

// Appended to aomap_fragment: after every module has written totalEmissiveRadiance and before it joins the
// outgoing light. Exact no-op at uLookNightLights = 0. LOOK_GLOSS restricts it to the physical shader.
export const NIGHT_LIGHTS_FRAGMENT_GLSL = `
${NIGHT_MARK}
#if defined( LOOK_GLOSS )
if (uLookNightLights > 0.0) {
  float lookEmission = dot(totalEmissiveRadiance, vec3(0.2126, 0.7152, 0.0722));
  float lookChroma = 1.0 + ${NIGHT_LIGHTS.warmth.toFixed(2)} * uLookNightLights *
    smoothstep(${NIGHT_LIGHTS.chromaLow.toFixed(2)}, ${NIGHT_LIGHTS.chromaHigh.toFixed(2)}, lookEmission);
  totalEmissiveRadiance = max(mix(vec3(lookEmission), totalEmissiveRadiance, lookChroma), 0.0) *
    (1.0 + ${NIGHT_LIGHTS.gain.toFixed(2)} * uLookNightLights);
}
#endif
`;

// Returns true when the chunks were patched (or already are).
export function patchShaderChunks(ShaderChunk) {
  const pars = ShaderChunk?.[PARS_CHUNK];
  const fragment = ShaderChunk?.[FRAGMENT_CHUNK];
  if (typeof pars !== 'string' || typeof fragment !== 'string') return false;
  // The reflectance write is independent of the two chunks above: a build without opaque_fragment only loses SSR.
  const opaque = ShaderChunk[OPAQUE_CHUNK];
  if (typeof opaque === 'string' && !opaque.includes(SSR_MARK)) ShaderChunk[OPAQUE_CHUNK] = opaque + SSR_FRAGMENT_GLSL;
  // Likewise independent: a build without lights_fragment_end only loses the ambient hue correction.
  const ambient = ShaderChunk[AMBIENT_CHUNK];
  if (typeof ambient === 'string' && !ambient.includes(AMBIENT_MARK)) ShaderChunk[AMBIENT_CHUNK] = AMBIENT_FRAGMENT_GLSL + ambient;
  // Likewise independent: a build without aomap_fragment only loses the night lights.
  const night = ShaderChunk[NIGHT_CHUNK];
  if (typeof night === 'string' && !night.includes(NIGHT_MARK)) ShaderChunk[NIGHT_CHUNK] = night + NIGHT_LIGHTS_FRAGMENT_GLSL;
  if (pars.includes(MARK) && fragment.includes(MARK)) return true;
  ShaderChunk[PARS_CHUNK] = pars.includes(MARK) ? pars : pars + '\n' + GLOSS_PARS_GLSL;
  ShaderChunk[FRAGMENT_CHUNK] = fragment.includes(MARK) ? fragment : fragment + GLOSS_FRAGMENT_GLSL;
  return true;
}

export function glossValues(look) {
  const gloss = Number.isFinite(look?.gloss) ? Math.min(1, Math.max(0, look.gloss)) : 0;
  const specular = Number.isFinite(look?.specular) ? Math.min(3, Math.max(0, look.specular)) : 1;
  return { gloss, specDelta: specular - 1 };
}

// Ambient hue correction for a look under the current sky: `day` is 1 - night, `sun` the direct sun intensity.
// Returns the mix weight and the tint. The weight follows daylight (blue hour and night keep their own colour); the
// tint goes from neutral white (no sun) to AMBIENT_SUN_TINT (clear sun).
export function ambientValues(look, day = 1, sun = AMBIENT_SUN_REFERENCE) {
  const warmth = Number.isFinite(look?.ambientWarmth) ? Math.min(1, Math.max(0, look.ambientWarmth)) : 0;
  const daylight = Number.isFinite(day) ? Math.min(1, Math.max(0, day)) : 0;
  const direct = Number.isFinite(sun) ? Math.min(1, Math.max(0, sun / AMBIENT_SUN_REFERENCE)) : 0;
  return { weight: warmth * daylight, tint: AMBIENT_SUN_TINT.map(channel => 1 + (channel - 1) * direct) };
}

// Weight of the night-lights hook for a look under the current sky: its nightLights field times 1 - day.
export function nightLightsValue(look, day = 1) {
  const lights = Number.isFinite(look?.nightLights) ? Math.min(2, Math.max(0, look.nightLights)) : 0;
  const night = Number.isFinite(day) ? 1 - Math.min(1, Math.max(0, day)) : 0;
  return lights * night;
}

export function createGloss(THREE) {
  const ambientTint = THREE.Vector3 ? new THREE.Vector3(1, 1, 1) : { x: 1, y: 1, z: 1, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } };
  const uniforms = {
    uLookGloss: { value: 0 }, uLookSpecDelta: { value: 0 }, uSsrOn: { value: 0 },
    uLookAmbient: { value: 0 }, uLookAmbientTint: { value: ambientTint }, uLookNightLights: { value: 0 },
  };
  let ambientLook = null, ambientDay = 1, ambientSun = AMBIENT_SUN_REFERENCE;
  const applyAmbient = () => {
    const { weight, tint } = ambientValues(ambientLook, ambientDay, ambientSun);
    uniforms.uLookAmbient.value = weight;
    ambientTint.set(tint[0], tint[1], tint[2]);
    uniforms.uLookNightLights.value = nightLightsValue(ambientLook, ambientDay);
  };
  const patched = patchShaderChunks(THREE.ShaderChunk);
  const seen = new WeakSet();
  const proto = THREE.Material?.prototype;
  const protoCompile = proto?.onBeforeCompile;
  const defaultKey = proto?.customProgramCacheKey;

  const inject = shader => {
    if (shader?.uniforms) Object.assign(shader.uniforms, uniforms);
  };
  // Per-material zero uniforms for materials that opt out (vegetation: material.userData.lookGloss === false).
  // The ambient hue and the night lights are lighting, not surface gloss, so opted-out materials still share them.
  const offUniforms = {
    uLookGloss: { value: 0 }, uLookSpecDelta: { value: 0 }, uSsrOn: { value: 0 },
    uLookAmbient: uniforms.uLookAmbient, uLookAmbientTint: uniforms.uLookAmbientTint,
    uLookNightLights: uniforms.uLookNightLights,
  };
  const injectOff = shader => {
    if (shader?.uniforms) Object.assign(shader.uniforms, offUniforms);
  };

  // Fallback for every material without its own onBeforeCompile (vehicles, people, props added later).
  // The default program cache key hashes onBeforeCompile.toString(), which stays identical across those materials.
  if (patched && proto && typeof protoCompile === 'function') {
    proto.onBeforeCompile = function (shader, renderer) {
      protoCompile.call(this, shader, renderer);
      inject(shader);
    };
  }

  return {
    uniforms,
    patched,
    apply(look) {
      const { gloss, specDelta } = glossValues(look);
      uniforms.uLookGloss.value = gloss;
      uniforms.uLookSpecDelta.value = specDelta;
      ambientLook = look;
      applyAmbient();
    },
    // Called every frame with the sky state: `day` = 1 - night, `sun` = direct sun intensity.
    setDaylight(day, sun) {
      if (day === ambientDay && sun === ambientSun) return;
      ambientDay = day;
      ambientSun = sun;
      applyAmbient();
    },
    // Materials with their own onBeforeCompile (the patched ones) get the shared uniforms through a wrapper that
    // keeps their original program cache key.
    patchMaterial(material) {
      if (!patched || seen.has(material)) return;
      if (!material.isMeshStandardMaterial && !material.lights) return;
      seen.add(material);
      const optOut = material.userData?.lookGloss === false;
      if (!optOut && !Object.hasOwn(material, 'onBeforeCompile')) return;
      const originalCompile = material.onBeforeCompile;
      const originalKey = material.customProgramCacheKey;
      const apply = optOut ? injectOff : inject;
      material.onBeforeCompile = function (shader, renderer) {
        originalCompile.call(this, shader, renderer);
        apply(shader);
      };
      material.customProgramCacheKey = function () {
        const key = originalKey === defaultKey ? originalCompile.toString() : originalKey.call(this);
        return `${key}:look-gloss${optOut ? '-off' : ''}`;
      };
      material.needsUpdate = true;
    },
    dispose() {
      if (proto && protoCompile && proto.onBeforeCompile !== protoCompile) proto.onBeforeCompile = protoCompile;
    },
  };
}
