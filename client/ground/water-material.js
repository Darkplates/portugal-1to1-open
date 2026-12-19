import { coastGLSL } from '../ocean/atlas.js';
import { depthGLSL } from '../ocean/depth.js';
import { LAKE_SHORE_RANGE, LAKE_WATER_TYPE } from '../ocean/lake-mesh.js';
import { lakeSurfaceGLSL } from '../ocean/lake-surface.js';
import { RIVER_SEGMENTS } from '../ocean/river-reaches.js';
import { MAX_RIVER_WAKES, riverSurfaceGLSL } from '../ocean/river-surface.js';
import { WATER_PROFILE, waterAtmosphereGLSL, waterOpticsGLSL, waterRegionsGLSL } from '../ocean/water-optics.js';
import { windWavesGLSL } from '../ocean/wind-waves.js';
import { aerialPerspectiveGLSL, fogGLSL } from '../sky/chunks.js';

export const WATER_VERTEX = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 aWater;
uniform float uTime;
varying vec2 vWaterMetres;
varying vec3 vWaterData, vWaterWorld;
void main() {
  vWaterMetres = uv;
  vWaterData = aWater;
  vec3 displaced = position;
  float swell = smoothstep(0.0, 9.0, aWater.x) * aWater.z * (1.0 - step(0.5, aWater.y));
  float phase = dot(uv, vec2(0.27, 0.18)) - uTime * 1.34;
  float crossSwell = dot(uv, vec2(-0.15, 0.33)) - uTime * 1.09;
  displaced.xz += swell * (vec2(0.07, -0.04) * cos(phase) + vec2(-0.04, -0.06) * cos(crossSwell));
  displaced.y += swell * (0.16 * sin(phase) + 0.09 * sin(crossSwell));
  vWaterWorld = (modelMatrix * vec4(displaced, 1.0)).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWaterWorld, 1.0);
  #include <logdepthbuf_vertex>
}
`;

export const WATER_FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
#define O_SKY_CHUNKS
uniform float uTime, uNight, uSunIntensity, uFogDensity, uWindSpeed;
uniform vec2 uWindDir;
uniform vec3 uSunDir, uSunColor, uSkyAmbient, uFogColor;
uniform sampler2D tGroundAerial;
uniform float uGroundAerial, uGroundFogHeight, uGroundZone, uGroundOceanMask;
varying vec2 vWaterMetres;
varying vec3 vWaterData, vWaterWorld;
${waterRegionsGLSL}
${waterOpticsGLSL}
${windWavesGLSL}
${riverSurfaceGLSL}
${lakeSurfaceGLSL}
${aerialPerspectiveGLSL}
${fogGLSL}
${coastGLSL}
${depthGLSL}
${waterAtmosphereGLSL}
void main() {
  vec2 p = vWaterMetres;
  float inland = step(0.5, vWaterData.y);
  bool vectorShore = vWaterData.y > ${LAKE_WATER_TYPE - 0.5};
  float pool = step(1.5, vWaterData.y) * float(!vectorShore);
  vec2 tidal = waterTidalProfile(uGroundZone, p);
  float seaProfile = uGroundZone < 0.5 ? ${WATER_PROFILE.SEA}.0 : ${WATER_PROFILE.ISLAND_SEA}.0;
  float profile = inland > 0.5 ? vWaterData.z : seaProfile;
  bool tidalRiver = tidal.y > 0.0 &&
    (abs(profile - ${WATER_PROFILE.DOURO}.0) < 0.5 || abs(profile - ${WATER_PROFILE.TAGUS}.0) < 0.5);
  vec2 pixel = fwidth(p);
  float footprint = max(pixel.x, pixel.y);
  float waveFootprint = max(length(dFdx(p)), length(dFdy(p)));
  // Filter the optical shelf over the pixel, independently of mesh edges.
  float bank = vWaterData.x;
  float bankPixel = min(4.0, 0.5 * fwidth(bank));
  if (vectorShore && bank <= 0.0) discard;
  // Only cede pixels covered by a streamed ocean tile. The atlas classifies
  // the seabed, so a locally elevated polygon mean cannot occlude marine cells.
  if (uGroundOceanMask > 0.5 && pool < 0.5 && (tidalRiver || vWaterWorld.y <= 2.5)) {
    CoastTile tile = coastTile(p);
    if (tile.size > 0.0 && coastSurfaceOccupancy(coastOccupancy(tile), coastVectorDistance(tile)) > 0.5) discard;
  }
  #include <logdepthbuf_fragment>
  float day = 1.0 - clamp(uNight, 0.0, 1.0);
  float wind = smoothstep(3.5, 23.0, uWindSpeed);
  float shore = max(0.0, vWaterData.x);
  float depth = mix(clamp(shore * 0.12, 0.04, 65.0), 1.4, pool);
  if (vectorShore) {
    float shelf = 0.5 * (smoothstep(0.0, ${LAKE_SHORE_RANGE}.0, bank - bankPixel) +
      smoothstep(0.0, ${LAKE_SHORE_RANGE}.0, bank + bankPixel));
    depth = mix(0.04, 2.4, shelf);
  }
  bool tidalSurface = tidal.y > 0.0 && pool < 0.5 && (tidalRiver || inland < 0.5 || profile < 0.5);
  bool marineWaves = tidalSurface || inland < 0.5;
  bool lake = inland > 0.5 && pool < 0.5 && waterIsLake(profile);
  vec3 N;
  if (marineWaves || lake) {
    vec2 heading = normalize(length(uWindDir) > 0.01 ? uWindDir : vec2(0.70, 0.71));
    vec2 slope = waterWindSlopes(p * vec2(1.0, -1.0), uTime, waveFootprint, wind, heading);
    if (lake) slope *= 0.62;
    N = normalize(vec3(-slope.x, 1.0, -slope.y));
  } else N = waterRipples(p, uTime, footprint, wind, pool);
  if (!gl_FrontFacing) N = -N;
  vec3 ray = cameraPosition - vWaterWorld;
  float distanceMetres = max(0.001, length(ray));
  vec3 V = ray / distanceMetres;
  vec3 L = normalize(uSunDir + vec3(0.0, 0.00001, 0.0));
  vec3 ambient = max(uSkyAmbient, vec3(0.01, 0.014, 0.02));
  float light = clamp(uSunIntensity, 0.0, 2.7) * day * smoothstep(-0.035, 0.055, L.y);
  if (pool > 0.5) profile = ${WATER_PROFILE.POOL}.0;
  if (tidalSurface) profile = tidal.x;
  float skyExposure = tidal.y > 0.0 ? tidal.y * waterEstuarySky(profile, p.x) : 0.0;
  float reflectionRoughness = marineWaves ? waterReflectionRoughness(distanceMetres, waveFootprint) : 0.0;
  vec3 color = lake ? lakeLight(profile, depth, p, vWaterWorld, N, V, L,
    uSunColor, ambient, uFogColor, light, day, wind, waveFootprint, distanceMetres) :
    waterRadiance(profile, depth, N, V, L,
    uSunColor, ambient, uFogColor, light, day, wind, footprint, skyExposure, reflectionRoughness);
  if (gl_FrontFacing && inland > 0.5 && pool < 0.5 && !lake) {
    RiverField channel = riverField(p, profile);
    if (channel.weight > 0.0) {
      vec2 heading = normalize(length(uWindDir) > 0.01 ? uWindDir : vec2(0.70, 0.71));
      vec3 current = riverCurrent(channel, uTime, waveFootprint);
      vec2 slope = 0.66 * waterWindSlopes(p * vec2(1.0, -1.0), uTime, waveFootprint, wind, heading) +
        (current.xy + riverWake(p, uTime, waveFootprint)) * vec2(1.0, -1.0);
      RiverLight channelLight = urbanRiverLight(profile, depth, vWaterWorld, normalize(vec3(-slope.x, 1.0, -slope.y)),
        V, L, uSunColor, ambient, uFogColor, light, day, wind, waveFootprint, distanceMetres, current.z);
      color = mix(color, riverColor(channelLight), channel.weight);
    }
  }
  vec3 fogColor = uFogColor;
  if (inland < 0.5 && tidal.y < 1.0) {
    vec3 R = reflect(-V, N);
    vec3 sky = waterSkyRadiance(R, L, ambient, ambient * 0.62);
    vec3 reflection = waterMarineReflection(waterFilteredSky(R, L, ambient, ambient * 0.62, sky, reflectionRoughness));
    // The standalone sea mesh carries only the first 24 metres of shoreline.
    // Use that interval for its shelf and treat the capped value as open water.
    float seaDepthM = mix(depth, DEEP_WATER, smoothstep(6.0, 24.0, shore));
    vec3 body = waterBodyLight(waterPigment(seaProfile, seaDepthM), ambient, uSunColor, L.y, light, day);
    vec3 marine = mix(body, reflection, waterFresnel(dot(N, V))) +
      uSunColor * waterDirectGlitter(N, V, L, light, wind, footprint);
    color = mix(marine, color, tidal.y);
    fogColor = waterMarineFog(reflection, ambient);
  }
  gl_FragColor = vec4(waterAtmosphere(color, -V, distanceMetres, vWaterWorld, cameraPosition, uSunDir,
    fogColor, uFogDensity, tGroundAerial, uGroundAerial, uGroundFogHeight), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createWaterMaterial(ctx, { strictDepth = false } = {}) {
  const { THREE, uniforms = {} } = ctx;
  const fallbackCorners = new Float32Array(8);
  const values = {
    uTime: uniforms.uTime ?? { value: 0 },
    uNight: uniforms.uNight ?? { value: 0 },
    uSunDir: uniforms.uSunDir ?? { value: new THREE.Vector3(0.4, 0.8, 0.2) },
    uSunColor: uniforms.uSunColor ?? { value: new THREE.Color(0xffe6bc) },
    uSunIntensity: uniforms.uSunIntensity ?? { value: 1 },
    uSkyAmbient: uniforms.uSkyAmbient ?? { value: new THREE.Vector3(0.39, 0.49, 0.58) },
    uFogColor: uniforms.uFogColor ?? { value: new THREE.Color(0xb7c9d1) },
    uFogDensity: uniforms.uFogDensity ?? { value: 0.00065 },
    uWindSpeed: uniforms.uWindSpeed ?? { value: 3.5 },
    uWindDir: uniforms.uWindDir ?? { value: new THREE.Vector2(0.70, 0.71) },
    tWaterSkyView: { value: null }, tGroundAerial: { value: null },
    uWaterSkyView: { value: 0 }, uGroundAerial: { value: 0 },
    tWaterCloudDome: { value: null }, uWaterCloudDome: { value: 0 },
    uGroundFogHeight: { value: 420 }, uGroundZone: { value: 0 }, uGroundOceanMask: { value: 0 },
    oCoastMap: { value: null }, oCoastPages: { value: null }, oCoastShore: { value: null },
    oCoastCorners: { value: fallbackCorners },
  };
  const reflectionDefaults = {
    uRiverReach: new Float32Array(4),
    uRiverSegments: new Float32Array(4 * RIVER_SEGMENTS),
    uRiverWakes: new Float32Array(4 * MAX_RIVER_WAKES),
    uRiverWakeCount: 0, uRiverTexture: null, uRiverMatrix: new Float32Array(16), uRiverPlanar: 0,
    uLakePlane: new Float32Array(3),
  };
  for (const [name, value] of Object.entries(reflectionDefaults)) values[name] = { value };
  const material = new THREE.ShaderMaterial({
    uniforms: values,
    vertexShader: WATER_VERTEX,
    fragmentShader: WATER_FRAGMENT,
    side: THREE.DoubleSide,
    depthTest: true,
    polygonOffset: !strictDepth,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
  material.name = 'gnd.water';
  // The tile adapter creates materials before plugins publish their services.
  material.onBeforeRender = (renderer, scene, camera) => {
    const shared = ctx.uniforms;
    const view = shared?.tSkyView?.value ?? null;
    const dome = shared?.tSkyCloudDome?.value ?? null;
    const aerial = shared?.tAerialPerspective?.value ?? null;
    const aerialEnabled = Number(aerial !== null && (shared?.uSkyAerialEnabled?.value ?? 1) > 0);
    const height = shared?.uSkyFogHeight?.value ?? 420;
    const zone = ctx.player?.zone ?? 0;
    const ocean = ctx.services?.ocean;
    const mask = ocean?.surfaceMask;
    const river = ocean?.groundRiverUniforms?.(renderer, scene, camera);
    const lake = ocean?.groundLakeUniforms?.(renderer, scene, camera);
    let reflectionChanged = false;
    for (const name in reflectionDefaults) {
      const uniform = lake?.[name] ?? river?.[name];
      const value = uniform ? uniform.value : reflectionDefaults[name];
      if (value !== values[name].value) {
        values[name].value = value;
        reflectionChanged = true;
      }
    }
    if (view === values.tWaterSkyView.value && dome === values.tWaterCloudDome.value &&
      aerial === values.tGroundAerial.value && aerialEnabled === values.uGroundAerial.value &&
      height === values.uGroundFogHeight.value && zone === values.uGroundZone.value &&
      (mask?.oCoastMap.value ?? null) === values.oCoastMap.value && !reflectionChanged) return;
    values.tWaterSkyView.value = view;
    values.tWaterCloudDome.value = dome;
    values.tGroundAerial.value = aerial;
    values.uWaterSkyView.value = Number(view !== null);
    values.uWaterCloudDome.value = Number(dome !== null);
    values.uGroundAerial.value = aerialEnabled;
    values.uGroundFogHeight.value = height;
    values.uGroundZone.value = zone;
    values.uGroundOceanMask.value = Number(Boolean(mask));
    values.oCoastMap.value = mask?.oCoastMap.value ?? null;
    values.oCoastPages.value = mask?.oCoastPages.value ?? null;
    values.oCoastShore.value = mask?.oCoastShore?.value ?? null;
    values.oCoastCorners.value = mask?.oCoastCorners.value ?? fallbackCorners;
    material.uniformsNeedUpdate = true;
  };
  return material;
}
