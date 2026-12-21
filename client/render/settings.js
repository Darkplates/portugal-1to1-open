function definePreset(values) {
  Object.freeze(values.maps);
  Object.freeze(values.splits);
  if (values.shadowInterval) Object.freeze(values.shadowInterval);
  return Object.freeze(values);
}

export const PRESETS = Object.freeze({
  low: definePreset({ scale: 0.75, maps: [512, 512, 512], splits: [24, 80, 200],
    aoScale: 0, aoSamples: 0, contactSteps: 0, wideAoScale: 0, wideAoRange: 0, wideAoDirections: 0, wideAoSteps: 0, bloomLevels: 2, meterSize: 16, aa: 'SMAA',
    smaaSteps: 4, dofSamples: 8, sharpen: 0.03,
    ssrScale: 0, ssrSteps: 0, ssrDistance: 0,
    giScale: 0, giRays: 0, giSteps: 0,
    scatterScale: 0, scatterSteps: 0, scatterRange: 0 }),
  medium: definePreset({ scale: 0.9, maps: [1024, 1024, 1024], splits: [32, 110, 340],
    aoScale: 0.4, aoSamples: 8, contactSteps: 5, wideAoScale: 0, wideAoRange: 0, wideAoDirections: 0, wideAoSteps: 0, bloomLevels: 3, meterSize: 16, aa: 'SMAA',
    smaaSteps: 8, dofSamples: 12, sharpen: 0.045,
    ssrScale: 0, ssrSteps: 0, ssrDistance: 0,
    giScale: 0, giRays: 0, giSteps: 0,
    scatterScale: 0, scatterSteps: 0, scatterRange: 0 }),
  high: definePreset({ scale: 1, maps: [2048, 1024, 1024], splits: [40, 145, 520], shadowInterval: [1, 2, 4],
    aoScale: 0.5, aoSamples: 12, contactSteps: 8, wideAoScale: 0.35, wideAoRange: 900, wideAoDirections: 2, wideAoSteps: 4, bloomLevels: 4, meterSize: 64, aa: 'TAA',
    smaaSteps: 12, dofSamples: 20, sharpen: 0.09,
    ssrScale: 0.5, ssrSteps: 24, ssrDistance: 120,
    giScale: 0.5, giRays: 4, giSteps: 8,
    scatterScale: 0.25, scatterSteps: 12, scatterRange: 220, depthPrepass: true }),
  ultra: definePreset({ scale: 1, maps: [2048, 2048, 2048, 1024], splits: [42, 145, 440, 1050], shadowInterval: [1, 2, 4, 8],
    aoScale: 0.67, aoSamples: 18, contactSteps: 12, wideAoScale: 0.4, wideAoRange: 1500, wideAoDirections: 3, wideAoSteps: 4, bloomLevels: 5, meterSize: 64, aa: 'TAA',
    smaaSteps: 16, dofSamples: 28, sharpen: 0.08,
    ssrScale: 0.5, ssrSteps: 40, ssrDistance: 220,
    giScale: 0.5, giRays: 6, giSteps: 10,
    scatterScale: 0.5, scatterSteps: 20, scatterRange: 400, depthPrepass: true }),
});

// Wide-scale ambient obscurance (High and Ultra only). The world radius grows with view distance so the
// term reads in street canyons from the ground and in courtyards from the air. The same constants are
// compiled into the shaders.
export const WIDE_AO = Object.freeze({
  radiusScale: 0.035, minRadius: 3, maxRadius: 30, fadeStart: 0.6,
});

export function wideAoRadius(distance) {
  return clamp(distance * WIDE_AO.radiusScale, WIDE_AO.minRadius, WIDE_AO.maxRadius);
}

// 1 up to fadeStart * range, then a smoothstep to 0 at range. A range of 0 disables the term.
export function wideAoFade(distance, range) {
  if (!(range > 0)) return 0;
  const t = clamp((distance - range * WIDE_AO.fadeStart) / (range * (1 - WIDE_AO.fadeStart)), 0, 1);
  return 1 - t * t * (3 - 2 * t);
}

// Screen-space reflections. The scene target's alpha carries `1 - reflectance`, written by the standard-material
// chunk patch in gloss.js with this roughness ramp: fully reflective at roughness SSR_ROUGHNESS.mirror and below,
// zero at SSR_ROUGHNESS.matte and above. The same numbers are compiled into the shaders.
export const SSR_ROUGHNESS = Object.freeze({ mirror: 0.06, matte: 0.55 });

// Screen-space one-bounce global illumination (High and Ultra). The numbers are compiled into the shaders.
//   radiusScale/minRadius/maxRadius  gather radius in metres = clamp(view distance * radiusScale, min, max)
//   k                                bounce = albedo * mean(hit radiance) * k (calibrated by eye in the real client)
//   cap                              soft luminance cap per hit (fireflies from the sun disc or specular glints)
//   albedoMax                        ceiling of the albedo estimate colour / ambient irradiance
//   fadeStart/fadeEnd                the bounce is full up to fadeStart metres and gone at fadeEnd
//   night                            weight of the bounce at full night: lit shopfronts, rooms and lamp pools spill
//                                    onto the pavement and the walls around them
//   nightAlbedo                      albedo floor at full night, where an unlit pixel says nothing about its colour
export const BOUNCE = Object.freeze({
  radiusScale: 0.12, minRadius: 5, maxRadius: 30, k: 1, cap: 4, albedoMax: 0.85, fadeStart: 250, fadeEnd: 600,
  night: 0.85, nightAlbedo: 0.24,
});

// 1 up to fadeStart metres, then a smoothstep to 0 at fadeEnd.
export function bounceFade(distance) {
  const t = clamp((distance - BOUNCE.fadeStart) / (BOUNCE.fadeEnd - BOUNCE.fadeStart), 0, 1);
  return 1 - t * t * (3 - 2 * t);
}

export function bounceRadius(distance) {
  return clamp(distance * BOUNCE.radiusScale, BOUNCE.minRadius, BOUNCE.maxRadius);
}

// Shadowed volumetric sun light (High and Ultra): a ray march through the cascade shadow maps. The numbers are
// compiled into the shaders.
//   base          clear-air extinction per metre at the camera (urban aerosol, about 6 km visibility)
//   baseHeight    the clear-air term falls off as exp(-|height relative to the camera| / baseHeight)
//   fogGain       the scene's fog density (uFogDensity, which the weather and the look's fogScale set) adds
//                 fogGain * density per metre, so fog and haze weathers make much stronger beams
//   anisotropy    Henyey-Greenstein g of the forward-scattering lobe, mixed with an isotropic lobe 70/30
//   skyShare      the sky already carries its own aerial perspective, so open-sky pixels take only this share of the term
//   gain          scale on the sun radiance (colour * intensity), calibrated by eye in the real client
export const SCATTER = Object.freeze({ base: 0.0006, baseHeight: 250, fogGain: 1, anisotropy: 0.6, lobeShare: 0.7, skyShare: 0.3, gain: 1 });

// Extinction per metre at the camera: [clear air, fog], both times the look's scatter weight.
export function scatterDensity(fogDensity, weight) {
  const fog = Number.isFinite(fogDensity) ? Math.max(fogDensity, 0) : 0;
  const scale = Number.isFinite(weight) ? Math.max(weight, 0) : 0;
  return [SCATTER.base * scale, SCATTER.fogGain * fog * scale];
}

// Henyey-Greenstein blended with an isotropic lobe, per steradian.
export function scatterPhase(cosine) {
  const g = SCATTER.anisotropy;
  const hg = (1 - g * g) / (4 * Math.PI * Math.pow(1 + g * g - 2 * g * cosine, 1.5));
  return SCATTER.lobeShare * hg + (1 - SCATTER.lobeShare) / (4 * Math.PI);
}

// The CUBEUV_* defines three's WebGLProgram derives from a PMREM texture (`texture.image.height`). The reflection
// shader needs the same values to read scene.environment through the cube_uv_reflection_fragment chunk.
export function cubeUvDefines(imageHeight) {
  const maxMip = Math.log2(imageHeight) - 2;
  return {
    ENVMAP_TYPE_CUBE_UV: '',
    CUBEUV_TEXEL_WIDTH: 1 / (3 * Math.max(2 ** maxMip, 7 * 16)),
    CUBEUV_TEXEL_HEIGHT: 1 / imageHeight,
    CUBEUV_MAX_MIP: `${maxMip}.0`,
  };
}

// Layer of the meshes drawn by the depth pre-pass. Layer 0 stays enabled on them.
export const DEPTH_PREPASS_LAYER = 21;

// Image height of the PMREM target the sky builds by default (256 px cube faces, packed 4 faces tall).
export const DEFAULT_ENVIRONMENT_HEIGHT = 1024;

export const PASS_NAMES = Object.freeze([
  'shadows', 'ao', 'contact', 'aa', 'bloom', 'exposure', 'toneMapping',
  'grade', 'vignette', 'sharpen', 'chromatic', 'dof', 'shafts', 'reflections', 'bounce', 'scatter',
]);

export const DEFAULT_PASSES = Object.freeze(Object.fromEntries(PASS_NAMES
  .map(name => [name, name !== 'contact'])));

export function presetFor(quality) {
  return Object.hasOwn(PRESETS, quality) ? PRESETS[quality] : PRESETS.high;
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function targetSize(width, height, scale, limit) {
  const factor = Math.min(scale, limit / Math.max(width, height, 1));
  return [Math.max(1, Math.floor(width * factor)), Math.max(1, Math.floor(height * factor))];
}

function halton(index, base) {
  let factor = 1;
  let value = 0;
  for (; index > 0; index = Math.floor(index / base)) {
    factor /= base;
    value += (index % base) * factor;
  }
  return value;
}

export function jitterFor(frame) {
  const index = frame % 16 + 1;
  return [halton(index, 2) - 0.5, halton(index, 3) - 0.5];
}

export function cascadeSlices(near, far, splits) {
  const ends = [...new Set(splits.map(end => Math.min(end, far)))].filter(end => end > near);
  return ends.map((end, index) => {
    const start = index ? ends[index - 1] : near;
    return { start, end, fade: end - (end - start) * (index === ends.length - 1 ? 0.18 : 0.14) };
  });
}

export function cascadeFootprint(start, end, halfDiagonal, resolution) {
  const corner = Math.hypot((end - start) / 2, end * halfDiagonal);
  // Reserve half a texel on both light-plane axes for snapping.
  const radius = Math.ceil((corner + 1) / (1 - Math.SQRT2 / resolution));
  return { radius, texel: 2 * radius / resolution, offset: (end + start) / 2 };
}

export function cascadeDepthPadding(radius, sunUp) {
  const normalReach = Math.min(750, 170 + radius * 0.7);
  // Keep the sunward caster for a 32 m obstacle in the same column at a grazing angle.
  return Math.max(normalReach, 32 / Math.max(0.08, sunUp));
}

export function distantShadowFade(sunUp) {
  const low = Math.sin(9 * Math.PI / 180), high = Math.sin(16 * Math.PI / 180);
  const weight = clamp((high - sunUp) / (high - low), 0, 1);
  return 0.9 * weight * weight * (3 - 2 * weight);
}

// Far cascades re-render only every Nth frame (`shadowInterval`; a missing entry means every frame). A cached map keeps
// the matrix it was rendered with, so it stays registered with the world. It is refreshed early when the camera has
// drifted far enough to uncover the slice edge, when the sun has turned, or when the cache is older than maxAgeMs.
export const SHADOW_CACHE = Object.freeze({ driftScale: 0.03, sunCosine: Math.cos(0.5 * Math.PI / 180), maxAgeMs: 250 });

// `age` counts the frames since the cached map was drawn (1 on the frame after it).
export function shadowRefreshDue({ interval, age, ageMs, drift, radius, sunCosine }) {
  if (!(interval > 1)) return true;
  return age >= interval || ageMs > SHADOW_CACHE.maxAgeMs || drift > SHADOW_CACHE.driftScale * radius ||
    sunCosine < SHADOW_CACHE.sunCosine;
}

export function snapDelta(localPosition, absoluteOffset, texel) {
  const phase = absoluteOffset % texel;
  return Math.round((localPosition + phase) / texel) * texel - localPosition - phase;
}
