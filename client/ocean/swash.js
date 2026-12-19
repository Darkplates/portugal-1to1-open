import { terrainCoastAtlasGLSL, COAST_SURFACE_STEP } from './atlas.js';
import { swashMotionGLSL } from './shaders.js';
import { COAST_FETCH_COUNT, COAST_GRADIENT_STEP, coastFetchStepsGLSL } from './surf-exposure.js';
import { MARINE_FLOOR_COLOR } from './marine-floor.js';
import { ENCLOSED_BED_Z } from './depth.js';

const coastLoopStart = Object.freeze({ value: 0 });
const fetchCount = COAST_FETCH_COUNT;
const maxRunup = 0.48;
const terrainCoastGLSL = /* glsl */ `
uniform float oCoastLoopStart;
${terrainCoastAtlasGLSL}${coastFetchStepsGLSL}${swashMotionGLSL}
vec2 coastEN(vec2 local) { return (local + oOrigin) * vec2(1.0, -1.0); }

vec4 terrainCoast(vec2 p, bool washSand, out CoastTile tile, out float occupancy, out float bank) {
  const float stepM = ${COAST_SURFACE_STEP}.0;
  const vec2 dx = vec2(${COAST_GRADIENT_STEP}.0, 0.0), dy = dx.yx;
  const mat2 turn = mat2(0.70710678, 0.70710678, -0.70710678, 0.70710678);
  // Centre, two four-point stencils, beach exit, then three fetch rays.
  const int GRADIENT = 1 + 4 * 4, FETCH = GRADIENT + 4 * 4;
  vec2 en = coastEN(p);
  vec2 grid = floor(en / stepM), f = en / stepM - grid;
  vec2 anchor = en, edge = vec2(0.0);
  vec2 fetchOrigin = en, heading = vec2(0.0);
  vec4 coast = vec4(0.0), distances = vec4(0.0);
  vec4 base = DEEP_COAST, result = base;
  float gradientBank = LIMIT_SHORE;
  tile = CoastTile(0.0, vec2(0.0), 2, 0, 0);
  occupancy = 1.0;
  bank = LIMIT_SHORE;

  for (int i = int(oCoastLoopStart); i <= FETCH + ${3 * fetchCount}; ++i) {
    if (i == GRADIENT) {
      coast.x = coastShoreDistance(coast.x, bank);
      if (coast.x > 0.0 || coast.x <= -SWASH_REACH || coast.z <= 0.25) break;
    }
    if (i == FETCH) {
      vec2 gradient = distances.xz - distances.yw;
      float magnitude = length(gradient);
      if (magnitude < 0.5) break;
      vec2 normal = gradient / magnitude;
      if (dot(normal, normal) < 0.5) break;
      fetchOrigin = coastEN(p + normal * max(0.0, -coast.x));
      heading = normal * vec2(1.0, -1.0);
      if (coast.x >= 0.0) continue;
    }

    bool fetch = i >= FETCH, surface = i < GRADIENT;
    int point = (max(i - 1, 0) / 4) % 4;
    int tap = i > 0 && !fetch ? (i - 1) % 4 : 0;
    int fetchStep = max(i - FETCH - 1, 0) % ${fetchCount};
    vec2 corner = vec2(float(point % 2), float(point / 2));
    vec2 sampleEN = en;
    float distance = 0.0;
    if (fetch) {
      vec2 direction = i <= FETCH + ${fetchCount} ? heading :
        i <= FETCH + ${2 * fetchCount} ? turn * heading : heading * turn;
      float reach = i == FETCH ? ${COAST_GRADIENT_STEP}.0 : FETCH_STEPS[fetchStep];
      sampleEN = fetchOrigin + direction * reach;
    } else if (tap != 0) {
      vec2 delta = tap == 1 ? vec2(edge.x, 0.0) : tap == 2 ? vec2(0.0, edge.y) : edge;
      distance = length(delta);
      sampleEN = anchor + delta + sign(delta) * 0.16;
    } else if (i > 0) {
      vec2 offset = point < 2 ? dx : dy;
      anchor = surface ? (grid + corner) * stepM : coastEN(point % 2 == 0 ? p + offset : p - offset);
      sampleEN = anchor;
    }

    if (tap == 0 || distance < min(abs(base.x), EDGE_REACH)) {
      CoastTile source = coastTile(sampleEN);
      if (tap == 0 || source.size != 0.0) {
        float raster = coastRasterOccupancy(source);
        if (fetch) {
          // Both quay codes fail the open-water threshold.
          if (raster < 0.99) {
            if (i == FETCH) break;
            i += ${fetchCount - 1} - fetchStep;
          } else if (i > FETCH && fetchStep == ${fetchCount - 1}) return coast;
          continue;
        }
        bool vector = tap == 0 && (i == 0 || !surface) && source.vectorPage == 1;
        bool quay = coastIsQuay(source, raster);
        float page = (vector || quay) ? coastPageDistance(source) : LIMIT_SHORE;
        if (quay) raster = coastQuayOccupancy(raster, page);
        if (i == 0) {
          tile = source;
          occupancy = raster;
          bank = vector ? page : LIMIT_SHORE;
          if (!washSand || coastSurfaceOccupancy(raster, bank) >= 0.5) break;
          continue;
        }
        vec4 readout = coastRaw(source, raster);
        if (tap == 0) {
          base = readout;
          result = base;
          gradientBank = vector ? page : LIMIT_SHORE;
          if (source.size == 0.0 || abs(base.x) < 0.001) {
            tap = 3; // No neighbouring pages; finish this stencil point.
            i += 3;
          } else {
            edge = mix(source.size - source.p, -max(source.p, vec2(0.00001)), lessThan(source.p, vec2(source.size * 0.5)));
          }
        } else {
          float candidate = sign(base.x) == sign(readout.x) ? distance + abs(readout.x) : distance;
          if (candidate < abs(result.x)) result.xyz = vec3(sign(base.x) * candidate, base.x > 0.0 ? readout.yz : base.yz);
        }
      }
    }
    if (tap == 3) {
      if (surface) {
        vec2 weight = mix(1.0 - f, f, corner);
        coast.xyz += result.xyz * (weight.x * weight.y);
      } else distances[point] = coastShoreDistance(result.x, gradientBank);
    }
  }
  return vec4(0.0);
}
`;

const seabedShading = /* glsl */ `
  if (tintBed || clipBank) {
    float profile = coastProfile(raster);
    bool lagoon = coastClearLagoon(tile, profile);
    // Mixed wet/dry triangles retain dry-side heights. Clip the DSM smear
    // on their wet side against the same mask as the water plane.
    if (clipBank && profile != 0.0 && (!lagoon ||
        (vSwashPosition.y > 0.0 && coastLagoonSlab(tile)))) discard;
    if (tintBed && !lagoon && coastSurfaceOccupancy(raster, bank) > 0.5) {
      float submerged = smoothstep(0.5, 3.0, oTide - vSwashPosition.y);
      diffuseColor.rgb = mix(diffuseColor.rgb, ${MARINE_FLOOR_COLOR}, submerged);
    }
  }
`;

// The atlas bounds horizontal reach and exposure. Height above the current
// tide limits the damp band, and the foam tint needs submerged sand.
const sandShading = /* glsl */ `
  if (coast.z > 0.25) {
    float inland = -coast.x;
    vec4 region = seaRegion(p);
    float swell = seaSwell(region, coast.w);
    vec2 reach = swashReach(p, coast, swell, region.x);
    float rise = vSwashPosition.y - oTide;
    float runup = mix(0.20, ${maxRunup}, smoothstep(0.65, 4.0, swell));
    float beach = swashVisibility * smoothstep(0.25, 0.85, coast.z) *
      (1.0 - smoothstep(runup - 0.30, runup, rise));
    swashWet = beach * (1.0 - smoothstep(reach.y * 0.48, reach.y + 0.4, inland)) *
      smoothstep(0.0, 0.7, reach.y);
    float edge = reach.x - inland;
    float water = beach * smoothstep(0.0, 0.65, reach.x) * smoothstep(-0.2, 0.56, edge);
    vec2 sandUV = (p + oOrigin) / 5.0;
    float lace = textureGrad(oFoamPattern, sandUV, sandDx, sandDy).b;
    float foam = water * (1.0 - smoothstep(0.25, 2.8, edge)) *
      smoothstep(0.0, 0.12, -rise) * smoothstep(0.48, 0.85, lace);
    diffuseColor.rgb *= 1.0 - 0.48 * max(swashWet, water);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.68, 0.76, 0.73), foam * 0.87);
  }
`;

const coastShading = /* glsl */ `float swashWet = 0.0;
{
  vec2 p = vSwashPosition.xz;
  vec2 sandDx = dFdx(p) / 5.0, sandDy = dFdy(p) / 5.0;
  bool washSand = false, tintBed = false, clipBank = false;
  float swashVisibility = 0.0;
  if (oSwashEnabled > 0.5) {
    vec3 fromEye = vSwashPosition - cameraPosition;
    swashVisibility = 1.0 - smoothstep(370.0 * 370.0, 510.0 * 510.0, dot(fromEye, fromEye));
    washSand = vSwashPosition.y > -1.2 && vSwashPosition.y < oTide + ${maxRunup} && swashVisibility > 0.0;
  }
  if (oSeabedEnabled > 0.5) {
    tintBed = vSwashPosition.y < oTide - 0.5;
    clipBank = oSeabedEnabled > 1.5 && vSwashPosition.y > ${ENCLOSED_BED_Z}.0;
  }
  if (washSand || tintBed || clipBank) {
    CoastTile tile;
    float raster, bank;
    vec4 coast = terrainCoast(p, washSand, tile, raster, bank);
    ${sandShading}${seabedShading}
  }
}
#include <roughnessmap_fragment>
if (oSwashEnabled > 0.5) roughnessFactor = mix(roughnessFactor, min(roughnessFactor, 0.43), swashWet);`;

export function coastalEffects(swash = false, seabed = false) {
  return { oSwashEnabled: { value: Number(swash) }, oSeabedEnabled: { value: Number(seabed) } };
}

const emptyTextures = Object.fromEntries(
  ['oCoastMap', 'oCoastPages', 'oCoastShore', 'oFoamPattern'].map(name => [name, { value: null }]));

export function patchCoastalShader(shader, effects, uniforms) {
  Object.assign(shader.uniforms, emptyTextures, uniforms, effects, { oCoastLoopStart: coastLoopStart });
  shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSwashPosition;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vSwashPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
  shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vSwashPosition;
        uniform sampler2D oFoamPattern;
        uniform float oSwashEnabled, oSeabedEnabled;
        ${terrainCoastGLSL}`)
      .replace('#include <roughnessmap_fragment>', coastShading);
}

/** Reuse the coast field for sand swash and marine terrain colour. */
export function createSwashMaterial(base, uniforms, { swash = true, seabed = false } = {}) {
  const material = base.clone();
  material.defaultAttributeValues = base.defaultAttributeValues;
  material.coastalEffects = coastalEffects(swash, seabed);
  const previous = base.onBeforeCompile;
  const baseKey = base.customProgramCacheKey();
  material.customProgramCacheKey = () => base.coastalEffects ? baseKey : `${baseKey}|ocean-coast`;
  material.onBeforeCompile = function (shader, renderer) {
    previous.call(this, shader, renderer);
    if (!base.coastalEffects) patchCoastalShader(shader, this.coastalEffects, uniforms);
  };
  return material;
}
