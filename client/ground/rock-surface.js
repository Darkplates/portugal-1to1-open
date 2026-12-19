import { ZONE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { groundNoise, smoothstep } from './noise.js';

const GRANITE = [
  [-7.114, 40.039, 1_450, 1_150], // Monsanto inselberg
  [-7.591, 40.324, 18_000, 11_000], // Serra da Estrela massif
  [-7.403, 40.987, 6_000, 4_000], // Penedono plateau
];
const SEDIMENTARY = [
  [-8.630, 37.072, 46_000, 7_000], // Southern Algarve cliff belt
  [-9.403, 39.365, 4_500, 2_400], // Peniche peninsula
];
const projectRegions = regions => regions.map(([lon, lat, rx, ry]) =>
  [...project(ZONE.MAINLAND, lon, lat).map(Math.round), rx, ry]);
const graniteRegions = projectRegions(GRANITE);
export const ESTRELA_GRANITE = Object.freeze(graniteRegions[1]);
const sedimentaryRegions = projectRegions(SEDIMENTARY);
const mix = (a, b, t) => a + (b - a) * t;

function regionWeight(regions, e, n) {
  return Math.max(...regions.map(([x, y, rx, ry]) =>
    1 - smoothstep(0.76, 1, Math.hypot((e - x) / rx, (n - y) / ry))));
}

/** Local render controls in zone metres. Geology is independent of the tile's biome and LOD. */
export function rockRegionWeights(zone, e, n) {
  if (zone !== ZONE.MAINLAND) return { granite: 0, sedimentary: 0 };
  return { granite: regionWeight(graniteRegions, e, n), sedimentary: regionWeight(sedimentaryRegions, e, n) };
}

export function hasGraniteTerrainFinish({ zone, originX, originY, size }) {
  return zone === ZONE.MAINLAND && size > 0 && graniteRegions.some(([e, n, rx, ry]) =>
    Math.hypot((e - Math.max(originX, Math.min(originX + size, e))) / rx,
      (n - Math.max(originY, Math.min(originY + size, n))) / ry) < 1);
}

const GRUS = [0.36, 0.27, 0.17], SLAB = [0.39, 0.37, 0.33];
const GRASS = [0.23, 0.30, 0.108], MATGRASS = [0.31, 0.28, 0.107];
const BROOM = [0.10, 0.17, 0.043], HEATHER = [0.22, 0.13, 0.101];

const JOINT_X = [0.838, 0.546], JOINT_Y = [-0.454, 0.891];
const jointSets = [[JOINT_X, JOINT_Y, 27, 21], [JOINT_Y, JOINT_X, 36, 57]];
const graniteNoise = (e, n, scale, footprint) => mix(groundNoise(e * scale, n * scale), 0.5,
  smoothstep(0.24, 0.94, footprint * scale));

/** Separate narrow fracture sets and broad areas of soil retention (metres). */
export function sampleGranitePockets(e, n, footprint = 0) {
  const patch = graniteNoise(e + 27, n - 39, 0.033, footprint);
  const islands = graniteNoise(e - 81, n + 38, 0.087, footprint);
  const joints = jointSets.map(([across, along, spacing, seed]) => {
    const u = e * across[0] + n * across[1], v = e * along[0] + n * along[1];
    const row = Math.floor(u / spacing);
    const centre = (row + 0.22 + 0.56 * groundNoise(row, seed)) * spacing;
    const fill = graniteNoise(v, row * 16.3, 0.083, footprint);
    const width = mix(0.20, 1.65, smoothstep(0.31, 0.74, fill));
    const visibility = (1 - smoothstep(0.65, 3.2, footprint)) * smoothstep(0.33, 0.63, fill);
    return (1 - smoothstep(width * 0.28, width, Math.abs(u - centre))) * visibility;
  });
  return { patch, islands, joints };
}

/** Unlit linear RGB reference for the continuous granite ground finish. */
export function sampleGraniteGround({ zone, e, n, h, slope, cover, footprint = 0 }) {
  const { granite } = rockRegionWeights(zone, e, n);
  const [open, mappedRock, protectedCover, retention = 0] = cover;
  const weight = granite * (1 - smoothstep(0.06, 0.90, protectedCover));
  const { patch, islands, joints } = sampleGranitePockets(e, n, footprint);
  const grit = graniteNoise(e + 27, n - 39, 0.88, footprint);
  const shrub = graniteNoise(e - 81, n + 38, 0.26, footprint);
  const joint = Math.max(...joints);
  const upland = regionWeight([ESTRELA_GRANITE], e, n) * smoothstep(1500, 1830, h);
  const steep = smoothstep(0.025, 0.36, slope);
  const soil = 0.57 * patch + 0.34 * islands + 0.21 * retention + 0.18 * open -
    0.07 * mappedRock - 0.15 * steep - upland * (0.075 + 0.08 * open);
  const growth = smoothstep(0.24, 0.56, soil + 0.18 * joint);
  const rock = smoothstep(0.15, 0.79, 0.42 + 0.40 * mappedRock + 0.32 * steep +
    upland * (0.065 + 0.40 * open) - 0.91 * soil - 0.33 * joint);
  const color = GRUS.map((grus, i) => {
    const grass = mix(GRASS[i], MATGRASS[i], upland);
    const scrub = mix(BROOM[i], HEATHER[i], smoothstep(0.56, 0.84, shrub));
    const plants = mix(grass, scrub, smoothstep(0.35, 0.74, shrub) * 0.78);
    const slab = SLAB[i] * (0.81 + 0.21 * patch + 0.20 * grit);
    return mix(mix(grus * (0.85 + 0.30 * grit), plants, growth), slab, rock);
  });
  return { color, weight, rock, vegetation: growth * (1 - rock),
    bump: (grit - 0.5) * 0.032 - 0.019 * joint };
}

function layerBand(phase, width) {
  const distance = Math.abs(phase + 0.5 - Math.floor(phase + 0.5) - 0.5);
  return (1 - smoothstep(0.12, 0.12 + Math.max(0.006, width), distance)) * (1 - smoothstep(0.10, 0.58, width));
}

/** CPU reference for the rock pigment and bump, before the existing terrain rock blend. */
export function sampleRockSurface({ zone, e, n, h, slope, broad, fine, footprint, layerWidth, mineral }) {
  const { granite, sedimentary } = rockRegionWeights(zone, e, n);
  const cliff = sedimentary * smoothstep(0.10, 0.30, slope);
  const strata = cliff > 0 ? layerBand((h + 0.055 * e + 0.028 * n + broad * 1.5) / 4.7, layerWidth) : 0;
  const tint = mix(0.83, 0.77 + 0.24 * strata, cliff) + 0.18 * fine;
  const weathering = granite > 0 ? groundNoise(e * 0.088, n * 0.088) : 0.5;
  const flecks = granite > 0 ? mix(groundNoise(e * 0.19 + 27, n * 0.19 + 27), 0.5,
    smoothstep(1.7, 5.2, footprint)) : 0.5;
  const lichen = smoothstep(0.43, 0.73, 0.58 * weathering + 0.42 * flecks);
  const stone = [0.39, 0.36, 0.32];
  const sand = [0.49, 0.42, 0.31];
  const greyGreen = [0.22, 0.25, 0.16];
  const color = mineral.map((value, i) => tint * mix(value,
    mix(mix(stone[i], sand[i], broad), greyGreen[i], 0.56 * lichen), granite));
  return { color, bump: 0.13 * cliff * strata + 0.025 * granite * (flecks - 0.5) };
}

const number = value => `${value}.0`;
const vec2 = (x, y) => `vec2(${number(x)}, ${number(y)})`;
const regionGLSL = regions => regions.map(([e, n, rx, ry]) =>
  `groundRockWeight(p, ${vec2(e, n)}, ${vec2(rx, ry)})`)
  .reduce((a, b) => `max(${a}, ${b})`);
const rgb = values => `vec3(${values.join(', ')})`;
const jointGLSL = ([across, along, spacing, seed]) =>
  `groundGraniteJoint(p, vec2(${across.join(', ')}), vec2(${along.join(', ')}), ${number(spacing)}, ${number(seed)}, footprint)`;

// Composed after the landscape fragment's lsNoise and lsBand functions.
export const ROCK_SURFACE_GLSL = /* glsl */ `
float groundRockWeight(vec2 p, vec2 centre, vec2 extent) {
  return 1.0 - smoothstep(0.76, 1.0, length((p - centre) / extent));
}
float groundGraniteRegion(vec2 p) { return ${regionGLSL(graniteRegions)}; }
float groundGraniteNoise(vec2 p, float scale, float footprint) {
  return mix(lsNoise(p * scale), 0.5, smoothstep(0.24, 0.94, footprint * scale));
}
float groundGraniteJoint(vec2 p, vec2 across, vec2 along, float spacing, float seed, float footprint) {
  float u = dot(p, across), v = dot(p, along);
  float row = floor(u / spacing);
  float centre = (row + 0.22 + 0.56 * lsHash(vec2(row, seed))) * spacing;
  float fill = groundGraniteNoise(vec2(v, row * 16.3), 0.083, footprint);
  float width = mix(0.20, 1.65, smoothstep(0.31, 0.74, fill));
  float visibility = (1.0 - smoothstep(0.65, 3.2, footprint)) * smoothstep(0.33, 0.63, fill);
  return (1.0 - smoothstep(width * 0.28, width, abs(u - centre))) * visibility;
}
vec4 groundGraniteGround(vec2 p, float h, float slope, vec4 cover, float footprint) {
  float macroCover = groundGraniteNoise(p + vec2(27.0, -39.0), 0.033, footprint);
  float islands = groundGraniteNoise(p + vec2(-81.0, 38.0), 0.087, footprint);
  float grit = groundGraniteNoise(p + vec2(27.0, -39.0), 0.88, footprint);
  float shrub = groundGraniteNoise(p + vec2(-81.0, 38.0), 0.26, footprint);
  float joint = max(${jointSets.map(jointGLSL).join(',\n    ')});
  float upland = ${regionGLSL([ESTRELA_GRANITE])} * smoothstep(1500.0, 1830.0, h);
  float steep = smoothstep(0.025, 0.36, slope);
  float retention = 1.0 - cover.a;
  float retainedSoil = 0.57 * macroCover + 0.34 * islands + 0.21 * retention + 0.18 * cover.r -
    0.07 * cover.g - 0.15 * steep - upland * (0.075 + 0.08 * cover.r);
  float growth = smoothstep(0.24, 0.56, retainedSoil + 0.18 * joint);
  float slabs = smoothstep(0.15, 0.79, 0.42 + 0.40 * cover.g + 0.32 * steep +
    upland * (0.065 + 0.40 * cover.r) - 0.91 * retainedSoil - 0.33 * joint);
  vec3 grass = mix(${rgb(GRASS)}, ${rgb(MATGRASS)}, upland);
  vec3 scrub = mix(${rgb(BROOM)}, ${rgb(HEATHER)}, smoothstep(0.56, 0.84, shrub));
  vec3 plants = mix(grass, scrub, smoothstep(0.35, 0.74, shrub) * 0.78);
  vec3 soil = ${rgb(GRUS)} * (0.85 + 0.30 * grit);
  vec3 slab = ${rgb(SLAB)} * (0.81 + 0.21 * macroCover + 0.20 * grit);
  return vec4(mix(mix(soil, plants, growth), slab, slabs), (grit - 0.5) * 0.032 - 0.019 * joint);
}
vec4 groundRockSurface(vec2 p, float zone, float slope, vec3 mineral,
    float broad, float fine, float footprint, float layer, float layerWidth) {
  float bump = 0.0;
  float tint = 0.83 + 0.18 * fine;
  if (zone == ${number(ZONE.MAINLAND)}) {
    float granite = groundGraniteRegion(p);
    float cliff = (${regionGLSL(sedimentaryRegions)}) * smoothstep(0.10, 0.30, slope);
    if (cliff > 0.0) {
      float strata = lsBand(layer, layerWidth, 0.12);
      tint += cliff * (0.77 + 0.24 * strata - 0.83);
      bump += 0.13 * cliff * strata;
    }
    if (granite > 0.0) {
      float weathering = lsNoise(p * 0.088);
      float flecks = mix(lsNoise(p * 0.19 + 27.0), 0.5, smoothstep(1.7, 5.2, footprint));
      float lichen = smoothstep(0.43, 0.73, 0.58 * weathering + 0.42 * flecks);
      vec3 stone = mix(vec3(0.39, 0.36, 0.32), vec3(0.49, 0.42, 0.31), broad);
      mineral = mix(mineral, mix(stone, vec3(0.22, 0.25, 0.16), 0.56 * lichen), granite);
      bump += 0.025 * granite * (flecks - 0.5);
    }
  }
  return vec4(mineral * tint, bump);
}
`;
