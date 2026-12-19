import { CHERRY, POPLAR, WILLOW } from './rural-fabric.js';
import { BIOME, CLOSED_CANOPY, COVER, SEASON_WINDOWS } from './biomes.js';
import { LC, ZONE } from '../../shared/enums.js';
import { CROWN_MODELS, MODEL, MONSANTO_TOR_MODELS, MONSANTO_TOR_NEAR_MODELS, PADDY, ROW, SALT_POND,
  VESICULAR_WALL } from './build.js';
import { TERRACE_RISE } from './fields.js';
import { ROCK_SURFACE_GLSL } from '../ground/rock-surface.js';
import { BOULDER_LOD, TOR_LOD } from './tor-detail.js';
import { TOR_FRAGMENT } from './tor-material.js';
import { ALPINE_GRANITE_GLSL } from './alpine-granite.js';
import { HALOPHYTE_VARIANT, TIDAL_MARSH_GLSL } from './marsh.js';
import { AERIAL_LOBES, CROWN } from './canopy.js';
import { TREE_LEAF_OUT, TREE_SEASON_GLSL, treeSeasonUniforms } from '../props/tree-season.js';
import { snowUniforms } from '../sky/snow-climate.js';
import { patchSnowSurface } from './snow-surface.js';
import { createTerrainDetailTexture, terrainDetailPhases, TERRAIN_DETAIL_GLSL } from './terrain-detail.js';
import { coastalLithology, coastalRockPigment } from './cliff-lithology.js';
import { unproject } from '../../shared/geo.js';
import { COVER_FILTER_GLSL, writeNativeCover } from './cover-filter.js';
import { MAQUIS_GLSL } from './maquis.js';
import { MONSANTO_GROUND_GLSL } from './monsanto.js';
import { WILD_GROUND_GLSL, WILD_GROUND_SWITCH, wildGroundEnabled } from './wild-ground.js';
import { MADEIRA_SUMMIT_GLSL } from './madeira-summit.js';
import { FOREST_CANOPY_FRAGMENT_HEAD, FOREST_CANOPY_IDS, FOREST_CANOPY_LIGHT, FOREST_CANOPY_NORMAL, FOREST_CANOPY_SURFACE,
  FOREST_CANOPY_VERTEX, FOREST_CANOPY_VERTEX_HEAD, forestCanopyEnabled, forestCanopyUniform } from './forest-canopy.js';
import { SUMMIT_DRAINAGE_GLSL } from './summit-drainage.js';
import { AZORES_GLSL, AZORES_VERTEX } from './azores-uplands.js';
import { TEA } from './tea.js';
import { POIO_RISE } from './madeira-poios.js';
import { CEREAL, CEREAL_CARD_GLSL, CEREAL_DRILL_GLSL, CEREAL_LEAN, CEREAL_MARGIN_GLSL, CEREAL_SEASON_GLSL,
  CEREAL_TERRAIN_GLSL, writeCerealTerrainMargins } from './cereal.js';

const define = (prefix, values) => Object.entries(values)
  .map(([name, value]) => `const float ${prefix}_${name} = ${value}.0;`).join('\n');
const COVER_GLSL = define('C', COVER);
// Ground's switchCover recognises explicit cover comparisons.
const CLOSED_GLSL = Object.entries(COVER).filter(([, value]) => CLOSED_CANOPY.has(value))
  .map(([name]) => `kind == C_${name}`).join(' || ');
// Only emit constants consumed by the terrain pass. Scatter uses the full set.
const terrainEnums = (prefix, values) => 'const float ' + Object.entries(values)
  .filter(([name]) => !['DEFAULT', 'RIBATEJO', 'BANANA'].includes(name))
  .map(([name, value]) => `${prefix}_${name}=${value}.0`).join(', ') + ';';
const canopyBase = Math.min(...CLOSED_CANOPY);
const canopyBits = [...CLOSED_CANOPY].reduce((bits, value) => bits | (1 << (value - canopyBase)), 0) >>> 0;
const TERRAIN_TREE_SEASON = TREE_SEASON_GLSL.slice(TREE_SEASON_GLSL.indexOf('vec2 treeSeasonState('));
// Pack decimetres only where decoding produces the original GLSL float.
const spacingWords = new Uint32Array(12);
const spacingExceptions = [];
for (const [id, [, spacing]] of Object.entries(ROW)) {
  const metres = Number(spacing.toFixed(2));
  const decimetres = Math.round(metres * 10);
  if (id < 48 && decimetres >= 0 && decimetres < 256 &&
      Math.fround(decimetres * Math.fround(0.1)) === Math.fround(metres)) {
    spacingWords[id >> 2] |= decimetres << ((id & 3) * 8);
  } else {
    spacingExceptions.push(`if (k == ${id}.0) return ${metres.toFixed(2)};`);
  }
}
const spacingVector = start => `uvec4(${Array.from(spacingWords.subarray(start, start + 4), word => `${word}u`).join(', ')})`;
const BIOME_GLSL = terrainEnums('B', BIOME);
const MODEL_GLSL = define('M', Object.fromEntries(Object.entries(MODEL).filter(([, id]) =>
  id !== MODEL.MAQUIS_CANOPY && id !== MODEL.MAQUIS_CANOPY_DETAIL)));
const CROWN_GLSL = /* glsl */`
bool lsCrownFoliage(float m, float part) {
  return part > 0.5 && part < 1.5 && (${Object.entries(MODEL).filter(([, id]) => CROWN_MODELS.has(id))
    .map(([name]) => `m == M_${name}`).join(' || ')});
}
`;
const seasonWindows = (terrain = false) => Object.entries(SEASON_WINDOWS)
  .filter(([name]) => !terrain || !['hydrangea', 'harvest', 'orangeBlossom'].includes(name)).map(([name, limits]) => {
  const [a, b, c, d] = limits.map(value => value.toFixed(2));
  return `float ls${name[0].toUpperCase()}${name.slice(1)}(float t) {
    return smoothstep(${a}, ${b}, t) * (1.0 - smoothstep(${c}, ${d}, t));
  }`;
}).join('\n');
const SEASON = /* glsl */`
uniform float lsSeason;
${seasonWindows()}
`;

const FIELD_NOISE = /* glsl */`
float lsHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float lsNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 t = fract(p);
  t = t * t * (3.0 - 2.0 * t);
  return mix(mix(lsHash(i), lsHash(i + vec2(1.0, 0.0)), t.x),
    mix(lsHash(i + vec2(0.0, 1.0)), lsHash(i + 1.0), t.x), t.y);
}
float lsBand(float phase, float w, float width) {
  float d = abs(fract(phase + 0.5) - 0.5);
  return (1.0 - smoothstep(width, width + max(0.006, w), d)) * (1.0 - smoothstep(0.10, 0.58, w));
}
`;

const vineyardModelId = Object.keys(MODEL).length;
const vineAutumnJitter = 0.023;
const VINE_SEASON = /* glsl */`
vec3 lsVineSeason(float t, vec2 site, bool parcel) {
  float leaves = lsLeaves(t);
  if (t < ${(SEASON_WINDOWS.autumn[0] - vineAutumnJitter).toFixed(3)} ||
      t > ${(SEASON_WINDOWS.autumn[3] + vineAutumnJitter).toFixed(3)}) return vec3(leaves, 0.0, 0.5);
  vec2 block = parcel ? site : vec2(site.x + site.y * 0.38, site.y - site.x * 0.38) / 67.0;
  float timing = parcel ? lsHash(block) : lsNoise(block);
  float phase = t + (timing - 0.5) * ${2 * vineAutumnJitter};
  float autumn = lsAutumn(phase);
  block += vec2(29.0, 71.0);
  float hue = autumn > 0.0 ? (parcel ? lsHash(block) : smoothstep(0.14, 0.86, lsNoise(block))) : 0.5;
  return vec3(leaves, autumn, hue);
}
vec3 lsVineSeason(float t, vec2 site) {
  return lsVineSeason(t, site, false);
}
`;

const CROP_PIGMENTS = /* glsl */`
vec3 lsVinePigment(vec3 green, vec3 season, float distantCanopy) {
  float young = 1.0 - smoothstep(0.30, 0.45, lsSeason);
  green = mix(green, vec3(0.18, 0.30, 0.082), 0.58 * young);
  green = mix(green, mix(vec3(0.121, 0.40, 0.106), vec3(0.20, 0.36, 0.085), young), distantCanopy);
  if (season.y <= 0.10) return green;
  vec3 amber = mix(vec3(0.46, 0.17, 0.046), vec3(0.71, 0.262, 0.105), distantCanopy);
  vec3 ochre = mix(vec3(0.55, 0.40, 0.136), vec3(0.38, 0.39, 0.145), smoothstep(0.78, 1.0, season.z));
  vec3 endpoint = season.z < 0.5
    ? mix(vec3(0.39, 0.039, 0.024), vec3(0.64, 0.148, 0.104), distantCanopy)
    : mix(vec3(0.56, 0.39, 0.068), ochre, distantCanopy);
  vec3 autumn = mix(amber, endpoint, abs(2.0 * season.z - 1.0));
  float colour = smoothstep(0.10, mix(0.95, 0.86, distantCanopy), season.y);
  return mix(green, autumn, colour * mix(0.85, 1.0, distantCanopy));
}
vec3 lsAlmondPigment(vec3 green) {
  return mix(green, vec3(0.91, 0.72, 0.79), lsAlmond(lsSeason) * 0.92);
}
vec3 lsOrchardPigment(vec3 green, float autumn, float variation) {
  if (autumn == 0.0) return mix(green, vec3(0.42, 0.22, 0.057), lsAutumn(lsSeason) * 0.76);
  vec3 amber = mix(vec3(0.34, 0.115, 0.021), vec3(0.42, 0.24, 0.054), variation);
  return mix(green, amber, autumn * 0.83);
}
`;

const SCATTER_DECIDUOUS = [
  [['CANOPY', 'CANOPY_DETAIL', 'SINTRA_CANOPY'], 'BROADLEAF', CROWN.BROADLEAF, 'broadleaf'],
  [['TALL_TREE'], 'FOREST', COVER.FOREST, 'broadleaf'],
  [['TALL_TREE'], 'HUMID_FOREST', COVER.HUMID_FOREST, 'broadleaf'],
  [['ORCHARD'], 'CHESTNUT', COVER.CHESTNUT, 'chestnut'],
  [['ORCHARD'], 'PEAR', COVER.PEAR, 'broadleaf'],
  [['ORCHARD'], 'FIG', COVER.FIG, 'fig'],
];

export function scatterLeafOut(model, kind) {
  const entry = SCATTER_DECIDUOUS.find(([models, , variant]) =>
    variant === kind && models.some(name => MODEL[name] === model));
  return entry ? TREE_LEAF_OUT[entry[3]] : 0;
}

const SCATTER_TREE_SEASON = /* glsl */ `
${TREE_SEASON_GLSL}
float lsTreeLeafOut(float model, float kind) {
  ${SCATTER_DECIDUOUS.map(([models, variantName, variant, tree]) => {
    const kinds = models.includes('CANOPY') ? `${variant}.0` : `C_${variantName}`;
    const modelTest = models.map(name => `model == M_${name}`).join(' || ');
    return `if ((${modelTest}) && kind == ${kinds}) return ${TREE_LEAF_OUT[tree]};`;
  }).join('\n  ')}
  return 0.0;
}

// The unindexed aerial lobe supplies three six-face tapered beams in winter.
// Their base starts at the old canopy bounds. The closer tree model has ground-level wood.
vec3 lsBareCrown(int vertex, float variation) {
  int limb = vertex / 18;
  if (limb > 2) return vec3(0.0, 0.63, 0.0);
  vec3 start = vec3(0.0, 0.28, 0.0);
  vec3 tip = vec3(0.04, 0.94, -0.035);
  float radius = 0.043;
  if (limb > 0) {
    float side = limb == 1 ? -1.0 : 1.0;
    start = vec3(0.01, 0.53 + 0.07 * float(limb), -0.01);
    tip = vec3(side * (0.32 + 0.10 * variation), 0.76 + 0.035 * float(limb), side * 0.16);
    radius = 0.023;
  }
  int face = (vertex / 3) % 6;
  int corner = vertex % 3;
  bool secondFace = face % 2 == 1;
  bool top = corner == 1 || !secondFace && corner == 2;
  int side = face / 2 + (corner == 2 || secondFace && corner == 1 ? 1 : 0);
  float angle = 2.0943951 * float(side);
  vec3 axis = normalize(tip - start);
  vec3 u = normalize(cross(axis, vec3(0.0, 0.0, 1.0)));
  vec3 v = cross(u, axis);
  vec3 radial = cos(angle) * u + sin(angle) * v;
  return top ? tip + radial * radius * 0.16 : start + radial * radius;
}
`;

const HALOPHYTE_GLSL = /* glsl */ `
vec3 lsHalophytes(float highMarsh, float season) {
  vec3 spartina = vec3(0.166, 0.205, 0.113);
  vec3 upperMarsh = vec3(0.134, 0.182, 0.129);
  upperMarsh = mix(upperMarsh, vec3(0.239, 0.132, 0.093), lsAutumn(season) * 0.62);
  return mix(spartina, upperMarsh, highMarsh);
}
`;

const TERRAIN_INPUT = /* glsl */`
varying vec3 lsGround;
varying float lsSlope;
varying float lsExposure;
varying vec4 lsUpland;
`;
// Intern frequently repeated scalar literals once when composing the terrain
// chunks. Keep directives and line numbers intact for native shader diagnostics.
function terrainSource(source) {
  // Keep shared vine and detail chunks verbatim for cross-pass comparisons.
  // Ground's switchCover also parses the top-level indentation and fallback condition.
  const granite = source.slice(source.indexOf('float lsShadeGranite('), source.indexOf('vec3 lsQuarryPigment('));
  const shared = [VINE_SEASON, CROP_PIGMENTS, TERRAIN_DETAIL_GLSL, granite, 'else if (spacing > 0.0)', COVER_FILTER_GLSL,
    'color = mix(color, vineCanopy.rgb, vineCanopy.a);', 'vec4 vineCanopy =', 'bool terraced ='];
  for (const [i, chunk] of shared.entries()) source = source.replace(chunk, '@shared' + i);
  const scalars = { '0.0': 'lsZ0', '1.0': 'lsZ1', '0.5': 'lsH5', '255.0': 'lsB8' };
  const counts = new Map();
  for (const literal of source.match(/\b0\.\d\d\b/g) ?? []) {
    counts.set(literal, (counts.get(literal) ?? 0) + 1);
  }
  for (const [literal, count] of counts) {
    if (count >= 8) scalars[literal] = 'lsF' + literal.slice(2);
  }
  const constants = Object.entries(scalars).map(([v, name]) => name + '=' + v);
  return 'const float ' + constants.join(',') + ';\n' + source
    .replace(/^ {4,}|\/\/[^\n]*/gm, '')
    .replace(/\b\d+\.\d+\b/g, literal => scalars[literal] ?? literal)
    // Keep source lines and the protected cross-pass chunks intact. GLSL
    // permits a missing leading zero and compact numeric argument lists.
    .replace(/\b0\.(?=\d)/g, '.').replace(/, +/g, ',')
    .replace(/ +([*/=+?:]) +/g, '$1').replace(/ - (?!-)/g, '-')
    // Integer-valued floats keep their GLSL type in exponent notation.
    // Avoid rewriting protected code or integer indices.
    .replace(/\b(\d+)\.0\b/g, '$1e0')
    .replace(/@shared(\d+)/g, (_, i) => shared[i]);
}
const TERRAIN_FRAGMENT = terrainSource(/* glsl */`
${TERRAIN_INPUT}
${terrainEnums('C', COVER)}
${BIOME_GLSL}
uniform float lsSeason;
${seasonWindows(true)}
uniform sampler2D lsMask;
uniform float lsMaskEnabled;
uniform vec4 lsTile;
uniform float lsQuality;
uniform float lsWet;
uniform sampler2D lsGraniteCover;
uniform float lsGraniteSide;
uniform vec3 lsCoastalRock;
uniform vec3 lsSunDirection;
uniform float lsPaddyCloud;
uniform float lsPaddyNight;

${FIELD_NOISE}
${VINE_SEASON}
${CROP_PIGMENTS}
${CEREAL_SEASON_GLSL.slice(0, CEREAL_SEASON_GLSL.indexOf('bool lsWheatBales('))}
${CEREAL_MARGIN_GLSL}
${CEREAL_DRILL_GLSL}
${CEREAL_TERRAIN_GLSL}
${TERRAIN_TREE_SEASON}
${TIDAL_MARSH_GLSL}
${HALOPHYTE_GLSL}
float lsSpacing(float k) {
  ${spacingExceptions.join('\n  ')}
  uint slot = uint(k);
  if (slot >= 48u) return 0.0;
  int index = int((slot >> 2u) & 3u);
  uint word = slot < 16u ? ${spacingVector(0)}[index] : slot < 32u ? ${spacingVector(4)}[index] : ${spacingVector(8)}[index];
  return float((word >> ((slot & 3u) * 8u)) & 255u) * 0.1;
}
uniform float lsZone;
${ROCK_SURFACE_GLSL}
${ALPINE_GRANITE_GLSL}
${MAQUIS_GLSL}
${MONSANTO_GROUND_GLSL}

float lsCropIntegral(float phase, float cover) {
  return floor(phase) * cover + min(fract(phase), cover);
}
// Box-filter the row cross section. Once the rows are unresolved, retain
// their area-weighted colour instead of fading their entire pigment to soil.
float lsCropRows(float phase, float width, float cover) {
  if (width >= 1.0) return cover;
  float centre = fract(phase + cover * 0.5);
  float w = max(0.008, width);
  float total = (lsCropIntegral(centre + w * 0.5, cover) - lsCropIntegral(centre - w * 0.5, cover)) / w;
  return mix(clamp(total, 0.0, 1.0), cover, smoothstep(0.65, 1.0, w));
}
vec2 lsVineParcel(vec2 mask, bool terraced, float terracePhase, float rowPhase) {
  // The phase byte hashes the source field ID and survives tile clipping.
  float field = round(mask.y * 255.0);
  if (field > 0.0 || round(mask.x * 255.0) != 127.0) return vec2(field, 3.0);
  // Coarse tiles and unmapped fields lack a polygon. Group every three
  // benches at the wall contour, or group ordinary rows between stocks.
  return terraced ? vec2(floor(terracePhase / 3.0), 11.0) : vec2(floor((rowPhase + 0.5) / 24.0), 19.0);
}
vec2 lsVineProjection(vec3 view, mat3 viewAxes) {
  float distance2 = max(dot(view, view), 0.01);
  float qualityScale = lsQuality > 2.5 ? 1.3 : (lsQuality > 1.5 ? 1.0 : (lsQuality > 0.5 ? 0.83 : 0.62));
  float vertical = dot(view, viewAxes[1]);
  float grazing = 1.0 - smoothstep(0.25, 0.8836, vertical * vertical / distance2);
  // At High the last instances fall away by 365 m. Keep their ground finish
  // through 300 m at every quality and introduce the distant finish gradually.
  float nearRange = max(300.0, 300.0 * qualityScale);
  float farRange = max(450.0, 450.0 * qualityScale);
  return vec2(grazing, smoothstep(nearRange * nearRange, farRange * farRange, distance2));
}
vec4 lsVineCanopy(inout vec3 soil, vec3 season, float phase, float width, float cover, vec2 projected) {
  // Linear albedos of the stock and mean leaf at the scatter's unit tint.
  vec3 leaf = lsVinePigment(vec3(0.1095, 0.1878, 0.0482), season, projected.y);
  vec3 stock = vec3(0.1912, 0.1170, 0.0595);
  soil = mix(soil, leaf, 0.16 * season.y * (1.0 - season.x));
  soil = mix(soil, stock, lsCropRows(phase, width, 0.026) * 0.72);
  float live = smoothstep(0.06, 1.0, season.x);
  float spring = 1.0 - smoothstep(0.30, 0.39, lsSeason);
  live *= mix(1.0, live * live, spring * projected.y);
  // Retain coloured leaves into November and let the last leaves thin continuously.
  live = max(live, min(0.93 * projected.y * season.y, 3.0 * live));
  float projectedCover = mix(cover, 0.66, projected.x);
  return vec4(leaf, lsCropRows(phase, width, projectedCover * live) * 0.92);
}
// Keep the seasonal field average without painting tree silhouettes onto the soil.
vec3 lsOrchardGround(vec3 soil, float kind, vec2 p, float h, float phase, float width, float cover, float broad) {
  // Use the area of an average crown, including the space between tree centres.
  float leaves = lsLeaves(lsSeason);
  vec3 leaf = vec3(0.1348, 0.2154, 0.0575);
  if (kind == C_ALMOND) {
    // The blossom silhouettes arrive before the full leaf canopy.
    leaves = max(leaves, 0.85 * smoothstep(0.10, 0.55, lsAlmond(lsSeason)));
    leaf = lsAlmondPigment(leaf);
  } else {
    float autumn = 0.0;
    if (lsZone == ${ZONE.MAINLAND}.0) {
      float leafOut = kind == C_CHESTNUT ? ${TREE_LEAF_OUT.chestnut} :
        (kind == C_FIG ? ${TREE_LEAF_OUT.fig} : ${TREE_LEAF_OUT.broadleaf});
      vec2 state = treeSeasonState(lsSeason, leafOut, vec3(p.x, h, p.y), 0.5);
      float size = smoothstep(0.11, 1.0, state.x);
      leaves = size * size;
      autumn = state.y;
    }
    leaf = lsOrchardPigment(leaf, autumn, 0.5);
  }
  soil = mix(soil, vec3(0.1912, 0.1170, 0.0595), lsCropRows(phase, width, 0.074) * 0.52);
  return mix(soil, leaf, cover * leaves * (0.53 + 0.43 * broad));
}

float lsShadeGranite(inout vec3 albedo, inout float bump, vec3 bitmapAlbedo) {
  vec2 p = lsTile.xy + lsGround.xy;
  float footprint = max(length(dFdx(p)), length(dFdy(p)));
  // Sample an altitude-aware volume. Its footprint includes the uphill rise
  // within the pixel while cover lookup stays in the original tile plane.
  float alpineFootprint = max(length(dFdx(lsGround)), length(dFdy(lsGround)));
  vec2 shift = vec2(lsNoise(p * 0.066), lsNoise(p * 0.066 + 21.0)) - 0.5;
  vec4 cover = texture2D(lsGraniteCover, lsGround.xy / lsTile.z + shift * (1.1 / lsGraniteSide));
  float region = groundGraniteRegion(p) * (1.0 - step(0.999, lsSlope));
  float weight = region * (1.0 - smoothstep(0.06, 0.90, cover.b));
  // Peel back the categorical Landscape tint where exposed stone runs into
  // managed fields. The bitmap underneath is already filtered.
  float fieldEdge = smoothstep(0.04, 0.24, cover.g) * smoothstep(0.04, 0.24, cover.b);
  albedo = mix(albedo, bitmapAlbedo, region * fieldEdge);
  bump *= 1.0 - region * fieldEdge;
  float alpine = weight > 0.0 ? lsAlpineGraniteWeight(p, lsGround.z) : 0.0;
  float inselberg = weight > 0.0 ? lsMonsantoWeight(p) : 0.0;
  vec4 finish;
  if (alpine >= 0.999) {
    finish = lsAlpineGranite(p, lsGround.z, lsSlope, cover, alpineFootprint);
  } else if (inselberg >= 0.999) {
    finish = lsMonsantoGround(p, lsSlope, cover, footprint);
  } else {
    finish = groundGraniteGround(p, lsGround.z, lsSlope, cover, footprint);
    if (alpine > 0.0) finish = mix(finish, lsAlpineGranite(p, lsGround.z, lsSlope, cover, alpineFootprint), alpine);
    if (inselberg > 0.0) finish = mix(finish, lsMonsantoGround(p, lsSlope, cover, footprint), inselberg);
  }
  albedo = mix(albedo, finish.rgb * (1.0 - clamp(lsWet, 0.0, 1.0) * 0.16), weight);
  bump = mix(bump, finish.a, weight);
  return weight;
}
vec3 lsQuarryPigment(float broad) {
  return mix(vec3(0.23, 0.19, 0.145), vec3(0.46, 0.391, 0.31), broad);
}
bool lsClosedCanopy(float kind) {
  uint slot = uint(kind) - ${canopyBase}u;
  return slot < 32u && ((${canopyBits}u >> (slot & 31u)) & 1u) != 0u;
}
void lsShadeTerrain(inout vec3 color, out float bump, out float moisture, out float creek,
    out vec3 detailCover, vec3 view, mat3 viewAxes) {
  ivec2 maskSize = textureSize(lsMask, 0);
  vec2 maskUV = clamp(lsGround.xy / lsTile.z, 0.0, 1.0);
  if (maskSize.y != maskSize.x) {
    float side = float(maskSize.x);
    maskUV.y = min(maskUV.y * side, side - 0.5) / float(maskSize.y);
  }
  vec4 data = texture2D(lsMask, maskUV);
  float kind = round(data.g * 255.0);
  float biome = lsTile.w;
  vec2 p = lsTile.xy + lsGround.xy;
  float dry = lsDry(lsSeason) * (0.89 + 0.11 * smoothstep(-0.4, 0.4, lsExposure));
  float broad = lsNoise(p * 0.024);
  float footprint = max(length(dFdx(p)), length(dFdy(p)));
  float fine = 0.5;
  // The finest pattern has converged to its mean above this footprint.
  if (lsQuality > 0.5 && footprint < 0.81) {
    float grainScale = lsQuality > 2.5 ? 2.10 : 1.12;
    fine = mix(lsNoise(p * grainScale), 0.5, smoothstep(0.12, 0.9, footprint * grainScale));
  }
  float rock = smoothstep(0.075, 0.45, lsSlope + (broad - 0.5) * 0.07);
  float spacing = lsSpacing(kind);
  float direction = data.b * 3.14159265;
  vec2 across = vec2(-sin(direction), cos(direction));
  float place = dot(p, across);
  float pitch = max(0.1, spacing);
  float rowPhase = place / pitch - data.a;
  float rowWidth = footprint / pitch;
  float rows = lsBand(rowPhase, rowWidth, 0.17) * step(0.5, spacing);
  float rise = biome == B_MADEIRA ? ${POIO_RISE}.0 : ${TERRACE_RISE}.0;
  float terracePhase = lsGround.z / rise;
  float terraceWidth = fwidth(lsGround.z) / rise;
  float terrace = lsBand(terracePhase, terraceWidth, 0.15);
  float teaPhase = (lsGround.z + (p.y - ${TEA.northAnchor}.0) * (${TEA.northGrade})) / ${TEA.rise};
  float teaWidth = fwidth(teaPhase);
  float layer = (lsGround.z + 0.055 * p.x + 0.028 * p.y + broad * 1.5) / 4.7;
  float layerWidth = fwidth(layer);
  bump = 0.0;
  moisture = 0.0;
  creek = 0.0;
  detailCover = vec3(kind == C_NONE ? -round(data.a * 255.0) : kind, 0.0, 0.0);
  if (kind == C_NONE) return;
  vec3 ground = color;
  vec3 vineRow = vec3(0.0);
  vec3 vineSoil = vec3(0.0);
  bool terraced = kind == C_TERRACE || kind == C_POIO || kind == C_SCHIST_TERRACE || kind == C_BANANA_POIO;
  if (kind == C_QUARRY) {
    ground = lsQuarryPigment(broad) * (0.91 + 0.18 * fine);
    bump += (fine - 0.5) * 0.035;
    rock = 0.0;
  } else if (kind == C_GRASS || kind == C_MONTADO || kind == C_HOLM_OAK || kind == C_SCRUB) {
    float aridity = biome == B_ALENTEJO || biome == B_ALGARVE ? 0.96 :
      (biome == B_AZORES || biome == B_MADEIRA || biome == B_MINHO ? 0.19 : 0.60);
    vec3 green = biome == B_AZORES ? vec3(0.14, 0.26, 0.063) : vec3(0.24, 0.31, 0.12);
    ground = mix(ground, green, 0.30 + broad * 0.16);
    ground = mix(ground, vec3(0.49, 0.37, 0.15), dry * aridity * (0.78 + 0.22 * broad));
    if (kind == C_SCRUB) ground *= mix(0.78, 1.11, broad);
    if (kind == C_MONTADO) {
      // Broken cistus islands amid grazed pasture, independent of oak centres.
      float thicket = smoothstep(0.49, 0.78, lsNoise(p * 0.084 + broad) + (fine - 0.53) * 0.67);
      float twig = mix(lsNoise(p * 3.8), 0.5, smoothstep(0.06, 0.32, footprint));
      vec3 cistus = vec3(0.083, 0.134, 0.038) * (0.16 + twig * 1.53);
      cistus += smoothstep(0.84, 0.97, twig) * (1.0 - smoothstep(0.36, 0.49, lsSeason)) * 0.44;
      ground = mix(ground * (0.72 + broad * 0.61), cistus, thicket);
      bump += thicket * 0.32;
    }
    if (kind == C_GRASS && (biome == B_MINHO || biome == B_AZORES || biome == B_BEIRAS)) {
      // Grazing patches follow the sward, with cooler tussocks in humid meadows.
      float tuft = smoothstep(0.44, 0.83, lsNoise(p * 0.139) + 0.24 * fine);
      ground *= mix(vec3(1.13, 1.06, 0.97), vec3(0.65, 0.84, 0.76), tuft);
      // Grazed and rested paddocks share a parcel phase across tile edges.
      if (biome == B_MINHO) {
        // Cool brassica, hay meadow and resting earth share the parcel seed.
        ground = mix(vec3(0.11, 0.18, 0.085), vec3(0.34, 0.31, 0.14), data.a * data.a)
          * (0.63 + 0.39 * broad + 0.32 * tuft);
      } else if (biome == B_BEIRAS && lsGround.z > 730.0 || biome == B_AZORES && lsGround.z < 710.0) {
        float cut = lsBand(dot(p, vec2(0.076, 0.119)) + 0.46 * broad + data.a,
                           footprint * 0.141, 0.18);
        ground *= mix(vec3(0.69, 0.91, 0.82), biome == B_AZORES ? vec3(1.35, 1.30, 0.98) : vec3(1.16, 1.12, 0.93), data.a) * (1.0 - 0.17 * cut);
      }
    }
    if (round(data.r * 255.0) == ${LC.PARK}.0 && data.b > 0.94)
      ground = mix(vec3(0.078, 0.149, 0.054), vec3(0.163, 0.245, 0.08), broad) * (0.87 + 0.27 * fine);
  } else if (kind == C_DUNE) {
    ground = mix(vec3(0.51, 0.39, 0.21), vec3(0.71, 0.58, 0.35), broad);
    float ripple = lsBand((0.39 * p.x + p.y) * 2.6 + broad * 1.8, footprint * 2.7, 0.12);
    ground *= 0.94 + ripple * 0.12;
    bump += 0.026 * ripple;
    if (biome == B_COAST) rock = 0.0;
    rock *= 0.22;
  } else if (kind == C_SALT) {
    float along = dot(p, vec2(across.y, -across.x));
    vec2 pond = vec2(along / ${SALT_POND.length}.0, place / ${SALT_POND.width}.0 - data.a);
    float dyke = max(lsBand(pond.x, footprint / ${SALT_POND.length}.0, 0.016),
      lsBand(pond.y, footprint / ${SALT_POND.width}.0, 0.026));
    // Adjacent pans share an evaporation stage, with a different
    // concentration in each pan. Clear feeders progress to warm brine.
    float pan = lsHash(floor(pond));
    float stage = mix(pan, lsHash(floor(pond * 0.5)), 0.36);
    vec3 feeder = mix(vec3(0.113, 0.212, 0.158), vec3(0.335, 0.228, 0.122),
      smoothstep(0.09, 0.44, stage));
    vec3 brine = mix(feeder, vec3(0.59, 0.279, 0.234),
      smoothstep(0.42, 0.77, stage) * (0.32 + 0.68 * lsSaltHarvest(lsSeason)));
    brine *= 0.82 + 0.22 * pan + 0.14 * broad;
    ground = mix(brine, vec3(0.22, 0.177, 0.14) * (0.61 + fine), dyke);
    moisture = (1.0 - dyke) * 0.78;
    bump += dyke * 0.23;
    rock = 0.0;
  } else if (kind == C_TIDAL_MARSH) {
    float side = float(maskSize.x);
    vec3 fields = lsMarshFields(data, lsGround.xy / lsTile.z * side, lsTile.z / side, footprint);
    float detail = 1.0 - smoothstep(1.0, 5.0, footprint);
    float fleck = (lsNoise(p * 0.15) - 0.5) * detail;
    float high = clamp(fields.z + (broad - 0.5) * 0.19, 0.0, 1.0);
    creek = fields.x * detail;
    float mud = mix(fields.y * 0.55, fields.y, detail);
    vec3 bank = vec3(0.128, 0.093, 0.066) * (0.90 + broad * 0.20);
    ground = mix(lsHalophytes(high, lsSeason) * (1.0 + fleck * 0.15), bank, mud);
    // Only the two lagoon systems get darker mottled channel margins.
    if (length(p - vec2(-48e3, 112e3)) < 29e3 || length(p - vec2(30e3, -294e3)) < 33e3)
      ground *= 1.0 + fleck * 0.48 - mud * (0.62 - fine * 0.49);
    moisture = 0.14 + 0.26 * mud;
    bump += fleck * 0.018 * (1.0 - mud) - 0.020 * creek;
    rock *= 0.06;
  } else if (kind == C_MARSH) {
    ground = mix(vec3(0.17, 0.19, 0.11), vec3(0.28, 0.36, 0.15), broad);
    moisture = 0.25;
    rock *= 0.18;
  } else if (kind == C_MADEIRA_POIO || kind == C_MADEIRA_BANANA_POIO || kind == C_MADEIRA_VINE_POIO) {
    float planted = lsBand(terracePhase - 0.53, terraceWidth, 0.23);
    vec3 soil = mix(vec3(0.135, 0.091, 0.051), vec3(0.27, 0.201, 0.104), broad);
    vec3 basalt = mix(vec3(0.026, 0.024, 0.021), vec3(0.070, 0.062, 0.051), fine);
    float canopy = mix(0.44, planted, 1.0 - smoothstep(0.10, 0.58, terraceWidth));
    if (kind == C_MADEIRA_VINE_POIO) {
      vec3 season = lsVineSeason(lsSeason, p);
      vec3 vine = lsVinePigment(vec3(0.085, 0.195, 0.056), season, 0.0);
      ground = mix(soil, vine, canopy * 0.73 * season.x);
    } else if (kind == C_MADEIRA_BANANA_POIO) {
      vec3 banana = mix(vec3(0.079, 0.169, 0.032), vec3(0.155, 0.317, 0.081), fine);
      ground = mix(soil, banana, 0.32 + canopy * 0.56);
    } else {
      bool turf = round(data.r * 255.0) == ${LC.GRASS}.0;
      ground = mix(soil, vec3(0.14, 0.225, 0.071), turf ? 0.72 + 0.20 * broad : 0.25 + 0.35 * canopy);
    }
    // Narrow damp toe on the uphill side of each basalt riser.
    float toe = lsBand(terracePhase - 0.215, terraceWidth, 0.042);
    ground = mix(ground * (1.0 - toe * (0.44 - 0.15 * fine)), basalt, terrace);
    bump += 0.08 * planted - 0.24 * terrace;
    rock *= 0.12;
  } else if (terraced) {
    ground = biome == B_MADEIRA ? vec3(0.25, 0.32, 0.12) : vec3(0.31, 0.28, 0.13);
    ground = mix(ground, vec3(0.13, 0.107, 0.079), terrace * 0.73);
    // Both mainland terrace classes imply vines. A Madeira poio is a
    // vineyard only when the original landcover says so, as in scatter.
    bool vineyard = kind == C_TERRACE || kind == C_SCHIST_TERRACE ||
      (kind == C_POIO && round(data.r * 255.0) == ${LC.VINEYARD}.0);
    if (vineyard) {
      vineSoil = mix(vec3(0.185, 0.121, 0.073), vec3(0.32, 0.23, 0.119), broad);
      float upslope = kind == C_POIO ? 0.19 : 0.12;
      vineRow = vec3(terracePhase - upslope, terraceWidth, biome == B_DOURO ? 0.53 : 0.30);
    }
    bump -= 0.32 * terrace;
    rock *= 0.44;
  } else if (kind == C_RICE) {
    float flood = lsRiceFlood(lsSeason);
    float live = lsRiceCanopy(lsSeason);
    float along = dot(p, vec2(across.y, -across.x));
    float bank = max(lsBand(along / ${PADDY.length}.0, footprint / ${PADDY.length}.0, ${PADDY.endBank / PADDY.length}),
      lsBand(place / ${PADDY.width}.0 - data.a, footprint / ${PADDY.width}.0, ${PADDY.sideBank / PADDY.width}));
    float planted = live * (0.72 + 0.27 * rows);
    vec3 mud = mix(vec3(0.22, 0.162, 0.086), vec3(0.33, 0.25, 0.139), broad);
    vec3 paddy = mix(mud, vec3(0.061, 0.142, 0.105) * (0.54 + broad), flood);
    vec3 rice = mix(vec3(0.123, 0.295, 0.048), vec3(0.40, 0.37, 0.111), smoothstep(0.65, 0.77, lsSeason));
    rice *= (0.86 + 0.21 * broad + 0.14 * rows);
    vec3 dyke = mix(vec3(0.205, 0.175, 0.09), vec3(0.38, 0.31, 0.17), broad);
    // Wet drainage furrow inside the side bank, aligned with the planting exclusion.
    float channel = lsBand((place - ${PADDY.sideBank + 0.76}) / ${PADDY.width}.0 - data.a,
                           footprint / ${PADDY.width}.0, ${0.54 / PADDY.width});
    vec3 bed = mix(paddy, rice, planted) * (0.88 + 0.23 * data.a);
    ground = mix(mix(bed, vec3(0.048, 0.071, 0.043), channel),
      dyke * (0.57 + fine + 0.32 * bank), bank * bank);
    moisture = flood * (1.0 - bank) * max(channel, 1.0 - planted) * (0.73 + 0.27 * fine);
    bump += bank * 0.18 + rows * live * 0.018;
    rock *= 0.08;
  } else if (kind == C_CURRAL) {
    ground = mix(color, vec3(0.084, 0.074, 0.070), 0.58);
  } else if (kind == C_TEA) {
    float width = clamp((lsSlope + 0.055) * ${TEA.width / (2 * TEA.rise)}, 0.05, 0.32);
    float hedge = lsBand(teaPhase, teaWidth, width);
    vec3 alley = mix(vec3(0.120, 0.142, 0.059), vec3(0.213, 0.220, 0.093), broad);
    vec3 foliage = mix(vec3(0.068, 0.178, 0.028), vec3(0.163, 0.316, 0.054), broad);
    ground = mix(alley, foliage, mix(hedge * 0.52, hedge, smoothstep(0.4, 2.4, footprint)));
    rock *= 0.10;
  } else if (${CLOSED_GLSL}) {
    // At altitude and on coarse tiles the terrain carries the canopy colour and
    // coarse crown pattern using the same forest classes as the instanced layer.
    vec3 canopy = vec3(0.055, 0.109, 0.044);
    if (kind == C_LAUREL) canopy = vec3(0.031, 0.096, 0.050);
    if (kind == C_CRYPTOMERIA) canopy = vec3(0.034, 0.084, 0.063);
    if (kind == C_EUCALYPTUS) canopy = vec3(0.070, 0.117, 0.082);
    if (kind == C_PINE) canopy = vec3(0.054, 0.096, 0.048);
    float crowns = mix(lsNoise(p * 0.15), 0.5, smoothstep(2.0, 9.0, footprint));
    float crownPattern = spacing > 0.0 ? 0.68 * crowns + 0.32 * rows : crowns;
    ground = canopy * (0.67 + 0.49 * crownPattern + 0.32 * broad);
    if (kind == C_EUCALYPTUS || kind == C_PINE && biome == B_BEIRAS) {
      // Cleared strip halfway between planting lines.
      float gap = lsBand((rowPhase - 0.5) / 12.0, rowWidth / 12.0, 0.032);
      ground = mix(ground * (1.47 - rows * 0.81), vec3(0.39, 0.245, 0.125)
        * (0.72 + broad - 0.44 * lsBand(rowPhase * 4.0, rowWidth * 4.0, 0.18)), gap);
    }
    float openLaurel = kind == C_LAUREL ? data.a : 0.0;
    ground = mix(ground, mix(vec3(0.118, 0.206, 0.062), vec3(0.22, 0.30, 0.108), broad), openLaurel);
    bump += (crownPattern - 0.5) * 0.09 * (1.0 - openLaurel);
    rock *= 0.10;
  } else if (kind == C_WHEAT) {
    vec4 stage = lsWheatStage(lsSeason, 0.5);
    vec3 soil = mix(vec3(0.216, 0.141, 0.080), vec3(0.325, 0.230, 0.133), broad);
    float phase = place / ${CEREAL.drill} - data.a + stage.z * (lsNoise(p * 0.72) - 0.5) * 0.75;
    float drill = lsBand(phase, footprint / ${CEREAL.drill}, 0.23);
    vec2 strength = lsWheatDrillStrength(stage.z);
    vec3 straw = lsWheatPigment(stage.y) * (0.54 + 0.48 * data.a + 0.20 * broad + 0.11 * fine);
    float margin = lsWheatGroundMargin(lsGround.xy, maskSize.x);
    vec3 verge = mix(straw * 0.76, vec3(0.23, 0.24, 0.081), 0.14 + 0.33 * fine);
    ground = mix(soil, mix(verge, straw, margin), lsWheatGroundCover(stage, margin)) * (1.0 - strength.x * drill);
    // Paired tractor wheelings, 1.8 m gauge. Keep the 17 cm drill separate.
    float pass = abs(fract(place / 18.0 - data.a + 0.5) - 0.5);
    float rut = lsBand(pass - 0.05, footprint / 18.0, 0.011);
    ground *= 1.0 - margin * rut * (0.42 - 0.12 * broad);
    bump += (fine - 0.5) * 0.034 + drill * strength.y - rut * margin * 0.045;
    rock *= 0.16;
  } else if (spacing > 0.0) {
    vec3 soil = mix(vec3(0.23, 0.16, 0.095), vec3(0.37, 0.29, 0.16), broad);
    vec3 plant = vec3(0.17, 0.24, 0.085);
    if (kind == C_CORN) {
      if (biome == B_MINHO) soil = vec3(0.14, 0.18, 0.07);
      float summer = smoothstep(0.49, 0.69, lsSeason);
      plant = mix(vec3(0.17, 0.28, 0.08), vec3(0.53, 0.40, 0.14), summer);
    }
    if (kind == C_OLIVE || kind == C_OLIVE_HEDGE) plant = vec3(0.22, 0.29, 0.15);
    ground = mix(soil, plant, rows * 0.65);
    if (kind == C_CORN) {
      float lane = lsBand((rowPhase - 0.5) / 8.0, rowWidth / 8.0, 0.037);
      ground *= (0.85 + 0.29 * data.a) * (1.0 - 0.35 * lane);
    } else if (kind == C_ORANGE || kind == C_OLIVE || kind == C_CAROB) {
      bool citrus = kind == C_ORANGE;
      vec3 canopy = citrus ? vec3(0.076, 0.157, 0.037) :
        (kind == C_CAROB ? vec3(0.09, 0.143, 0.049) : vec3(0.134, 0.192, 0.104));
      ground = mix(soil * (1.0 - 0.12 * rows), canopy, 0.11 + 0.17 * broad + 0.09 * fine);
      if (citrus) ground *= mix(vec3(1.24, 0.94, 0.71), vec3(0.48, 0.71, 0.42), rows);
    } else if (kind == C_VINE || kind == C_TRELLIS) {
      if (biome != B_DOURO) {
        float alley = lsBand(rowPhase + 0.5, rowWidth, 0.17);
        soil = mix(soil, vec3(0.114, 0.169, 0.053), alley * (0.93 - 0.48 * dry));
        soil *= biome == B_ALENTEJO ? vec3(1.28, 0.89, 0.59) :
          (kind == C_TRELLIS ? vec3(0.65, 0.95, 0.49) : vec3(1.13, 1.09, 1.17));
        soil *= 1.0 - 0.46 * rows;
      }
      vineSoil = soil;
      vineRow = vec3(rowPhase, rowWidth, kind == C_VINE ? 0.22 : 0.26);
    } else if (kind == C_ALMOND || kind == C_CHESTNUT || kind == C_PEAR || kind == C_FIG) {
      float cover = kind == C_CHESTNUT ? 0.32 : (kind == C_ALMOND ? 0.26 : 0.42);
      ground = lsOrchardGround(soil, kind, p, lsGround.z, rowPhase, rowWidth, cover, broad);
    }
    // Barrocal dry orchards: pale limestone lip and shaded uphill joint.
    if (biome == B_ALGARVE && (kind == C_ALMOND || kind == C_CAROB || kind == C_OLIVE)) {
      float bench = smoothstep(0.003, 0.021, lsSlope);
      float course = terracePhase * 2.0 + broad * 0.23;
      float lip = lsBand(course, terraceWidth * 2.0, 0.06);
      float seam = lsBand(course - 0.108, terraceWidth * 2.0, 0.066);
      ground = mix(ground * (1.0 - 0.89 * seam * bench), vec3(0.78, 0.65, 0.45), lip * bench);
      bump += bench * (lip - seam) * 0.17;
    }
    bump += rows * 0.17;
  } else if (kind == C_BURN) {
    ground = mix(ground, vec3(0.059, 0.046, 0.039), 0.52 + 0.42 * broad);
  }
  vec4 vineCanopy = vec4(0.0);
  if (vineRow.z > 0.0) {
    if (biome == B_DOURO) {
      vec2 projected = lsVineProjection(view, viewAxes);
      if (projected.y > 0.0) {
        vec2 parcel = lsVineParcel(data.ba, terraced, terracePhase, rowPhase);
        vec3 season = lsVineSeason(lsSeason, parcel, true);
        vineCanopy = lsVineCanopy(vineSoil, season, vineRow.x, vineRow.y, vineRow.z, vec2(projected.x, 1.0));
        if (terraced) {
          // Integrate the coping and the shaded toe separately at altitude.
          float face = lsCropRows(terracePhase, terraceWidth, 0.21);
          float toe = lsCropRows(terracePhase + 0.23, terraceWidth, 0.23);
          vineSoil = mix(mix(vineSoil, vec3(0.13, 0.107, 0.079), terrace * 0.73),
            mix(vineSoil * (1.0 - 0.91 * toe), vec3(0.63, 0.524, 0.41), face), season.x);
          vineCanopy.rgb *= 1.0 - 0.49 * season.x;
          vineCanopy.a *= 1.0 - face;
        }
        vineCanopy.a = min(0.62, vineCanopy.a) * projected.y;
        ground = mix(ground, vineSoil, projected.y);
      }
    } else {
      vec4 leaves = lsVineCanopy(vineSoil, lsVineSeason(lsSeason, p), vineRow.x, vineRow.y, vineRow.z, vec2(0.0));
      ground = mix(vineSoil, leaves.rgb, leaves.a);
      if (terraced) ground = mix(ground, vec3(0.13, 0.107, 0.079), terrace * 0.73);
    }
  }
  vec3 mineral = vec3(0.31, 0.28, 0.24);
  if (biome == B_ALGARVE) mineral = mix(vec3(0.41, 0.20, 0.083), vec3(0.62, 0.43, 0.23), broad);
  if (biome == B_COAST && kind != C_DUNE) {
    mineral = lsCoastalRock * mix(0.79, 1.32, broad);
    if (kind == C_SCRUB) rock *= mix(0.48, 0.91, broad);
  }
  if (biome == B_AZORES || biome == B_MADEIRA) mineral = vec3(0.135, 0.119, 0.108) * (0.72 + broad * 0.66);
  if (biome == B_DOURO || biome == B_TRAS_OS_MONTES) mineral = vec3(0.28, 0.215, 0.159) * (0.82 + broad * 0.34);
  if (biome == B_BEIRAS || biome == B_MINHO) mineral = vec3(0.43, 0.39, 0.34) * (0.82 + broad * 0.34);
  if (kind == C_ROCK) rock = max(rock, 0.72);
  vec4 surfaceRock = rock > 0.0 ? groundRockSurface(p, lsZone, lsSlope, mineral,
    broad, fine, footprint, layer, layerWidth) : vec4(0.0);
  color = mix(ground, surfaceRock.rgb, rock);
  color = mix(color, vineCanopy.rgb, vineCanopy.a);
  color *= (0.89 + 0.22 * fine) * (1.0 - clamp(lsWet, 0.0, 1.0) * 0.16);
  bump += (fine - 0.5) * 0.05 + surfaceRock.a * rock;
  float humid = biome == B_AZORES || biome == B_MADEIRA || biome == B_MINHO ? 0.30 : 1.0;
  detailCover.yz = vec2(rock, dry * humid * (1.0 - 0.55 * clamp(lsWet, 0.0, 1.0)));
}
${COVER_FILTER_GLSL}
${AZORES_GLSL}
${TERRAIN_DETAIL_GLSL}
${MADEIRA_SUMMIT_GLSL}
${SUMMIT_DRAINAGE_GLSL}
`);

export function landscapeTerrainUniforms(uniforms = {}) {
  return {
    lsMaskEnabled: { value: 0 }, lsMask: { value: null }, lsZone: { value: 0 },
    lsCerealEdgeRow: { value: 0 },
    lsFilteredCover: { value: 0 }, lsCoverEdgeRow: { value: 0 }, lsCoverEdge: { value: new Float32Array(16) },
    lsNativeSide: { value: 0 }, lsCoverRowShift: { value: 0 },
    lsDrainage: { value: [0, 0] },
    lsCoastalRock: { value: [0.31, 0.28, 0.24] },
    lsSunDirection: uniforms.uSunDir ?? { value: new Float32Array(3) },
    lsPaddyCloud: uniforms.uCloudCover ?? { value: 0.15 },
    lsPaddyNight: uniforms.uNight ?? { value: 0 },
    lsGraniteCover: { value: null }, lsGraniteSide: { value: 0 },
    lsTile: { value: [0, 0, 1, 0] }, lsQuality: { source: null, get value() { return this.source?.value ?? 0; } },
    lsDetailEnabled: { value: 0 }, lsDetailMap: { value: null }, lsDetailPhase: { value: [0, 0, 0, 0] },
    lsSeason: uniforms.uSeason ?? { value: 0.44 }, lsWet: uniforms.uWetness ?? { value: 0 },
    snow: snowUniforms(uniforms),
  };
}

export function patchLandscapeTerrain(shader, { snow, ...uniforms }, settled = false) {
  // Ocean swash and Ground drawdown can tint albedo in the roughness stage.
  // Read derivatives across the quad and limit relief at cover boundaries.
  // The maquis lies over the DEM and needs some light on its back-facing slopes.
  // Rock in a maquis shrub cell comes from the existing relief mask.
  Object.assign(shader.uniforms, uniforms);
  const wild = wildGroundEnabled();
  if (wild) shader.uniforms.lsWildOn = WILD_GROUND_SWITCH;
  shader.vertexShader = TERRAIN_INPUT + FIELD_NOISE + AZORES_VERTEX + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    lsGround = vec3(position.x, -position.z, position.y);
    lsSlope = 1.0 - clamp(normal.y, 0.0, 1.0);
    lsExposure = normal.z;
    lsUpland = lsTile.w == ${BIOME.AZORES}.0 ? lsUplandVertex() : vec4(0.0);`);
  shader.fragmentShader = TERRAIN_FRAGMENT + (wild ? WILD_GROUND_GLSL : '') + shader.fragmentShader
    .replace('#include <color_fragment>', `#include <color_fragment>
      float lsBump = 0.0, lsMoisture = 0.0, lsCliffWeight = 0.0, lsGraniteWeight = 0.0, lsCreek = 0.0;
      vec3 lsDetailCover = vec3(0.0);
      vec3 lsBitmapAlbedo = diffuseColor.rgb;
      float lsDistance2 = dot(vViewPosition, vViewPosition);
      if (lsMaskEnabled > 0.5 || (lsMaskEnabled < -0.5 && lsDistance2 < 900.0)) lsShadeTerrain(diffuseColor.rgb, lsBump, lsMoisture, lsCreek,
        lsDetailCover, vViewPosition, mat3(viewMatrix));
      float lsMaquisTerrain = 0.0;
      vec2 lsMaquisClump = vec2(0.0);
      float lsMaquisGap = 0.0;
      vec4 lsMaquisPigment = vec4(0.0);
      if (lsZone == ${ZONE.MAINLAND}.0 && lsMaskEnabled > 0.5) {
        vec2 p = lsTile.xy + lsGround.xy;
        vec3 dx = dFdx(lsGround), dy = dFdy(lsGround);
        float massif = lsMaquisRegion(p);
        bool scrubCover = lsDetailCover.x == C_FOREST || lsDetailCover.x == C_SCRUB;
        bool rockCover = lsDetailCover.x == C_ROCK;
        if (massif > 0.0 && (scrubCover || rockCover || lsFilteredCover > 0.5 || lsCoverEdgeRow > 0.0)) {
          float substrate = rockCover ? 0.14 : 0.055 * lsDetailCover.y;
          vec4 scrub = lsMaquisSurface(p, lsGround.z, lsSlope, substrate, dx, dy);
          vec3 leaves = mix(vec3(0.062, 0.089, 0.043), vec3(0.091, 0.129, 0.064), scrub.x);
          vec3 limestone = mix(vec3(0.35, 0.326, 0.273), vec3(0.54, 0.503, 0.421), scrub.x);
          lsMaquisPigment = vec4(mix(leaves, limestone, scrub.y), massif);
          if (scrubCover) {
            lsMaquisTerrain = massif;
            lsMaquisClump = scrub.xy;
            lsMaquisGap = scrub.w * (1.0 - scrub.y);
            diffuseColor.rgb = mix(diffuseColor.rgb, lsMaquisPigment.rgb, massif);
            lsBump = mix(lsBump, scrub.z * (1.0 - scrub.y), massif);
            lsDetailCover.y = mix(lsDetailCover.y, scrub.y, massif);
          } else if (rockCover) {
            lsMaquisClump.y = scrub.y;
            diffuseColor.rgb = mix(diffuseColor.rgb, limestone, massif * scrub.y);
          }
        }
      }
      if (lsMaskEnabled > 0.5 && (lsFilteredCover > 0.5 || lsCoverEdgeRow > 0.0))
        lsFilterTerrain(diffuseColor.rgb, lsBump, lsBitmapAlbedo, lsMaquisPigment);
      if (lsTile.w == B_AZORES && lsMaskEnabled > 0.5 && lsGround.z > 260.0)
        lsAzores(diffuseColor.rgb);
      if (lsGraniteSide > 0.0) lsGraniteWeight = lsShadeGranite(diffuseColor.rgb, lsBump, lsBitmapAlbedo);${wild ? `
      if (lsMaskEnabled > 0.5) lsWildTone(diffuseColor.rgb, lsDetailCover.x, length(vViewPosition));` : ''}`)
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      if (lsMaskEnabled > 0.5) {
        if (lsDetailCover.x == C_RICE) roughnessFactor = mix(roughnessFactor, 0.095, lsMoisture);
        else if (lsDetailCover.x == C_SALT) roughnessFactor = mix(roughnessFactor, 0.64, lsMoisture);
        else roughnessFactor = mix(roughnessFactor, 0.34, lsMoisture);
      }
      roughnessFactor = mix(roughnessFactor, 1.0, lsMaquisTerrain);`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      if (lsCreek > 0.0) {
        vec3 lsMud = vec3(0.036, 0.045, 0.039) * (1.0 - 0.12 * clamp(lsWet, 0.0, 1.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, lsMud, lsCreek);
      }
      float lsDetailHeight = 0.0;
      if (abs(lsDetailEnabled) > 0.5) {
        lsDetailHeight = lsNearTerrain(diffuseColor.rgb, lsDetailCover, lsGraniteWeight, lsDistance2${settled ? ', 1.0 - groundFrontage' : ', 1.0'});${wild ? `
        if (lsMaskEnabled > 0.5) lsDetailHeight += lsWildNear(diffuseColor.rgb, roughnessFactor, lsDetailCover, lsGraniteWeight, lsDistance2);` : ''}
      }
      // Base albedo after Ground and cover overlays, before snow and lighting.
      if (lsUpland.a > 0.0 && (lsGround.z > 1200.0 || lsMaskEnabled == 0.0 || lsDetailCover.x > 0.0))
        diffuseColor.rgb = mix(diffuseColor.rgb, lsUpland.rgb, lsUpland.a);
      if (lsZone == ${ZONE.MADEIRA}.0 && lsMaskEnabled > 0.5) {
        vec2 p = lsTile.xy + lsGround.xy;
        float footprint = max(length(dFdx(p)), length(dFdy(p)));
        float heightWidth = fwidth(lsGround.z);
        if (lsGround.z > 1400.0) {
          vec4 cover = lsIslandCover();
          float summit = lsMadeiraSummitWeight(p, lsGround.z, cover);
          if (summit > 0.0) {
            float channel = lsSummitChannel(lsGround.xy, footprint);
            vec4 finish = lsMadeiraSummit(p, lsGround.z, lsSlope, cover, footprint, heightWidth, channel);
            float wet = 1.0 - 0.16 * clamp(lsWet, 0.0, 1.0);
            #ifdef GROUND_WEATHER_WETNESS
              wet *= 1.0 - 0.17 * clamp(uGroundWetness, 0.0, 1.0);
            #endif
            diffuseColor.rgb = mix(diffuseColor.rgb, finish.rgb * wet, summit);
            lsBump = mix(lsBump * (1.0 - lsCliffWeight), finish.a, summit);
            lsCliffWeight = 0.0;
            lsDetailHeight *= 1.0 - summit;
            roughnessFactor = mix(roughnessFactor, 0.96, summit);
          }
        }
      }
      if ((abs(lsMaskEnabled) > 0.5 || lsGraniteSide > 0.0) && lsQuality > 1.5) {
        vec3 lsDx = dFdx(-vViewPosition), lsDy = dFdy(-vViewPosition);
        vec3 lsA = cross(lsDy, normal), lsB = cross(normal, lsDx);
        float lsDet = dot(lsDx, lsA) * faceDirection;
        vec3 lsGradient = sign(lsDet) * (dFdx(lsBump) * lsA + dFdy(lsBump) * lsB);
        lsGradient *= 1.0 - lsCliffWeight;
        if (abs(lsDetailEnabled) > 0.5) {
          vec3 relief = sign(lsDet) * (dFdx(lsDetailHeight) * lsA + dFdy(lsDetailHeight) * lsB);
          if (lsDetailHeight != 0.0) {
            lsGradient += relief * min(1.0, 0.48 * abs(lsDet) / max(length(relief), 1e-10));
          }
        }
        if (abs(lsDet) > 0.000001 && (lsMaskEnabled >= 0.0 || lsDetailHeight != 0.0))
          normal = normalize(abs(lsDet) * normal - lsGradient);
      }
      if (lsMaquisTerrain > 0.0) {
        normal = normalize(mix(normal, mat3(viewMatrix)[1],
          lsMaquisTerrain * smoothstep(0.17, 0.68, lsSlope) * mix(0.62, 0.29, lsMaquisClump.y)));
      }`)
    .replace('#include <lights_physical_fragment>', `
      if (lsCreek > 0.0) roughnessFactor = mix(roughnessFactor, 0.91, lsCreek);
      #include <lights_physical_fragment>`)
    .replace('#include <opaque_fragment>', `
      if ((lsDetailCover.x == C_RICE || lsDetailCover.x == C_SALT) && lsMoisture > 0.0) {
        vec3 up = mat3(viewMatrix)[1];
        vec3 toEye = normalize(vViewPosition);
        float elevation = clamp(dot(toEye, up), 0.0, 1.0);
        float fresnel = 0.06 + 0.88 * pow(1.0 - elevation, 4.0);
        vec3 sky = mix(vec3(0.69, 0.80, 0.92), vec3(0.20, 0.43, 0.72), sqrt(elevation));
        sky = mix(sky, vec3(0.43, 0.48, 0.54), clamp(lsPaddyCloud, 0.0, 1.0));
        vec3 reflected = reflect(-toEye, up);
        float glint = pow(max(0.0, dot(reflected, mat3(viewMatrix) * lsSunDirection)), 112.0);
        if (lsDetailCover.x == C_SALT) {
          sky = mix(sky, vec3(0.65, 0.69, 0.74), 0.46);
          glint *= 0.39;
        }
        float daylight = 1.0 - clamp(lsPaddyNight, 0.0, 1.0);
        float direct = smoothstep(0.015, 0.21, lsSunDirection.y) * (1.0 - 0.87 * lsPaddyCloud);
        vec3 mirror = sky * (0.19 + fresnel * 0.74) + vec3(1.0, 0.82, 0.55) * glint * direct * 0.54;
        outgoingLight = mix(outgoingLight, mirror * (0.028 + daylight * 0.80),
          lsMoisture * (0.62 + fresnel * 0.37));
      }
      if (lsMaquisTerrain > 0.0 && lsSunDirection.y > 0.0) {
        // Gaps remain occluded under both direct and diffuse illumination.
        outgoingLight *= 1.0 - 0.16 * lsMaquisGap * lsMaquisTerrain;
        // The small convex shoulders intercept grazing sunlight even when
        // the underlying DEM facet faces away. Keep the olive diffuse tint.
        float grazing = 1.0 - smoothstep(0.17, 0.32, lsSunDirection.y);
        float shoulder = smoothstep(0.49, 0.84, lsMaquisClump.x) * (1.0 - lsMaquisClump.y);
        outgoingLight += vec3(0.017, 0.023, 0.013) * grazing * shoulder * lsMaquisTerrain;
        outgoingLight += vec3(0.14, 0.121, 0.087) * grazing * lsMaquisClump.y * lsMaquisTerrain;
        float warm = max(0.0, outgoingLight.r - 1.18 * outgoingLight.g) * grazing * lsMaquisTerrain * (1.0 - lsMaquisClump.y);
        outgoingLight.rg += vec2(-warm, 0.298 * warm);
      }
      #include <opaque_fragment>`);
  patchSnowSurface(shader, snow);
}

function makeCoverTexture(THREE, pixels, side) {
  const texture = new THREE.DataTexture(pixels, side, pixels.length / (4 * side), THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.minFilter = texture.magFilter = THREE.NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

// Patch a tile-owned terrain material. The caller retains ownership of its existing map.
export function createLandscapeMaterial({ THREE, uniforms = {} }, quality) {
  const attached = new WeakMap();
  const detailTexture = createTerrainDetailTexture(THREE);
  return {
    isApplied(material) { return attached.has(material); },
    dispose() { detailTexture.dispose(); },
    apply(material, data) {
      if (!material?.isMeshStandardMaterial || (!data?.mask?.length && !data?.graniteCover)) return () => {};
      if (attached.has(material)) return attached.get(material).release;
      const { side, mask, originX, originY, size, biome, graniteCover, nativeCover, cerealMargins, drainage } = data;
      // Square RGBA metadata, resolved native cover, cereal margins, drainage, then donor edges.
      const rowBytes = 4 * side;
      const cerealRow = side + (nativeCover ? Math.ceil(nativeCover.pixels.length / side) : 0);
      const drainageRow = cerealRow + (cerealMargins ? side : 0);
      const edgeRow = drainageRow + (drainage ? Math.ceil(drainage.pixels.length / rowBytes) : 0);
      let pixels = mask, edgePixels;
      if (mask?.length && (nativeCover || cerealMargins || drainage)) {
        pixels = new Uint8Array(edgeRow * rowBytes);
        pixels.set(mask);
        if (nativeCover) writeNativeCover(pixels.subarray(side * rowBytes, cerealRow * rowBytes), data);
        if (cerealMargins) writeCerealTerrainMargins(pixels.subarray(cerealRow * rowBytes), data);
        if (drainage) pixels.set(drainage.pixels, drainageRow * rowBytes);
      }
      let texture = mask?.length ? makeCoverTexture(THREE, pixels, side) : null;
      const granite = graniteCover && new THREE.DataTexture(graniteCover.pixels, graniteCover.side, graniteCover.side,
        THREE.RGBAFormat, THREE.UnsignedByteType);
      if (granite) {
        granite.generateMipmaps = true;
        granite.minFilter = THREE.LinearMipmapLinearFilter;
        granite.magFilter = THREE.LinearFilter;
        granite.needsUpdate = true;
      }
      const state = material.terrainEffects?.landscape ?? landscapeTerrainUniforms(uniforms);
      state.lsMaskEnabled.value = texture ? data.detailOnly ? -1 : 1 : 0;
      state.lsMask.value = texture;
      state.lsCerealEdgeRow.value = cerealMargins ? cerealRow : 0;
      state.lsFilteredCover.value = Number(data.level === 1 || data.level === 2);
      state.lsNativeSide.value = nativeCover?.side ?? 0;
      state.lsCoverRowShift.value = texture ? Math.log2(side) : 0;
      state.lsDrainage.value = drainage ? [drainageRow, drainage.side] : [0, 0];
      if (biome === BIOME.COAST) {
        const [lon, lat] = unproject(ZONE.MAINLAND, originX + size / 2, originY + size / 2);
        state.lsCoastalRock.value = coastalRockPigment(coastalLithology(ZONE.MAINLAND, lon, lat));
      }
      state.lsGraniteCover.value = granite ?? null;
      state.lsGraniteSide.value = graniteCover?.side ?? 0;
      state.lsZone.value = data.zone ?? 0;
      state.lsTile.value = [originX, originY, size, biome];
      state.lsQuality.source = quality;
      if (texture) {
        // A neutral-only atlas adds relief in Landscape without enabling
        // the older Landscape modulation inside the settled Ground pass.
        state.lsDetailEnabled.value = state.lsMaskEnabled.value;
        state.lsDetailMap.value = detailTexture;
        state.lsDetailPhase.value = terrainDetailPhases(originX, originY);
      }
      const previous = material.onBeforeCompile;
      const previousKey = material.customProgramCacheKey;
      const key = previousKey.call(material);
      const patch = function (shader, renderer) {
        previous.call(this, shader, renderer);
        patchLandscapeTerrain(shader, state);
      };
      if (!material.terrainEffects) {
        material.onBeforeCompile = patch;
        material.customProgramCacheKey = () => `${key}/landscape-terrain-v5`;
        material.needsUpdate = true;
      }
      const release = () => {
        if (!attached.delete(material)) return;
        state.lsMaskEnabled.value = 0;
        state.lsMask.value = null;
        state.lsCerealEdgeRow.value = 0;
        state.lsCoverEdgeRow.value = 0;
        state.lsCoverEdge.value.fill(0);
        state.lsNativeSide.value = 0;
        state.lsDrainage.value = [0, 0];
        state.lsGraniteSide.value = 0;
        state.lsGraniteCover.value = null;
        state.lsDetailEnabled.value = 0;
        state.lsDetailMap.value = null;
        if (material.onBeforeCompile === patch) {
          material.onBeforeCompile = previous;
          material.customProgramCacheKey = previousKey;
          material.needsUpdate = true;
        }
        if (texture) texture.dispose();
        granite?.dispose();
      };
      function setCoverEdges(edges, params) {
        if (!texture) return;
        if (edges) {
          const offset = edgeRow * rowBytes;
          if (!edgePixels) {
            edgePixels = new Uint8Array(offset + Math.ceil(edges.length / rowBytes) * rowBytes);
            edgePixels.set(pixels);
            edgePixels.set(edges, offset);
            texture.dispose();
            texture = makeCoverTexture(THREE, edgePixels, side);
            state.lsMask.value = texture;
            pixels = null;
          } else {
            edgePixels.set(edges, offset);
            texture.needsUpdate = true;
          }
        }
        state.lsCoverEdgeRow.value = edges ? edgeRow : 0;
        state.lsCoverEdge.value.set(params);
      }
      attached.set(material, { release, setCoverEdges });
      return release;
    },
    setCoverEdges(material, pixels, params) {
      attached.get(material)?.setCoverEdges(pixels, params);
    },
  };
}

const scatterInput = (instanceType, forestCrowns) => /* glsl */`
varying float lsPart;
varying ${instanceType} lsInstance;
varying vec3 lsStone;
varying vec2 lsTor;${forestCrowns ? `
varying vec4 lsClump;
varying vec3 lsCrownBase;` : ''}
`;

const GRANITE_SHAPE = /* glsl */`
bool lsMonsantoTor(float model) {
  return ${Object.entries(MODEL).filter(([, id]) =>
    MONSANTO_TOR_MODELS.includes(id) || MONSANTO_TOR_NEAR_MODELS.includes(id))
    .map(([name]) => `model == M_${name}`).join(' || ')};
}
bool lsUplandTor(float model) {
  return model >= M_TOR_STACK && model <= M_TOR_WHALEBACK_NEAR;
}
bool lsNearTor(float model) {
  return model == M_TOR_NEAR || model == M_TOR_SPLIT_NEAR || model == M_TOR_COURSES_NEAR ||
    (model >= M_TOR_STACK_NEAR && model <= M_TOR_WHALEBACK_NEAR);
}
bool lsGraniteRock(float model) {
  return lsMonsantoTor(model) || lsUplandTor(model) || model == M_GRANITE_BOULDER || model == M_GRANITE_BOULDER_NEAR;
}
`;

const SNOW_CONIFERS = /* glsl */`
bool lsIsSnowConifer(float kind) {
  return kind == ${CROWN.PINE}.0 || kind == ${CROWN.CRYPTOMERIA}.0 ||
    kind == ${CROWN.ARBORETUM_CONIFER}.0;
}
`;

const CROWN_DETAIL = /* glsl */`
float lsCrownDetail(vec3 position, float pixelWidth, float seed) {
  float light = 1.0;
  // Fade each scale before its projected features become smaller than a pixel.
  if (pixelWidth < 2.2) {
    vec3 p = position * 1.35 + seed * vec3(13.7, 7.5, 9.1);
    float folds = sin(p.x + 0.53 * p.z) * sin(p.z - 0.68 * p.y) * cos(p.y + 0.61 * p.x);
    light = mix(1.0, mix(0.69, 1.13, smoothstep(-0.49, 0.47, folds)),
      1.0 - smoothstep(0.50, 2.2, pixelWidth));
  }
  if (pixelWidth < 0.12) {
    vec3 p = position * 8.0 + seed * 17.0;
    vec3 cell = fract(floor(p) * vec3(0.1031, 0.1137, 0.1379));
    cell += dot(cell, cell.yzx + 33.33);
    float grain = fract((cell.x + cell.y) * cell.z);
    vec3 leaf = fract(p) - 0.5;
    leaf.x += 0.30 * leaf.y;
    float edge = 1.0 - smoothstep(0.18, 0.38, length(leaf * vec3(1.14, 0.73, 1.1)));
    light *= mix(1.0, 0.90 + edge * (0.07 + 0.32 * grain),
      1.0 - smoothstep(0.035, 0.12, pixelWidth));
  }
  return light;
}
`;

const CLUMP_CROWNS = /* glsl */`
const vec2 lsLobeShape[${AERIAL_LOBES.length}] = vec2[](
  ${AERIAL_LOBES.map(([radius, aspect]) => `vec2(${radius.toFixed(7)}, ${aspect.toFixed(2)})`).join(', ')}
);
vec2 lsClumpOffset(vec2 local, float radius, float seed) {
  vec2 p = local / radius + seed * vec2(7.7, 11.9);
  // Two staggered rows make roughly circular cells. A smooth warp and the
  // instance rotation break up both the rows and the common crown outline.
  p += 0.18 * sin(p.yx * vec2(1.47, 1.65) + seed * 12.0);
  vec2 pitch = vec2(1.94, 3.36);
  vec2 a = (fract(p / pitch + 0.5) - 0.5) * pitch;
  vec2 b = (fract(p / pitch) - 0.5) * pitch;
  return dot(a, a) < dot(b, b) ? a : b;
}
float lsClumpHeight(vec2 offset) {
  return sqrt(max(0.0, 1.0 - dot(offset, offset)));
}
float lsClumpDistance(float range) {
  return smoothstep(62.0, 103.0, range);
}
float lsMaquisClosure(float range) {
  return smoothstep(555.0, 645.0, range);
}
vec4 lsClumpCrown(vec2 local, float species, float seed, float footprint, float maquis) {
  vec2 shape = lsLobeShape[int(species)];
  vec2 offset = lsClumpOffset(local, shape.x, seed);
  float crown = lsClumpHeight(offset);
  float light = mix(0.27, 1.19, smoothstep(0.23, 0.79, crown));
  vec2 slope = offset * mix(0.30, 1.0, smoothstep(0.15, 0.58, crown));
  // The hard rim is in the analytic lighting. Filter it over the projected
  // footprint in lobe space and turn the normal up before the cell changes.
  if (maquis > 0.0) {
    float pixel = footprint / shape.x;
    float radial = dot(offset, offset);
    float rim = clamp(1.65 * pixel, 0.04, 0.70);
    float edgeFilter = maquis * smoothstep(0.06, 0.38, pixel);
    float softLight = mix(0.38, 1.19, smoothstep(0.06, 0.70 + rim * 0.35, crown));
    float softSlope = 1.0 - smoothstep(0.63 - rim * 0.55, 0.94, radial);
    light = mix(light, softLight, edgeFilter);
    slope = mix(slope, offset * softSlope, edgeFilter);
  }
  vec3 surface = normalize(vec3(slope.x, shape.y * max(0.28, crown), slope.y));
  return vec4(surface, light);
}
`;

const MAQUIS_LIGHT = /* glsl */`
uniform vec3 lsSunDirection;
const vec3 lsMaquisLuma = vec3(0.2126, 0.7152, 0.0722);
float lsMaquisSun() {
  float up = lsSunDirection.y;
  return smoothstep(0.0, 0.035, up) * (1.0 - smoothstep(0.35, 0.50, up));
}
vec3 lsMaquisWrap(vec3 normal, vec3 sun, float weight) {
  float facing = dot(normal, sun);
  float wrap = 0.22 * (1.0 - smoothstep(0.05, 0.62, abs(facing)));
  return normalize(normal + sun * (weight * wrap));
}
vec3 lsMaquisHighlight(vec3 light, vec3 base) {
  float y = dot(light, lsMaquisLuma);
  float baseY = max(dot(base, lsMaquisLuma), 0.0001);
  vec3 olive = mix(vec3(1.0), base / baseY, 0.72);
  olive.r = min(olive.r + 0.12, 0.96 * olive.g);
  olive /= dot(olive, lsMaquisLuma);
  float highlight = smoothstep(0.01, 0.10, y / baseY);
  vec3 tint = mix(light / max(y, 0.0001), olive, highlight);
  return tint * min(0.74 * y, 1.6 * baseY);
}
`;

const digitMasks = [63, 6, 91, 79, 102, 109, 125, 7, 127, 111];
const CORK_MARK = /* glsl */`
float lsDigitMask(float digit) {
  ${digitMasks.slice(0, -1).map((bits, i) => `if (digit < ${i}.5) return ${bits}.0;`).join('\n  ')}
  return 111.0;
}
float lsStroke(vec2 p, vec2 centre, vec2 halfSize, float bits, float bit) {
  vec2 d = abs(p - centre) - halfSize;
  return step(1.0, mod(floor(bits / bit), 2.0)) *
    (1.0 - smoothstep(0.0, 0.008, max(d.x, d.y)));
}
float lsCorkMark(vec3 bark, vec3 footprint, float variation) {
  vec2 p = vec2(bark.x, bark.y - 1.24);
  float bits = lsDigitMask(floor(variation * 10.0));
  float mark = lsStroke(p, vec2(0.0, 0.16), vec2(0.071, 0.014), bits, 1.0);
  mark += lsStroke(p, vec2(0.079, 0.082), vec2(0.014, 0.062), bits, 2.0);
  mark += lsStroke(p, vec2(0.079, -0.082), vec2(0.014, 0.062), bits, 4.0);
  mark += lsStroke(p, vec2(0.0, -0.16), vec2(0.071, 0.014), bits, 8.0);
  mark += lsStroke(p, vec2(-0.079, -0.082), vec2(0.014, 0.062), bits, 16.0);
  mark += lsStroke(p, vec2(-0.079, 0.082), vec2(0.014, 0.062), bits, 32.0);
  mark += lsStroke(p, vec2(0.0), vec2(0.071, 0.014), bits, 64.0);
  return min(1.0, mark) * step(0.1, bark.z) * (1.0 - smoothstep(0.012, 0.038, length(footprint.xy)));
}
`;

export function createScatterMaterial(ctx, forestCrowns = true) {
  const { THREE, uniforms = {} } = ctx;
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.91, side: THREE.DoubleSide, forceSinglePass: true,
  });
  material.name = forestCrowns ? 'landscape.scatter' : 'landscape.scatter.scrub';
  (material.userData ??= {}).lookGloss = false; // vegetation opts out of the render look gloss/specular override
  material.customProgramCacheKey = () => material.name;
  const season = uniforms.uSeason ?? { value: 0.44 };
  const wet = uniforms.uWetness ?? { value: 0 };
  const sunDirection = uniforms.uSunDir ?? { value: new Float32Array(3) };
  const climate = treeSeasonUniforms(ctx);
  const snow = snowUniforms(uniforms);
  const instanceType = forestCrowns ? 'vec4' : 'vec3';
  const input = scatterInput(instanceType, forestCrowns);
  // Leaf-clump stand crowns and bark on High and Ultra, behind PORTUGAL_FOREST_CANOPY.
  const forestCanopy = forestCrowns && forestCanopyEnabled() ? forestCanopyUniform(ctx.settings) : null;
  if (forestCanopy) material.customProgramCacheKey = () => `${material.name}:forest-canopy`;
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, climate, { lsSeason: season, lsWet: wet });
    if (forestCrowns) shader.uniforms.lsSunDirection = sunDirection;
    if (forestCanopy) shader.uniforms.lsForestCanopy = forestCanopy;
    const cropVaryings = 'varying float lsTreeAutumn; varying vec3 lsVineState;\n';
    shader.vertexShader = input + COVER_GLSL + MODEL_GLSL + GRANITE_SHAPE + SEASON + CROWN_GLSL + SCATTER_TREE_SEASON +
      (forestCrowns ? CLUMP_CROWNS : '') + (forestCanopy ? FOREST_CANOPY_VERTEX_HEAD : '') +
      FIELD_NOISE + VINE_SEASON + CEREAL_SEASON_GLSL + CEREAL_MARGIN_GLSL + cropVaryings +
      `attribute float aLandscapePart; attribute ${instanceType} aLandscapeInstance; attribute vec4 aLandscapeCrownColor;\n` +
      'attribute vec3 aLandscapeTorBase, aLandscapeTorNormal;\n' +
      shader.vertexShader.replace('#include <color_vertex>', `#include <color_vertex>
        #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
          if (lsCrownFoliage(aLandscapeInstance.x, aLandscapePart)) {
            float contact = 1.0 - 0.32 * aLandscapeCrownColor.a * (1.0 - smoothstep(0.40, 0.94, position.y));
            vColor.rgb *= aLandscapeCrownColor.rgb * contact;
          }
        #endif
      `).replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        float torMorph = 0.0;
        #ifdef USE_INSTANCING
          bool torDetail = lsNearTor(aLandscapeInstance.x);
          bool boulderDetail = aLandscapeInstance.x == M_GRANITE_BOULDER_NEAR;
          if (torDetail || boulderDetail) {
            vec3 centre = (modelMatrix * instanceMatrix * vec4(0.0, 0.50, 0.0, 1.0)).xyz;
            vec2 band = torDetail ? vec2(${TOR_LOD.full}.0, ${TOR_LOD.fadeEnd}.0) : vec2(${BOULDER_LOD.full}.0, ${BOULDER_LOD.fadeEnd}.0);
            torMorph = 1.0 - smoothstep(band.x, band.y, distance(cameraPosition, centre));
            objectNormal = mix(aLandscapeTorNormal, objectNormal, torMorph);
          }
        #endif
      `).replace('#include <begin_vertex>', `#include <begin_vertex>
        lsPart = aLandscapePart;
        lsInstance = aLandscapeInstance;${forestCrowns ? `
        lsClump = vec4(0.0);
        lsCrownBase = aLandscapeCrownColor.rgb;` : ''}
        #ifdef USE_INSTANCING
           if (lsNearTor(lsInstance.x) || lsInstance.x == M_GRANITE_BOULDER_NEAR) {
            transformed = mix(aLandscapeTorBase, position, torMorph);
          }
          lsStone = transformed * vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));${forestCrowns ? `
          if (lsInstance.x == M_CANOPY || lsInstance.x == M_CANOPY_DETAIL) {
            lsClump = vec4(position.xz, normalize(instanceMatrix[0].xz));
          }` : ''}
        #else
          lsStone = position;
        #endif
        lsTor = vec2(torMorph, transformed.y);${forestCanopy ? FOREST_CANOPY_VERTEX : ''}
        float m = lsInstance.x, k = lsInstance.y;
        // Reuse the bench tread as a closed radial turf wedge.
        if (m == M_TERRACE && k == 50.0) {
          if (position.z > 0.5) {
            transformed.x = 0.0;
            transformed.y = 1.0 + (lsInstance.z - 0.5) * 10.0;
          }
          #ifdef USE_INSTANCING
            lsStone.xz = mat2(instanceMatrix[0].xz, instanceMatrix[2].xz) *
              vec2(transformed.x, position.z - 1.0);
          #endif
        }
        // Keep the fire lane open between planted stems. Narrow only the
        // transverse spread of plantation trees, leaving arboreta alone.
        if (m == M_EUCALYPTUS && k == C_EUCALYPTUS) transformed.z *= 0.64;
        ${forestCrowns ? `if (m == M_WHEAT_BED) {
          lsClump = aLandscapeCrownColor;
          lsStone = position;
        }` : ''}
        if (m == M_WALL_NEAR) {
          float block = fract(sin(aLandscapePart * 73.37 + lsInstance.z * 31.7) * 15731.74);
          transformed.y += (block - 0.5) * 0.048;
          transformed.z += (block - 0.5) * 0.10;
        }
        ${forestCrowns ? `if (m == M_BOARDWALK) {
          float trim = position.z * mix(k, lsInstance.z, position.x + 0.5);
          transformed.x += trim;
          transformed.y -= trim * lsInstance.w;
        }` : ''}
        if (m == M_CHESTNUT_NEAR) m = M_ORCHARD;
        if (m == M_ORCHARD && k == ${CHERRY}.0) {
          // A shallow, open fruiting crown. Flowers precede leaf-out.
          if (lsPart > 0.5) transformed.y = 0.55 + (transformed.y - 0.55) * 0.76;
          k = C_PEAR;
        }
        if (m == M_TERRACE && k == C_TERRACE && lsPart < 0.5)
          transformed.z -= 0.145 * (1.0 - position.y);
        if (m == M_GREENHOUSE) {
          // Fold the shared tunnel profile onto two straight roof pitches.
          if (k == C_SALT && transformed.y > 0.56) transformed.y = 1.0 - 0.86 * abs(position.z);
          if (transformed.y < 0.01) transformed.y -= 0.19;
        }
        if (m == M_TALL_TREE && k == ${WILLOW}.0 && lsPart > 0.5) {
          transformed.y -= dot(position.xz, position.xz) * 0.46;
        }
        lsTreeAutumn = 0.0;
        lsVineState = vec3(0.0);
        float leafOut = 0.0;
        if (uTreeMainland > 0.5 && lsPart > 0.5 && lsPart < 1.5 &&
          (lsSeason < 0.41 || lsSeason > 0.65)) {
          leafOut = lsTreeLeafOut(m, k);
          if (leafOut > 0.0) {
            vec3 site = treeSeasonSite(modelMatrix, TREE_INSTANCE_ROOT);
            vec2 foliage = treeSeasonState(lsSeason, leafOut, site, lsInstance.z);
            if (m == M_ORCHARD && lsInstance.y == ${CHERRY}.0)
              foliage.x = max(foliage.x, smoothstep(0.17, 0.23, lsSeason) * (1.0 - smoothstep(0.28, 0.35, lsSeason)));
            float threshold = 0.03 + 0.16 * lsInstance.z;
            float size = smoothstep(threshold, 1.0, foliage.x);
            vec3 branch = vec3(0.0, m == M_ORCHARD ? 0.54 : 0.63, 0.0);
             if (size < 1.0) transformed = branch + (transformed - branch) * size;
            lsTreeAutumn = foliage.y;
            if ((m == M_CANOPY || m == M_CANOPY_DETAIL || m == M_SINTRA_CANOPY) && size == 0.0 && foliage.x <= 0.03) {
              float exposed = 1.0 - smoothstep(0.0, 0.03, foliage.x);
              transformed = mix(branch, lsBareCrown(gl_VertexID, lsInstance.z), exposed);
              lsTreeAutumn = -1.0;
            }
          }
        }${forestCrowns ? `
        #ifdef USE_INSTANCING
          if ((m == M_CANOPY || m == M_CANOPY_DETAIL) && lsTreeAutumn >= 0.0) {
            vec3 centre = (modelMatrix * instanceMatrix * vec4(0.0, 0.74, 0.0, 1.0)).xyz;
            float range = distance(centre, cameraPosition);
            float blend = lsClumpDistance(range);
            float closure = lsInstance.w * lsMaquisClosure(range);
            // Close the distant envelope at its shoulder. Keep lobe spacing
            // in the original instance units as the envelope footprint grows.
            float envelope = 1.0 + 0.22 * closure;
            transformed.xz *= envelope;
            lsClump.xy = position.xz * envelope;
            vec2 shape = lsLobeShape[int(k)];
            float dome = lsClumpHeight(lsClumpOffset(lsClump.xy, shape.x, lsInstance.z));
            float width = sqrt(length(instanceMatrix[0].xz) * length(instanceMatrix[2].xz));
            float height = length(instanceMatrix[1].xyz);
            float relief = (dome - 0.55) * (shape.x * width / shape.y) / height;
            relief = mix(relief, relief * 0.35 + 0.21, closure);
            transformed.y += blend * smoothstep(0.53, 0.88, position.y) *
              (relief - 0.58 * (position.y - 0.82));
          }
        #endif` : ''}
        float live = 1.0;${forestCrowns ? `
        #ifdef USE_INSTANCING
          if (m == ${vineyardModelId}.0) {
            if (lsPart > 0.5) {
              lsVineState = lsVineSeason(lsSeason, treeSeasonSite(modelMatrix, TREE_INSTANCE_ROOT).xz);
              live = lsVineState.x;
              transformed.y = mix(0.48, position.y, live);
            }
            // One two-sided silhouette beyond the range of individual leaves.
            float range = distance((modelMatrix * instanceMatrix[3]).xyz, cameraPosition);
            if (range > 110.0 && (lsPart > 1.5 || (lsPart < 0.5 && lsLeaves(lsSeason) > 0.88))) {
              transformed = vec3(0.0);
            }
          }
        #endif` : ''}
        if (lsPart > 0.5 && (m == M_VINE || m == M_TRELLIS)) {
          lsVineState = lsVineSeason(lsSeason, treeSeasonSite(modelMatrix, TREE_INSTANCE_ROOT).xz);
          live = lsVineState.x;
        } else if (leafOut == 0.0 && lsPart > 0.5 && m == M_ORCHARD &&
          (k == C_ALMOND || k == C_PEAR || k == C_CHESTNUT || k == C_FIG)) {
          live = lsLeaves(lsSeason);
          if (k == C_ALMOND) live = max(live, lsAlmond(lsSeason) * 0.8);
        }
        if (m == M_ENFORCADO && lsPart > 0.5) live = lsLeaves(lsSeason);
        if (m == M_WHEAT_NEAR || m == M_WHEAT_BED || (m == M_CROP && k == C_WHEAT)) {
          vec4 stage = lsWheatStage(lsSeason, lsInstance.z);
          #ifdef USE_INSTANCING
            vec3 centre = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
            float rangeScale = ${forestCrowns ? 'm == M_WHEAT_BED ? lsInstance.w : 1.0' : '1.0'};
            float fade = 1.0 - smoothstep(${CEREAL.fadeStart}.0 * rangeScale,
              ${CEREAL.fadeEnd}.0 * rangeScale, distance(cameraPosition, centre));
            ${forestCrowns ? `if (m == M_WHEAT_BED) {
              float margin = lsWheatMargin(vec2(position.x, -position.z) * 0.5 + 0.5, lsClump);
              // Short, wind-leaning stalks in the thinning headland.
              vec2 lean = vec2(lsPart - 0.5, fract(lsPart * 3.17) - 0.5);
              transformed.xz += lean * (${CEREAL_LEAN} * transformed.y * margin * (1.0 - margin));
              transformed.y *= margin;
            }` : ''}
            transformed.y *= stage.x * fade;
            if (fade <= 0.0 || stage.x <= 0.001) transformed *= 0.0;
          #endif
          if (m == M_WHEAT_NEAR && lsPart > 0.5 &&
              (stage.w > 0.55 || (lsPart > 1.5 && lsSeason < 0.30))) transformed *= 0.0;
        } else if (m == M_STRAW_BALE) {
          if (!lsWheatBales(lsSeason, lsInstance.z)) transformed *= 0.0;
          #ifdef USE_INSTANCING
            vec3 centre = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
            float rangeScale = ${forestCrowns ? 'lsInstance.w' : '1.0'};
            transformed *= 1.0 - smoothstep(38.0 * rangeScale, ${CEREAL.fadeEnd}.0 * rangeScale,
              distance(cameraPosition, centre));
          #endif
        } else if (m == M_CROP || m == M_MAIZE_NEAR) {
          float planted = smoothstep(0.27, 0.50, lsSeason);
          if (k == C_RICE) planted = lsRiceCanopy(lsSeason);
          float cut = smoothstep(0.71, 0.84, lsSeason);
          transformed.y *= max(0.025, planted * (1.0 - cut * 0.86));
        } else if (m == M_SALT_MOUND) {
          transformed *= vec3(1.26, 1.63, 1.32) * (0.38 + 0.62 * lsSaltHarvest(lsSeason));
        } else if (m == M_ICE_PLANT && lsPart > 1.5) {
          float bloom = smoothstep(0.25, 0.35, lsSeason) * (1.0 - smoothstep(0.52, 0.63, lsSeason));
          if (bloom < 0.20 + lsInstance.z * 0.35) transformed *= 0.0;
        } else if (m == M_GRASS && k == 5.0) {
          transformed.x += 0.24 * position.y * position.y;
          transformed.z *= 1.25;
        } else if (lsPart > 1.5 && m == M_SCRUB) {
          float bloom = k >= 45.0 ? 1.0 : k == 3.0 ? lsHydrangea(lsSeason) :
            (k == 1.0 ? lsHarvest(lsSeason) : smoothstep(0.14, 0.22, lsSeason) * (1.0 - smoothstep(0.39, 0.52, lsSeason)));
          if (k == 0.0 || k == 4.0 || k == 6.0 || k == 7.0 || k == 8.0) bloom = 0.0;
          if (k == 9.0 || k == 10.0) transformed.y *= 0.78 + 0.44 * bloom;
          if (bloom < 0.08) transformed *= 0.0;
        } else if (live < 0.08) transformed *= 0.0;
      `);
    shader.fragmentShader = input + COVER_GLSL + MODEL_GLSL + GRANITE_SHAPE + SEASON + HALOPHYTE_GLSL +
      FIELD_NOISE + CORK_MARK + CROWN_GLSL + CROWN_DETAIL + (forestCrowns ? CLUMP_CROWNS + MAQUIS_LIGHT : '') +
      (forestCanopy ? FOREST_CANOPY_FRAGMENT_HEAD : '') + TOR_FRAGMENT + CROP_PIGMENTS + CEREAL_SEASON_GLSL + CEREAL_MARGIN_GLSL + CEREAL_CARD_GLSL + cropVaryings +
      'uniform float lsWet;\n' +
      shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>${forestCrowns ? `
        // Model and species are per-instance IDs. Recover the integer values
        // before selecting maquis shader paths after perspective interpolation.
        float m = lsInstance.w > 0.0 ? round(lsInstance.x) : lsInstance.x;
        float k = lsInstance.w > 0.0 ? round(lsInstance.y) : lsInstance.y;` : `
        float m = lsInstance.x, k = lsInstance.y;`}${forestCanopy ? FOREST_CANOPY_IDS : ''}
        // Interpolated instance IDs can be a few ulps from the integer.
        // Resolve the new finishes before selecting the pigment and light paths.
        bool chestnutDetail = abs(m - M_CHESTNUT_NEAR) < 0.001;
        if (chestnutDetail) {
          m = M_ORCHARD;
          k = C_CHESTNUT;
        }
        if (abs(m - M_MONTADO_OAK) < 0.001) {
          m = M_MONTADO_OAK;
          k = round(k);
        }
        if (abs(m - M_TEA_HEDGE) < 0.001) m = M_TEA_HEDGE;
        if (abs(m - M_WHEAT_NEAR) < 0.001 || abs(m - M_MAIZE_NEAR) < 0.001 ||
            abs(m - M_WHEAT_BED) < 0.001 || abs(m - M_STRAW_BALE) < 0.001) m = round(m);
        if (abs(m - M_POIO) < 0.001 || abs(m - M_POIO_WINDBREAK) < 0.001) {
          m = round(m);
          k = round(k);
        }
        if (abs(m - M_WALL_NEAR) < 0.001 || abs(m - M_WALL) < 0.001 ||
            abs(m - M_SCRUB) < 0.001 || abs(m - M_TRELLIS) < 0.001 || abs(m - M_EIRA) < 0.001 ||
            abs(m - M_ORCHARD) < 0.001 || abs(m - M_GREENHOUSE) < 0.001 ||
            abs(m - M_VINE) < 0.001 || abs(m - M_SALT_MOUND) < 0.001) {
          m = round(m);
          k = round(k);
        }
        float variation = m == M_BOARDWALK ? 0.54 : lsInstance.z;
        vec3 lsStoneWidth = fwidth(lsStone);
        float lsStoneFootprint = max(length(dFdx(lsStone)), length(dFdy(lsStone)));
        vec3 pigment = diffuseColor.rgb;
        float torRelief = 0.0;
        bool poioStone = m == M_POIO && lsPart < 0.5;${forestCrowns ? `
        bool bench = abs(m - M_TERRACE) < 0.001 && abs(k - C_TERRACE) < 0.001;
        if (abs(m - ${vineyardModelId}.0) < 0.001) {
          vec2 uv = lsStone.xy;
          if (lsPart < 0.5) {
            float post = abs(fract(uv.x / 2.4 + variation) - 0.5) * 2.4;
            float shoot = abs(fract(uv.x * 1.7 + 0.35 * uv.y) - 0.5);
            if (post > 0.038 && abs(uv.y - 0.65) > 0.026 && (uv.y < 0.65 || shoot > 0.023)) discard;
            pigment = vec3(0.122, 0.066, 0.031);
          } else {
            float mass = lsNoise(uv * vec2(2.4, 3.6) + variation * 13.0);
            float detail = 1.0 - smoothstep(0.025, 0.14, lsStoneFootprint);
            float leaves = mix(0.5, lsHash(floor(uv * 16.0 + 31.0 * variation)), detail);
            float edge = abs(uv.y - 0.87);
            if (edge > 0.32 + 0.19 * mass + 0.18 * (leaves - 0.5)) discard;
            pigment = lsVinePigment(vec3(0.094, 0.32, 0.037), lsVineState, 0.0) *
              (0.34 + 0.41 * mass + 0.42 * leaves);
          }
        } else if (bench) {
          if (lsPart > 0.5) {
            float grass = smoothstep(0.26, 0.72, lsNoise(lsStone.xz * 0.88 + variation * 11.0));
            pigment = mix(vec3(0.208, 0.145, 0.086), vec3(0.082, 0.112, 0.028), grass);
            pigment *= 0.43 + 0.57 * smoothstep(0.08, 0.43, abs(lsStone.z - 0.44));
          } else {
            // Thin offset courses of split schist, filtered at distance.
            vec2 block = vec2(lsStone.x * 2.8, lsStone.y * 8.0);
            block.x += variation + 0.5 * mod(floor(block.y), 2.0);
            vec2 seam = abs(fract(block) - 0.5);
            float joint = smoothstep(0.40, 0.50, max(seam.x, seam.y));
            float relief = 0.4 * (lsHash(floor(block)) - 0.5) - 0.44 * joint;
            pigment = mix(vec3(0.036, 0.024, 0.018), vec3(0.44, 0.363, 0.289), smoothstep(0.26, 0.41, lsTor.y)) * (0.79 + 0.38 * variation + relief * (1.0 - smoothstep(0.025, 0.11, lsStoneFootprint)));
          }
        } else` : ''}
        if (m == M_WALL || m == M_WALL_NEAR || (m == M_TERRACE && lsPart < 0.5) || m == M_BOULDER || poioStone) {
          if (k == 1.0) pigment *= vec3(0.71, 0.62, 0.48);
          if (k == 2.0) pigment *= m == M_WALL || m == M_WALL_NEAR
            ? vec3(0.23, 0.25, 0.25) : vec3(0.36, 0.39, 0.37);
          bool vesicular = poioStone || abs(k - ${VESICULAR_WALL}.0) < 0.001;
          if (vesicular) pigment *= poioStone ? vec3(0.32, 0.32, 0.29) : vec3(0.086, 0.094, 0.102);
          if (k == 3.0) pigment *= vec3(0.94, 0.86, 0.61);
          if (k == 4.0) pigment *= vec3(1.23, 1.16, 0.94);
          if (m == M_WALL || m == M_WALL_NEAR) {
            // Weathered schist, pale granite and dark island masonry share a damp footing.
            if (k == 3.0) pigment *= vec3(0.71, 0.64, 0.70);
            if (k == 0.0) pigment *= vec3(1.17, 1.20, 1.26);
            if (k == 2.0) pigment *= vec3(0.57, 0.60, 0.70);
            float crest = smoothstep(0.63, 0.82, lsStone.y);
            pigment *= 0.86 + 0.32 * variation + 0.29 * crest;
            float foot = 1.0 - smoothstep(0.03, 0.32, lsStone.y + 0.12 * variation);
            pigment *= mix(vec3(1.0), vec3(0.53, 0.63, 0.48), foot);
          }
          if (m == M_WALL_NEAR) {
            float grain = lsNoise(lsStone.xz * 31.0 + lsStone.y * 19.0);
            float porous = vesicular ? 0.64 + 0.56 * smoothstep(0.27, 0.64, grain) : 0.83 + grain * 0.30;
            pigment *= mix(1.0, porous, 1.0 - smoothstep(0.009, vesicular ? 0.056 : 0.033, lsStoneFootprint));
          } else if (m != M_BOULDER) {
            float courses = k == 1.0 || (m == M_WALL && k == 3.0) ? 9.0 : (poioStone ? 3.2 : 4.1);
            vec2 block = vec2(lsStone.x + lsStone.z * 0.69, lsStone.y) * vec2(3.0, courses);
            if (m == M_WALL) block.y += 0.23 * (lsNoise(block * 0.64 + variation) - 0.5);
            block.x += mod(floor(block.y), 2.0) * 0.5 + variation;
            if (vesicular) block += vec2(lsNoise(block * 0.84), lsNoise(block.yx + 23.0)) * 0.19;
            float joint = smoothstep(0.38, 0.49, max(abs(fract(block.x) - 0.5), abs(fract(block.y) - 0.5)));
            float grain = fract(sin(dot(floor(block), vec2(12.9898, 78.233))) * 43758.5453);
            vec2 width = vec2((lsStoneWidth.x + lsStoneWidth.z * 0.69) * 3.0, lsStoneWidth.y * courses);
            float stoneFilter = vesicular ? 1.0 - smoothstep(0.18, 0.94, length(width)) :
              1.0 - smoothstep(0.12, 0.65, length(width));
            float stone = vesicular ? 0.69 + grain * 0.54 - joint * 0.55 : 0.85 + grain * 0.30 - joint * 0.39;
            pigment *= mix(1.0, stone, stoneFilter);
          }
        } else if (m == M_EIRA && lsPart > 0.5) {
          vec2 scale = vec2(7.0) / vec2(8.0, 6.7);
          vec2 slabs = lsStone.xz * scale + vec2(3.5);
          slabs.x += 0.448 * mod(floor(slabs.y), 2.0);
          float seam = max(lsBand(slabs.x, lsStoneWidth.x * scale.x, 0.013),
                           lsBand(slabs.y, lsStoneWidth.z * scale.y, 0.013));
          if (lsPart > 1.5) {
            float joint = lsBand((lsStone.x + lsStone.z) * 1.68, lsStoneFootprint * 1.68, 0.024);
            pigment *= (0.84 + 0.23 * lsNoise(lsStone.xz * 5.2)) * (1.0 - 0.67 * joint);
          } else {
            pigment *= 1.0 - 0.43 * seam;
            if (k == 1.0) {
              float arc = length(lsStone.xz + vec2(2.4, -1.5));
              float sweep = lsBand(arc * 6.5 + 0.14 * variation, lsStoneFootprint * 6.5, 0.21);
              float dust = lsNoise(lsStone.xz * 0.83 + variation);
              pigment *= mix(vec3(0.64, 0.57, 0.53), vec3(1.20, 1.12, 0.97), dust) * (1.0 - 0.18 * sweep);
            }
          }
        } else if (m == M_GREENHOUSE && k == C_SALT) {
          bool end = abs(lsStone.x) > 2.598;
          float span = end ? lsStone.z : lsStone.x;
          float board = span * 5.3;
          float gap = lsBand(board, fwidth(board), 0.06);
          pigment = vec3(0.24, 0.127, 0.066) * (0.62 + 0.63 * lsHash(vec2(floor(board), variation)) - 0.47 * gap);
          if (lsStone.y < 0.44) pigment = vec3(0.27, 0.235, 0.19);
          if (abs(span) < 0.69 && lsStone.y < 1.97 && lsStone.y > 0.25) pigment *= 0.24;
          if (!end && lsStone.y > 2.08) pigment = vec3(0.39, 0.345, 0.296) * (1.0 - 0.26 * gap);
        } else if (m == M_GREENHOUSE) {
          float rib = lsBand(lsStone.x / 2.2, lsStoneWidth.x / 2.2, 0.027);
          float seam = lsBand(lsStone.z * 0.92, lsStoneWidth.z * 0.92, 0.012);
          float foot = smoothstep(0.04, 0.75, lsStone.y);
          pigment *= mix(vec3(0.28, 0.38, 0.26), vec3(1.01, 1.11, 1.17), foot) *
            (1.0 - 0.58 * rib - 0.22 * seam) * (0.86 + 0.24 * variation);
        } else if (m == M_POIO) {
          float row = lsBand(lsStone.z * 1.6, lsStoneWidth.z * 1.6, 0.25);
          vec3 plants = k == C_MADEIRA_BANANA_POIO ? vec3(0.091, 0.168, 0.036) : vec3(0.13, 0.211, 0.055);
          float bed = k == C_MADEIRA_POIO ? 0.25 + 0.36 * row : 0.16;
          pigment = mix(pigment * 0.74, plants, bed);
          pigment *= 0.85 + 0.29 * lsNoise(lsStone.xz * 6.0 + variation);
          float coping = 1.0 - smoothstep(0.33, 0.52 + lsStoneWidth.z * 0.4, lsStone.z);
          pigment = mix(pigment, vec3(0.043, 0.042, 0.039) * (0.67 + 0.66 * variation), coping);
        } else if (m == M_POIO_WINDBREAK && lsPart > 0.5) {
          float cane = lsBand(lsStone.x * 26.0 + lsStone.y * 1.1 + variation, lsStoneWidth.x * 26.0, 0.21);
          float weave = lsBand(lsStone.y * 8.0, lsStoneWidth.y * 8.0, 0.14);
          pigment *= 0.69 + 0.36 * cane + 0.19 * weave;
        } else if (m == M_TEA_HEDGE) {
          float foliage = lsCrownDetail(lsStone, lsStoneFootprint, variation);
          float leaves = lsNoise(lsStone.xz * 19.0 + lsStone.y * 13.0);
          pigment *= vec3(0.060, 0.146, 0.035) * foliage *
            mix(1.0, 0.72 + leaves * 0.46, 1.0 - smoothstep(0.015, 0.085, lsStoneFootprint));
        }
        bool granite = lsGraniteRock(m), monsantoTor = lsMonsantoTor(m);
        if (granite) {
          vec4 finish;
          if (monsantoTor) {
            finish = lsMonsantoTorFinish(lsStone, lsTor.y, variation, lsStoneFootprint, -lsPart, lsTor.x);
          } else if (lsUplandTor(m)) {
            bool tall = m == M_TOR_TALL || m == M_TOR_TALL_NEAR;
            bool whaleback = m == M_TOR_WHALEBACK || m == M_TOR_WHALEBACK_NEAR;
            float course = tall ? min(abs(lsTor.y - 0.374), abs(lsTor.y - 0.692)) : abs(lsTor.y - 0.526);
            float sheet = whaleback ? 0.0 : 0.57 * (1.0 - smoothstep(0.012, 0.046, course));
            finish = lsCorestoneFinish(lsStone, variation, lsStoneFootprint, max(sheet, -lsPart));
          } else {
            finish = lsTorFinish(lsStone, lsTor.y, variation, length(lsStoneWidth), false, lsTor.x);
          }
          pigment = finish.rgb;
          torRelief = finish.a;
        }
        if (m == M_WHEAT_BED) {
          vec4 stage = lsWheatStage(lsSeason, variation);
          float margin = ${forestCrowns ? 'lsWheatMargin(vec2(lsStone.x, -lsStone.z) * 0.5 + 0.5, lsClump)' : '1.0'};
          float coverage = lsWheatCard(vColor.rg, fract(variation + lsPart), stage.w, margin);
          if (margin <= 0.0 || coverage < 0.20) discard;
          vec3 straw = lsWheatPigment(stage.y);
          vec3 verge = mix(straw * 0.80, vec3(0.25, 0.24, 0.092), 0.42 * lsPart);
          pigment = mix(verge, straw, margin) * (0.78 + 0.23 * vColor.g + 0.11 * coverage);
        } else if (m == M_STRAW_BALE) {
          vec2 straw = lsPart > 0.5
            ? vec2(length(lsStone.yz - vec2(0.61, 0.0)) * 62.0, lsStone.z * 16.0)
            : lsStone.xy * vec2(19.0, 96.0);
          float strand = mix(lsNoise(straw), 0.5, smoothstep(0.35, 1.2, length(fwidth(straw))));
          float tie = lsPart < 0.5 ? lsBand(abs(lsStone.x) / 0.64 - 0.49, lsStoneFootprint / 0.64, 0.013) : 0.0;
          pigment *= (0.83 + 0.31 * strand) * (1.0 - 0.29 * tie);
        } else if (m == M_WHEAT_NEAR) {
          vec4 stage = lsWheatStage(lsSeason, variation);
          vec3 straw = lsPart > 1.5 ? vec3(1.0, 0.64, 0.28) : vec3(0.92, 0.56, 0.22);
          pigment *= mix(vec3(1.0), straw * 2.2, stage.y);
        }
        if (lsPart > 0.5 && (m == M_CROP || m == M_MAIZE_NEAR)) {
          float ripen = smoothstep(0.56, 0.76, lsSeason);
          if (abs(k - C_WHEAT) < 0.001) pigment = lsWheatPigment(lsWheatStage(lsSeason, variation).y);
          if (k == C_RICE) {
            ripen = smoothstep(0.65, 0.77, lsSeason) * 0.82;
            pigment = mix(pigment, vec3(0.116, 0.29, 0.036), 0.76);
          }
          if (abs(k - C_WHEAT) >= 0.001) pigment = mix(pigment, vec3(0.55, 0.37, 0.115), ripen);
        }
        if (lsPart > 0.5 && m == M_ORCHARD) {
          float crownLight = 0.52 + 0.58 * lsTor.y + 0.25 * variation;
          if (k == C_OLIVE) pigment = mix(pigment, vec3(0.23, 0.295, 0.195), 0.68) * crownLight;
          if (k == ${CHERRY}.0) {
            float blossom = smoothstep(0.18, 0.23, lsSeason) * (1.0 - smoothstep(0.26, 0.32, lsSeason));
            float petals = lsStoneFootprint >= 0.26 ? 0.55 : lsNoise(lsStone.xz * 5.4 + lsStone.y * 3.5 + variation);
            petals = mix(petals, 0.55, smoothstep(0.03, 0.26, lsStoneFootprint));
            pigment = mix(pigment * vec3(0.72, 0.96, 0.55), vec3(0.98, 0.80, 0.79),
              blossom * smoothstep(0.18, 0.62, petals)) * crownLight;
          }
          if (k == C_PEAR || k == C_CHESTNUT) {
            float dapples = lsStoneFootprint >= 0.37 ? 0.5 : lsNoise(lsStone.xz * 2.8 + lsStone.y * 1.93);
            float light = mix(dapples, 0.5, smoothstep(0.05, 0.37, lsStoneFootprint));
            pigment *= (k == C_PEAR ? vec3(0.80, 1.08, 0.53) : vec3(0.69, 0.92, 0.57))
              * (0.50 + light) * crownLight;
          }
          if (k == C_ALMOND) pigment = lsAlmondPigment(pigment);
          if (k == C_ORANGE) {
            // Glossy dark foliage, scattered winter fruit and spring bloom.
            pigment *= vec3(0.38, 0.74, 0.61) * (0.65 + 0.55 * lsTor.y + 0.23 * variation);
            float bloom = lsOrangeBlossom(lsSeason);
            float fruit = smoothstep(0.24, 0.35, abs(lsSeason - 0.52));
            if (lsStoneFootprint < 0.14 && bloom + fruit > 0.0) {
              // Reuse flowering sites for winter fruit, with one spatial hash.
              vec3 cell = lsStone * 6.4 + variation;
              vec3 offset = fract(cell) - 0.5;
              float dots = step(0.84, lsHash(floor(cell.xy) + floor(cell.z) * 7.0));
              dots *= 1.0 - smoothstep(0.07, 0.19, dot(offset, offset));
              vec3 tint = mix(vec3(1.0, 0.28, 0.008), vec3(0.88, 0.84, 0.70), bloom);
              pigment = mix(pigment, tint, dots * max(bloom, fruit) *
                (1.0 - smoothstep(0.03, 0.14, lsStoneFootprint)));
            }
          }
          if (chestnutDetail) pigment *= vec3(0.102, 0.154, 0.066);
          if (k == C_CHESTNUT || k == C_PEAR || k == C_FIG) {
            pigment = lsOrchardPigment(pigment, lsTreeAutumn, variation);
          }
          if (chestnutDetail) {
            float underside = 1.0 - smoothstep(0.42, 0.79, lsTor.y);
            pigment *= mix(vec3(1.0), vec3(0.33, 0.39, 0.47), underside);
          }
        }
        if (lsPart > 0.5 && abs(m - M_CYPRESS) < 0.001 && abs(k - ${POPLAR}.0) < 0.001) {
          float clusters = lsNoise(lsStone.xy * vec2(2.4, 1.65) + lsStone.z + variation);
          pigment = vec3(0.122, 0.245, 0.053) * (0.56 + 0.60 * lsTor.y + 0.25 * variation) *
            mix(0.43 + 1.1 * clusters, 1.0, smoothstep(0.17, 0.55, lsStoneFootprint));
        }
        if (lsPart > 0.5 && abs(m - M_TALL_TREE) < 0.001 && abs(k - ${WILLOW}.0) < 0.001)
          pigment = vec3(0.18, 0.29, 0.119) * (0.52 + 0.74 * lsTor.y + 0.31 * variation);
        if (m != M_ORCHARD && lsTreeAutumn > 0.0) {
          vec3 amber = mix(vec3(0.34, 0.115, 0.021), vec3(0.42, 0.24, 0.054), variation);
          pigment = mix(pigment, amber, lsTreeAutumn * 0.83);
        }
        if (lsPart > 0.5 && (m == M_VINE || m == M_TRELLIS)) {
          pigment = lsVinePigment(pigment, lsVineState, 0.0);
          if (k == C_TRELLIS || k == C_VINE) {
            float leaf = lsNoise(lsStone.xy * vec2(5.1, 7.2) + lsStone.z * 3.2 + variation);
            float relief = mix(leaf, 0.5, smoothstep(0.04, 0.21, lsStoneFootprint));
            pigment *= (0.39 + 0.91 * relief + 0.26 * variation) *
              (k == C_TRELLIS ? vec3(0.66, 0.91, 0.71) : vec3(0.91, 1.07, 0.78));
          }
        } else if (m == M_SALT_MOUND) {
          float rake = lsBand(lsStone.y * 8.0 + 0.26 * lsStone.x, lsStoneFootprint * 8.0, 0.12);
          pigment = vec3(1.16, 1.15, 1.12) * (1.0 - 0.10 * rake);
        } else if (lsPart < 0.5 && abs(m - M_TRELLIS) < 0.001 && abs(k - C_MADEIRA_VINE_POIO) < 0.001) {
          pigment *= vec3(0.49, 0.45, 0.37);
        } else if (m == M_ENFORCADO && lsPart > 3.5) {
          pigment = mix(pigment, vec3(0.46, 0.17, 0.046), lsAutumn(lsSeason) * 0.72);
        }
        if ((m == M_OAK || m == M_MONTADO_OAK) && lsPart > 2.5 && (k == 1.0 || k == 2.0)) {
          pigment = k < 1.5 ? vec3(0.33, 0.098, 0.045) : vec3(0.19, 0.083, 0.047);
          pigment = mix(pigment, vec3(0.82, 0.79, 0.67), lsCorkMark(lsStone, lsStoneWidth, variation));
        }
        if (m == M_MONTADO_OAK && lsPart > 0.5 && lsPart < 1.5) {
          pigment *= mix(vec3(0.055, 0.094, 0.064), vec3(0.127, 0.174, 0.064), step(0.5, k)) * (0.80 + 0.39 * variation);
        }
        if (m == M_EUCALYPTUS && lsPart > 2.5) {
          float ribbon = fract((lsStone.x + lsStone.z) * 17.0 + 0.28 * sin(lsStone.y * 1.9 + variation * 9.0));
          float peel = smoothstep(0.17, 0.24, ribbon) * (1.0 - smoothstep(0.44, 0.51, ribbon));
          peel *= smoothstep(0.26, 0.58, sin(lsStone.y * 0.85 + variation * 7.0));
          peel *= 1.0 - smoothstep(0.025, 0.10, length(lsStoneWidth.xz));
          pigment = mix(pigment, vec3(0.32, 0.18, 0.105), peel * 0.85);
        }
        bool crown = lsCrownFoliage(m, lsPart);
        float lsCrownPixel = length(lsStoneWidth);${forestCanopy ? `
        // The clumped stand crowns carry their own leaf grain.
        if (lsForestCanopy > 0.5) lsCrownPixel = max(lsCrownPixel, 0.12);` : ''}${forestCrowns ? `
        bool clump = (m == M_CANOPY || m == M_CANOPY_DETAIL) && lsTreeAutumn >= 0.0;${forestCanopy ? `
        // The leaf-clump stand crowns replace the plantation lobe shading (maquis keeps it).
        if (lsForestCanopy > 0.5 && lsInstance.w <= 0.0) clump = false;` : ''}
        vec3 clumpNormal = vec3(0.0);
        float clumpWeight = 0.0;
        float maquis = crown && lsTreeAutumn >= 0.0 ? lsInstance.w * lsMaquisSun() : 0.0;` : ''}
        if (lsTreeAutumn < 0.0) pigment = vec3(0.115, 0.081, 0.052) * (0.86 + variation * 0.28);${forestCrowns ? `
        else if (clump) {
          float footprint = max(length(dFdx(lsClump.xy)), length(dFdy(lsClump.xy)));
          float resolved = 1.0 - smoothstep(0.52, 1.15, footprint / lsLobeShape[int(k)].x);
          clumpWeight = resolved * lsClumpDistance(length(vViewPosition));
          vec4 lobe = lsClumpCrown(lsClump.xy, k, variation, footprint, lsInstance.w);
          float saddle = mix(lobe.w, 0.16 + 0.76 * lobe.w, maquis);
          // Fully resolved plantation lobes have no contribution from
          // individual leaves. Skip their trigonometric shading at range.
          pigment *= clumpWeight >= 1.0 ? saddle :
            mix(lsCrownDetail(lsStone, lsCrownPixel, variation), saddle, clumpWeight);
          vec2 basis = lsClump.zw;
          vec3 facing = vec3(dot(vec2(basis.x, -basis.y), lobe.xz), lobe.y, dot(basis.yx, lobe.xz));
          clumpNormal = mat3(viewMatrix) * facing;
        }` : '\n       '} else if (crown || (m == M_MONTADO_OAK || chestnutDetail) && lsPart > 0.5 && lsPart < 1.5) {
          pigment *= lsCrownDetail(lsStone, lsCrownPixel, variation);
        }
        if (m == M_SCRUB && k == 3.0) {
          float tips = smoothstep(0.18, 1.16, lsStone.y + 0.27 * variation);
          vec3 foliage = mix(vec3(0.028, 0.063, 0.019), vec3(0.084, 0.179, 0.041), tips);
          float florets = 0.5;
          if (lsStoneFootprint < 0.13) {
            vec2 floretUV = lsStone.xz * 11.0 + lsStone.y * vec2(7.0, -9.0) + variation;
            florets = mix(lsNoise(floretUV), 0.5, smoothstep(0.03, 0.13, lsStoneFootprint));
          }
          pigment = foliage * (0.63 + 0.68 * florets + 0.15 * variation);
          if (lsPart > 1.5) {
            vec3 flower = mix(vec3(0.19, 0.42, 0.98), vec3(0.68, 0.47, 0.91), variation);
            pigment = mix(pigment, flower * (0.50 + florets), smoothstep(0.25, 0.54, florets));
          }
        }
        if (m == M_SCRUB && k >= 4.0 && lsPart < 1.5) {
          pigment *= k == 4.0 ? vec3(0.56, 0.83, 0.79) : vec3(0.85, 0.92, 0.55);
        }
        if (lsPart > 1.5 && m == M_SCRUB && k != 3.0) {
          pigment = k == 1.0 ? vec3(0.42, 0.16, 0.30) : vec3(0.77, 0.54, 0.075);
        }
        if (k >= 45.0 && m == M_SCRUB) {
          pigment = lsPart < 1.5 ? vec3(0.037, 0.164, 0.046) :
            k == 45.0 ? vec3(0.98, 0.068, 0.23) : k == 46.0 ? vec3(1.0, 0.36, 0.045) : vec3(1.0, 0.89, 0.69);
        }
        if (k >= 45.0 && lsPart > 0.5 && (m == M_OAK || m == M_TALL_TREE || m == M_PINE || m == M_CYPRESS))
          pigment = k == 49.0 ? vec3(0.193, 0.059, 0.047) :
            mix(vec3(0.027, 0.113, 0.068), vec3(0.193, 0.31, 0.052), (k - 45.0) * 0.28 + variation * 0.16);
        if (m == M_GRASS && k == 5.0) {
          float blade = smoothstep(0.04, 0.98, lsStone.y + 0.27 * variation);
          pigment = mix(vec3(0.065, 0.111, 0.032), vec3(0.65, 0.562, 0.23), blade);
        }
        if (m == M_SCRUB && k == 7.0)
          pigment = mix(vec3(0.019, 0.062, 0.022), vec3(0.082, 0.177, 0.032), smoothstep(0.08, 0.56, lsStone.y));
        if (m == M_SCRUB && k == 6.0)
          pigment = mix(vec3(0.032, 0.068, 0.024), lsHalophytes(variation, lsSeason),
            smoothstep(0.12, 0.74, lsStone.y)) * (0.84 + 0.38 * variation);
        if (abs(m - M_TERRACE) < 0.001 && abs(k - 50.0) < 0.001)
          pigment = lsPart < 0.5 ? vec3(0.071, 0.092, 0.029) :
            mix(vec3(0.058, 0.134, 0.026), vec3(0.156, 0.245, 0.053), lsNoise(lsStone.xz * 0.74));
        if (m == M_SCRUB && k >= 8.0 && k <= 10.0) {
          pigment = k == 8.0 ? vec3(0.046, 0.114, 0.088) :
            k == 9.0 ? vec3(0.117, 0.088, 0.057) : vec3(0.086, 0.125, 0.031);
          if (lsPart > 1.5) pigment = k == 9.0 ? vec3(0.61, 0.177, 0.38) : vec3(1.0, 0.63, 0.018);
        }
        if (m == M_WALL && k == 51.0)
          pigment = vec3(0.29, 0.223, 0.149) * (0.62 + 0.55 * lsNoise(lsStone.xz * 1.7) + 0.20 * lsTor.y);
        bool halophyte = m == M_GRASS && k == ${HALOPHYTE_VARIANT}.0;
        if (halophyte) {
          pigment = lsHalophytes(variation, lsSeason) * (0.74 + 0.26 * clamp(lsStone.y * 4.0, 0.0, 1.0));
        }
${forestCanopy ? FOREST_CANOPY_SURFACE : ''}
        diffuseColor.rgb = pigment * (crown || halophyte ? 1.0 : 0.79 + variation * 0.36) *
          (1.0 - clamp(lsWet, 0.0, 1.0) * 0.13);
      `).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (m == M_WHEAT_BED) normal = normalize(mix(normal, mat3(viewMatrix)[1], 0.78));
        if (lsTreeAutumn < 0.0) normal = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))) * faceDirection;${forestCrowns ? `
        if (clumpWeight > 0.0) normal = normalize(mix(normal, clumpNormal, clumpWeight * 0.82));${forestCanopy ? FOREST_CANOPY_NORMAL : ''}
        if (maquis > 0.0) {
          float wrap = clump ? mix(clumpWeight, 1.0, lsMaquisClosure(length(vViewPosition))) : 1.0;
          normal = lsMaquisWrap(normal, mat3(viewMatrix) * lsSunDirection, maquis * wrap);
        }` : ''}
        if (monsantoTor) {
          vec3 facet = cross(dFdx(-vViewPosition), dFdy(-vViewPosition));
          if (dot(facet, facet) > 0.00000001) {
            normal = normalize(mix(normal, normalize(facet) * faceDirection, mix(0.28, 0.18, lsTor.x)));
          }
        }
        if (granite && lsTor.x > 0.0) {
          vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
          vec3 u = cross(dy, normal), v = cross(normal, dx);
          float determinant = dot(dx, u) * faceDirection;
          vec3 relief = dFdx(torRelief) * u + dFdy(torRelief) * v;
          if (abs(determinant) > 0.000001 && lsTor.x > 0.0) {
            normal = normalize(abs(determinant) * normal - sign(determinant) * relief);
          }
        }`);
    if (forestCanopy) shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>',
      '#include <lights_fragment_end>\n' + FOREST_CANOPY_LIGHT);
    if (forestCrowns) shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        // Constrain the combined diffuse and specular highlight before aerial perspective.
        if (chestnutDetail && lsPart > 0.5 && lsPart < 1.5) {
          float crownUp = dot(normal, mat3(viewMatrix)[1]);
          outgoingLight -= 0.82 * reflectedLight.directSpecular;
          outgoingLight *= mix(0.26, 1.0, smoothstep(-0.25, 0.30, crownUp));
        }
        if (maquis > 0.0) {
          vec3 shaded = lsMaquisHighlight(outgoingLight, lsCrownBase);
          if (clump) {
            float exposure = dot(shaded, lsMaquisLuma) / max(dot(lsCrownBase, lsMaquisLuma), 0.0001);
            float backlight = 1.0 - smoothstep(-0.4, 0.15,
              dot(normalize(vViewPosition), mat3(viewMatrix) * lsSunDirection));
            // Retain shadows in the joined saddles and soften the exposed shoulder.
            float fill = mix(0.54, 0.96, smoothstep(0.20, 1.03, exposure));
            shaded *= mix(mix(1.0, fill, backlight), 0.62, lsMaquisClosure(length(vViewPosition)));
          }
          outgoingLight = mix(outgoingLight, shaded, maquis);
        }
        #include <opaque_fragment>
      `);
    patchSnowSurface(shader, snow, { conifer: SNOW_CONIFERS });
  };
  return material;
}
