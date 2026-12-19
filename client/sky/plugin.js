import { unproject } from '../../shared/geo.js';
import { createInversion, inversion } from './inversion.js';
import { mulberry32 } from '../../shared/hash.js';
import { solarPosition, timeZoneFor } from '../engine/solar.js';
import { createNightSurfaceLights } from '../ground/wet-surface.js';
import { equatorialToGrid, gridConvergence, lunarPosition, rotateToGrid, transformDirection } from './astronomy.js';
import {
  AERIAL_ATLAS_SIZE, AERIAL_FRAGMENT, MULTISCATTER_FRAGMENT, SKY_VIEW_FRAGMENT, SKY_VIEW_SIZE,
  TRANSMITTANCE_FRAGMENT, diffuseSkyLight, fogLightScale, goldenSurfaceLight, solarLightAt, twilightAirWeight,
} from './atmosphere.js';
import { patchMaterial } from './chunks.js';
import { applySkyLook, applyWorldLook, skyLookNeutral, tintFogColor, warmSunColor, worldLookNeutral } from '../engine/sky-look.js';
import { CLOUD_FRAGMENT, SCREEN_VERTEX, SHADOW_FRAGMENT, SKY_QUALITY } from './clouds.js';
import { CLOUD_DOME_FRAGMENT, CLOUD_DOME_SIZE } from './cloud-dome.js';
import { createStreetProbe, probesStreet, STREET_PROBE } from './street-probe.js';
import { LEGACY_STARS_FRAGMENT, LEGACY_STARS_VERTEX, RAIN_FRAGMENT, RAIN_VERTEX, SHAFTS_FRAGMENT,
  SKY_FRAGMENT, STARS_FRAGMENT, STARS_VERTEX } from './display.js';
import { createLegacyStarField } from './legacy-stars.js';
import { cityLights, createDarkStarPoints, GALACTIC_CENTRE, GALACTIC_POLE, localCloudGlow, starVisibility } from './night.js';
import { makeCloudVolume, makeNoiseVolume, makeWeatherMap } from './noise.js';
import { coastalHumidity, createWeather, rainStreakAmount } from './weather.js';
import { rainbowStrength, showerAt, weatherLight, wetDeckLight } from './weather-light.js';
import { createSnowClimate, precipitationPhase, snowAt, snowUniforms, updateSnowUniforms } from './snow-climate.js';
import { FROZEN_FRAGMENT_SHADER, FROZEN_VERTEX, FROZEN_VOLUME } from './frozen-precipitation.js';
import {
  daylightRainBlend, nightLampUniforms, rainHazeColor, rainHazeDensity, RAIN_HAZE, RAIN_STREAK,
  RAIN_STREAK_VERTEX, RAIN_STREAK_FRAGMENT, LAMP_RAIN_VERTEX, LAMP_RAIN_FRAGMENT,
  LAMP_RAIN_POINTS, LAMP_RAIN_HEIGHT, NIGHT_RAIN_LAMPS,
} from './rain-streaks.js';

const DAY = 86_400_000;
const SHADOW_EXTENT = 36;
// Side of the cloud buffer of one environment face, and the seconds between renewals while clouds drift.
const REFLECT_CLOUD_SIZE = 256;
const REFLECT_CLOUD_PERIOD = 10;

// Whether the reflection environment carries the marched clouds at this quality.
export function reflectsClouds(quality) {
  return quality === 'high' || quality === 'ultra';
}

// Whether those clouds are also laid into the cloud dome, which water and mirrored views read.
// globalThis.PORTUGAL_CLOUD_DOME = 0 switches the dome off.
export function domesClouds(quality) {
  return reflectsClouds(quality) && globalThis.PORTUGAL_CLOUD_DOME !== 0;
}
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => {
  const t = clamp((x-a)/(b-a), 0, 1);
  return t*t*(3-2*t);
};
const uniform = value => ({ value });
const zero = Object.freeze([0, 0, 0]);
const hourFormat = new Map();
const modulo = (x, period) => (x % period + period) % period;

function civilHour(instant, zone) {
  const timeZone = timeZoneFor(zone);
  if (!hourFormat.has(timeZone)) {
    hourFormat.set(timeZone, new Intl.DateTimeFormat('en-GB', {
      timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }));
  }
  const [hour, minute] = hourFormat.get(timeZone).format(instant).split(':').map(Number);
  return hour + minute / 60;
}

function attachUniforms(THREE, uniforms) {
  const defaults = {
    uNight: 0, uSunDir: new THREE.Vector3(0, 1, 0), uSunColor: new THREE.Color(1, 1, 1), uSunIntensity: 0,
    uMoonDir: new THREE.Vector3(0, -1, 0), uSkyAmbient: new THREE.Vector3(), uFogColor: new THREE.Color(),
    uFogDensity: 0, uWetness: 0, uCloudCover: 0, uWindDir: new THREE.Vector2(0, 1), uWindSpeed: 0, uSeason: 0,
    tTransmittance: null, tSkyMulti: null, tSkyView: null, tAerialPerspective: null, tCloudShadow: null,
    tSkyCloudDome: null, tStreetProbe: null, uStreetProbe: new THREE.Vector4(),
    uCloudShadowMatrix: new THREE.Matrix4(), uSkyFogHeight: 450, uSkyFogBase: 0, uSkyPatchOrigin: new THREE.Vector2(),
    uSkyAerialEnabled: 0, uSkyCloudShadowEnabled: 0, uSkyNight: 0, uSkyDeckDarkening: 0, uSkyTwilight: 0,
  };
  const result = {};
  for (const [name, value] of Object.entries(defaults)) {
    result[name] = uniforms[name] ??= uniform(value);
    if (result[name].value == null && value != null) result[name].value = value;
  }
  return result;
}

export function cloudBufferSize(width, height, quality) {
  const { scale } = Object.hasOwn(SKY_QUALITY,quality) ? SKY_QUALITY[quality] : SKY_QUALITY.high;
  const size = value => Number.isFinite(value) ? Math.max(1,Math.ceil(value*scale)) : 1;
  return [size(width),size(height)];
}

export function cloudShadowTransform(matrix, centreE, centreS, originE, originN, extentKm = SHADOW_EXTENT) {
  const width = extentKm * 1000;
  return matrix.set(
    1/width, 0, 0, 0.5+(originE-centreE)/width,
    0, 0, 1/width, 0.5+(-originN-centreS)/width,
    0, 0, 0, 0,
    0, 0, 0, 1,
  );
}

function dataTexture(THREE, data, size, volume) {
  const texture = volume ? new THREE.Data3DTexture(data, size, size, size) :
    new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.format = THREE.RGBAFormat;
  texture.type = THREE.UnsignedByteType;
  texture.unpackAlignment = 1;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  if (volume) texture.wrapR = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

function starGeometryFor(THREE, field) {
  const geometry = new THREE.BufferGeometry();
  const stars = new THREE.InterleavedBuffer(field, 5);
  geometry.setAttribute('position', new THREE.InterleavedBufferAttribute(stars, 3, 0));
  geometry.setAttribute('aStar', new THREE.InterleavedBufferAttribute(stars, 2, 3));
  return geometry;
}

function rainGeometry(THREE, count) {
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(count*3);
  const data = new Float32Array(count);
  const random = mulberry32(0x120da1);
  for (let i=0; i<count; i++) {
    positions.set([random(), random(), random()], i*3);
    data[i] = random();
  }
  geometry.setAttribute('aDrop', new THREE.BufferAttribute(data,1));
  geometry.setAttribute('position', new THREE.BufferAttribute(positions,3));
  return geometry;
}

function screenMesh(THREE, geometry, material) {
  const mesh = new THREE.Mesh(geometry,material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10_000;
  return mesh;
}

function updateViewUniforms(uniforms, camera) {
  uniforms.skyProjectionInverse.value.copy(camera.projectionMatrixInverse);
  uniforms.skyCameraMatrix.value.copy(camera.matrixWorld);
}

function renderTarget(THREE, width, height, type = THREE.UnsignedByteType) {
  return new THREE.WebGLRenderTarget(width, height, {
    type, format: THREE.RGBAFormat, depthBuffer: false, stencilBuffer: false,
    generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
  });
}

export function createSkyRuntime(ctx) {
  const { THREE, renderer, scene, camera: gameplayCamera, events } = ctx;
  ctx.uniforms ??= {};
  ctx.services ??= {};
  const uniforms = attachUniforms(THREE,ctx.uniforms);
  const nightLights = createNightSurfaceLights(ctx.uniforms, THREE);
  const lampUniforms = nightLampUniforms(ctx.uniforms);
  const snowState = snowUniforms(ctx.uniforms);
  const snowClimateAt = createSnowClimate();
  const previousFog = scene.fog, previousEnvironment = scene.environment;
  const previousEnvironmentIntensity = scene.environmentIntensity;
  const previousWeather = ctx.services.weather, previousSky = ctx.services.sky;
  const halfFloat = renderer.extensions.has('EXT_color_buffer_float') ||
    renderer.extensions.has('EXT_color_buffer_half_float');
  const gl = renderer.getContext();
  const lutType = halfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const buffers = {
    transmittance: renderTarget(THREE,256,64,lutType),
    multiple: renderTarget(THREE,32,32,lutType),
    sky: renderTarget(THREE,...SKY_VIEW_SIZE,lutType),
    aerial: renderTarget(THREE,...AERIAL_ATLAS_SIZE,lutType),
    cloud: [renderTarget(THREE,1,1,lutType),renderTarget(THREE,1,1,lutType)],
    shadow: renderTarget(THREE,1,1),
    shafts: renderTarget(THREE,1,1,lutType),
  };
  uniforms.tTransmittance.value = buffers.transmittance.texture;
  uniforms.tSkyMulti.value = buffers.multiple.texture;
  uniforms.tSkyView.value = buffers.sky.texture;
  uniforms.tAerialPerspective.value = buffers.aerial.texture;
  uniforms.tCloudShadow.value = buffers.shadow.texture;
  const shapeNoise = dataTexture(THREE,makeNoiseVolume(40,0x5102),40,true);
  const detailNoise = dataTexture(THREE,makeNoiseVolume(28,0x1207,true),28,true);
  const weatherMapSize = 128;
  const weatherPixels = makeWeatherMap(weatherMapSize);
  const weatherMap = dataTexture(THREE,weatherPixels,weatherMapSize,false);

  const internal = {
    ...uniforms,
    ...lampUniforms,
    skyLampRainBlend: uniform(0),
    skyHaze: uniform(0.7),
    skyObserver: uniform(0.06),
    skyCameraAltitude: uniform(0.06),
    skyCameraMatrix: uniform(new THREE.Matrix4()),
    skyProjectionInverse: uniform(new THREE.Matrix4()),
    skyPreviousViewProjection: uniform(new THREE.Matrix4()),
    skyReprojectionDelta: uniform(new THREE.Vector3()),
    skyShapeNoise: uniform(shapeNoise),
    skyDetailNoise: uniform(detailNoise),
    skyCumulusShape: uniform(shapeNoise),
    skyCumulusDetail: uniform(detailNoise),
    skyRich: uniform(0),
    skyRichSteps: uniform(18),
    skyWeatherMap: uniform(weatherMap),
    skyLayerCover: uniform(new THREE.Vector4()),
    skyWeatherRain: uniform(0),
    skyCloudTime: uniform(0),
    skyTime: uniform(0),
    skyNight: uniforms.uSkyNight,
    skyCloudAnchor: uniform(new THREE.Vector2()),
    skyCloudWind: uniform(new THREE.Vector2()),
    skyShadowExtent: uniform(SHADOW_EXTENT),
    skyGoldenCloud: uniform(0),
    skyWindDir: uniforms.uWindDir,
    skyWindOffset: uniform(new THREE.Vector2()),
    skyWindVelocity: uniform(new THREE.Vector2()),
    skyCloudAmbient: uniform(new THREE.Vector3()),
    skyHistory: uniform(buffers.cloud[0].texture),
    skyHistoryWeight: uniform(0),
    skyInterleave: uniform(0),
    skyAfterglow: uniform(0),
    skyCloudBoost: uniform(0),
    skyGlow: uniform(0),
    skyCumulusEdge: uniform(0),
    skySteps: uniform(12),
    skyLightSteps: uniform(2),
    skyFrame: uniform(0),
    skyCloudBuffer: uniform(buffers.cloud[0].texture),
    skyCloudsEnabled: uniform(1),
    skyCloudDome: uniform(null),
    skyCloudDomeOn: uniform(0),
    skyShaftsEnabled: uniform(0),
    skySceneDepth: uniform(null),
    skyReflection: uniform(0),
    skySolarTransmission: uniform(new THREE.Vector3()),
    skyDeckDarkening: uniforms.uSkyDeckDarkening,
    skyRainHaze: uniform(new THREE.Vector4()),
    skyMoonLight: uniform(new THREE.Vector3()),
    skyCelestialPole: uniform(new THREE.Vector3(0,1,0)),
    skyGalaxyPole: uniform(new THREE.Vector3(0,1,0)),
    skyGalaxyCentre: uniform(new THREE.Vector3(0,0,-1)),
    skyGalaxyCityGlow: uniform(0),
    skyEquatorial: uniform(new THREE.Matrix3()),
    skyMoonRadius: uniform(0.00454),
    skyMoonIlluminated: uniform(0),
    skySunScreen: uniform(new THREE.Vector2(-2,-2)),
    skyCities: uniform(Array.from({ length: 8 }, () => new THREE.Vector4())),
    skyHeat: uniform(0),
    skyRainbow: uniform(0),
    skyPixelRatio: uniform(1),
    skyRainViewportHeight: uniform(720),
    skyStarDistance: uniform(100_000),
    skyStarViewport: uniform(new THREE.Vector4()),
    skyCloudSpill: uniform(0),
    skyWetDeck: uniform(new THREE.Vector4()),
    skyDarkSite: uniform(0),
    skyUrbanStars: uniform(0),
    skyRain: uniform(0),
    skyRainAnchor: uniform(new THREE.Vector3()),
    skyDayRainAnchor: uniform(new THREE.Vector3()),
    skyDayRainWind: uniform(new THREE.Vector2()),
    skyRainFloor: uniform(0),
    skyRainStreakBlend: uniform(0),
    skyStreakRate: uniform(0),
    skyStreakMaxSize: uniform(gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE)[1]),
    skyStreakFall: uniform(0),
    skyStreakAnchor: uniform(new THREE.Vector3()),
    skyStreakWind: uniform(new THREE.Vector2()),
    skyDropClock: uniform(0),
    skyDayDropClock: uniform(0),
    skyFrozenPhase: uniform(new THREE.Vector2()),
    skyFrozenClock: uniform(new THREE.Vector2()),
    skyFrozenWind: uniform(new THREE.Vector2()),
    skyFrozenAnchor: uniform(new THREE.Vector3()),
  };

  const passScene = new THREE.Scene();
  const cloudBank = createInversion(THREE,scene,internal);
  const passCamera = new THREE.Camera();
  const geometry = new THREE.PlaneGeometry(2,2);
  const materials = [];
  function material(vertexShader, fragmentShader, overrides = {}) {
    const result = new THREE.ShaderMaterial({
      uniforms: internal, vertexShader, fragmentShader, depthTest: false, depthWrite: false,
      fog: false, toneMapped: false, ...overrides,
    });
    materials.push(result);
    return result;
  }
  const transmittancePass = material(SCREEN_VERTEX,TRANSMITTANCE_FRAGMENT);
  const multiplePass = material(SCREEN_VERTEX,MULTISCATTER_FRAGMENT);
  const skyPass = material(SCREEN_VERTEX,SKY_VIEW_FRAGMENT);
  const aerialPass = material(SCREEN_VERTEX,AERIAL_FRAGMENT);
  const cloudPass = material(SCREEN_VERTEX,CLOUD_FRAGMENT,{ glslVersion: THREE.GLSL3 });
  const shadowPass = material(SCREEN_VERTEX,SHADOW_FRAGMENT,{ glslVersion: THREE.GLSL3 });
  const shaftsPass = material(SCREEN_VERTEX,SHAFTS_FRAGMENT);
  const quad = screenMesh(THREE,geometry,transmittancePass);
  passScene.add(quad);
  const display = screenMesh(THREE,geometry,material(SCREEN_VERTEX,SKY_FRAGMENT,{ toneMapped: true }));
  display.onBeforeRender = (_renderer, _scene, view) => {
    updateViewUniforms(internal,view);
    internal.skyCloudsEnabled.value = Number(view === cloudCamera);
    internal.skyReflection.value = Number(view !== cloudCamera);
    internal.skyShaftsEnabled.value = Number(shaftsVisible && view === cloudCamera && !ctx.services.render?.hdr);
    if (view === cloudCamera) tickStreetProbe(_renderer,_scene,view);
  };

  const reflectScene = new THREE.Scene();
  // Clouds in the reflection environment (High and Ultra). Each face of the environment cube marches the
  // clouds for its own view into a small buffer, so that glass and glossy surfaces reflect the sky that is
  // on screen. Below High the environment is the clear sky with an overcast tint, as before.
  const reflectCloud = renderTarget(THREE,REFLECT_CLOUD_SIZE,REFLECT_CLOUD_SIZE,lutType);
  // The faces also lay their clouds into one map of the hemisphere, for water and mirrored views.
  const cloudDome = renderTarget(THREE,...CLOUD_DOME_SIZE,lutType);
  cloudDome.texture.wrapS = THREE.RepeatWrapping;
  internal.skyCloudDome.value = cloudDome.texture;
  const domeUniforms = { skyDomeSource: uniform(reflectCloud.texture), skyDomeFace: uniform(new THREE.Matrix4()) };
  const domePass = material(SCREEN_VERTEX,CLOUD_DOME_FRAGMENT,{ uniforms: domeUniforms });
  const reflectUniforms = {
    ...internal, skyReflection: uniform(1), skyCloudsEnabled: uniform(0), skyShaftsEnabled: uniform(0),
    skyCloudBuffer: uniform(reflectCloud.texture),
    skyProjectionInverse: uniform(new THREE.Matrix4()), skyCameraMatrix: uniform(new THREE.Matrix4()),
  };
  const reflect = screenMesh(THREE,geometry,material(SCREEN_VERTEX,SKY_FRAGMENT,{ uniforms: reflectUniforms }));
  const mainProjectionInverse = new THREE.Matrix4(), mainCameraMatrix = new THREE.Matrix4();
  reflect.onBeforeRender = (_renderer, _scene, view) => {
    updateViewUniforms(reflectUniforms,view);
    const clouds = reflectsClouds(currentQuality);
    reflectUniforms.skyCloudsEnabled.value = Number(clouds);
    if (!clouds) return;
    // The cloud pass reads the shared view uniforms. Lend them to this face, without history.
    mainProjectionInverse.copy(internal.skyProjectionInverse.value);
    mainCameraMatrix.copy(internal.skyCameraMatrix.value);
    const historyWeight = internal.skyHistoryWeight.value;
    updateViewUniforms(internal,view);
    internal.skyHistoryWeight.value = 0;
    pass(cloudPass,reflectCloud);
    internal.skyHistoryWeight.value = historyWeight;
    internal.skyProjectionInverse.value.copy(mainProjectionInverse);
    internal.skyCameraMatrix.value.copy(mainCameraMatrix);
    stats.reflectCloudPasses++;
    if (!domesClouds(currentQuality)) return;
    // Every face overwrites its own share, so the dome is whole once the six faces are drawn.
    domeUniforms.skyDomeFace.value.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse);
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    pass(domePass,cloudDome);
    renderer.autoClear = autoClear;
    stats.cloudDomePasses++;
  };
  reflectScene.add(reflect);
  const pmrem = halfFloat ? new THREE.PMREMGenerator(renderer) : null;
  let environment = null;

  const starGeometry = starGeometryFor(THREE,createDarkStarPoints());
  const legacyStarGeometry = starGeometryFor(THREE,createLegacyStarField());
  const starOptions = {
    depthTest: true, transparent: true, blending: THREE.AdditiveBlending, toneMapped: true,
  };
  const stars = new THREE.Points(starGeometry,material(STARS_VERTEX,STARS_FRAGMENT,starOptions));
  const legacyStars = new THREE.Points(legacyStarGeometry,material(LEGACY_STARS_VERTEX,LEGACY_STARS_FRAGMENT,starOptions));
  stars.onBeforeRender = renderer => renderer.getCurrentViewport(internal.skyStarViewport.value);
  const dropsGeometry = rainGeometry(THREE,SKY_QUALITY.ultra.rain);
  const dropOptions = { depthTest: true, transparent: true, toneMapped: true };
  const rainMaterial = material(RAIN_VERTEX,RAIN_FRAGMENT,dropOptions);
  const frozenMaterial = material(FROZEN_VERTEX,FROZEN_FRAGMENT_SHADER,dropOptions);
  const drops = new THREE.Points(dropsGeometry,rainMaterial);
  const streakGeometry = rainGeometry(THREE,SKY_QUALITY.ultra.rain*RAIN_STREAK.pointBudgetScale);
  const streaks = new THREE.Points(streakGeometry,material(RAIN_STREAK_VERTEX,RAIN_STREAK_FRAGMENT,dropOptions));
  const lampFall = uniform(0);
  const lampRainGeometry = rainGeometry(THREE,NIGHT_RAIN_LAMPS * LAMP_RAIN_POINTS);
  const lampRain = new THREE.Points(lampRainGeometry,material(LAMP_RAIN_VERTEX,LAMP_RAIN_FRAGMENT,{
    ...dropOptions, uniforms: { ...internal, skyStreakFall: lampFall },
  }));
  streaks.visible = lampRain.visible = false;
  const rainViewport = new THREE.Vector4();
  drops.onBeforeRender = streaks.onBeforeRender = lampRain.onBeforeRender = renderer => {
    internal.skyRainViewportHeight.value = renderer.getCurrentViewport(rainViewport).w;
  };
  stars.frustumCulled = legacyStars.frustumCulled = drops.frustumCulled = streaks.frustumCulled = lampRain.frustumCulled = false;
  stars.renderOrder = legacyStars.renderOrder = 20;
  drops.renderOrder = 30;
  streaks.renderOrder = 31;
  lampRain.renderOrder = 32;

  const sunlight = new THREE.DirectionalLight(0xffffff,0);
  const skyLight = new THREE.HemisphereLight(0xffffff,0xffffff,0);
  const shadowWidth = 115;
  sunlight.shadow.mapSize.set(2048,2048);
  Object.assign(sunlight.shadow.camera,{
    left: -shadowWidth, right: shadowWidth, top: shadowWidth, bottom: -shadowWidth, near: 25, far: 550,
  });
  sunlight.shadow.camera.updateProjectionMatrix();
  sunlight.shadow.normalBias = 0.12;
  sunlight.shadow.bias = -0.00016;
  const fog = new THREE.FogExp2(uniforms.uFogColor.value,0);
  scene.fog = fog;
  scene.add(display,stars,legacyStars,drops,streaks,lampRain,sunlight,sunlight.target,skyLight);

  const weatherController = createWeather({
    fairGoldenHourStart: true,
    onChange: detail => events?.dispatchEvent(new CustomEvent('weatherchange',{ detail })),
  });
  ctx.services.weather = {
    names: weatherController.names,
    setPreset: weatherController.setPreset,
    setAuto: weatherController.setAuto,
    getState: weatherController.getState,
  };
  const stats = { atmospherePasses: 0, cloudFrames: 0, shadowPasses: 0, environmentUpdates: 0, shaftsPasses: 0,
    reflectCloudPasses: 0, cloudDomePasses: 0, streetProbeFaces: 0 };
  const pixelSize = new THREE.Vector2();
  const currentSun = new THREE.Vector3(), lastAtmosphereSun = new THREE.Vector3(), lastLightingSun = new THREE.Vector3();
  const lastEnvironmentSun = new THREE.Vector3(), lastShadowSun = new THREE.Vector3();
  const temp = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(0,1,0);
  const nightViewProjection = new THREE.Matrix4();
  const lightAnchor = new THREE.Vector3();
  const viewRotation = new THREE.Matrix4(), currentViewProjection = new THREE.Matrix4();
  const fallbackInstant = Date.UTC(2026,5,21,15);
  let elapsed = 0, dropClock = 0, dayDropClock = 0, fogBase = 0, disposed = false, force = true, moved = true;
  let currentQuality, quality, cloudWidth = 0, cloudHeight = 0, cumulusNoise = null;
  let historyRead = 0, historyValid = false;
  let previousE = 0, previousS = 0, previousH = 0, previousWind = zero;
  let civilKey = '', skyKey = '', lastZone = -1;
  let hour = 15, elevation = 0, geometricElevation = 0;
  let lat = 38.7154576, lon = -9.1440371, previousEphemeris = null;
  let cityE = Infinity, cityS = Infinity, lastCityZone = -1;
  let previousHaze = -1, lastAtmosphereH = -1, lastAerialDarkening = -1;
  const lastRainHaze = new THREE.Vector4();
  let shadowE = Infinity, shadowS = Infinity, shadowAt = -Infinity, shadowCover = -1;
  let environmentAt = -Infinity, environmentCover = -1, environmentHaze = -1;
  let lastWeather = null;
  let environmentIntensity = 0.42, fairCumulus = 0;
  // World-lighting look (client/render/looks.js). Neutral values leave every term below untouched.
  const look = worldLookNeutral();
  const skyLook = skyLookNeutral();
  let lookCumulus = 0;
  const baseFogColor = new THREE.Color();
  let hemisphereBase = 0;
  // ibl > 0 replaces the plugin's own environment intensity with ibl * diffuse light; ibl 0 keeps it.
  // The look's night fill scales both fill terms in step with the night factor; 1 leaves them as they are.
  const nightFill = () => 1 + (skyLook.nightFill - 1) * uniforms.uNight.value;
  const currentEnvironmentIntensity = () =>
    (look.ibl > 0 ? look.ibl * light.diffuse : environmentIntensity) * nightFill();
  function applyLookLighting() {
    skyLight.intensity = hemisphereBase * look.fillScale * nightFill();
    uniforms.uFogColor.value.copy(baseFogColor);
    // Fade the sun tint out at night and under heavy cloud (light.beam), like the sun itself.
    tintFogColor(uniforms.uFogColor.value, uniforms.uSunColor.value,
      look.fogSunTint * (1 - uniforms.uNight.value) * Math.min(1, Math.max(0, light.beam)));
    if (environment && scene.environment === environment.texture) scene.environmentIntensity = currentEnvironmentIntensity();
  }
  let light = { deck: 0, beam: 1, diffuse: 1 };
  let shaftsVisible = false;
  let cloudCamera = gameplayCamera;
  let streetProbe = null, frameCount = 0, streetProbeFrame = -1;
  // Mirror glass reads the real far side of its street from this cube (see street-probe.js).
  function tickStreetProbe(activeRenderer, activeScene, view) {
    // A pass that swaps every material for one of its own is not the picture the glass should show.
    if (activeRenderer !== renderer || activeScene.overrideMaterial || streetProbeFrame === frameCount) return;
    streetProbeFrame = frameCount;
    const size = probesStreet(currentQuality) ? STREET_PROBE.size[currentQuality] : 0;
    if (streetProbe && streetProbe.size !== size) {
      streetProbe.dispose();
      streetProbe = null;
    }
    if (!size) {
      uniforms.tStreetProbe.value = null;
      uniforms.uStreetProbe.value.w = 0;
      return;
    }
    streetProbe ??= createStreetProbe(THREE,{ size });
    const held = streetProbe.tick(renderer,activeScene,view,frameCount);
    uniforms.tStreetProbe.value = held.texture;
    uniforms.uStreetProbe.value.set(held.x,held.y,held.z,held.on);
    stats.streetProbeFaces = streetProbe.faces;
  }
  const invalidate = () => { force = true; historyValid = false; moved = true; };
  const restoreContext = () => {
    invalidate();
    environmentAt = -Infinity;
  };
  events?.addEventListener('teleport',invalidate);
  renderer.domElement?.addEventListener?.('webglcontextrestored',restoreContext);
  const service = {
    sun: sunlight,
    setLook(nameOrObject) {
      applyWorldLook(look, nameOrObject);
      applyLookLighting();
      applySkyLook(skyLook, nameOrObject);
      internal.skyAfterglow.value = skyLook.cloudAfterglow;
      internal.skyCloudBoost.value = skyLook.cloudBoost;
      internal.skyGlow.value = skyLook.skyGlow;
      internal.skyCumulusEdge.value = skyLook.cumulusEdge - 1;
      // Re-derive the key light with the new sun fields on the next update.
      lastWeather = null;
    },
    getLook: () => ({ ...look }),
    patchMaterial: materialToPatch => patchMaterial(materialToPatch,ctx),
    renderLightShafts,
    getStats: () => ({ ...stats, cloudWidth, cloudHeight, halfFloat, quality: currentQuality }),
    invalidate,
  };
  ctx.services.sky = service;

  function pass(shader, target) {
    const previous = renderer.getRenderTarget();
    const face = renderer.getActiveCubeFace();
    const mip = renderer.getActiveMipmapLevel();
    const xr = renderer.xr.enabled;
    try {
      renderer.xr.enabled = false;
      quad.material = shader;
      renderer.setRenderTarget(target);
      renderer.render(passScene,passCamera);
    } finally {
      renderer.setRenderTarget(previous,face,mip);
      renderer.xr.enabled = xr;
    }
  }

  function renderLightShafts({ camera: view, depth, width, height }) {
    if (!shaftsVisible || view !== cloudCamera || !depth) return null;
    const target = buffers.shafts;
    target.setSize(Math.max(1,Math.ceil(width*0.25)),Math.max(1,Math.ceil(height*0.25)));
    internal.skySceneDepth.value = depth;
    updateViewUniforms(internal,view);
    pass(shaftsPass,target);
    stats.shaftsPasses++;
    return { texture: target.texture, strength: 1 };
  }

  function applyQuality() {
    const requested = ctx.settings?.quality;
    const name = Object.hasOwn(SKY_QUALITY,requested) ? requested : 'high';
    const changed = currentQuality !== name;
    currentQuality = name;
    quality = SKY_QUALITY[name];
    renderer.getDrawingBufferSize(pixelSize);
    const [width,height] = cloudBufferSize(pixelSize.x,pixelSize.y,name);
    if (width !== cloudWidth || height !== cloudHeight || changed) {
      cloudWidth = width;
      cloudHeight = height;
      buffers.cloud.forEach(target => target.setSize(width,height));
      historyValid = false;
    }
    if (changed) {
      buffers.shadow.setSize(quality.shadow,quality.shadow);
      dropsGeometry.setDrawRange(0,quality.rain);
      streakGeometry.setDrawRange(0,quality.rain*RAIN_STREAK.pointBudgetScale);
      internal.skySteps.value = quality.steps;
      internal.skyLightSteps.value = quality.lightSteps;
      internal.skyInterleave.value = Number(quality.interleave === true);
      // The cumulus volumes take a few hundred milliseconds to fill, so only the tiers that use them pay.
      if (quality.rich && !cumulusNoise) {
        cumulusNoise = [dataTexture(THREE,makeCloudVolume(64,0x5102),64,true),
          dataTexture(THREE,makeCloudVolume(32,0x1207,true),32,true)];
      }
      internal.skyRich.value = Number(quality.rich === true);
      internal.skyRichSteps.value = quality.richSteps ?? quality.steps;
      internal.skyCumulusShape.value = quality.rich ? cumulusNoise[0] : shapeNoise;
      internal.skyCumulusDetail.value = quality.rich ? cumulusNoise[1] : detailNoise;
      shadowAt = -Infinity;
    }
    internal.skyPixelRatio.value = Math.min(1.75,renderer.getPixelRatio());
  }

  function updateAstronomy(instant, zone, e, n, h) {
    const ephemeris = previousEphemeris;
    if (ephemeris && zone === ephemeris.zone && Math.abs(instant-ephemeris.instant) < 1000 &&
        Math.hypot(e-ephemeris.e,n-ephemeris.n) < 70 && Math.abs(h-ephemeris.h) < 50) return;
    [lon,lat] = unproject(zone,e,n);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) { lat = 38.7154576; lon = -9.1440371; }
    const convergence = gridConvergence(zone,lon,lat);
    const solar = solarPosition(lat,lon,instant);
    const lunar = lunarPosition(lat,lon,instant,h,convergence);
    elevation = solar.elevation;
    geometricElevation = solar.geometricElevation;
    currentSun.set(...rotateToGrid(solar.direction,convergence));
    uniforms.uSunDir.value.copy(currentSun);
    uniforms.uMoonDir.value.set(...lunar.direction);
    internal.skyMoonLight.value.set(...lunar.lightDirection);
    internal.skyMoonRadius.value = lunar.angularRadius;
    internal.skyMoonIlluminated.value = lunar.illuminated;
    const rows = equatorialToGrid(lat,lon,instant,convergence);
    internal.skyEquatorial.value.set(...rows.flat());
    internal.skyCelestialPole.value.set(...transformDirection(rows,[0,0,1]));
    internal.skyGalaxyPole.value.set(...transformDirection(rows,GALACTIC_POLE));
    internal.skyGalaxyCentre.value.set(...transformDirection(rows,GALACTIC_CENTRE));
    const year = new Date(instant).getUTCFullYear();
    uniforms.uSeason.value = (instant-Date.UTC(year,0,1))/(Date.UTC(year+1,0,1)-Date.UTC(year,0,1));
    const nextCivilKey = `${zone}/${Math.floor(instant/60_000)}`;
    if (civilKey !== nextCivilKey) {
      civilKey = nextCivilKey;
      hour = civilHour(instant,zone);
    }
    if (ephemeris && Math.abs(instant-ephemeris.instant) > DAY/96) historyValid = false;
    previousEphemeris = { zone, instant, e, n, h };
  }

  function updateLighting(air, height) {
    light = weatherLight(air,elevation,height);
    const beam = solarLightAt(height, geometricElevation, elevation, air.haze, air.cloudCover);
    internal.skySolarTransmission.value.set(...beam.transmission).multiplyScalar(light.beam);
    internal.skyDeckDarkening.value = 1 - light.diffuse;
    uniforms.uSunColor.value.setRGB(...warmSunColor(beam.color, elevation, skyLook.sunWarmth));
    uniforms.uSunIntensity.value = beam.intensity * light.beam * skyLook.sunStrength;
    uniforms.uNight.value = 1-smooth(-8,3,elevation);
    internal.skyNight.value = 1-smooth(-13,-3,elevation);
    const twilight = twilightAirWeight(currentSun.y);
    uniforms.uSkyTwilight.value = twilight;
    sunlight.color.copy(uniforms.uSunColor.value);
    sunlight.intensity = uniforms.uSunIntensity.value;
    const lunarFill = internal.skyMoonIlluminated.value * smooth(0,0.4,uniforms.uMoonDir.value.y) * internal.skyNight.value;
    const fill = diffuseSkyLight(elevation, air.cloudCover, air.storm, lunarFill, halfFloat);
    uniforms.uSkyAmbient.value.set(...fill.ambient).multiplyScalar(light.diffuse);
    internal.skyCloudAmbient.value.set(...fill.cloudAmbient).multiplyScalar(light.diffuse);
    skyLight.color.setRGB(...fill.ambient).multiplyScalar(light.diffuse);
    skyLight.groundColor.setRGB(...fill.groundBounce).multiplyScalar(light.diffuse);
    hemisphereBase = fill.hemisphereIntensity;
    fairCumulus = fill.fairCumulus;
    environmentIntensity = fill.environmentIntensity * light.diffuse;
    baseFogColor.setRGB(...fill.fogColor).multiplyScalar(fogLightScale(light.diffuse,uniforms.uNight.value,twilight));
    applyLookLighting();
  }

  function renderAtmosphere(air, h) {
    const altitude = clamp(h,5,99_000);
    const hazeChanged = force || Math.abs(air.haze-previousHaze) > 0.027;
    if (hazeChanged) {
      previousHaze = air.haze;
      internal.skyHaze.value = air.haze;
      pass(transmittancePass,buffers.transmittance);
      pass(multiplePass,buffers.multiple);
      stats.atmospherePasses += 2;
    }
    const altitudeThreshold = 25 + altitude*0.025;
    const viewChanged = hazeChanged || Math.abs(altitude-lastAtmosphereH) > altitudeThreshold ||
      currentSun.dot(lastAtmosphereSun) < 0.999995;
    if (viewChanged) {
      internal.skyObserver.value = altitude*0.001;
      pass(skyPass,buffers.sky);
      stats.atmospherePasses++;
      lastAtmosphereSun.copy(currentSun);
      lastAtmosphereH = altitude;
    }
    const darkening = internal.skyDeckDarkening.value;
    const rainHaze = internal.skyRainHaze.value;
    const rainChanged = (rainHaze.w === 0) !== (lastRainHaze.w === 0) ||
      Math.abs(rainHaze.w - lastRainHaze.w) > 0.003 || (rainHaze.w > 0 &&
        Math.max(Math.abs(rainHaze.x - lastRainHaze.x), Math.abs(rainHaze.y - lastRainHaze.y),
          Math.abs(rainHaze.z - lastRainHaze.z)) > 0.003);
    if (viewChanged || Math.abs(lastAerialDarkening-darkening) > 0.025 ||
        darkening === 0 && lastAerialDarkening !== 0 || rainChanged) {
      pass(aerialPass,buffers.aerial);
      stats.atmospherePasses++;
      lastAerialDarkening = darkening;
      lastRainHaze.copy(rainHaze);
    }
  }

  function renderClouds(e, s, h, wind) {
    internal.skyCloudAnchor.value.set(e*0.001,s*0.001);
    internal.skyCloudWind.value.set(wind[0]*0.001,wind[1]*0.001);
    internal.skyCameraAltitude.value = clamp(h*0.001,0.005,99);
    internal.skyCloudTime.value = modulo(elapsed,4096);
    const dx = e-previousE, dy = h-previousH, dz = s-previousS;
    internal.skyHistoryWeight.value = quality.temporal && historyValid && Math.hypot(dx,dy,dz) < 380 ? 0.83 : 0;
    internal.skyReprojectionDelta.value.set((dx-wind[0]+previousWind[0])*0.001,dy*0.001,
      (dz-wind[1]+previousWind[1])*0.001);
    internal.skyFrame.value = stats.cloudFrames % 64;
    internal.skyHistory.value = buffers.cloud[historyRead].texture;
    const write = 1-historyRead;
    const march = () => pass(cloudPass,buffers.cloud[write]);
    const timed = ctx.services.render?.measureAhead;
    if (timed) timed('Clouds',march);
    else march();
    historyRead = write;
    internal.skyCloudBuffer.value = buffers.cloud[write].texture;
    historyValid = true;
    previousE = e; previousS = s; previousH = h; previousWind = wind;
    internal.skyPreviousViewProjection.value.copy(currentViewProjection);
    stats.cloudFrames++;
  }

  function renderShadow(air,e,s,originE,originN) {
    if (force || Math.hypot(shadowE-e,shadowS-s) > 2600 || elapsed-shadowAt > 0.48 ||
        currentSun.dot(lastShadowSun) < 0.99986 || Math.abs(shadowCover-air.cloudCover) > 0.13) {
      const step = SHADOW_EXTENT*1000/quality.shadow;
      shadowE = Math.round(e/step)*step;
      shadowS = Math.round(s/step)*step;
      internal.skyCloudAnchor.value.set(shadowE*0.001,shadowS*0.001);
      internal.skyGoldenCloud.value = goldenSurfaceLight(elevation,air.cloudCover);
      // The look's extra cumulus dresses the sky only: a cloud shadow parked over the player would flatten
      // the key-light contrast the look is for.
      const cover = internal.skyLayerCover.value;
      cover.y -= lookCumulus;
      pass(shadowPass,buffers.shadow);
      cover.y += lookCumulus;
      lastShadowSun.copy(currentSun);
      shadowAt = elapsed;
      shadowCover = air.cloudCover;
      stats.shadowPasses++;
    }
    cloudShadowTransform(uniforms.uCloudShadowMatrix.value,shadowE,shadowS,originE,originN);
    uniforms.uSkyCloudShadowEnabled.value = Number(elevation > 1.6);
  }

  function renderEnvironment(air, e, s) {
    if (!pmrem || (environment && elapsed-environmentAt < 1.8)) return;
    // Reflected clouds drift with the wind, so their environment is also renewed on a timer.
    const drifted = reflectsClouds(currentQuality) && elapsed-environmentAt > REFLECT_CLOUD_PERIOD;
    if (environment && !force && lastEnvironmentSun.dot(currentSun) > 0.99966 &&
        Math.abs(environmentCover-air.cloudCover) < 0.063 && Math.abs(environmentHaze-air.haze) < 0.11 &&
        !moved && !drifted) return;
    // The shadow pass may have moved the cloud anchor to its own grid.
    internal.skyCloudAnchor.value.set(e*0.001,s*0.001);
    const next = pmrem.fromScene(reflectScene,0.045,0.1,1000);
    const domed = domesClouds(currentQuality);
    uniforms.tSkyCloudDome.value = domed ? cloudDome.texture : null;
    internal.skyCloudDomeOn.value = Number(domed);
    scene.environment = next.texture;
    scene.environmentIntensity = currentEnvironmentIntensity();
    environment?.dispose();
    environment = next;
    environmentAt = elapsed;
    lastEnvironmentSun.copy(currentSun);
    environmentCover = air.cloudCover;
    environmentHaze = air.haze;
    stats.environmentUpdates++;
    moved = false;
  }

  function update(dt = 0) {
    if (disposed || renderer.getContext().isContextLost()) return;
    const step = Number.isFinite(dt) ? Math.max(dt,0) : 0;
    elapsed += step;
    frameCount++;
    applyQuality();
    const camera = ctx.services.render?.photo?.camera ?? gameplayCamera;
    if (camera !== cloudCamera) {
      cloudCamera = camera;
      invalidate();
    }
    camera.updateMatrixWorld();
    updateViewUniforms(internal,camera);
    viewRotation.copy(camera.matrixWorldInverse).setPosition(0,0,0);
    currentViewProjection.multiplyMatrices(camera.projectionMatrix,viewRotation);
    const originE = ctx.origin?.e ?? 0, originN = ctx.origin?.n ?? 0;
    const e = originE+camera.position.x, s = camera.position.z-originN;
    const h = camera.position.y;
    const zone = ctx.player?.zone ?? 0;
    if (zone !== lastZone) {
      lastZone = zone;
      invalidate();
    }
    const date = ctx.settings?.date;
    const instant = date instanceof Date && Number.isFinite(date.getTime()) ? date.getTime() : fallbackInstant;
    updateAstronomy(instant,zone,e,-s,h);
    const key = `${zone}/${Math.floor(instant/3_600_000)}`;
    moved ||= skyKey !== key;
    skyKey = key;
    const state = weatherController.update(step,{ instant, zone, lat, lon, hour, elevation });
    const air = { ...state, haze: state.haze * (0.90+0.32*coastalHumidity(zone,lat,lon)) };
    if (!lastWeather || Math.abs(lastWeather.haze-air.haze) > 0.008 ||
        lastWeather.low !== air.stratocumulus || lastWeather.middle !== air.altostratus ||
        lastWeather.rain !== air.rain || lastWeather.storm !== air.storm || lastWeather.cover !== air.cloudCover ||
        Math.abs(lastWeather.height-h) > 25 ||
        currentSun.dot(lastLightingSun) < 0.9999998 || force) {
      updateLighting(air,h);
      lastLightingSun.copy(currentSun);
      lastWeather = { haze: air.haze, cover: air.cloudCover, height: h, low: air.stratocumulus,
        middle: air.altostratus, rain: air.rain, storm: air.storm };
    }
    uniforms.uCloudCover.value = air.cloudCover;
    uniforms.uWindDir.value.set(...air.windDir);
    uniforms.uWindSpeed.value = air.wind;
    uniforms.uWetness.value = air.wetness;
    uniforms.uSkyFogHeight.value = air.ceiling;
    const terrainFog = smooth(0.00055,0.0016,air.fog);
    const visibleRain = rainStreakAmount(air.rain, internal.skyNight.value);
    const snow = snowClimateAt(instant, zone, air);
    updateSnowUniforms(snowState, snow, originE, originN);
    const phase = visibleRain > 0.018 && h > 850
      ? precipitationPhase(snowAt(snow, e, -s)[2], h) : null;
    const liquidRain = visibleRain * (phase?.rain ?? 1);
    const streakBlend = daylightRainBlend(visibleRain,internal.skyNight.value);
    const deck = zone ? inversion(zone,e,-s,h,hour,elevation,uniforms.uSeason.value,air.preset) : null;
    cloudBank.update(deck,originE,originN);
    uniforms.uFogDensity.value = (air.fog + (deck?.fog ?? 0)) * look.fogScale;
    const { r, g, b } = uniforms.uFogColor.value;
    const hazeDensity = rainHazeDensity(liquidRain,streakBlend);
    internal.skyRainHaze.value.set(...rainHazeColor(r,g,b),hazeDensity / RAIN_HAZE.maximumExtinction);
    const ground = terrainFog>0 || visibleRain>0.018 ? ctx.world?.sampleGround?.(e,-s) : null;
    const floor = Number.isFinite(ground) ? ground :
      (ctx.player?.mode !== 'fly' && Number.isFinite(ctx.player?.h) ? ctx.player.h : 0);
    const fogTarget = clamp(floor,0,1000)*terrainFog;
    fogBase = force ? fogTarget : lerp(fogBase,fogTarget,-Math.expm1(-step/3.5));
    uniforms.uSkyFogBase.value = deck?.fog ? Math.max(fogBase,h) : fogBase;
    uniforms.uSkyPatchOrigin.value.set(originE,-originN);
    fog.color.copy(uniforms.uFogColor.value);
    fog.density = air.fog * Math.exp(-Math.max(0,h-fogBase)/air.ceiling) * 0.63;
    if (deck?.fog) fog.density += deck.fog;
    fog.density *= look.fogScale;
    // The look's fair-weather cumulus fades out with broken cover and in the evening, as real cumulus does,
    // so the low-sun horizon gradient stays open.
    lookCumulus = skyLook.cumulus*(1-smooth(0.25,0.55,air.cloudCover))*smooth(4,12,elevation);
    internal.skyLayerCover.value.set(air.stratocumulus,air.cumulus+fairCumulus+lookCumulus,air.altostratus,air.cirrus);
    internal.skyWeatherRain.value = air.rain;
    internal.skyHeat.value = air.heat*smooth(10,48,elevation);
    internal.skyRainbow.value = air.rain > 0.035 && elevation > 0 && elevation < 42 &&
      light.deck < 0.65 && uniforms.uSunIntensity.value > 0.22
      ? rainbowStrength(air,elevation,uniforms.uSunIntensity.value,light.deck,
        showerAt(weatherPixels,weatherMapSize,air,{ e, s, height: h },currentSun)) * (phase?.rain ?? 1) : 0;
    internal.skyTime.value = modulo(elapsed,8192);
    internal.skyStarDistance.value = camera.far*0.995;
    const eyeSun = temp.copy(currentSun).transformDirection(viewRotation);
    const sunInView = eyeSun.z < -0.025;
    if (sunInView) {
      eyeSun.applyMatrix4(camera.projectionMatrix);
      internal.skySunScreen.value.set(0.5+eyeSun.x*0.5,0.5+eyeSun.y*0.5);
    }
    shaftsVisible = quality.shafts && elevation > -0.88 && sunInView &&
      Math.abs(eyeSun.x)<1.9 && Math.abs(eyeSun.y)<1.9 && air.cloudCover+0.40*fairCumulus>0.15;
    if (Math.hypot(cityE-e,cityS-s)>800 || lastCityZone !== zone) {
      const sources = cityLights(zone,e,-s);
      internal.skyGalaxyCityGlow.value = sources.reduce((sum, source) => sum + source.strength, 0);
      internal.skyCloudSpill.value = localCloudGlow(sources);
      internal.skyCities.value.forEach((v,i) => {
        const source = sources[i];
        if (source) v.set(source.east,source.south,source.strength,source.distance*0.001);
        else v.set(0,0,0,0);
      });
      cityE = e; cityS = s; lastCityZone = zone;
    }
    wetDeckLight(light.deck, air.rain, elevation, internal.skyCloudSpill.value,
      internal.skyMoonIlluminated.value * smooth(0,0.5,uniforms.uMoonDir.value.y), internal.skyWetDeck.value);
    const starMode = starVisibility(currentSun.y,internal.skyGalaxyCityGlow.value,
      internal.skyMoonIlluminated.value,uniforms.uMoonDir.value.y);
    internal.skyDarkSite.value = starMode.rural;
    internal.skyUrbanStars.value = starMode.urban;
    stars.visible = starMode.rural > 0;
    legacyStars.visible = internal.skyNight.value > 0.002 && starMode.rural < 1;
    const precipitationVisible = visibleRain > 0.018 && h < 4500;
    const lampBlend = smooth(0.82,1,internal.skyNight.value);
    const lampRainActive = precipitationVisible && liquidRain > 0.018 && lampBlend > 0;
    const localLightsActive = uniforms.uNight.value > 0.52 && (air.wetness > 0.08 || lampRainActive);
    if (localLightsActive) nightViewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    nightLights.update({ zone, e, s, h, originE, originN, hour, active: localLightsActive,
      viewProjection: nightViewProjection.elements, eye: camera.position, layers: camera.layers.mask });
    const lampCount = lampUniforms.nightLampCount.value;
    lampRain.visible = lampRainActive && lampCount > 0;
    if (lampRain.visible) lampRainGeometry.setDrawRange(0, lampCount * LAMP_RAIN_POINTS);
    internal.skyLampRainBlend.value = lampBlend;
    drops.visible = precipitationVisible && (streakBlend < 1 || phase?.rain < 1);
    streaks.visible = precipitationVisible && streakBlend > 0 && liquidRain > 0;
    if (precipitationVisible) {
      dropClock = modulo(dropClock + step*26,58);
      dayDropClock = modulo(dayDropClock + step*8,30);
      internal.skyDropClock.value = dropClock;
      internal.skyDayDropClock.value = dayDropClock;
      internal.skyRain.value = visibleRain;
      internal.skyRainStreakBlend.value = streakBlend;
      internal.skyRainFloor.value = floor;
      internal.skyRainAnchor.value.set(modulo(e,82),modulo(h,58),modulo(s,82));
      internal.skyDayRainAnchor.value.set(modulo(e,46),modulo(h,30),modulo(s,46));
      internal.skyWindOffset.value.set(modulo(air.windOffset[0],82),modulo(air.windOffset[1],82));
      internal.skyDayRainWind.value.set(modulo(0.36*air.windOffset[0],46),modulo(0.36*air.windOffset[1],46));
      internal.skyWindVelocity.value.copy(uniforms.uWindDir.value).multiplyScalar(air.wind);
      if (streaks.visible || lampRain.visible) internal.skyStreakRate.value = liquidRain;
      if (lampRain.visible) {
        lampFall.value = modulo(lampFall.value + step * RAIN_STREAK.fallStep, LAMP_RAIN_HEIGHT);
      }
      if (streaks.visible) {
        const { span, height, fallStep, windDrift } = RAIN_STREAK;
        const dayFall = internal.skyStreakFall;
        dayFall.value = modulo(dayFall.value + step * fallStep,height);
        internal.skyStreakAnchor.value.set(modulo(e,span),modulo(h,height),modulo(s,span));
        internal.skyStreakWind.value.set(modulo(windDrift*air.windOffset[0],span),modulo(windDrift*air.windOffset[1],span));
      }
      if (phase && phase.rain < 1) {
        const { width, height, snowSpeed, sleetSpeed, windDrift } = FROZEN_VOLUME;
        const clock = internal.skyFrozenClock.value;
        clock.set(modulo(clock.x + step * snowSpeed, height), modulo(clock.y + step * sleetSpeed, height));
        internal.skyFrozenPhase.value.set(phase.sleet, phase.snow);
        internal.skyFrozenAnchor.value.set(modulo(e,width),modulo(h,height),modulo(s,width));
        internal.skyFrozenWind.value.set(modulo(windDrift*air.windOffset[0],width),modulo(windDrift*air.windOffset[1],width));
        drops.material = frozenMaterial;
      } else drops.material = rainMaterial;
    }

    sunlight.castShadow = currentQuality !== 'low' && elevation>2 && h<1600 && light.beam > 0.04;
    lightAnchor.copy(camera.position);
    if (sunlight.castShadow) {
      right.set(0,1,0).cross(currentSun).normalize();
      up.crossVectors(currentSun,right).normalize();
      const texel = 2*shadowWidth / sunlight.shadow.mapSize.x;
      for (const axis of [right,up]) {
        const value = lightAnchor.dot(axis);
        lightAnchor.addScaledVector(axis,Math.round(value/texel)*texel-value);
      }
    }
    sunlight.target.position.copy(lightAnchor);
    sunlight.position.copy(lightAnchor).addScaledVector(currentSun,235);

    renderAtmosphere(air,h);
    uniforms.uSkyAerialEnabled.value = 1;
    renderClouds(e,s,h,air.windOffset);
    renderShadow(air,e,s,originE,originN);
    renderEnvironment(air,e,s);
    force = false;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    events?.removeEventListener('teleport',invalidate);
    renderer.domElement?.removeEventListener?.('webglcontextrestored',restoreContext);
    scene.remove(display,stars,legacyStars,drops,streaks,lampRain,sunlight,sunlight.target,skyLight);
    nightLights.dispose();
    cloudBank.dispose();
    if (scene.fog === fog) scene.fog = previousFog;
    if (environment && scene.environment === environment.texture) {
      scene.environment = previousEnvironment;
      scene.environmentIntensity = previousEnvironmentIntensity;
    }
    environment?.dispose();
    pmrem?.dispose();
    sunlight.shadow.dispose();
    geometry.dispose(); starGeometry.dispose(); legacyStarGeometry.dispose();
    dropsGeometry.dispose(); streakGeometry.dispose(); lampRainGeometry.dispose();
    materials.forEach(value => value.dispose());
    [shapeNoise,detailNoise,weatherMap,...(cumulusNoise ?? [])].forEach(value => value.dispose());
    [buffers.transmittance,buffers.multiple,buffers.sky,buffers.aerial,buffers.shadow,buffers.shafts,...buffers.cloud,
      reflectCloud,cloudDome]
      .forEach(value => value.dispose());
    streetProbe?.dispose();
    streetProbe = null;
    uniforms.tStreetProbe.value = null;
    uniforms.uStreetProbe.value.w = 0;
    for (const name of ['tTransmittance','tSkyMulti','tSkyView','tAerialPerspective','tCloudShadow','tSkyCloudDome']) {
      uniforms[name].value = null;
    }
    uniforms.uSkyAerialEnabled.value = uniforms.uSkyCloudShadowEnabled.value = 0;
    snowState.lsSnowActive.value = 0;
    uniforms.uWetness.value = 0;
    if (ctx.services.weather?.getState === weatherController.getState) {
      if (previousWeather === undefined) delete ctx.services.weather;
      else ctx.services.weather = previousWeather;
    }
    if (ctx.services.sky === service) {
      if (previousSky === undefined) delete ctx.services.sky;
      else ctx.services.sky = previousSky;
    }
  }
  return {
    update,
    dispose,
    onTileAdded: nightLights.add,
    onTileRemoved: nightLights.remove,
    selftest() {
      const { cloudFrames, atmospherePasses, shadowPasses } = stats;
      return { ok: !disposed && cloudFrames > 0 && atmospherePasses >= 4 && shadowPasses > 0, ...service.getStats() };
    },
  };
}

let runtime;
export default {
  id: 'sky',
  order: 10,
  async init(ctx) {
    runtime?.dispose();
    runtime = createSkyRuntime(ctx);
  },
  onTileAdded(key, group, payload) { runtime?.onTileAdded(key,payload,group); },
  onTileRemoved(key) { runtime?.onTileRemoved(key); },
  update(dt) { runtime?.update(dt); },
  selftest() { return runtime?.selftest() ?? { ok: false }; },
  dispose() {
    runtime?.dispose();
    runtime = undefined;
  },
};
