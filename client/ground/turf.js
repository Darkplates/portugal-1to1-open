import { AREA, LC, ZONE } from '../../shared/enums.js';
import { COVER_DETAIL } from '../landscape/cover-filter.js';
import { CEREAL } from '../landscape/cereal.js';
import { TERRACE_RISE } from '../landscape/fields.js';
import { mappedGrass, nonTurfSports } from './turf-sources.js';
import { rasterRings } from './urban-cover.js';
import { GRASS_TONE_GLSL, GRASS_TONE_PERIOD } from './grass-tone.js';
import { contains, ringBounds } from './water-footprint.js';

// PTT1 discards the surface tag of natural=beach. This inland bathing
// lawn is explicitly surface=grass in the source feature shard.
const janeiroBeach = 372291352;
const lawns = new Set([1194682715, 1194682716, 1194682717, -13137984,
  449874295, 449874298, 449874299]);
export const WORN_PATH = 16;

export function parkPathCover(tile) {
  const areas = [];
  for (const { cls, rings } of tile.areas ?? []) {
    if (cls !== AREA.PARK && cls !== AREA.GARDEN && cls !== AREA.GRASS) continue;
    const bounds = ringBounds(rings);
    if (bounds) areas.push({ ...bounds, rings });
  }
  return points => areas.some(area => points.some(({ x, y }) => contains(area, x, y)));
}

function hasId(ordered, id) {
  let low = 0, high = ordered.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (ordered[middle] < id) low = middle + 1;
    else high = middle;
  }
  return ordered[low] === id;
}

export function managedPitch(area) {
  return area.cls === AREA.PITCH && !hasId(nonTurfSports, area.id);
}

export function managedTurfVertices(tile, positions, visibleCover) {
  const { size, landcover } = tile;
  const areas = tile.areas?.filter(area => area.rings?.length &&
    (area.cls === AREA.GARDEN || area.cls === AREA.GRASS && hasId(mappedGrass, area.id) || managedPitch(area)));
  if (!areas?.length || !landcover?.n) return;
  const { n } = landcover, step = size / n;
  const m = new Uint8Array(n * n);
  for (const area of areas) rasterRings(area.rings, m, n, step, 1);
  for (const area of tile.areas) {
    if (area.cls === AREA.PITCH && !managedPitch(area)) rasterRings(area.rings, m, n, step, 0);
  }
  const cells = n / size;
  let result;
  for (let i = 0; i < positions.length / 3; i++) {
    const x = Math.min(n - 1, Math.max(0, Math.floor(positions[3 * i] * cells)));
    const y = Math.min(n - 1, Math.max(0, Math.floor(-positions[3 * i + 2] * cells)));
    const index = y * n + x;
    const kind = visibleCover?.[index];
    // Park cells already opt in through the terrain cover shader. The
    // additional stream is only useful where the grass area supplies new
    // management evidence.
    if (!m[index] || (kind !== undefined && kind !== LC.GRASS && kind !== LC.SPORTS && kind !== LC.DEFAULT)) continue;
    (result ??= new Uint8Array(positions.length / 3))[i] = 1;
  }
  return result;
}

export function turfArea(tile, area) {
  if (tile.zone !== ZONE.MAINLAND) return 0;
  if (area.cls === AREA.BEACH && area.id === janeiroBeach) return 1;
  return area.cls === AREA.GRASS && lawns.has(area.id) ? 2 : 0;
}

export function turfLandcover(tile, source) {
  if (tile.zone !== ZONE.MAINLAND || !source?.cls?.includes(LC.SAND)) return source;
  const { n, cls } = source;
  const step = tile.size / n;
  let patched;
  for (const area of tile.areas ?? []) {
    if (turfArea(tile, area) !== 1) continue;
    const bounds = ringBounds(area.rings);
    if (!bounds) continue;
    const shape = { ...bounds, rings: area.rings };
    const west = Math.max(0, Math.ceil(bounds.west / step - 0.5));
    const east = Math.min(n - 1, Math.floor(bounds.east / step - 0.5));
    const south = Math.max(0, Math.ceil(bounds.south / step - 0.5));
    const north = Math.min(n - 1, Math.floor(bounds.north / step - 0.5));
    for (let y = south; y <= north; y++) for (let x = west; x <= east; x++) {
      const i = y * n + x;
      if (cls[i] !== LC.SAND || !contains(shape, (x + 0.5) * step, (y + 0.5) * step)) continue;
      (patched ??= cls.slice())[i] = LC.GRASS;
    }
  }
  return patched ? { n, cls: patched } : source;
}

// uTurfTone: lawn tone shared with the grass blades, set on High/Ultra.
export const TURF_GLSL = /* glsl */ `
uniform float uTurfTone;
${GRASS_TONE_GLSL}// All frequencies use native zone metres. Independent rotated scales
// prevent a tile-sized repeat. High frequencies converge before aliasing.
float turfNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 t = smoothstep(vec2(0.0), vec2(1.0), fract(p));
  return mix(mix(turfHash(i), turfHash(i + vec2(1.0, 0.0)), t.x),
    mix(turfHash(i + vec2(0.0, 1.0)), turfHash(i + 1.0), t.x), t.y);
}
vec3 turfColour(vec3 base, vec2 origin, vec2 local, float footprint, float slope, float wet, float dry, float lawn) {
  vec2 p = origin + local;
  if (lawn > 0.99) {
    float zones = turfNoise(p / 24.0 + vec2(31.7, 11.4)) - 0.5;
    float tufts = (turfNoise(vec2(p.x + p.y, p.y - p.x) / 3.96 + 8.3) - 0.5) *
      (1.0 - smoothstep(0.62, 2.4, footprint));
    if (uTurfTone > 0.5) base = gtTone(base, gtField(mod(origin, ${GRASS_TONE_PERIOD}.0) + local));
    return base * (1.0 + 0.09 * zones + 0.12 * tufts);
  }
  float broad = turfNoise(p * 0.014 + vec2(17.2, 9.1));
  float hollow = clamp(0.24 + wet * 0.65 + 0.66 * broad - slope * 2.8, 0.0, 1.0);
  float dormant = dry * (1.0 - hollow * 0.51) * (1.0 - lawn);
  vec3 turf = mix(base, vec3(0.093, 0.166, 0.046), 0.36 * hollow * (1.0 - lawn));
  turf = mix(turf, vec3(0.43, 0.316, 0.128), dormant * 0.64);
  float clumpFade = 1.0 - smoothstep(0.44, 2.45, footprint);
  if (clumpFade > 0.0) {
    vec2 q = mat2(0.8, 0.6, -0.6, 0.8) * p;
    float clump = turfNoise(q * 0.92 + vec2(broad * 1.15, 2.1));
    float bare = smoothstep(0.59, 0.86, clump + dormant * 0.20 + slope * 0.12 - hollow * 0.14);
    vec3 soil = mix(vec3(0.166, 0.119, 0.077), vec3(0.294, 0.217, 0.129), dormant);
    turf = mix(turf * (1.0 + mix(0.35, 0.10, lawn) * (clump - 0.5) * clumpFade),
      soil, bare * clumpFade * 0.66 * (1.0 - lawn));
  }
  float bladeFade = 1.0 - smoothstep(0.005, 0.056, footprint);
  if (bladeFade > 0.0) {
    const mat2 lattice = mat2(23.0, 5.0, -4.0, 13.0);
    vec2 q = lattice * local;
    // Keep the millimetre-scale fraction in tile-local precision. Integer
    // tile origins and the integer lattice share the same cell at a seam.
    float seed = turfHash(floor(q) + lattice * origin);
    vec2 f = fract(q);
    float lengthSeed = fract(seed * 19.71 + 0.31);
    vec2 d = f - vec2(0.20 + 0.60 * seed, 0.15 + 0.70 * lengthSeed);
    float bend = d.y * (seed - 0.5) * 0.81;
    float width = mix(0.075, 0.18, seed);
    float length = mix(0.14, 0.35, lengthSeed);
    float blade = (1.0 - smoothstep(0.32, 1.0, abs(d.x - bend) / width)) *
      (1.0 - smoothstep(0.19, 1.0, abs(d.y) / length)) * smoothstep(0.12, 0.45, seed);
    vec2 margin = min(f, 1.0 - f);
    blade *= smoothstep(0.0, 0.065, min(margin.x, margin.y));
    turf *= 1.0 + bladeFade * ((0.23 + 0.47 * seed) * blade - 0.08);
  }
  return turf * (1.0 + mix(0.36, 0.08, lawn) * (broad - 0.5));
}
`;

export const TERRAIN_TURF_GLSL = /* glsl */ `
varying float vGroundManagedTurf;
float turfHash(vec2 p) { return lsHash(p); }
${TURF_GLSL}
vec4 groundTurfCell() {
  ivec2 maskSize = textureSize(lsMask, 0);
  vec2 uv = clamp(lsGround.xy / lsTile.z, 0.0, 1.0);
  if (maskSize.y != maskSize.x)
    uv.y = min(uv.y * float(maskSize.x), float(maskSize.x) - 0.5) / float(maskSize.y);
  return texture2D(lsMask, uv);
}
void groundTerrainTurf(inout vec3 colour, vec3 bitmap, vec3 cover, float weight) {
  float footprint = max(length(dFdx(lsGround.xy)), length(dFdy(lsGround.xy)));
  if (weight <= 0.0) return;
  if (cover.x == C_PINE && lsTile.w == B_BEIRAS && lsZone == 0.0) {
    // At Janeiro de Baixo the coarsely inferred pine planting gap colours
    // the schist-village foreground as exposed ochre plantation soil.
    // Retain the pine canopy and the lighter gap but use grey-brown
    // weathered schist on this short reach.
    vec2 offset = lsTile.xy + lsGround.xy - vec2(28279.87, 42100.28);
    float reach = 1.0 - smoothstep(32.0, 76.0, length(offset));
    float ochre = smoothstep(0.026, 0.105, colour.r - colour.g);
    float muted = dot(colour, vec3(0.2126, 0.7152, 0.0722));
    colour = mix(colour, muted * vec3(1.05, 0.98, 0.87), weight * reach * ochre * 0.91);
    return;
  }
  bool lawn = cover.x == -${COVER_DETAIL.LAWN}.0;
  bool scrub = cover.x == C_SCRUB;
  bool pasture = cover.x == C_GRASS || cover.x == C_MONTADO || cover.x == C_HOLM_OAK || cover.x == C_MARSH;
  vec2 groundPoint = lsTile.xy + lsGround.xy;
  if (lsMaskEnabled > 0.5 && (cover.x == C_GRASS || (cover.x == C_NONE && vGroundManagedTurf >= 0.5))) {
    float lc = round(groundTurfCell().r * 255.0);
    if (lc == ${LC.PARK}.0) lawn = true;
    else if (vGroundManagedTurf >= 0.5 && (lc == ${LC.GRASS}.0 || lc == ${LC.SPORTS}.0 || lc == ${LC.DEFAULT}.0)) {
      lawn = true;
      // The unplanted bitmap records the mapped lawn independently of the
      // rural grass palette applied by Landscape to unmapped/turf cells.
      colour = mix(colour, bitmap, weight * 0.85);
    }
  }
  bool vineyard = cover.x == C_VINE || cover.x == C_TRELLIS || cover.x == C_TERRACE;
  bool cultivated = vineyard || cover.x == C_CORN || cover.x == C_WHEAT;
  if (cultivated && footprint < 1.15) {
    // Retain the parcel rows already supplied by Landscape. The extra relief
    // darkens worked soil on the existing axis, chiefly between the foliage.
    vec4 field = groundTurfCell();
    float angle = field.b * 3.14159265;
    vec2 axis = vec2(-sin(angle), cos(angle));
    float width = cover.x == C_WHEAT ? ${CEREAL.drill} : max(0.35, lsSpacing(cover.x));
    float station = dot(lsTile.xy + lsGround.xy, axis) / width - field.a;
    if (cover.x == C_TERRACE) station = lsGround.z / ${TERRACE_RISE}.0;
    float furrow = lsBand(station + 0.33, footprint / width, 0.12);
    float fine = turfNoise((lsTile.xy + lsGround.xy) * vec2(2.4, 1.7));
    colour *= 1.0 + weight * (0.18 * (fine - 0.5) - 0.18 * furrow) *
      (1.0 - smoothstep(0.35, 1.15, footprint));
    return;
  }
  if (!pasture && !lawn && !scrub) return;
  bool highland = lsZone == 0.0 && (lsTile.w == B_MINHO || lsTile.w == B_TRAS_OS_MONTES ||
    (lsGround.z >= 650.0 && (lsTile.w == B_BEIRAS || lsTile.w == B_DOURO)));
  if (!lawn && highland && cover.x == C_GRASS) {
    float exposed = smoothstep(0.13, 0.58, max(cover.y, lsSlope * 1.7));
    float lateSummer = smoothstep(0.63, 0.70, lsSeason) * (1.0 - smoothstep(0.73, 0.79, lsSeason));
    float clumps = turfNoise(groundPoint * 0.12);
    vec3 meadow = mix(vec3(0.14, 0.235, 0.079), vec3(0.23, 0.335, 0.115), clumps);
    meadow = mix(meadow, vec3(0.36, 0.296, 0.127), lateSummer * 0.66);
    meadow = turfColour(meadow, lsTile.xy, lsGround.xy, footprint, lsSlope, lsWet, lateSummer * 0.16, 0.84);
    colour = mix(colour, meadow, weight * (1.0 - exposed) * 0.88);
    return;
  }
  bool cool = lsTile.w == B_MINHO || lsTile.w == B_AZORES || lsTile.w == B_MADEIRA ||
    lsTile.w == B_TRAS_OS_MONTES || lsGround.z >= 650.0;
  bool south = lsTile.w == B_ALENTEJO || lsTile.w == B_ALGARVE;
  float earlySummer = smoothstep(0.32, 0.48, lsSeason) * (1.0 - smoothstep(0.68, 0.81, lsSeason));
  float aridity = pasture && !lawn && !cool && cover.x != C_MARSH
    ? max(cover.z, earlySummer * (south ? 0.91 : 0.42)) : 0.0;
  float damp = max(lsWet, cover.x == C_MARSH ? 0.8 : 0.0);
  float grass = weight * (1.0 - smoothstep(0.14, 0.73, cover.y)) * (scrub ? 0.43 : 1.0);
  if (grass > 0.0)
    colour = mix(colour, turfColour(colour, lsTile.xy, lsGround.xy, footprint, lsSlope, damp, aridity, float(lawn)), grass);
}
`;

export function patchTerrainTurf(shader, settled = false) {
  const weight = settled ? '(1.0 - groundFrontage) * (1.0 - lsGraniteWeight)' : '1.0 - lsGraniteWeight';
  shader.vertexShader = 'attribute float aGroundManagedTurf;\nvarying float vGroundManagedTurf;\n' +
    shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vGroundManagedTurf = aGroundManagedTurf;`);
  shader.fragmentShader = shader.fragmentShader
    // Managed lawn gets its pigment below. Skip Landscape's triplanar fine
    // colour and normal relief on the same category, leaving rural cover alone.
    .replace('if (kind < 0.0 && (!(soil || lawn)', 'if (lawn) return 0.0;\n  if (kind < 0.0 && (!(soil || lawn)')
    .replace('void main()', `${TERRAIN_TURF_GLSL}\nvoid main()`)
    // Apply after the Landscape near-normal pass and before MeshStandard
    // copies diffuseColor into the physical material for lighting.
    .replace('#include <emissivemap_fragment>', `
      groundTerrainTurf(diffuseColor.rgb, lsBitmapAlbedo, lsDetailCover, ${weight});
      #include <emissivemap_fragment>
    `);
}
