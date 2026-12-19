import { createCoastalPlatformMaterial } from '../ground/materials.js';
import { buildImplicitPlatform, PLATFORM_KEY } from '../ground/platforms.js';
import { createWaterMaterial } from '../ground/water-material.js';
import { lowerSeaFloor, SEA, seatLegacyMarineWater } from './build.js';
import { createCoastAtlas } from './atlas.js';
import { createCapture } from './capture.js';
import { makeGrid, QUALITY } from './grid.js';
import { hideLakeLandmark } from './lake-landmark.js';
import { LAKE_MESH_KEY } from './lake-mesh.js';
import { LAKE_REFLECTION_HEIGHT, lakePlaneForView, lakeReflectionProfile } from './lake-planes.js';
import { DEADWOOD_KEY } from './lake-shores.js';
import { createMarinaLights } from './marina-lights.js';
import { marineFloorFragment, marineFloorGrid, marineFloorVertex, MARINE_FLOOR_Z } from './marine-floor.js';
import { foamPattern } from './pattern.js';
import { ALGARVE, REGIONS, seaWeights, smooth } from './regions.js';
import { RIVER_SEGMENTS, riverReachForView } from './river-reaches.js';
import { MAX_RIVER_WAKES } from './river-surface.js';
import { createSmallRiverMaterial } from './small-river-material.js';
import { SMALL_RIVER_KEY } from './small-rivers.js';
import { surfaceVertex, surfaceFragment, sprayVertex, sprayFragment, stormSprayVertex,
  underwaterVertex, underwaterFragment } from './shaders.js';
import { stormSeaOptics, stormSeaState } from './storm-sea.js';
import { updateSprayLight } from './spray-light.js';
import { coastalEffects, createSwashMaterial } from './swash.js';
import { surfExposure } from './surf-exposure.js';
import { localSwell, MAX_IMPULSES, seaWeather, swellSnapshot, verticalWave, visualTide, waveTable } from './waves.js';

const presets = ['atlantic', 'estuary', 'nazare', 'islands', 'algarve'];
const geometryFor = (THREE, buffers) => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(buffers.positions, 3));
  geometry.setAttribute('aSpacing', new THREE.BufferAttribute(buffers.spacing, 1));
  geometry.setIndex(new THREE.BufferAttribute(buffers.indices, 1));
  return geometry;
};
const finite = (value, fallback) => Number.isFinite(value) ? value : fallback;
const limit = (value, a, b) => Math.min(b, Math.max(a, value));
const STORM_SPRAY_STEP = 18;

export function createOcean(ctx, skyChunks = null) {
  const { THREE, scene, camera, renderer, origin, services } = ctx;
  const atlas = createCoastAtlas(THREE), capture = createCapture(THREE);
  const marinaLights = createMarinaLights(atlas, THREE, ctx.world);
  let implicitPlatformMaterial;
  const pattern = new THREE.DataTexture(foamPattern(), 128, 128);
  pattern.wrapS = pattern.wrapT = THREE.RepeatWrapping;
  pattern.minFilter = THREE.LinearMipmapLinearFilter;
  pattern.magFilter = THREE.LinearFilter;
  pattern.generateMipmaps = true;
  pattern.needsUpdate = true;
  const vec2 = (x, y) => new THREE.Vector2(x, y);
  const vec3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const vec4s = length => Array.from({ length }, () => new THREE.Vector4());
  const fallback = {
    uNight: 0, uSunIntensity: 1, uSunDir: vec3(-0.49, 0.62, 0.60), uSunColor: vec3(1, 0.90, 0.76),
    uSkyAmbient: vec3(0.39, 0.49, 0.58), uWindDir: vec2(0.71, 0.71), uWindSpeed: 10,
    uCloudCover: 0.24, uWetness: 0, uFogDensity: 0.00008, uFogColor: vec3(0.49, 0.60, 0.66),
    tCloudShadow: null, uCloudShadowMatrix: new THREE.Matrix4(),
  };
  const uniforms = Object.fromEntries(Object.entries({
    ...fallback, oOrigin: vec2(), oRegionA: vec4s(REGIONS.length), oRegionB: vec4s(REGIONS.length), oAlgarve: vec2(),
    oWaveA: vec4s(8), oWaveB: vec4s(8), oImpulseA: vec4s(MAX_IMPULSES), oImpulseB: vec4s(MAX_IMPULSES),
    oImpulseCount: 0, oTime: 0, oTide: 0, oZone: 0, oPreset: -1, oSwell: 2, oFocus: 0,
    oStormSea: vec3(0, 0, 0), oStormSprayStep: STORM_SPRAY_STEP, oStormSprayRadius: 0,
    oStormOptics: vec2(0, 0), oRain: 0,
    oFoamPattern: pattern, oReflection: null, oReflectionMatrix: new THREE.Matrix4(),
    oPlanar: 0, oCloudMap: 0, oAerialEnabled: 0, oFogHeight: 420, oFogBase: 0, tAerialPerspective: null,
    oDepthProjection: vec2(-1, -0.2),
    uWaterSkyView: 0, tWaterSkyView: null, uWaterCloudDome: 0, tWaterCloudDome: null,
    oSceneDepth: null, oEyeWater: 0, oTurbidity: 0, oCameraFar: camera.far,
    oInverseProjection: new THREE.Matrix4(), oInverseView: new THREE.Matrix4(), oReverseDepth: 0,
    oPointScale: 900, oSprayRadius: 0, oSprayFill: vec3(0, 0, 0), oSprayBeam: vec3(0, 0, 0), oSprayDeckLift: 0,
  }).map(([name, value]) => [name, { value }]));
  Object.assign(uniforms, atlas.uniforms, marinaLights.uniforms);
  uniforms.oWaterFogBase = uniforms.oFogBase;
  const riverUniforms = {
    uRiverReach: { value: new THREE.Vector4() },
    uRiverSegments: { value: vec4s(RIVER_SEGMENTS) },
    uRiverWakes: { value: vec4s(MAX_RIVER_WAKES) },
    uRiverWakeCount: { value: 0 },
    uRiverTexture: uniforms.oReflection,
    uRiverMatrix: uniforms.oReflectionMatrix,
    uRiverPlanar: { value: 0 },
  };
  Object.assign(uniforms, riverUniforms);
  const lakeUniforms = {
    uLakePlane: { value: vec3(0, 0, 0) },
    uRiverTexture: uniforms.oReflection,
    uRiverMatrix: uniforms.oReflectionMatrix,
  };
  const coastalUniforms = Object.fromEntries([
    'oCoastMap', 'oCoastPages', 'oCoastShore', 'oCoastCorners', 'oOrigin', 'oTime', 'oTide', 'oRegionA', 'oRegionB',
    'oAlgarve', 'oZone', 'oPreset', 'oSwell', 'oFocus', 'oFoamPattern',
  ].map(name => [name, uniforms[name]]));
  const shader = (name, vertexShader, fragmentShader, options = {}) => new THREE.ShaderMaterial({
    name, uniforms, vertexShader, fragmentShader, ...options,
  });
  const withSky = Boolean(skyChunks?.aerialPerspectiveGLSL && skyChunks.fogGLSL && skyChunks.cloudShadowGLSL);
  const fragment = withSky ? surfaceFragment.replace('/* OCEAN_SKY_CHUNKS */',
    [skyChunks.aerialPerspectiveGLSL, skyChunks.fogGLSL, skyChunks.cloudShadowGLSL].join('\n')) : surfaceFragment;
  const surfaceMaterial = shader('ocean.surface', surfaceVertex, fragment, {
    side: THREE.DoubleSide,
    // Opaque geometry supplies ray depth underwater. The shader handles
    // visible substrate radiance in the shallows.
    transparent: false,
    depthWrite: true,
    defines: {},
  });
  const sprayMaterial = shader('ocean.spray', sprayVertex, sprayFragment, { transparent: true, depthWrite: false });
  const stormSprayMaterial = shader('ocean.storm-spray', stormSprayVertex, sprayFragment,
    { transparent: true, depthWrite: false, defines: {} });
  const floorMaterial = shader('ocean.seabed', marineFloorVertex, marineFloorFragment, {
    // Equal quantised depths at the horizon belong to the wave surface.
    depthFunc: THREE.LessDepth,
    transparent: false,
    depthWrite: true,
  });
  const overlayMaterial = shader('ocean.underwater', underwaterVertex, underwaterFragment, {
    transparent: true, depthTest: false, depthWrite: false,
  });
  const surface = new THREE.Mesh(new THREE.BufferGeometry(), surfaceMaterial);
  const floor = new THREE.Mesh(geometryFor(THREE, marineFloorGrid()), floorMaterial);
  const spray = new THREE.Points(new THREE.BufferGeometry(), sprayMaterial);
  const stormSpray = new THREE.Points(new THREE.BufferGeometry(), stormSprayMaterial);
  const overlay = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), overlayMaterial);
  for (const [object, name] of [[surface, 'Atlantic surface'], [floor, 'Atlantic seabed'],
    [spray, 'Atlantic breaker spray'], [stormSpray, 'Atlantic gale spray'], [overlay, 'Underwater view']]) {
    object.name = name;
    object.frustumCulled = false;
  }
  // Fill missing coverage after the other opaque scene geometries have had their depth test.
  floor.renderOrder = 10;
  spray.renderOrder = 20;
  stormSpray.renderOrder = 20;
  stormSpray.visible = false;
  overlay.renderOrder = 10000;
  overlay.visible = false;
  scene.add(surface, spray, overlay, floor, stormSpray);
  const screenSize = vec2();
  let quality, config, frame = 0, reflectionFrame = -Infinity, depthFrame = -1;
  let reflection, depthTarget;
  let riverReach = null, riverHeight, lakePlane, reflectionKind, reflectionHeight, lastAttempt = -1;
  let reflectionPose;
  const waterTiles = new Map(), riverTiles = new Map(), lakeTiles = new Map();
  const lakeMaterial = createWaterMaterial(ctx, { strictDepth: true });
  const smallRiverMaterial = createSmallRiverMaterial(ctx);
  // All three tile materials consume the Ocean atmosphere chunk, including
  // Ground's shared fallback. Keep the live uniform objects across rebases.
  function bindWaterWeather(material) {
    if (!material?.uniforms) return;
    material.uniforms.oStormOptics = uniforms.oStormOptics;
    material.uniforms.oRain = uniforms.oRain;
    material.uniforms.oWaterFogBase = uniforms.oFogBase;
  }
  bindWaterWeather(lakeMaterial);
  bindWaterWeather(smallRiverMaterial);
  let viewCamera = camera;
  let time = 0, zone = 0, originE = NaN, originN = NaN, shore = 512, eyeLevel = 0;
  let swellOverride, tideOverride, preset = -1, tide = 0, submerged = false;
  const impulses = [];
  const patched = new Map();
  const coastalMaterials = new Map();
  let disposed = false;

  function resizeTarget(target, scale, depth, widthMax, heightMax, source) {
    if (source) screenSize.set(source.width, source.height);
    else renderer.getDrawingBufferSize(screenSize);
    const aspect = Math.min(scale, widthMax / screenSize.x, heightMax / screenSize.y);
    const w = Math.max(32, Math.round(screenSize.x * aspect));
    const h = Math.max(32, Math.round(screenSize.y * aspect));
    if (!target) {
      const options = { depthBuffer: true, stencilBuffer: false };
      if (depth) options.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
      else {
        options.generateMipmaps = true;
        options.minFilter = THREE.LinearMipmapLinearFilter;
        if (renderer.extensions.has('EXT_color_buffer_float')) options.type = THREE.HalfFloatType;
      }
      return new THREE.WebGLRenderTarget(w, h, options);
    }
    if (w !== target.width || h !== target.height) target.setSize(w, h);
    return target;
  }

  function setQuality(name) {
    const next = Object.hasOwn(QUALITY, name) ? name : 'high';
    if (quality === next) return;
    quality = next;
    config = QUALITY[next];
    surface.geometry.dispose();
    surface.geometry = geometryFor(THREE, makeGrid(config));
    surfaceMaterial.defines = {
      O_WAVE_COUNT: config.waves, O_DETAIL: config.detail, O_PLANAR: Number(config.reflection > 0),
      ...(withSky ? { O_SKY_CHUNKS: 1 } : {}),
    };
    surfaceMaterial.needsUpdate = true;
    uniforms.oSprayRadius.value = 2 * config.spray;
    setSprayGrid(spray, config.spray, 4);
    // Higher settings increase the range while preserving world-space density.
    const stormSide = config.spray ? config.spray + 36 : 0;
    uniforms.oStormSprayRadius.value = Math.max(0, stormSide - 1) * STORM_SPRAY_STEP / 2;
    setSprayGrid(stormSpray, stormSide, STORM_SPRAY_STEP);
    stormSprayMaterial.defines = { O_WAVE_COUNT: config.waves };
    stormSprayMaterial.needsUpdate = true;
    if (!config.reflection) {
      reflection?.dispose();
      reflection = undefined;
      uniforms.oReflection.value = null;
    }
    reflectionFrame = -Infinity;
    depthFrame = -1;
  }

  function setSprayGrid(object, side, step) {
    const points = new Float32Array(side ** 2 * 3);
    const half = (side - 1) / 2;
    for (let i = 0; i < side ** 2; i++) {
      points[i * 3] = step * (i % side - half);
      points[i * 3 + 2] = step * (Math.floor(i / side) - half);
    }
    object.geometry.dispose();
    object.geometry = new THREE.BufferGeometry();
    object.geometry.setAttribute('position', new THREE.BufferAttribute(points, 3));
  }

  function localWaves(sampleZone, e, n, field) {
    const region = seaWeights(sampleZone, e, n, preset);
    const estuary = preset < 0 ? Math.max(region.estuary, (field?.tidal ?? 0) * 0.9) : region.estuary;
    const swell = localSwell(uniforms.oSwell.value, uniforms.oFocus.value, region.nazare, region.algarve, field?.shelter ?? 0);
    return { swell, estuary, focus: region.nazare * smooth(0.6, 3, uniforms.oFocus.value) };
  }

  function sampleSurface(e, n, field = atlas.sample(e, n)) {
    if (!field.wet) return null;
    return tide + verticalWave(e, n, time, {
      ...field, count: config.waves, ...localWaves(zone, e, n, field),
      energy: uniforms.oStormSea.value.x, exposure: surfExposure(e, n, field, atlas.sample),
    });
  }

  function refreshReflection(renderScene, activeCamera, height, kind) {
    const eye = activeCamera.position;
    const inland = kind !== 'ocean';
    const heightLimit = kind === 'lake' ? LAKE_REFLECTION_HEIGHT : inland ? 150 : 540;
    if (!config.reflection || renderer.capabilities.reverseDepthBuffer ||
      !(eye.y >= height + 0.06 && eye.y < height + heightLimit)) return 0;
    const m = activeCamera.matrixWorld.elements;
    const changed = inland && reflectionPose &&
      (Math.hypot(m[12] - reflectionPose[0], m[13] - reflectionPose[1], m[14] - reflectionPose[2]) > 5 ||
      m[8] * reflectionPose[3] + m[9] * reflectionPose[4] + m[10] * reflectionPose[5] < 0.985);
    if (reflection && !changed && reflectionKind === kind && Math.abs(reflectionHeight - height) < 0.12 &&
      frame - reflectionFrame < config.stride) return 1;
    if (lastAttempt === frame) return 0;
    lastAttempt = frame;
    const mirrored = capture.mirror(activeCamera, height, uniforms.oReflectionMatrix.value);
    if (!mirrored) return 0;
    reflection = resizeTarget(reflection, config.reflection, false, 960, 600, renderer.getRenderTarget());
    const hidden = [surface, floor, spray, stormSpray, overlay];
    if (inland) for (const objects of waterTiles.values()) hidden.push(...objects);
    capture.render(renderer, reflection, renderScene, mirrored, hidden);
    uniforms.oReflection.value = reflection.texture;
    reflectionFrame = frame;
    reflectionKind = kind;
    reflectionHeight = height;
    reflectionPose = inland ? [m[12], m[13], m[14], m[8], m[9], m[10]] : undefined;
    return 1;
  }

  function reflectionView(activeRenderer, activeCamera) {
    return !capture.busy && activeCamera === viewCamera && activeRenderer === renderer;
  }

  surface.onBeforeRender = (activeRenderer, renderScene, activeCamera) => {
    if (!reflectionView(activeRenderer, activeCamera)) return;
    // Fixture visibility and LOD are final after the engine adapter and Render
    // have prepared this camera. The ocean never changes those fixture batches.
    updateMarinaLights();
    const tidalRiver = Boolean(riverReach?.tidal);
    const enabled = !lakePlane && (!riverReach || tidalRiver) && (tidalRiver || shore < 240) ?
      refreshReflection(renderScene, activeCamera, tide, tidalRiver ? 'river' : 'ocean') : 0;
    uniforms.oPlanar.value = enabled;
    if (tidalRiver) riverUniforms.uRiverPlanar.value = enabled;
  };
  overlay.onBeforeRender = (activeRenderer, renderScene, activeCamera) => {
    if (capture.busy || activeCamera !== viewCamera || activeRenderer !== renderer) return;
    if (depthFrame === frame) return;
    depthTarget = resizeTarget(depthTarget, config.depth, true, 1152, 768, renderer.getRenderTarget());
    capture.render(renderer, depthTarget, renderScene, activeCamera, [overlay, spray, stormSpray]);
    uniforms.oSceneDepth.value = depthTarget.depthTexture;
    uniforms.oInverseProjection.value.copy(activeCamera.projectionMatrixInverse);
    uniforms.oInverseView.value.copy(activeCamera.matrixWorld);
    uniforms.oCameraFar.value = activeCamera.far;
    uniforms.oReverseDepth.value = Number(Boolean(renderer.capabilities.reverseDepthBuffer));
    depthFrame = frame;
  };

  function restoreTile(key) {
    const edits = patched.get(key);
    if (!edits) return;
    patched.delete(key);
    for (const { object, geometry, attribute, box, sphere, base, variant, restore } of edits) {
      if (restore) {
        restore();
        continue;
      }
      if (base) {
        const variants = coastalMaterials.get(base);
        const entry = variants.get(variant);
        object.material = base;
        if (--entry.count === 0) {
          entry.material.dispose();
          variants.delete(variant);
          if (!variants.size) coastalMaterials.delete(base);
        }
        continue;
      }
      geometry.dispose();
      geometry.setAttribute('position', attribute);
      geometry.boundingBox = box;
      geometry.boundingSphere = sphere;
    }
  }

  function addTile(key, group, payload) {
    atlas.set(key, payload);
    restoreTile(key);
    riverTiles.delete(key);
    lakeTiles.delete(key);
    waterTiles.delete(key);
    const data = payload.plugins?.ocean;
    if (data?.riverPlanes) riverTiles.set(key, payload);
    if (data?.lakePlanes?.length) lakeTiles.set(key, payload);
    const marine = data?.marine || data?.kind === SEA || Boolean(data?.shore);
    const sandy = Boolean(data?.beach && payload.level === 0);
    const lakeBed = payload.meshes?.some(mesh => mesh.key === LAKE_MESH_KEY && !mesh.seaSurface);
    const hasWater = lakeBed || payload.meshes?.some(mesh =>
      (mesh.key === 'gnd.water' || mesh.key === SMALL_RIVER_KEY) && !mesh.seaSurface);
    const landmark = lakeBed
      ? group?.children?.find(child => child.userData?.landmark === 'lagoas-das-sete-cidades') : undefined;
    if (!group) {
      marinaLights.set(key, payload);
      return;
    }
    const edits = [];
    const implicit = payload.sea && (data?.implicitPlatform === undefined
      ? buildImplicitPlatform(payload) : data.implicitPlatform);
    if (implicit) {
      if (!implicitPlatformMaterial) {
        implicitPlatformMaterial = createCoastalPlatformMaterial(ctx);
        services.sky?.patchMaterial?.(implicitPlatformMaterial);
        implicitPlatformMaterial.userData ??= {};
        implicitPlatformMaterial.userData.receiveCascade = false;
        services.render?.registerMaterial?.(implicitPlatformMaterial);
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(implicit.positions, 3));
      geometry.setAttribute('normal', new THREE.BufferAttribute(implicit.normals, 3));
      if (implicit.uvs) geometry.setAttribute('uv', new THREE.BufferAttribute(implicit.uvs, 2));
      for (const [name, { array, itemSize }] of Object.entries(implicit.attrs)) {
        geometry.setAttribute(name, new THREE.BufferAttribute(array, itemSize));
      }
      geometry.setIndex(new THREE.BufferAttribute(implicit.indices, 1));
      const platform = new THREE.Mesh(geometry, implicitPlatformMaterial);
      platform.userData.meshKey = PLATFORM_KEY;
      platform.receiveShadow = true;
      group.add(platform);
      edits.push({ restore() { group.remove(platform); geometry.dispose(); } });
    }
    marinaLights.set(key, payload, group);
    if (!marine && !sandy && !hasWater && !data?.pumice && !landmark) {
      if (edits.length) patched.set(key, edits);
      return;
    }
    const waterObjects = [];
    landmark?.traverse(object => {
      const restore = hideLakeLandmark(object);
      if (restore) edits.push({ restore });
    });
    group.traverse(object => {
      const meshKey = object.userData?.meshKey;
      const geometry = object.geometry, attribute = geometry?.getAttribute('position');
      if (!meshKey || !attribute) return;
      // The worker tags its separate sea batch, but the live scene has two
      // meshes with the same gnd.water key. The sea batch uses water kind 0.
      if (meshKey === 'gnd.water') bindWaterWeather(object.material);
      const waterAttribute = meshKey === 'gnd.water' ? geometry.getAttribute('aWater') : undefined;
      if ((meshKey === 'gnd.water' && waterAttribute?.array[1] !== 0) ||
        meshKey === LAKE_MESH_KEY || meshKey === SMALL_RIVER_KEY) waterObjects.push(object);
      const { boundingBox: box, boundingSphere: sphere } = geometry;
      const terrain = meshKey === 'gnd.terrain' || meshKey === 'fallback.terrain';
      const pumice = data?.pumice && meshKey === 'gnd.sand';
      const swash = !pumice && sandy && (terrain || meshKey === 'gnd.sand' || meshKey === PLATFORM_KEY);
      const seabed = marine && terrain;
      const seabedMode = seabed ? (data.enclosed ? 2 : 1) : 0;
      if (object.material?.terrainEffects) {
        const { oSwashEnabled, oSeabedEnabled } = object.material.coastalEffects;
        oSwashEnabled.value = Number(swash);
        oSeabedEnabled.value = seabedMode;
        edits.push({ restore() { oSwashEnabled.value = oSeabedEnabled.value = 0; } });
      } else if ((swash || seabed || pumice) && object.material?.isMeshStandardMaterial) {
        const base = object.material;
        const variant = pumice ? -1 : Number(swash) + seabedMode * 2;
        if (!coastalMaterials.has(base)) coastalMaterials.set(base, new Map());
        const variants = coastalMaterials.get(base);
        let entry = variants.get(variant);
        if (!entry) {
          const material = pumice ? base.clone() : createSwashMaterial(base, coastalUniforms, { swash, seabed: seabedMode });
          if (pumice) {
            material.coastalEffects = coastalEffects();
            material.defaultAttributeValues = base.defaultAttributeValues;
            material.onBeforeCompile = base.onBeforeCompile;
            material.customProgramCacheKey = () => base.customProgramCacheKey();
            material.color.setHex(0xe4ddca);
          }
          entry = { material, count: 0 };
          variants.set(variant, entry);
        }
        entry.count++;
        edits.push({ object, base, variant });
        object.material = entry.material;
      }
      if (waterAttribute || (terrain && marine)) {
        const lowered = waterAttribute ? seatLegacyMarineWater(attribute.array, waterAttribute) :
          lowerSeaFloor(attribute.array, data, payload.size);
        if (lowered === attribute.array) return;
        edits.push({ geometry, attribute, box, sphere });
        geometry.dispose();
        geometry.setAttribute('position', new THREE.BufferAttribute(lowered, 3));
        geometry.boundingBox = geometry.boundingSphere = null;
      }
    });
    if (waterObjects.length) waterTiles.set(key, waterObjects);
    if (edits.length) patched.set(key, edits);
  }

  function updateRiver(east, north, live) {
    const reach = preset < 0 ? riverReachForView(zone, east, north) : null;
    if (reach !== riverReach) {
      reflectionFrame = -Infinity;
      riverReach = reach;
      if (reach) for (let i = 1; i < reach.line.length; i++) {
        const [e, n] = reach.line[i - 1], [endE, endN] = reach.line[i];
        riverUniforms.uRiverSegments.value[i - 1].set(e, n, endE - e, endN - n);
      }
    }
    riverHeight = reach?.tidal ? tide : undefined;
    if (reach && !reach.tidal) {
      let nearest = Infinity;
      for (const tile of riverTiles.values()) {
        const height = tile.plugins.ocean.riverPlanes[reach.name];
        if (!Number.isFinite(height) || tile.zone !== zone) continue;
        const distance = Math.hypot(east - tile.originX - tile.size / 2, north - tile.originY - tile.size / 2);
        if (distance < nearest) {
          nearest = distance;
          riverHeight = height;
        }
      }
    }
    riverUniforms.uRiverReach.value.set(reach ? reach.line.length - 1 : 0, reach?.profile ?? 0,
      reach?.width ?? 0, riverHeight ?? 0);
    riverUniforms.uRiverPlanar.value = 0;
    let count = 0;
    if (reach?.tidal) {
      for (const { model, at, speed } of live.services?.life?.transit ?? []) {
        if (model !== 'rabelo' || !(speed > 0.35) || Math.hypot(at.e - east, at.n - north) > 400) continue;
        const length = Math.hypot(at.de, at.dn);
        if (!Number.isFinite(length) || length < 0.01) continue;
        const de = at.de / length, dn = at.dn / length;
        riverUniforms.uRiverWakes.value[count++].set(at.e - 7 * de, at.n - 7 * dn, de, dn);
        if (count === MAX_RIVER_WAKES) break;
      }
    }
    riverUniforms.uRiverWakeCount.value = count;
  }

  function updateMarinaLights() {
    marinaLights.update(zone, originE, originN, viewCamera, tide,
      uniforms.uNight.value, uniforms.uWindSpeed.value, quality);
  }

  function update(dt, live) {
    if (disposed) return;
    const settings = live.settings ?? {};
    setQuality(settings.quality);
    frame++;
    time = finite(live.uniforms?.uTime?.value, time + Math.max(0, finite(dt, 0)));
    const previousZone = zone;
    zone = finite(live.player?.zone, 0);
    const oldE = originE, oldN = originN;
    const previousCamera = viewCamera;
    viewCamera = live.services?.render?.photo?.camera ?? camera;
    originE = origin.e;
    originN = origin.n;
    if (oldE !== originE || oldN !== originN) {
      uniforms.oOrigin.value.set(originE, -originN);
      uniforms.oAlgarve.value.set(ALGARVE[0] - originE, originN - ALGARVE[1]);
      for (let i = 0; i < REGIONS.length; i++) {
        const [x, y, along, across, c, s, inner] = REGIONS[i];
        uniforms.oRegionA.value[i].set(x - originE, originN - y, along, across);
        uniforms.oRegionB.value[i].set(c, s, inner, 0);
      }
      reflectionFrame = -Infinity;
    }
    if (previousCamera !== viewCamera || previousZone !== zone) reflectionFrame = -Infinity;
    const eye = viewCamera.position;
    const e = originE + eye.x, n = originN - eye.z;
    atlas.update(zone, e, n);
    for (const name in fallback) uniforms[name].value = live.uniforms?.[name]?.value ?? fallback[name];
    const aerial = live.uniforms?.tAerialPerspective?.value;
    uniforms.tAerialPerspective.value = aerial ?? null;
    uniforms.tWaterSkyView.value = live.uniforms?.tSkyView?.value ?? null;
    uniforms.uWaterSkyView.value = Number(uniforms.tWaterSkyView.value !== null);
    uniforms.tWaterCloudDome.value = live.uniforms?.tSkyCloudDome?.value ?? null;
    uniforms.uWaterCloudDome.value = Number(uniforms.tWaterCloudDome.value !== null);
    uniforms.oAerialEnabled.value = Number(Boolean(withSky && aerial)) * (live.uniforms?.uSkyAerialEnabled?.value ?? 1);
    uniforms.oFogHeight.value = finite(live.uniforms?.uSkyFogHeight?.value, 420);
    uniforms.oFogBase.value = finite(live.uniforms?.uSkyFogBase?.value, 0);
    const projection = viewCamera.projectionMatrix.elements;
    uniforms.oDepthProjection.value.set(projection[10] ?? -1, projection[14] ?? -0.2);
    uniforms.oCloudMap.value = Number(Boolean(uniforms.tCloudShadow.value && live.uniforms?.uCloudShadowMatrix?.value)) *
      (live.uniforms?.uSkyCloudShadowEnabled?.value ?? 1);
    uniforms.oTime.value = time;
    tide = tideOverride ?? visualTide(settings.date);
    if (!renderer.isWebGLRenderer) updateMarinaLights();
    updateRiver(e, n, live);
    lakePlane = !riverReach && config.reflection && preset < 0 && lakeTiles.size ?
      lakePlaneForView(lakeTiles.values(), zone, e, n, eye.y, viewCamera.matrixWorld.elements) : undefined;
    uniforms.oTide.value = tide;
    uniforms.oZone.value = zone;
    uniforms.oPreset.value = preset;
    const air = live.services?.weather?.getState?.();
    const sea = seaWeather(air, uniforms.uWindSpeed.value, settings.date, swellOverride);
    uniforms.oSwell.value = sea.swell;
    uniforms.oFocus.value = sea.focus;
    const storm = stormSeaState(air, uniforms.uWindSpeed.value, sea.swell);
    uniforms.oStormSea.value.set(storm.energy, storm.caps, storm.spray);
    const optics = stormSeaOptics(uniforms.uCloudCover.value, uniforms.uWindSpeed.value);
    uniforms.oRain.value = Math.max(0, Math.min(1, finite(air?.rain, 0)));
    uniforms.oStormOptics.value.set(optics.deck, optics.chop);
    waveTable(originE, originN, time, config.waves, 1, uniforms.oWaveA.value, uniforms.oWaveB.value);
    surface.position.set(Math.floor(e / config.step) * config.step - originE, 0,
      Math.floor(-n / config.step) * config.step + originN);
    floor.position.set(surface.position.x, MARINE_FLOOR_Z, surface.position.z);
    const field = atlas.sample(e, n);
    shore = field.shore;
    spray.visible = config.spray > 0 && shore < 205 && eye.y > tide - 0.3 && eye.y < 110;
    stormSpray.visible = config.spray > 0 && storm.spray > 0 && sea.swell > 2.1 &&
      eye.y > tide - 0.3 && eye.y < tide + 420 &&
      (field.wet || shore < Math.min(480, uniforms.oStormSprayRadius.value));
    if (spray.visible) spray.position.set(Math.floor(e / 4) * 4 - originE, 0, Math.floor(-n / 4) * 4 + originN);
    if (stormSpray.visible) stormSpray.position.set(Math.floor(e / STORM_SPRAY_STEP) * STORM_SPRAY_STEP - originE,
      0, Math.floor(-n / STORM_SPRAY_STEP) * STORM_SPRAY_STEP + originN);
    if (spray.visible || stormSpray.visible) {
      updateSprayLight(uniforms, optics.deck);
      renderer.getDrawingBufferSize(screenSize);
      uniforms.oPointScale.value = 0.5 * screenSize.y * Math.abs(viewCamera.projectionMatrix.elements[5]);
    }
    let active = 0;
    for (let i = impulses.length - 1; i >= 0; i--) {
      const drop = impulses[i], age = time - drop.time;
      if (drop.zone !== zone || age > 5.5 || age < 0) impulses.splice(i, 1);
      else {
        uniforms.oImpulseA.value[active].set(drop.e - originE, originN - drop.n, age, drop.strength);
        uniforms.oImpulseB.value[active++].set(drop.radius, 0, 0, 0);
      }
    }
    uniforms.oImpulseCount.value = active;
    eyeLevel = field.wet && eye.y < tide + 16 ? sampleSurface(e, n, field) : null;
    submerged = eyeLevel !== null && eye.y < eyeLevel;
    overlay.visible = eyeLevel !== null && eye.y < eyeLevel + 0.045;
    if (overlay.visible) {
      uniforms.oEyeWater.value = eyeLevel;
      const estuary = seaWeights(zone, e, n, preset).estuary;
      uniforms.oTurbidity.value = preset < 0 ? Math.max(estuary, field.tidal * 0.9) : estuary;
    }
  }

  setQuality(ctx.settings?.quality);
  const deadwoodMaterial = new THREE.MeshStandardMaterial({ color: 0x524637, roughness: 0.96 });
  const unregisterDeadwood = services.materials?.register?.(DEADWOOD_KEY, deadwoodMaterial);
  const service = {
    coastalUniforms,
    surfaceMask: atlas.uniforms,
    groundRiverUniforms(activeRenderer, renderScene, activeCamera) {
      if (!riverReach || !reflectionView(activeRenderer, activeCamera)) return null;
      if (Number.isFinite(riverHeight)) {
        riverUniforms.uRiverPlanar.value = refreshReflection(renderScene, activeCamera, riverHeight, 'river');
      }
      return riverUniforms;
    },
    groundLakeUniforms(activeRenderer, renderScene, activeCamera) {
      if (!lakePlane || !reflectionView(activeRenderer, activeCamera)) return null;
      const [height, profile] = lakePlane;
      const enabled = refreshReflection(renderScene, activeCamera, height, 'lake');
      lakeUniforms.uLakePlane.value.set(height, lakeReflectionProfile(profile), enabled);
      return lakeUniforms;
    },
    getSwell(sampleZone, e, n) {
      if (![sampleZone, e, n].every(Number.isFinite)) return swellSnapshot(0, 0);
      const field = sampleZone === zone ? atlas.sample(e, n) : null;
      const { swell, estuary, focus } = localWaves(sampleZone, e, n, field);
      const exposure = field?.wet ? surfExposure(e, n, field, atlas.sample) : 0;
      return swellSnapshot(field?.wet === false ? 0 : swell, estuary, field?.shore, field?.slope, field?.beach,
        exposure, field ? uniforms.oStormSea.value.x : 0, field?.shelter, focus);
    },
    sampleSurface(e, n) {
      return Number.isFinite(e) && Number.isFinite(n) ? sampleSurface(e, n) : null;
    },
    isUnderwater: () => submerged,
    setSwell(metres = null) {
      swellOverride = Number.isFinite(metres) ? limit(metres, 0, 13) : undefined;
    },
    setPreset(name = 'auto') { preset = presets.indexOf(name); },
    setTide(metres = 0) {
      tideOverride = metres === null ? undefined : limit(finite(metres, 0), -3, 3);
      if (tideOverride !== undefined) tide = tideOverride;
    },
    addRipple(e, n, strength = 0.17, radius = 0.60) {
      if (![e, n, strength, radius].every(Number.isFinite) || !atlas.sample(e, n).wet) return false;
      if (impulses.length >= MAX_IMPULSES) impulses.shift();
      impulses.push({ e, n, time, zone, strength: limit(strength, -0.75, 0.75), radius: limit(radius, 0.2, 5) });
      return true;
    },
  };
  const unregister = services.materials?.register?.('ocean.surface', surfaceMaterial);
  const unregisterLake = services.materials?.register?.(LAKE_MESH_KEY, lakeMaterial);
  const unregisterSmallRiver = services.materials?.register?.(SMALL_RIVER_KEY, smallRiverMaterial);
  services.ocean = service;
  return {
    addTile, update,
    removeTile(key) {
      atlas.delete(key);
      marinaLights.remove(key);
      restoreTile(key);
      riverTiles.delete(key);
      lakeTiles.delete(key);
      waterTiles.delete(key);
    },
    check() {
      return !disposed && surface.geometry.index.count > 0 && uniforms.oWaveA.value.length === 8 &&
        Number.isFinite(time) && (!overlay.visible || Number.isFinite(eyeLevel));
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const key of patched.keys()) restoreTile(key);
      riverTiles.clear();
      lakeTiles.clear();
      waterTiles.clear();
      marinaLights.clear();
      if (services.ocean === service) delete services.ocean;
      if (typeof unregister === 'function') unregister();
      if (typeof unregisterLake === 'function') unregisterLake();
      if (typeof unregisterSmallRiver === 'function') unregisterSmallRiver();
      if (typeof unregisterDeadwood === 'function') unregisterDeadwood();
      scene.remove(surface, floor, spray, stormSpray, overlay);
      for (const object of [surface, floor, spray, stormSpray, overlay]) {
        object.geometry.dispose();
        object.material.dispose();
      }
      atlas.dispose();
      implicitPlatformMaterial?.dispose();
      pattern.dispose();
      deadwoodMaterial.dispose();
      lakeMaterial.dispose();
      smallRiverMaterial.dispose();
      reflection?.dispose();
      depthTarget?.dispose();
    },
  };
}

let ocean;
export default {
  id: 'ocean',
  order: 20,
  async init(ctx) {
    ocean?.dispose();
    const sky = await import('../sky/chunks.js').catch(() => null);
    ocean = createOcean(ctx, sky);
  },
  onTileAdded(key, group, payload) { ocean?.addTile(key, group, payload); },
  onTileRemoved(key) { ocean?.removeTile(key); },
  update(dt, ctx) { ocean?.update(dt, ctx); },
  selftest() { return ocean?.check() ?? false; },
  dispose() {
    ocean?.dispose();
    ocean = undefined;
  },
};
