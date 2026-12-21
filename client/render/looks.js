// Look = colour/lighting grade override for the post-processing pipeline.
// Every field at its NEUTRAL value is an exact no-op in the shaders.

export const NEUTRAL_LOOK = Object.freeze({
  bloomStrength: 1,
  bloomThreshold: 0.65,
  bloomRadius: 0,
  exposureEV: 0,
  warmth: 0,
  contrast: 1,
  saturation: 1,
  lift: 0,
  liftColor: Object.freeze([1, 1, 1]),
  shadowTint: Object.freeze([0, 0, 0]),
  shadowTintStrength: 0,
  highlightTint: Object.freeze([0, 0, 0]),
  highlightTintStrength: 0,
  vignette: null,
  // World-lighting fields, applied by the sky (client/engine/sky.js), not by the post pipeline.
  ibl: 0,
  fillScale: 1,
  fogScale: 1,
  fogSunTint: 0,
  // Material fields, applied by the render plugin through client/render/gloss.js (global shader chunk override).
  gloss: 0,
  specular: 1,
  // Share of the sky fill whose blue is replaced by a warm-white bounce hue at equal luminance (daylight only; see gloss.js).
  ambientWarmth: 0,
  // Wide-scale ambient obscurance strength (High and Ultra only; scales the wide term, not contact AO).
  aoStrength: 1,
  // Screen-space reflection weight (High and Ultra only; multiplies the final SSR contribution, 1 = physical Schlick).
  reflection: 1,
  // Screen-space bounce light weight (High and Ultra only; multiplies the one-bounce GI term, 1 = calibrated default).
  bounce: 1,
  // Shadowed volumetric sun light weight (High and Ultra only; multiplies the haze density the beams scatter from, 1 = calibrated default).
  scatter: 1,
  // Sky fields, applied by the production sky (client/sky/plugin.js; see client/engine/sky-look.js).
  // Fair-weather cumulus cover added to the weather's own (clear and fair skies only).
  cumulus: 0,
  // Edge sharpness of the cumulus layer: a steeper density ramp gives opaque, shapely heads with shaded bases.
  cumulusEdge: 1,
  // Cloud decks keep a reddened direct beam after sunset until the Earth's shadow reaches them (0 or 1).
  cloudAfterglow: 0,
  // Extra high-sun beam on dry clouds so cumulus read white against the sky.
  cloudBoost: 0,
  // Extra atmospheric path for the key light's colour while the sun is below about 55 degrees.
  sunWarmth: 0,
  // Key light intensity multiplier (sun only; the sky's solar disc keeps the physical value).
  sunStrength: 1,
  // Warm forward-scattering glow in the sky around the sun's azimuth while the sun is low.
  skyGlow: 0,
  // Night fields. Each is weighted by the night factor (0 by day, 1 from about 8 degrees below the horizon), so the
  // daytime image is untouched. Read by the render pipeline (exposure, bloom), the production sky (fill) and
  // client/render/gloss.js (lights).
  // Exposure compensation in EV added at night.
  nightExposure: 0,
  // Sky fill (hemisphere light and image-based irradiance) multiplier at night.
  nightFill: 1,
  // Bloom weight multiplier at night: halos around lamps, lit windows and shopfronts.
  nightBloom: 1,
  // Artificial light at night: gain and warmth of every emissive surface (windows, shopfronts, lanterns, lamp
  // pools). 0 leaves emission untouched (see NIGHT_LIGHTS in gloss.js).
  nightLights: 0,
  // Drawn-style fields: an illustrated look laid over the rendered frame (STYLIZE and DISPLAY in shaders.js).
  // Ink lines along depth steps and creases: their weight, their width in pixels at 1440 rows, and the ink as a
  // multiplier of the colour under the line (0 = black).
  outline: 0,
  outlineWidth: 1,
  outlineInk: Object.freeze([0, 0, 0]),
  // Brush radius, in pixels at 1440 rows, of an edge-preserving paint filter.
  paint: 0,
  // Cel shading: number of tone bands (0 = continuous tone).
  bands: 0,
  // Weight of printed halftone dots in the shaded tones.
  halftone: 0,
  // Offset in pixels at 1440 rows between the red and blue plates, as in misregistered print.
  misprint: 0,
  // Share of the low-sun exposure limits that applies (1 = as built: ground-heavy views at golden hour are
  // held near +1.7 EV; 0 = the meter alone decides, as it does for the rest of the day).
  goldenMeter: 1,
  // Wall finish of the buildings: 2 = render with weathering (as built), 1 = clean render, 0 = plain paint.
  wallDetail: 2,
});

// field -> [min, max] for scalars. Vectors are clamped per channel to [0, 1].
const RANGES = {
  bloomStrength: [0, 8],
  bloomThreshold: [0, 2],
  bloomRadius: [-0.3, 0.3],
  exposureEV: [-3, 3],
  warmth: [-1, 1],
  contrast: [0.5, 1.6],
  saturation: [0, 2],
  lift: [0, 0.25],
  shadowTintStrength: [0, 0.5],
  highlightTintStrength: [0, 0.5],
  vignette: [0, 0.6],
  ibl: [0, 2],
  fillScale: [0, 2],
  fogScale: [0, 4],
  fogSunTint: [0, 1],
  gloss: [0, 1],
  specular: [0, 3],
  ambientWarmth: [0, 1],
  aoStrength: [0, 2.5],
  reflection: [0, 3],
  bounce: [0, 3],
  scatter: [0, 4],
  cumulus: [0, 0.6],
  cumulusEdge: [1, 4],
  cloudAfterglow: [0, 1],
  cloudBoost: [0, 2],
  sunWarmth: [0, 3],
  sunStrength: [0.5, 2],
  skyGlow: [0, 3],
  nightExposure: [-2, 2],
  nightFill: [0, 4],
  nightBloom: [0, 4],
  nightLights: [0, 2],
  outline: [0, 1],
  outlineWidth: [1, 4],
  paint: [0, 8],
  bands: [0, 8],
  halftone: [0, 1],
  misprint: [0, 4],
  wallDetail: [0, 2],
  goldenMeter: [0, 1],
};
const VECTORS = ['liftColor', 'shadowTint', 'highlightTint', 'outlineInk'];

// Preset table (initial values; tune here).
const AAA_GRADE = Object.freeze({
  bloomStrength: 2.0, bloomThreshold: 0.5, bloomRadius: 0.06, saturation: 1.10, contrast: 1.05, warmth: 0.08,
});
const AAA_SKY = Object.freeze({
  ...AAA_GRADE, ibl: 1.0, fillScale: 0.45, shadowTint: [0.35, 0.55, 0.85], shadowTintStrength: 0.04,
});
const AAA_ATMOS = Object.freeze({
  ...AAA_SKY, fogScale: 1.8, fogSunTint: 0.35, lift: 0.015, liftColor: [1, 0.92, 0.82],
});

// User-approved direction (2026-12-17): comparison-page variant 9 ("glossy, afternoon") as tuned in the
// real client, plus strong city-scale AO; then the sky pass (captured A/B in Lisbon, 9:00 to 22:30): shapely
// fair-weather cumulus, a warmer and stronger key over a cooler fill, and a warm glow towards a low sun; then the
// night pass (captured A/B in the Baixa and Chiado, 20:45 to 22:30): a brighter blue night with warmer, stronger
// lights and halos.
// Default on High/Ultra; Low/Medium keep 'current'.
const FORZA = Object.freeze({
  // The meter alone sets exposure at golden hour. The fixed +1.7 EV hold of the earlier lighting burnt
  // sunlit walls to white under this look's stronger sun.
  goldenMeter: 0,
  bloomStrength: 3.0, bloomThreshold: 0.45, bloomRadius: 0.1, saturation: 1.18, contrast: 1.14, warmth: 0.12,
  highlightTint: [1, 0.75, 0.5], highlightTintStrength: 0.08, shadowTint: [0.3, 0.5, 0.9], shadowTintStrength: 0.05,
  vignette: 0.15, ibl: 0.55, fillScale: 0.65, fogScale: 1.3, fogSunTint: 0.6, gloss: 0.55, specular: 1.6, aoStrength: 2.2,
  reflection: 1.6, bounce: 1.4, scatter: 0.8, ambientWarmth: 0.35,
  cumulus: 0.3, cumulusEdge: 2.5, cloudAfterglow: 1, cloudBoost: 0.9, sunWarmth: 1.0, sunStrength: 1.4, skyGlow: 0.5,
  nightExposure: 1.0, nightFill: 1.3, nightBloom: 2.0, nightLights: 1.0,
});

// User direction (2026-12-21): the drawn default was ugly in play. Natural daylight on clean walls: soft contrast,
// open shade with a warm bounce, no ink, no brush and only a light vignette. It keeps the sky and night fields of
// the forza look. Chosen from an A/B sheet at the first view in Lisbon.
const NATURAL = Object.freeze({
  ...FORZA,
  bloomStrength: 1.6, bloomThreshold: 0.6, bloomRadius: 0, saturation: 1.14, contrast: 1.1, warmth: 0.06, exposureEV: 0.2,
  highlightTintStrength: 0, shadowTintStrength: 0, vignette: 0.08, ibl: 0.8, fillScale: 0.7, fogScale: 1.1,
  fogSunTint: 0.4, gloss: 0.45, specular: 1.3, aoStrength: 1.3, ambientWarmth: 0.45, wallDetail: 1,
});

export const LOOKS = Object.freeze({
  'current': Object.freeze({}),
  'golden': Object.freeze({
    bloomStrength: 1.8, bloomThreshold: 0.55, warmth: 0.35, saturation: 1.08, contrast: 1.04,
    lift: 0.02, liftColor: [1, 0.85, 0.65], highlightTint: [1, 0.72, 0.42], highlightTintStrength: 0.08,
  }),
  'soft-glow': Object.freeze({
    bloomStrength: 2.6, bloomThreshold: 0.45, bloomRadius: 0.08, exposureEV: 0.25, contrast: 0.94,
    saturation: 1.05, lift: 0.035, liftColor: [1, 0.95, 0.88], warmth: 0.12,
  }),
  'cinematic': Object.freeze({
    bloomStrength: 1.6, bloomThreshold: 0.6, contrast: 1.12, saturation: 1.12, warmth: 0.15,
    shadowTint: [0.1, 0.42, 0.5], shadowTintStrength: 0.10,
    highlightTint: [1, 0.62, 0.32], highlightTintStrength: 0.10, vignette: 0.22,
  }),
  'postcard': Object.freeze({
    bloomStrength: 1.3, saturation: 1.18, contrast: 1.08, exposureEV: 0.1, warmth: 0.05,
  }),
  'blue-hour': Object.freeze({ bloomStrength: 1.6, saturation: 1.1, warmth: -0.05 }),
  // Ladder: grade -> + image-based lighting -> + atmosphere -> + golden hour.
  'aaa-grade': AAA_GRADE,
  'aaa-sky': AAA_SKY,
  'aaa-atmos': AAA_ATMOS,
  'forza-golden': Object.freeze({
    ...AAA_ATMOS, warmth: 0.25, highlightTint: [1, 0.72, 0.42], highlightTintStrength: 0.06,
  }),
  'glossy': Object.freeze({ ...AAA_ATMOS, gloss: 0.55, specular: 1.6, aoStrength: 1.4 }),
  'glossy-golden': Object.freeze({
    ...AAA_ATMOS, warmth: 0.25, highlightTint: [1, 0.72, 0.42], highlightTintStrength: 0.06,
    gloss: 0.5, specular: 1.8, exposureEV: -0.15, aoStrength: 1.4,
  }),
  'forza': FORZA,
  'natural': NATURAL,
  // Drawn styles over the forza lighting, for side-by-side trials on one block. None is a default.
  // Thin black ink on the rendered image.
  'ink': Object.freeze({ ...FORZA, outline: 0.9, outlineWidth: 1.5 }),
  // The forza image on clean walls: no stains, runs or patches.
  'clean': Object.freeze({ ...FORZA, wallDetail: 1, saturation: 1.24 }),
  // Glossy cartoon: cel bands, flat brushed colour, bold black line, strong gloss.
  'toon': Object.freeze({
    ...FORZA, gloss: 0.62, specular: 2.2, saturation: 1.42, contrast: 1.08, aoStrength: 1.3, bloomStrength: 2.2,
    outline: 1, outlineWidth: 2, bands: 3, paint: 3, wallDetail: 0,
  }),
  // Comic print: bold line, cel bands, halftone dots in the shade, offset colour plates, violet shadows.
  'comic': Object.freeze({
    ...FORZA, saturation: 1.5, contrast: 1.12, vignette: 0.2, exposureEV: 0.25, aoStrength: 1.4,
    shadowTint: [0.45, 0.2, 0.85], shadowTintStrength: 0.13, highlightTint: [1, 0.8, 0.3], highlightTintStrength: 0.1,
    outline: 1, outlineWidth: 2, bands: 4, halftone: 0.7, misprint: 1.5, paint: 2, wallDetail: 0,
  }),
  // Gouache: a soft brush, a faint sepia pencil line, a light warm palette.
  'painted': Object.freeze({
    ...FORZA, saturation: 1.32, warmth: 0.22, fogScale: 0.9, wallDetail: 1,
    paint: 3.5, outline: 0.55, outlineInk: [0.30, 0.19, 0.13],
  }),
  // Animation background: clean saturated colour, blue shade, soft glow, fine indigo line.
  'anime': Object.freeze({
    ...FORZA, saturation: 1.5, contrast: 1.12, exposureEV: 0.1, bloomStrength: 3.2, gloss: 0.3, fogScale: 0.9,
    shadowTint: [0.3, 0.45, 1], shadowTintStrength: 0.12, aoStrength: 1.5,
    paint: 2, outline: 0.75, outlineWidth: 1.5, outlineInk: [0.14, 0.16, 0.32], wallDetail: 1,
  }),
});

// Looks built on the forza preset, most of them with a drawn style on top: they share its sun, sky and night fields.
export const FORZA_LOOKS = Object.freeze(['forza', 'natural', 'ink', 'clean', 'toon', 'comic', 'painted', 'anime']);

// Look applied when no explicit look was chosen (Settings, URL ?look= or __game.setLook).
export const DEFAULT_LOOKS = Object.freeze({ low: 'current', medium: 'current', high: 'natural', ultra: 'natural' });
export const defaultLookFor = quality => DEFAULT_LOOKS[quality] ?? 'current';

export const LOOK_FIELDS = Object.freeze(Object.keys(NEUTRAL_LOOK));

const clampNumber = (value, [min, max]) => Math.min(max, Math.max(min, value));

// Returns a full, fresh look. Unknown preset names throw RangeError; unknown keys
// in a plain object are ignored; non-finite numbers fall back to the neutral value.
export function resolveLook(nameOrObject = 'current') {
  let partial;
  if (typeof nameOrObject === 'string') {
    if (!Object.hasOwn(LOOKS, nameOrObject)) throw new RangeError(`Unknown look: ${nameOrObject}`);
    partial = LOOKS[nameOrObject];
  } else if (nameOrObject && typeof nameOrObject === 'object' && !Array.isArray(nameOrObject)) {
    partial = nameOrObject;
  } else {
    throw new TypeError('Expected a look name or a plain object');
  }
  const look = {};
  for (const key of LOOK_FIELDS) {
    const neutral = NEUTRAL_LOOK[key];
    const value = Object.hasOwn(partial, key) ? partial[key] : undefined;
    if (VECTORS.includes(key)) {
      look[key] = Array.isArray(value) && value.length === 3 && value.every(Number.isFinite)
        ? value.map(channel => Math.min(1, Math.max(0, channel))) : [...neutral];
    } else if (key === 'vignette') {
      look[key] = Number.isFinite(value) ? clampNumber(value, RANGES.vignette) : null;
    } else {
      look[key] = Number.isFinite(value) ? clampNumber(value, RANGES[key]) : neutral;
    }
  }
  return look;
}
