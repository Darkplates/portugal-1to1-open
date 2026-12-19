import { AERIAL_GLSL, EARTH_RADIUS_KM, TWILIGHT_AIR_GLSL } from './atmosphere.js';

export const aerialPerspectiveGLSL = AERIAL_GLSL;
export const fogGLSL = /* glsl */ `
const float PORTUGAL_FOG_RADIUS = ${EARTH_RADIUS_KM * 1000}.0;
float portugalFogBank(float density) {
  return smoothstep(0.00055,0.0015,density);
}
float portugalHorizonDistance(float height) {
  return sqrt(height*(2.0*PORTUGAL_FOG_RADIUS+height));
}
float portugalLocalFog(vec3 eye, vec3 point, float density, float scaleHeight) {
  float d = length(point-eye);
  float range = max(1.0, scaleHeight);
  float low = max(0.0,min(point.y,eye.y));
  float high = max(0.0,max(point.y,eye.y));
  float delta = (high-low)/range;
  float base = exp(-low/range);
  float falloff = delta < 0.01 ? (1.0-0.5*delta) : (1.0-exp(-delta))/delta;
  return 1.0-exp(-max(0.0,density) * d * base * falloff);
}
float portugalSkyFog(vec3 ray, float height, float floorHeight, float density, float scaleHeight, float night) {
  vec3 eye = vec3(0.0,height-floorHeight,0.0);
  // The sky LUT covers fair-air scattering. Keep the existing shallow veil
  // until a local fog bank needs the same long column as land and sea.
  float scale = mix(0.30,1.0,max(night,smoothstep(0.000035,0.00029,density)));
  float haze = portugalLocalFog(eye,eye+ray*6300.0,density*scale,scaleHeight);
  float fair = haze*(0.86-0.48*smoothstep(0.0,0.35,ray.y));
  float bank = portugalFogBank(density);
  if (bank <= 0.0) return fair;
  float tangent = portugalHorizonDistance(height);
  float dip = -tangent/(PORTUGAL_FOG_RADIUS+height);
  vec3 tangentPoint = eye + ray*max(6300.0,tangent);
  float dense = portugalLocalFog(eye,tangentPoint,density,scaleHeight);
  return mix(fair,dense,bank*(1.0-smoothstep(0.02,0.12,ray.y-dip)));
}
`;
export const cloudShadowGLSL = /* glsl */ `
float portugalCloudShadow(sampler2D map, mat4 transform, vec3 point) {
  vec2 uv = (transform * vec4(point,1.0)).xy;
  vec2 edge = min(uv, 1.0-uv);
  float weight = smoothstep(0.0,0.12,min(edge.x,edge.y));
  return mix(1.0,texture2D(map,clamp(uv,0.0,1.0)).r,weight);
}
`;
export const wetnessGLSL = /* glsl */ `
float portugalWetness(float wetness, vec3 point, vec3 worldNormal) {
  float upward = clamp(worldNormal.y,0.0,1.0);
  vec2 cell = point.xz * 0.17;
  float porous = 0.50 + 0.50*sin(cell.x + 0.6*cos(cell.y))*cos(cell.y*0.73);
  return clamp(wetness,0.0,1.0) * mix(0.35, 0.78+0.22*porous, upward);
}
float portugalPuddle(float wetness, vec3 point, vec3 worldNormal) {
  vec2 p = point.xz * 0.29;
  float basin = sin(p.x+0.8*sin(p.y)) * cos(p.y*0.82) * 0.5+0.5;
  return smoothstep(0.93,0.995,worldNormal.y) * smoothstep(0.64,0.96,wetness*0.68+basin*0.32);
}
`;

const patched = new WeakSet();

export function patchMaterial(material, ctx) {
  if (!material?.isMeshStandardMaterial || patched.has(material)) return material;
  patched.add(material);
  const previous = material.onBeforeCompile;
  const previousKey = material.customProgramCacheKey;
  const defaultKey = ctx.THREE?.Material?.prototype.customProgramCacheKey;
  const fallback = value => ({ value });
  const uniforms = ctx.uniforms ?? {};
  const skyUniforms = {
    portugalSun: uniforms.uSunDir ?? fallback({ x: 0, y: 1, z: 0 }),
    portugalFogColor: uniforms.uFogColor ?? fallback({ r: 0, g: 0, b: 0 }),
    portugalFogDensity: uniforms.uFogDensity ?? fallback(0),
    portugalFogHeight: uniforms.uSkyFogHeight ?? fallback(400),
    portugalFogBase: uniforms.uSkyFogBase ?? fallback(0),
    portugalWet: uniforms.uWetness ?? fallback(0),
    portugalAerial: uniforms.tAerialPerspective ?? fallback(null),
    portugalSkyNight: uniforms.uSkyNight ?? fallback(0),
    portugalSkyDeck: uniforms.uSkyDeckDarkening ?? fallback(0),
    portugalTwilight: uniforms.uSkyTwilight ?? fallback(0),
    portugalShadow: uniforms.tCloudShadow ?? fallback(null),
    portugalShadowMatrix: uniforms.uCloudShadowMatrix ?? fallback(new Float32Array([
      1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1,
    ])),
    portugalOrigin: uniforms.uSkyPatchOrigin ?? fallback({ x: 0, y: 0 }),
    portugalSkyEnabled: uniforms.uSkyAerialEnabled ?? fallback(0),
    portugalCloudEnabled: uniforms.uSkyCloudShadowEnabled ?? fallback(0),
  };
  material.onBeforeCompile = function (shader, renderer) {
    previous?.call(this, shader, renderer);
    Object.assign(shader.uniforms, skyUniforms);
    // A derived material (e.g. the ocean swash clone) can chain an already patched hook.
    if (shader.vertexShader.includes('vPortugalPosition')) return;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPortugalPosition;')
      .replace('#include <worldpos_vertex>', /* glsl */ `
        #include <worldpos_vertex>
        vec4 portugalPosition = vec4(transformed, 1.0);
        #ifdef USE_BATCHING
          portugalPosition = batchingMatrix * portugalPosition;
        #endif
        #ifdef USE_INSTANCING
          portugalPosition = instanceMatrix * portugalPosition;
        #endif
        vPortugalPosition = (modelMatrix * portugalPosition).xyz;
      `);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `
        #include <common>
        varying vec3 vPortugalPosition;
        uniform vec3 portugalSun, portugalFogColor;
        uniform vec2 portugalOrigin;
        uniform float portugalFogDensity, portugalFogHeight, portugalFogBase;
        uniform float portugalWet, portugalSkyEnabled, portugalCloudEnabled;
        uniform float portugalSkyNight, portugalSkyDeck, portugalTwilight;
        uniform sampler2D portugalAerial, portugalShadow;
        uniform mat4 portugalShadowMatrix;
        ${aerialPerspectiveGLSL}
        ${fogGLSL}
        ${TWILIGHT_AIR_GLSL}
        ${cloudShadowGLSL}
        ${wetnessGLSL}
      `)
      .replace('#include <normal_fragment_maps>', /* glsl */ `
        #include <normal_fragment_maps>
        #ifndef GROUND_WEATHER_WETNESS
        vec3 portugalWetPosition = vPortugalPosition + vec3(portugalOrigin.x,0.0,portugalOrigin.y);
        vec3 portugalWorldNormal = inverseTransformDirection(normal,viewMatrix);
        float portugalSurfaceWet = portugalWetness(portugalWet,portugalWetPosition,portugalWorldNormal);
        float portugalPooled = portugalPuddle(portugalWet,portugalWetPosition,portugalWorldNormal);
        diffuseColor.rgb *= mix(1.0,0.66,portugalSurfaceWet * (1.0-metalnessFactor));
        roughnessFactor = mix(roughnessFactor, max(0.11,roughnessFactor*0.42),portugalSurfaceWet);
        roughnessFactor = mix(roughnessFactor,min(roughnessFactor,0.075),portugalPooled);
        #endif
      `)
      .replace('#include <lights_fragment_end>', /* glsl */ `
        #include <lights_fragment_end>
        if (portugalCloudEnabled > 0.5) {
          float portugalShade = portugalCloudShadow(portugalShadow,portugalShadowMatrix,vPortugalPosition);
          reflectedLight.directDiffuse *= portugalShade;
          reflectedLight.directSpecular *= portugalShade;
        }
      `)
      .replace('#include <opaque_fragment>', /* glsl */ `
        if (portugalSkyEnabled > 0.5) {
          vec3 portugalView = vPortugalPosition-cameraPosition;
          float portugalDistance = length(portugalView);
          vec3 portugalRay = portugalView/max(portugalDistance,0.001);
          vec4 portugalAir = portugalSampleAerial(portugalAerial,portugalRay,portugalSun,portugalDistance);
          vec3 portugalSurface = outgoingLight;
          outgoingLight = outgoingLight * portugalAir.a + portugalAir.rgb;
          vec3 portugalFogOrigin = vec3(0.0,portugalFogBase,0.0);
          float portugalFog = portugalLocalFog(cameraPosition-portugalFogOrigin,vPortugalPosition-portugalFogOrigin,
            portugalFogDensity,portugalFogHeight);
          outgoingLight = mix(outgoingLight,portugalFogColor,portugalFog);
          if (portugalTwilight > 0.0 && portugalDistance > 900.0) {
            float twilight = portugalTwilight*smoothstep(900.0,6000.0,portugalDistance);
            float height = clamp(cameraPosition.y,5.0,99000.0);
            float dip = -portugalHorizonDistance(height)/(PORTUGAL_FOG_RADIUS+height);
            vec3 skylineRay = portugalSkylineRay(portugalRay,dip);
            vec3 sky = portugalAerialSkyView(portugalAerial,skylineRay,portugalSun);
            sky = portugalSkyBackground(sky,skylineRay.y,1.0-portugalSkyDeck,portugalSkyNight);
            float bank = portugalFogBank(portugalFogDensity);
            float skyFog = portugalSkyFog(skylineRay,height,portugalFogBase,portugalFogDensity,portugalFogHeight,
              portugalSkyNight);
            sky = mix(sky,portugalFogColor,skyFog);
            outgoingLight = mix(outgoingLight,portugalTwilightTerrain(portugalSurface,portugalAir,portugalFog,
              sky,bank),twilight);
          }
        }
        #include <opaque_fragment>
      `)
      .replace('#include <fog_fragment>', /* glsl */ `
        if (portugalSkyEnabled < 0.5) {
          #include <fog_fragment>
        }
      `);
  };
  material.customProgramCacheKey = function () {
    const key = previousKey && previousKey !== defaultKey ? previousKey.call(this) : previous?.toString() ?? '';
    return `${key}|portugal-sky-1`;
  };
  material.needsUpdate = true;
  return material;
}
