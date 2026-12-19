import { AREA, ZONE } from '../../shared/enums.js';
import { stormSeaOpticsGLSL } from './storm-sea.js';
import { CLOUD_DOME_GLSL } from '../sky/cloud-dome.js';
import { excludesBasin, explicitBasinReason } from './basin-classification.js';
import { BAKED_BASIN_IDS } from './basin-ids.js';
import { DOURO_OUTFLOW, DOURO_REGIONS, ellipseWeight, ESTUARY_AREAS, HARBOUR_WATER_IDS, smooth,
  TAGUS_OUTLET, TAGUS_REGIONS } from './regions.js';

export const WATER_F0 = ((1.333 - 1) / (1.333 + 1)) ** 2;
const SEA_SKY_COMPRESSION = 0.55;
// Share of the reflected clouds that the open sea keeps. A grey deck would otherwise wash the colour out of
// open water; rivers, estuaries and sheltered basins mirror the clouds in full.
export const SEA_CLOUD_SHARE = 0.6;
const SEA_FOG_SKY_SHARE = 0.72;
const LUMINANCE = [0.2126, 0.7152, 0.0722];
const DIFFUSE_FILL = [0.13, 0.44];
const SOLAR_FILL = 0.90;
const RIVER_DEEP = [0.010, 0.020, 0.036];
const RIVER_EXTINCTION = [0.37, 0.27, 0.23];
const RIVER_SKY_SCALE = 0.74;
const RIVER_SKY_COMPRESSION = 0.80;
const REFLECTION_DISTANCE = [75, 2600];
const REFLECTION_FOOTPRINT = [0.45, 8.0];
const REFLECTION_SPREAD = [0.075, 0.035];
export const WATER_PROFILE = Object.freeze({
  FRESH: 0, DOURO: 1, TAGUS: 2, MONDEGO: 3, RESERVOIR: 4, POOL: 5, SEA: 6, ISLAND_SEA: 7,
  CRATER: 8, AZUL: 9, VERDE: 10, FOGO: 11, FURNAS: 12, CAPITAO: 13, ALQUEVA: 14,
  CASTELO_DO_BODE: 15, ALTO_LINDOSO: 16, BASIN: 17, ELEVATED_MARINE: 18,
});
const P = WATER_PROFILE;
const pigments = [
  [[0.033, 0.073, 0.054], [0.087, 0.124, 0.077]],
  [[0.056, 0.077, 0.035], [0.100, 0.113, 0.057]],
  [[0.045, 0.069, 0.061], [0.084, 0.108, 0.093]],
  [[0.031, 0.091, 0.044], [0.069, 0.142, 0.075]],
  [[0.021, 0.066, 0.079], [0.060, 0.115, 0.116]],
  [[0.035, 0.26, 0.32], [0.035, 0.26, 0.32]],
  [[0.018, 0.052, 0.074], [0.15, 0.24, 0.21]],
  [[0.009, 0.040, 0.098], [0.15, 0.24, 0.21]],
  [[0.025, 0.072, 0.089], [0.074, 0.132, 0.114]], // crater lake
  [[0.014, 0.037, 0.125], [0.036, 0.099, 0.188]], // Lagoa Azul
  [[0.026, 0.089, 0.021], [0.094, 0.158, 0.045]], // Lagoa Verde
  [[0.012, 0.093, 0.112], [0.067, 0.201, 0.158]], // Lagoa do Fogo
  [[0.057, 0.065, 0.027], [0.132, 0.128, 0.064]], // Furnas
  [[0.033, 0.063, 0.043], [0.095, 0.126, 0.077]], // Capitão
  [[0.015, 0.046, 0.059], [0.056, 0.088, 0.078]], // Alqueva
  [[0.012, 0.046, 0.077], [0.046, 0.100, 0.104]], // Castelo do Bode
  [[0.018, 0.044, 0.065], [0.049, 0.087, 0.098]], // Alto Lindoso
].map(pair => Object.freeze(pair.map(rgb => Object.freeze(rgb))));
const mappedProfiles = new Map([
  [-3688750, P.DOURO], [-21295642, P.DOURO],
  [-22661194, P.TAGUS], [-1416436, P.TAGUS], [-2805665, P.TAGUS], [-19605559, P.MONDEGO],
]);
// IDs from the v4 OSM feature extraction and names retained in PTT1 WATER areas.
const lakeIdentities = [
  [P.AZUL, [-15927834], ['lagoa azul', 'lagoa azul das sete cidades']],
  [P.VERDE, [-15927833], ['lagoa verde', 'lagoa verde das sete cidades']],
  [P.FOGO, [26794042, 183631998], ['lagoa do fogo']],
  [P.FURNAS, [26794074], ['lagoa das furnas']],
  [P.CAPITAO, [129385566], ['lagoa do capitao']],
  [P.ALQUEVA, [-8988700], ['albufeira de alqueva', 'alqueva', 'embalse de alqueva']],
  [P.CASTELO_DO_BODE, [-12244426], ['albufeira de castelo do bode', 'albufeira de castelo de bode',
    'castelo do bode', 'castelo de bode']],
  [P.ALTO_LINDOSO, [-16196443], ['encoro do lindoso', 'albufeira do alto lindoso',
    'barragem do alto lindoso', 'alto lindoso']],
];
const lakeByID = new Map(lakeIdentities.flatMap(([profile, ids]) => ids.map(id => [id, profile])));
const lakeByName = new Map(lakeIdentities.flatMap(([profile, , names]) => names.map(name => [name, profile])));

// Portuguese and border reaches of the main stem. The signed IDs also
// cover clipped PTT1 features with no name. Tributary reservoirs are excluded.
const douroReservoirs = new Set([
  -3688751, -3688774, -18334925, -3688753, -3688749, -20269084,
  188466604, 53154472, -2520395, 47916216, 53085064,
]);
const douroReservoirName = /\b(crestuma(?:[- ]lever)?|carrapatelo|regua|bagauste|valeira|pocinho|saucelle|aldeadavila|bemposta|picote|miranda|castro)$/;
const reservoirName = /\b(albufeira|reservatorio|reservoir|embalse|encoro)\b/;
const riverName = /\b(rio|river|ribeira|ribeiro|riacho|canal|stream)\b/;
const foldName = name => typeof name === 'string'
  ? name.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase() : '';

export function isReservoirFeature({ id, name = '', tags }) {
  if (douroReservoirs.has(id) || lakeByID.get(id) >= P.ALQUEVA ||
      tags?.water === 'reservoir' || tags?.landuse === 'reservoir') return true;
  const key = foldName(name);
  return lakeByName.get(key) >= P.ALQUEVA || reservoirName.test(key);
}

function hasBasinTreatment(id, tags) {
  return !excludesBasin(tags) && (BAKED_BASIN_IDS.has(id) || explicitBasinReason(tags) !== undefined);
}

export function isBasinFeature({ cls, id, tags }) {
  return cls === AREA.WATER && hasBasinTreatment(id, tags);
}

export function waterProfileForFeature({ id, name = '', tags, zone, z }, pool = false) {
  if (pool) return P.POOL;
  if (hasBasinTreatment(id, tags)) return P.BASIN;
  // Carry the identity of a raised legacy marine polygon through the
  // shared gnd.water batch. Ocean can seat its fallback below the ceding limit.
  if (z > 2.5 && (ESTUARY_AREAS.has(id) || HARBOUR_WATER_IDS.has(id)) &&
      !mappedProfiles.has(id)) return P.ELEVATED_MARINE;
  if (douroReservoirs.has(id)) return P.DOURO;
  const mapped = mappedProfiles.get(id) ?? lakeByID.get(id);
  if (mapped !== undefined) return mapped;
  const key = foldName(name);
  const lake = lakeByName.get(key);
  if (lake !== undefined) return lake;
  if (reservoirName.test(key) || tags?.water === 'reservoir' || tags?.landuse === 'reservoir') {
    return douroReservoirName.test(key) || /\b(douro|duero)\b/.test(key) ? P.DOURO : P.RESERVOIR;
  }
  if (/\b(douro|duero)\b/.test(key)) return P.DOURO;
  if (/\b(tejo|tagus|mar da palha)\b/.test(key)) return P.TAGUS;
  if (/\bmondego\b/.test(key)) return P.MONDEGO;
  if (tags?.water === 'river' || tags?.water === 'stream' || riverName.test(key)) return P.FRESH;
  if (tags?.water === 'lake' || tags?.water === 'pond' ||
      (z > 20 && (/\blagoas?\b/.test(key) || (zone >= ZONE.AZORES_W && zone <= ZONE.AZORES_E))) ||
      /\b(lago|lake)\b/.test(key)) return P.CRATER;
  return P.FRESH;
}

export function isLakeProfile(profile) {
  // Ground uses this classification to omit the vector water colour.
  if (profile === P.BASIN) return true;
  return profile === P.RESERVOIR || (profile >= P.CRATER && profile <= P.ALTO_LINDOSO);
}

export function waterPigments(profile) {
  return pigments[profile] ?? pigments[P.FRESH];
}

export function waterFresnel(cosine) {
  const nv = Math.max(0, Math.min(1, cosine));
  return WATER_F0 + (1 - WATER_F0) * (1 - nv) ** 5;
}

// Approximate the angular spread of unresolved facets in radians.
export function reflectionRoughness(distance, footprint) {
  return REFLECTION_SPREAD[0] * smooth(...REFLECTION_DISTANCE, distance) +
    REFLECTION_SPREAD[1] * smooth(...REFLECTION_FOOTPRINT, footprint);
}

export function riverTransmission(depth) {
  return RIVER_EXTINCTION.map(extinction => Math.exp(-extinction * Math.max(0, depth)));
}

export function riverSkyReflection(sky) {
  const luminance = sky.reduce((sum, channel, i) => sum + channel * LUMINANCE[i], 0);
  return sky.map(channel => channel * RIVER_SKY_SCALE / (1 + RIVER_SKY_COMPRESSION * luminance));
}

// CPU equivalents of the shared GLSL marine terms for numerical diagnostics.
export function marineSkyTerms(sky, ambient) {
  const luminance = sky.reduce((sum, channel, i) => sum + channel * LUMINANCE[i], 0);
  const reflection = sky.map(channel => channel / (1 + SEA_SKY_COMPRESSION * luminance));
  const fog = reflection.map((channel, i) => channel * SEA_FOG_SKY_SHARE + ambient[i] * 0.36 * (1 - SEA_FOG_SKY_SHARE));
  return { reflection, fog };
}

export function waterDiffuseFill(ambient) {
  const luma = ambient.reduce((sum, channel, i) => sum + channel * LUMINANCE[i], 0);
  return smooth(...DIFFUSE_FILL, luma);
}

export function waterSolarFill(light, sunHeight) {
  return smooth(0, SOLAR_FILL, light * Math.max(0, sunHeight));
}

const tidalRegions = [[P.DOURO, DOURO_REGIONS], [P.TAGUS, TAGUS_REGIONS]];
const tidalBlend = [0.025, 0.55];
const douroHandoff = [-44450, -42400];
const CHANNEL_CORE = 0.44;
const DOURO_OPEN_SKY = [-45400, -44600];
const mix = (a, b, t) => a + (b - a) * t;

function channelWeight(channel, e, n) {
  for (let i = 1; i < channel.length; i++) {
    const [end, n1, width1, strength1] = channel[i];
    if (e > end) continue;
    const [start, n0, width0, strength0] = channel[i - 1];
    if (e < start) return 0;
    const t = (e - start) / (end - start);
    const across = Math.abs(n - mix(n0, n1, t)) / mix(width0, width1, t);
    return mix(strength0, strength1, t) * (1 - smooth(CHANNEL_CORE, 1, across));
  }
  return 0;
}

export function tidalWaterAt(zone, e, n) {
  if (zone !== 0 || !Number.isFinite(e) || !Number.isFinite(n)) return { profile: P.FRESH, weight: 0 };
  const [river, basin] = tidalRegions.map(([, regions]) =>
    smooth(...tidalBlend, Math.max(...regions.map(region => ellipseWeight(region, e, n)))));
  const handoff = smooth(...douroHandoff, e);
  const douro = Math.max(channelWeight(DOURO_OUTFLOW, e, n), river * handoff);
  const tagus = Math.max(basin, channelWeight(TAGUS_OUTLET, e, n));
  if (douro > tagus) return { profile: P.DOURO, weight: douro };
  return { profile: tagus > 0 ? P.TAGUS : P.FRESH, weight: tagus };
}

const v = values => `vec${values.length}(${values.map(value => value.toFixed(7)).join(', ')})`;
export const lakePigmentsGLSL = /* glsl */ `
vec3 waterLakePigment(float profile, float depth) {
  vec3 deep = ${v(pigments[P.RESERVOIR][0])};
  vec3 shallow = ${v(pigments[P.RESERVOIR][1])};
  ${pigments.slice(P.CRATER).map(([deep, shallow], i) =>
    `if (abs(profile - ${i + P.CRATER}.0) < 0.5) { deep = ${v(deep)}; shallow = ${v(shallow)}; }`
  ).join('\n  ')}
  return mix(deep, shallow, exp(-vec3(0.32, 0.24, 0.19) * depth));
}
`;
const ellipses = tidalRegions.map(([profile, regions]) => `
  float waterRegion${profile}(vec2 en) {
    float weight = 0.0;
    ${regions.map(([e, n, along, across, c, s, inner]) =>
      `weight = max(weight, waterEllipse(en - ${v([e, n])}, ${v([along, across])}, ${v([c, s])}, ${inner.toFixed(7)}));`
    ).join('\n    ')}
    return smoothstep(${tidalBlend.join(', ')}, weight);
  }`).join('\n');
const channelGLSL = (name, channel) => `
float ${name}(vec2 en) {
  if (en.x < ${channel[0][0]}.0 || en.x > ${channel.at(-1)[0]}.0) return 0.0;
  ${channel.slice(1).map((end, i) =>
    `if (en.x <= ${end[0]}.0) return waterChannel(en, ${v(channel[i])}, ${v(end)});`).join('\n  ')}
  return 0.0;
}`;

export const waterRegionsGLSL = /* glsl */ `
float waterEllipse(vec2 delta, vec2 axes, vec2 heading, float inner) {
  if (max(abs(delta.x), abs(delta.y)) >= axes.x) return 0.0;
  vec2 radius = vec2(dot(delta, heading), dot(delta, vec2(-heading.y, heading.x))) / axes;
  return 1.0 - smoothstep(inner, 1.0, length(radius));
}
float waterChannel(vec2 en, vec4 start, vec4 end) {
  float t = (en.x - start.x) / (end.x - start.x);
  vec3 section = mix(start.yzw, end.yzw, t);
  return section.z * (1.0 - smoothstep(${CHANNEL_CORE}, 1.0, abs(en.y - section.x) / section.y));
}
${ellipses}
${channelGLSL('waterDouroOutflow', DOURO_OUTFLOW)}
${channelGLSL('waterTagusOutlet', TAGUS_OUTLET)}
vec2 waterTidalProfile(float zone, vec2 en) {
  if (zone > 0.5) return vec2(0.0);
  float handoff = smoothstep(${douroHandoff.map(e => `${e}.0`).join(', ')}, en.x);
  float douro = max(waterDouroOutflow(en), waterRegion${P.DOURO}(en) * handoff);
  float tagus = max(waterTagusOutlet(en), waterRegion${P.TAGUS}(en));
  if (douro > tagus) return vec2(${P.DOURO}.0, douro);
  return tagus > 0.0 ? vec2(${P.TAGUS}.0, tagus) : vec2(0.0);
}
float waterEstuarySky(float profile, float east) {
  if (abs(profile - ${P.TAGUS}.0) < 0.5) return 1.0;
  return 1.0 - smoothstep(${DOURO_OPEN_SKY.map(e => `${e}.0`).join(', ')}, east);
}
`;

// Both surfaces use the same pigment, roughness, sky and direct-sun terms where
// a river becomes tidal. These are linear-light water-leaving radiances.
export const waterOpticsGLSL = /* glsl */ `
uniform sampler2D tWaterSkyView;
// Preserve the resolved tile normal through the final atmospheric pass.
vec3 waterWeatherNormal = vec3(0.0, 1.0, 0.0);
uniform float uWaterSkyView;
// Clouds of the reflection environment (High and Ultra), laid over the clear sky that the water reflects.
uniform sampler2D tWaterCloudDome;
uniform float uWaterCloudDome;
const float WATER_SEA_CLOUD_SHARE = ${SEA_CLOUD_SHARE.toFixed(2)};
// Share of the dome's clouds in the next sky lookups; the open sea lowers it for its own reflection.
float waterCloudShare = 1.0;
${CLOUD_DOME_GLSL}
const float WATER_F0 = ${WATER_F0.toFixed(10)};

float waterFresnel(float nv) {
  return WATER_F0 + (1.0 - WATER_F0) * pow(1.0 - clamp(nv, 0.0, 1.0), 5.0);
}
vec3 waterPigmentsAtDepth(float profile, vec3 transmission, vec3 deepWater, float river) {
  vec3 deep = ${v(pigments[0][0])};
  vec3 shallow = ${v(pigments[0][1])};
  ${pigments.slice(1, P.CRATER).map(([deep, shallow], i) =>
    `if (abs(profile - ${i + 1}.0) < 0.5) { deep = ${v(deep)}; shallow = ${v(shallow)}; }`
  ).join('\n  ')}
  return mix(mix(deep, deepWater, river), mix(shallow, deep, river * 0.35), transmission);
}
vec3 waterPigment(float profile, float depth) {
  return waterPigmentsAtDepth(profile, exp(-vec3(0.32, 0.24, 0.19) * depth), vec3(0.0), 0.0);
}
vec3 waterRipples(vec2 en, float time, float footprint, float wind, float pool) {
  vec2 k1 = vec2(0.27, 0.18), k2 = vec2(-0.15, 0.33), k3 = vec2(1.65, -1.21);
  vec2 ripple = k1 * (0.19 * cos(dot(en, k1) - time * 1.34));
  ripple += k2 * (0.14 * cos(dot(en, k2) - time * 1.09));
  ripple *= 1.0 - smoothstep(1.5, 8.0, footprint);
  ripple += k3 * (0.017 * cos(dot(en, k3) - time * 1.72)) * (1.0 - smoothstep(0.35, 1.5, footprint));
  ripple *= mix(0.49 + 0.19 * wind, 0.23, pool);
  return normalize(vec3(-ripple.x, 1.0, ripple.y));
}
vec3 waterSkyRadiance(vec3 direction, vec3 sun, vec3 ambient, vec3 fog) {
  float height = clamp(direction.y, 0.0, 1.0);
  vec3 radiance = mix(fog, ambient, smoothstep(0.0, 0.75, height));
  if (uWaterSkyView > 0.5) {
    vec2 flatSun = length(sun.xz) < 0.00001 ? vec2(0.0, -1.0) : normalize(sun.xz);
    vec2 flatRay = length(direction.xz) < 0.00001 ? flatSun : normalize(direction.xz);
    vec2 uv = vec2(acos(clamp(dot(flatSun, flatRay), -1.0, 1.0)) / 3.14159265, 0.5 + 0.5 * sqrt(height));
    radiance = exp2(texture2D(tWaterSkyView, uv).rgb * 5.0) - 1.0;
    if (uWaterCloudDome > 0.5) {
      // A cloud replaces the sky behind it. After sunset its underside keeps a share of that sky's glow.
      vec4 cloud = portugalCloudDome(tWaterCloudDome, direction) * waterCloudShare;
      float dusk = 1.0 - smoothstep(0.0, 0.060, sun.y);
      radiance = radiance * (1.0 - cloud.a * (1.0 - 0.68 * dusk)) + cloud.rgb;
    }
  }
  return max(radiance, ambient * 0.14);
}
float waterReflectionRoughness(float distanceMetres, float footprint) {
  return ${REFLECTION_SPREAD[0]} * smoothstep(${REFLECTION_DISTANCE.map(value => value.toFixed(1)).join(', ')}, distanceMetres) +
    ${REFLECTION_SPREAD[1]} * smoothstep(${REFLECTION_FOOTPRINT.map(value => value.toFixed(2)).join(', ')}, footprint);
}
vec3 waterFilteredSky(vec3 ray, vec3 sun, vec3 ambient, vec3 fog, vec3 sky, float roughness) {
  if (roughness < 0.001) return sky;
  // Sample a wider cone as facets become unresolved. Fold lower taps into
  // the sky hemisphere so the filter remains continuous at the horizon.
  vec3 offset = roughness * vec3(-ray.z, 0.72, ray.x);
  vec3 a = ray + offset, b = ray - offset;
  a.y = abs(a.y);
  b.y = abs(b.y);
  return 0.40 * sky + 0.30 * (waterSkyRadiance(normalize(a), sun, ambient, fog) +
    waterSkyRadiance(normalize(b), sun, ambient, fog));
}
vec3 waterMarineReflection(vec3 sky) {
  return sky / (1.0 + dot(sky, ${v(LUMINANCE)}) * ${SEA_SKY_COMPRESSION});
}
vec3 waterMarineFog(vec3 skyReflection, vec3 ambient) {
  return mix(ambient * 0.36, skyReflection, ${SEA_FOG_SKY_SHARE});
}
float waterDiffuseFill(vec3 ambient) {
  // The neutral part of the daytime fill follows the available sky irradiance.
  return smoothstep(${DIFFUSE_FILL.join(', ')}, dot(ambient, ${v(LUMINANCE)}));
}
float waterSolarFill(float light, float sunHeight) {
  // Calibrate against the horizontal beam at winter noon. Below the limb
  // there is no direct light, even while the scene is still in civil twilight.
  return smoothstep(0.0, ${SOLAR_FILL}, light * max(0.0, sunHeight));
}
vec3 waterBankReflection(vec3 sky, vec3 ambient, vec3 pigment, float rayHeight, float sunHeight, float light) {
  // The visible sky shrinks near the horizon between the banks. This filters
  // incoming sky radiance and leaves the air/water interface Fresnel intact.
  float horizon = mix(0.055, 0.105, smoothstep(0.03, 0.38, sunHeight));
  float skyVisibility = mix(horizon, 0.68, smoothstep(0.02, 0.48, rayHeight));
  float skyLevel = mix(0.20, 0.68, smoothstep(0.0, 0.46, sunHeight));
  vec3 banks = pigment * (vec3(0.10 * waterDiffuseFill(ambient) + 0.18 * waterSolarFill(light, sunHeight)) +
    ambient * 0.08);
  vec3 reflection = (mix(banks, sky, skyVisibility) + ambient * 0.035) * skyLevel;
  return reflection / (1.0 + dot(reflection, vec3(0.2126, 0.7152, 0.0722)) / 0.42);
}
vec3 waterBodyLight(vec3 pigment, vec3 ambient, vec3 sunColor, float sunHeight, float light, float day) {
  return pigment * (ambient * 0.28 + vec3(0.025 * waterDiffuseFill(ambient) + 0.12 * waterSolarFill(light, sunHeight)) +
    sunColor * (0.52 * light * max(0.0, sunHeight)));
}
float waterDirectGlitter(vec3 N, vec3 V, vec3 L, float light, float wind, float footprint) {
  if (light <= 0.0 || dot(N, L) <= 0.0) return 0.0;
  vec3 H = normalize(V + L + vec3(0.0, 0.00001, 0.0));
  float nh = max(0.0, dot(N, H));
  float rough = 0.038 + 0.048 * wind + min(0.065, footprint * 0.017);
  float a2 = rough * rough;
  float den = nh * nh * (a2 - 1.0) + 1.0;
  float peak = min(9.0, a2 / max(0.000001, 3.14159265 * den * den));
  float path = pow(nh, 36.0);
  return peak * path * waterFresnel(dot(V, H)) * light * smoothstep(0.0, 0.15, dot(N, L));
}
vec3 waterRiverGlitter(vec3 N, vec3 V, vec3 L, vec3 sky, vec3 sunColor, float light,
    float wind, float footprint) {
  // The sunset aureole can reflect from ripples after direct sun is occluded.
  // Use the sampled sky for its colour and let the existing lighting own the sun.
  vec3 horizonSun = normalize(vec3(L.x, max(0.002, L.y), L.z));
  vec3 H = normalize(V + horizonSun + vec3(0.0, 0.00001, 0.0));
  float facing = max(0.0, dot(H, N));
  float rough = 0.036 + 0.042 * wind + min(0.078, footprint * 0.014);
  float a2 = rough * rough;
  float den = 1.0 + facing * facing * (a2 - 1.0);
  float peak = a2 / max(0.000001, 3.14159265 * den * den);
  float azimuth = dot(normalize(-V.xz + vec2(0.00001, 0.0)), normalize(L.xz + vec2(0.00001, 0.0)));
  float path = mix(1.0, smoothstep(0.93, 0.998, azimuth), 1.0 - smoothstep(0.04, 0.22, L.y));
  float fresnel = waterFresnel(dot(V, H));
  float direct = min(7.0, peak) * fresnel * light * smoothstep(-0.005, 0.055, dot(N, L));
  float twilight = smoothstep(-0.026, 0.002, L.y) * (1.0 - smoothstep(0.015, 0.10, L.y));
  float aureole = 0.42 * twilight * min(1.0, peak * 0.23) * fresnel;
  return (sunColor * direct + sky * aureole) * path;
}
vec3 waterRiverReflection(vec3 sky) {
  return sky * ${RIVER_SKY_SCALE} / (1.0 + dot(sky, ${v(LUMINANCE)}) * ${RIVER_SKY_COMPRESSION.toFixed(2)});
}
vec3 waterRiverTransmission(float depth) {
  return exp(-${v(RIVER_EXTINCTION)} * max(0.0, depth));
}
vec3 waterRadiance(float profile, float depth, vec3 N, vec3 V, vec3 L,
    vec3 sunColor, vec3 ambient, vec3 fog, float light, float day, float wind, float footprint,
    float skyExposure, float reflectionRoughness) {
  waterWeatherNormal = N;
  float fresnel = waterFresnel(dot(N, V));
  vec3 R = reflect(-V, N);
  vec3 sky = waterSkyRadiance(R, L, ambient, fog);
  if (abs(profile - ${P.BASIN}.0) < 0.5) {
    // Thin water over dark stone with a soft reflection of open sky.
    vec3 stone = waterBodyLight(vec3(0.021, 0.020, 0.018), ambient, sunColor, L.y, light, day);
    vec3 reflection = waterRiverReflection(waterFilteredSky(R, L, ambient, fog, sky, 0.035));
    reflection = mix(ambient * vec3(0.12, 0.11, 0.10), reflection, smoothstep(-0.035, 0.22, R.y));
    return mix(stone, reflection, fresnel) + sunColor * waterDirectGlitter(N, V, L, light, wind, footprint);
  }
  // Narrow inland valleys still reflect their banks during the day. The
  // dusk lobe reaches them gradually as the sun approaches the horizon.
  float sunset = smoothstep(-0.027, -0.003, L.y) * (1.0 - smoothstep(0.065, 0.19, L.y));
  float openSky = max(skyExposure, 0.55 * sunset);
  if (openSky > 0.0 && profile > ${P.DOURO - 0.5} && profile < ${P.MONDEGO + 0.5}) {
    vec3 transmission = waterRiverTransmission(depth);
    vec3 pigment = waterPigmentsAtDepth(profile, transmission, ${v(RIVER_DEEP)}, 1.0);
    vec3 scatter = pigment * (ambient * 0.28 + vec3(0.04 * waterDiffuseFill(ambient) + 0.16 * waterSolarFill(light, L.y)) +
      sunColor * (0.32 * light * max(0.0, L.y)));
    vec3 reflection = waterRiverReflection(waterFilteredSky(R, L, ambient, fog, sky, reflectionRoughness));
    vec3 glitter = waterRiverGlitter(N, V, L, sky, sunColor, light, wind, footprint);
    if (openSky < 1.0) {
      vec3 bankPigment = waterPigment(profile, depth);
      scatter = mix(waterBodyLight(bankPigment, ambient, sunColor, L.y, light, day), scatter, openSky);
      reflection = mix(waterBankReflection(sky, ambient, bankPigment, R.y, L.y, light), reflection, openSky);
      glitter = mix(sunColor * waterDirectGlitter(N, V, L, light, wind, footprint), glitter, openSky);
      transmission = mix(exp(-vec3(0.32, 0.24, 0.19) * depth), transmission, openSky);
    }
    return mix(scatter, reflection, fresnel) + glitter;
  }
  vec3 pigment = waterPigment(profile, depth);
  vec3 reflection = waterBankReflection(sky, ambient, pigment, R.y, L.y, light);
  vec3 body = waterBodyLight(pigment, ambient, sunColor, L.y, light, day);
  return mix(body, reflection, fresnel) + sunColor * waterDirectGlitter(N, V, L, light, wind, footprint);
}
`;

// Both ocean geometry paths and the standalone ground-water fallback use
// the same aerial transport. The local fog colour is chosen by the caller.
export const waterAtmosphereGLSL = /* glsl */ `
${stormSeaOpticsGLSL}
uniform float oWaterFogBase, oRain;
float waterDeck() {
  return max(oStormOptics.x, smoothstep(0.08, 0.55, oRain));
}
// Filter short crossing ripples before they become subpixel. Unresolved
// rain still broadens the reflection, even behind a harbour wall.
vec2 rainSlope(vec2 p, float time, float pixel) {
  float amount = oRain * (1.0 - smoothstep(0.035, 0.18, pixel));
  if (amount <= 0.0) return vec2(0.0);
  return 0.055 * amount * cos(vec2(dot(p, vec2(18.0, 11.0)), dot(p, vec2(-9.0, 23.0))) +
    time * vec2(10.0, -13.0));
}
vec3 waterAtmosphere(vec3 color, vec3 ray, float dist, vec3 surface, vec3 eye,
    vec3 sun, vec3 fogColor, float density, sampler2D aerial, float enabled, float fogHeight, vec4 overcastAir) {
  vec4 transport = vec4(0.0, 0.0, 0.0, 1.0);
  float fog = 1.0 - exp(-dist * max(0.0, density));
  #ifdef O_SKY_CHUNKS
  if (enabled > 0.5) {
    transport = portugalSampleAerial(aerial, ray, sun, dist);
    if (overcastAir.a > 0.0) {
      // The sky already attenuates aerial radiance under the deck. Preserve
      // transmission and cap its remaining blue scatter to the local rain haze.
      vec3 scatter = overcastAir.rgb * (1.0 - transport.a);
      const vec3 luma = ${v(LUMINANCE)};
      scatter *= min(1.0, dot(transport.rgb, luma) / max(0.00001, dot(scatter, luma)));
      transport.rgb = mix(transport.rgb, scatter, overcastAir.a);
    }
  }
  #endif
  vec3 air = mix(fogColor, overcastAir.rgb, overcastAir.a);
  #ifdef O_SKY_CHUNKS
  float bank = portugalFogBank(density);
  if (enabled > 0.5 || bank > 0.0) {
    vec3 origin = vec3(0.0, oWaterFogBase, 0.0);
    fog = portugalLocalFog(eye - origin, surface - origin, density, fogHeight);
    if (bank > 0.0) air = mix(air, uFogColor, bank);
  }
  #endif
  return mix(color * transport.a + transport.rgb, air, fog);
}
vec3 waterAtmosphere(vec3 color, vec3 ray, float dist, vec3 surface, vec3 eye,
    vec3 sun, vec3 fogColor, float density, sampler2D aerial, float enabled, float fogHeight) {
  #ifndef O_OCEAN_SURFACE
  // Apply the deck after the tile shader has combined planar, bank and
  // channel returns. This also covers vector lake shores and small rivers.
  float deck = waterDeck();
  if (deck > 0.0) {
    vec3 N = waterWeatherNormal;
    vec2 pixel = fwidth(vWaterMetres);
    if (oRain > 0.0) {
      vec2 slope = rainSlope(vWaterMetres * vec2(1.0, -1.0), uTime, max(pixel.x, pixel.y));
      N = normalize(N - vec3(slope.x, 0.0, slope.y));
    }
    vec3 ambient = max(uSkyAmbient, vec3(0.01, 0.014, 0.02));
    vec3 R = reflect(ray, N);
    float blur = 0.32 * oStormOptics.y + 0.14 * oRain;
    R.y = 0.5 * (R.y + sqrt(R.y * R.y + blur * blur));
    vec3 reflection = waterMarineReflection(stormSkyRadiance(normalize(R), ambient, uFogColor));
    float nv = clamp(dot(N, -ray), 0.0, 1.0);
    float fresnel = mix(waterFresnel(nv), waterFresnel(sqrt(mix(nv * nv, 1.0, 0.10))), 0.72 * oStormOptics.y);
    vec3 body = vec3(0.12, 0.21, 0.18) * dot(ambient, STORM_LUMINANCE);
    color = mix(color, mix(body, reflection, fresnel), deck);
    return waterAtmosphere(color, ray, dist, surface, eye, sun, fogColor, density, aerial, enabled,
      fogHeight, vec4(stormSeaAir(uFogColor), deck));
  }
  #endif
  return waterAtmosphere(color, ray, dist, surface, eye, sun, fogColor, density, aerial, enabled, fogHeight, vec4(0.0));
}
`;
