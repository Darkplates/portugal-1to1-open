import { createWaterMaterial } from '../ground/water-material.js';
import { aerialPerspectiveGLSL, fogGLSL } from '../sky/chunks.js';
import { waterAtmosphereGLSL, waterOpticsGLSL } from './water-optics.js';

// Linear-light pigments for suspended sediment and submerged gravel.
export const SMALL_RIVER_PIGMENTS = Object.freeze({
  deep: Object.freeze([0.050, 0.053, 0.033]),
  shoal: Object.freeze([0.116, 0.105, 0.064]),
  bank: Object.freeze([0.077, 0.082, 0.039]),
});
const rgb = key => `vec3(${SMALL_RIVER_PIGMENTS[key].join(', ')})`;

export const SMALL_RIVER_VERTEX = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 aWater;
varying vec2 vWaterMetres;
varying vec3 vWaterData, vWaterWorld;
void main() {
  vWaterMetres = uv;
  vWaterData = aWater;
  vWaterWorld = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWaterWorld, 1.0);
  #include <logdepthbuf_vertex>
}
`;

export const SMALL_RIVER_FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
#define O_SKY_CHUNKS
uniform float uTime, uNight, uSunIntensity, uFogDensity, uWindSpeed;
uniform vec3 uSunDir, uSunColor, uSkyAmbient, uFogColor;
uniform sampler2D tGroundAerial;
uniform float uGroundAerial, uGroundFogHeight;
varying vec2 vWaterMetres;
varying vec3 vWaterData, vWaterWorld;
${waterOpticsGLSL}
${aerialPerspectiveGLSL}
${fogGLSL}
${waterAtmosphereGLSL}
void main() {
  float bank = vWaterData.x;
  float pixel = max(length(dFdx(vWaterMetres)), length(dFdy(vWaterMetres)));
  float bankPixel = min(1.0, 0.5 * fwidth(bank));
  if (bank <= 0.0) discard;
  #include <logdepthbuf_fragment>
  vec2 flow = vWaterData.yz / max(0.01, length(vWaterData.yz));
  vec2 across = vec2(-flow.y, flow.x);
  vec2 p = vWaterMetres;
  // World-fixed wavevectors avoid multiplying a changing heading by a
  // large absolute coordinate. Only the phase speed follows the flow.
  vec2 k1 = vec2(0.64, -0.91), k2 = vec2(1.52, 0.43);
  float a = dot(p, k1) - uTime * (0.25 + 0.42 * dot(k1, flow));
  float b = dot(p, k2) - uTime * (0.38 + 0.30 * dot(k2, flow));
  float current = smoothstep(0.0, 3.0, bank);
  vec2 slope = current * (1.0 - smoothstep(0.6, 3.2, pixel)) *
    (0.024 * k1 * cos(a) + 0.013 * across * cos(b));
  vec3 N = normalize(vec3(-slope.x, 1.0, slope.y));
  waterWeatherNormal = N;
  vec3 ray = cameraPosition - vWaterWorld;
  float distanceMetres = max(0.001, length(ray));
  vec3 V = ray / distanceMetres;
  vec3 R = reflect(-V, N);
  vec3 L = normalize(uSunDir + vec3(0.0, 0.00001, 0.0));
  vec3 ambient = max(uSkyAmbient, vec3(0.01, 0.014, 0.02));
  float day = 1.0 - clamp(uNight, 0.0, 1.0);
  float light = clamp(uSunIntensity, 0.0, 2.7) * day * smoothstep(-0.035, 0.055, L.y);
  float shelf = 1.0 - 0.5 * (smoothstep(0.0, 4.5, bank - bankPixel) +
    smoothstep(0.0, 4.5, bank + bankPixel));
  // Low reflection rays run into the bank canopy. The canopy is an
  // optical proxy with a continuous world-space silhouette, no extra pass.
  float canopy = 0.55 + 0.23 * sin(dot(p, vec2(0.16, 0.19))) * cos(dot(p, vec2(-0.32, 0.07)));
  float skyView = smoothstep(-0.035, 0.34 + 0.22 * shelf, R.y + 0.09 * canopy);
  vec3 sky = waterSkyRadiance(R, L, ambient, uFogColor);
  float skyLuma = dot(sky, vec3(0.2126, 0.7152, 0.0722));
  vec3 skyReflection = waterRiverReflection(mix(vec3(skyLuma), sky, 0.60));
  vec3 bankReflection = waterBodyLight(${rgb('bank')} * canopy, ambient, uSunColor, L.y, light, day);
  vec3 reflection = mix(bankReflection, skyReflection, 0.42 * skyView);
  vec3 pigment = mix(${rgb('deep')}, ${rgb('shoal')}, shelf);
  vec3 body = waterBodyLight(pigment, ambient, uSunColor, L.y, light, day);
  float wind = smoothstep(3.5, 23.0, uWindSpeed);
  vec3 glitter = 0.18 * uSunColor * waterDirectGlitter(N, V, L, light, wind, pixel);
  vec3 color = mix(body, reflection, waterFresnel(dot(N, V))) + glitter;
  gl_FragColor = vec4(waterAtmosphere(color, -V, distanceMetres, vWaterWorld, cameraPosition, uSunDir,
    uFogColor, uFogDensity, tGroundAerial, uGroundAerial, uGroundFogHeight), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createSmallRiverMaterial(ctx) {
  const material = createWaterMaterial(ctx, { strictDepth: true });
  material.vertexShader = SMALL_RIVER_VERTEX;
  material.fragmentShader = SMALL_RIVER_FRAGMENT;
  material.name = 'ocean.small-river';
  material.onBeforeRender = () => {
    const shared = ctx.uniforms, values = material.uniforms;
    const view = shared?.tSkyView?.value ?? null;
    const dome = shared?.tSkyCloudDome?.value ?? null;
    const aerial = shared?.tAerialPerspective?.value ?? null;
    const enabled = Number(aerial !== null && (shared?.uSkyAerialEnabled?.value ?? 1) > 0);
    const height = shared?.uSkyFogHeight?.value ?? 420;
    if (view === values.tWaterSkyView.value && dome === values.tWaterCloudDome.value &&
        aerial === values.tGroundAerial.value &&
        enabled === values.uGroundAerial.value && height === values.uGroundFogHeight.value) return;
    values.tWaterSkyView.value = view;
    values.tWaterCloudDome.value = dome;
    values.tGroundAerial.value = aerial;
    values.uWaterSkyView.value = Number(view !== null);
    values.uWaterCloudDome.value = Number(dome !== null);
    values.uGroundAerial.value = enabled;
    values.uGroundFogHeight.value = height;
    material.uniformsNeedUpdate = true;
  };
  return material;
}
