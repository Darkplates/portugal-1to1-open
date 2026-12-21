import { cascadeDepthPadding, cascadeFootprint, cascadeSlices, distantShadowFade, shadowRefreshDue, snapDelta } from './settings.js';
import { fitStreetShadow, isStreetShadowHeight, streetShadowSlices } from './street-shadows.js';

const LIGHTS_BEGIN = '#include <lights_fragment_begin>';
const SUN_LIGHT_INFO = 'getDirectionalLightInfo( directionalLight, directLight );';
const OPEN_BUILDING_SURFACES = new Set([
  'bld.facade', 'bld.facade.far', 'bld.glass', 'bld.roof.flat', 'bld.roof.tile', 'bld.roof.tile.far',
]);

const GLSL = /* glsl */`
uniform int w13CascadeCount;
uniform vec3 w13SunView;
uniform vec3 w13ShadowRightView;
uniform vec3 w13ShadowUpView;
uniform float w13StreetShadow;
uniform float w13DistantShadowFade;
// TAA frame + 1 on High and Ultra, 0 for the fixed Low and Medium filters.
uniform float w13Soft;
uniform vec4 w13SliceEnds;
uniform vec4 w13SliceFades;
uniform vec3 w13ShadowParams[4];
uniform mat4 w13ShadowFromView[4];
uniform sampler2D w13ShadowMaps[4];

float w13PCF(sampler2D map, vec3 point, vec3 params, vec2 planeSlope) {
  if (any(lessThan(point, vec3(0.0))) || any(greaterThan(point, vec3(1.0)))) return 1.0;
  vec2 texel = vec2(params.x);
  vec2 pixel = point.xy / texel - 0.5;
  vec2 f = fract(pixel);
  vec2 base = (floor(pixel) + 0.5) * texel;
  // Compare at the centre of each tap on the receiver plane. At 8 degrees, a
  // horizontal surface changes depth by about seven world texels per vertical tap.
  vec2 dz = planeSlope * params.y;
  float z = point.z - dot(f, dz) - 0.28 * params.y;
  vec4 blockers = vec4(
    unpackRGBAToDepth(texture2D(map, base)),
    unpackRGBAToDepth(texture2D(map, base + vec2(texel.x, 0.0))),
    unpackRGBAToDepth(texture2D(map, base + vec2(0.0, texel.y))),
    unpackRGBAToDepth(texture2D(map, base + texel))
  );
  vec4 gap = z + vec4(0.0, dz.x, dz.y, dz.x + dz.y) - blockers;
  vec4 visible = step(gap, vec4(0.0));
  // Keep the shadows from nearby buildings. At low sun, gradually soften
  // distant occlusion from the open geometry represented by these local maps.
  if (w13DistantShadowFade > 0.0) {
    visible = max(visible, w13DistantShadowFade * smoothstep(160.0 * params.z, 320.0 * params.z, gap));
  }
  return mix(mix(visible.x, visible.y, f.x), mix(visible.z, visible.w, f.x), f.y);
}

vec3 w13Tent(float x) {
  return vec3(0.5 * (x - 0.5) * (x - 0.5), 0.75 - x * x, 0.5 * (x + 0.5) * (x + 0.5));
}

vec3 w13StreetRow(sampler2D map, vec2 uv, float texel, vec3 depths, float depthPerMetre) {
  vec3 gap = depths - vec3(
    unpackRGBAToDepth(texture2D(map, uv - vec2(texel, 0.0))),
    unpackRGBAToDepth(texture2D(map, uv)),
    unpackRGBAToDepth(texture2D(map, uv + vec2(texel, 0.0)))
  );
  vec3 visible = step(gap, vec3(0.0));
  if (w13DistantShadowFade > 0.0) {
    visible = max(visible, w13DistantShadowFade * smoothstep(160.0 * depthPerMetre, 320.0 * depthPerMetre, gap));
  }
  return visible;
}

float w13StreetPCF(sampler2D map, vec3 point, vec3 params, vec2 planeSlope) {
  if (any(lessThan(point, vec3(0.0))) || any(greaterThan(point, vec3(1.0)))) return 1.0;
  vec2 f = fract(point.xy / params.x) - 0.5;
  vec2 centre = point.xy - f * params.x;
  vec2 dz = planeSlope * params.y;
  vec3 z = point.z - dot(f, dz) - 0.28 * params.y + vec3(-dz.x, 0.0, dz.x);
  vec3 weightX = w13Tent(f.x), weightY = w13Tent(f.y);
  vec2 stepY = vec2(0.0, params.x);
  vec3 rows = vec3(
    dot(weightX, w13StreetRow(map, centre - stepY, params.x, z - dz.y, params.z)),
    dot(weightX, w13StreetRow(map, centre, params.x, z, params.z)),
    dot(weightX, w13StreetRow(map, centre + stepY, params.x, z + dz.y, params.z))
  );
  float visibility = dot(rows, weightY);
  // Keep the 50% contour, tighten its soft edge, and preserve the original
  // response of the low-sun blocker fade.
  return w13DistantShadowFade > 0.0 ? visibility : smoothstep(0.0, 1.0, visibility);
}

float w13Cascade(int index, vec3 position, vec2 slope) {
  vec4 p = vec4(position, 1.0);
  if (index == 0) {
    vec3 point = (w13ShadowFromView[0] * p).xyz;
    if (w13StreetShadow > 0.5) return w13StreetPCF(w13ShadowMaps[0], point, w13ShadowParams[0], slope);
    return w13PCF(w13ShadowMaps[0], point, w13ShadowParams[0], slope);
  }
  if (index == 1) return w13PCF(w13ShadowMaps[1], (w13ShadowFromView[1] * p).xyz, w13ShadowParams[1], slope);
  if (index == 2) return w13PCF(w13ShadowMaps[2], (w13ShadowFromView[2] * p).xyz, w13ShadowParams[2], slope);
  return w13PCF(w13ShadowMaps[3], (w13ShadowFromView[3] * p).xyz, w13ShadowParams[3], slope);
}

float w13Blend(int index, vec3 position, vec2 slope, float start, float end) {
  float value = w13Cascade(index, position, slope);
  if (-position.z <= start) return value;
  float nextValue = index + 1 < w13CascadeCount ? w13Cascade(index + 1, position, slope) : 1.0;
  return mix(value, nextValue, smoothstep(start, end, -position.z));
}

// Sampler arrays take constant indices only.
float w13Depth(int index, vec2 uv) {
  vec4 packed;
  if (index == 0) packed = textureLod(w13ShadowMaps[0], uv, 0.0);
  else if (index == 1) packed = textureLod(w13ShadowMaps[1], uv, 0.0);
  else if (index == 2) packed = textureLod(w13ShadowMaps[2], uv, 0.0);
  else packed = textureLod(w13ShadowMaps[3], uv, 0.0);
  return unpackRGBAToDepth(packed);
}

vec2 w13Vogel(int k, float count) {
  float angle = 2.3999632 * float(k);
  return sqrt((float(k) + 0.5) / count) * vec2(cos(angle), sin(angle));
}

// Receiver depth minus blocker depth for the texel offset texels from point. The receiver plane is evaluated at the
// centre of the texel read: on a raking wall half a texel is several texels of depth.
float w13Gap(int index, vec3 point, vec3 params, vec2 dz, vec2 offset) {
  vec2 texel = point.xy / params.x;
  vec2 centre = floor(texel + offset) + 0.5;
  return point.z + dot(centre - texel, dz) - w13Depth(index, centre * params.x);
}

// TAA presets: contact-hardening PCF. A blocker search sizes a Vogel disc to the penumbra of the 0.53 degree sun
// (at least one texel, so the map's texel grid never shows as steps); the disc turns per pixel and per frame.
float w13SoftPCF(int index, vec3 position, vec2 slope, float noise) {
  vec3 params = w13ShadowParams[index];
  vec3 point = (w13ShadowFromView[index] * vec4(position, 1.0)).xyz;
  point.z -= 0.28 * params.y;
  vec2 dz = slope * params.y;
  float angle = 6.2831853 * noise;
  mat2 turn = mat2(cos(angle), sin(angle), -sin(angle), cos(angle));
  // Blockers up to about 60 m above the receiver (0.3 m of penumbra radius).
  float search = clamp(0.28 * params.z / params.y, 1.5, 10.0);
  float blockers = 0.0, gaps = 0.0;
  for (int k = 0; k < 6; k++) {
    float gap = w13Gap(index, point, params, dz, turn * w13Vogel(k, 6.0) * search);
    if (gap > 0.0) { blockers += 1.0; gaps += gap; }
  }
  float lit = 1.0;
  bool inside = all(greaterThanEqual(point, vec3(0.0))) && all(lessThanEqual(point, vec3(1.0)));
  if (inside && blockers > 0.0) {
    float radius = clamp(0.004625 * gaps / (blockers * params.y), 1.5, search);
    lit = 0.0;
    for (int k = 0; k < 12; k++) {
      float gap = w13Gap(index, point, params, dz, turn * w13Vogel(k, 12.0) * radius);
      float visible = step(gap, 0.0);
      if (w13DistantShadowFade > 0.0) {
        visible = max(visible, w13DistantShadowFade * smoothstep(160.0 * params.z, 320.0 * params.z, gap));
      }
      lit += visible / 12.0;
    }
  }
  return lit;
}

float w13SunVisibility(vec3 position) {
  float depth = -position.z;
  // Use the rasterized triangle plane, independent of smooth or normal-mapped shading.
  vec3 plane = cross(dFdx(position), dFdy(position));
  plane *= inversesqrt(max(dot(plane, plane), 1e-20));
  float facing = dot(plane, w13SunView);
  vec2 slope = vec2(dot(plane, w13ShadowRightView), dot(plane, w13ShadowUpView)) *
    (sign(facing) / max(abs(facing), 0.08));
  // Single exit: FXC reports multiple early returns as "potentially uninitialized" (X4000).
  float visibility = 1.0;
  if (w13Soft > 0.0) {
    float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * w13Soft, vec2(0.06711056, 0.00583715))));
    int index = depth < w13SliceEnds.x ? 0 : depth < w13SliceEnds.y ? 1 : depth < w13SliceEnds.z ? 2 : depth < w13SliceEnds.w ? 3 : 4;
    // Dither across the cascade blend band instead of filtering two maps; TAA averages the choice.
    if (index < 4 && fract(noise + 0.618034) < smoothstep(w13SliceFades[index], w13SliceEnds[index], depth)) index++;
    if (index < w13CascadeCount) visibility = w13SoftPCF(index, position, slope, noise);
  }
  else if (depth < w13SliceEnds.x) visibility = w13Blend(0, position, slope, w13SliceFades.x, w13SliceEnds.x);
  else if (w13CascadeCount > 1 && depth < w13SliceEnds.y) visibility = w13Blend(1, position, slope, w13SliceFades.y, w13SliceEnds.y);
  else if (w13CascadeCount > 2 && depth < w13SliceEnds.z) visibility = w13Blend(2, position, slope, w13SliceFades.z, w13SliceEnds.z);
  else if (w13CascadeCount > 3 && depth < w13SliceEnds.w) visibility = w13Blend(3, position, slope, w13SliceFades.w, w13SliceEnds.w);
  return visibility;
}
`;

const SUN_SHADOW = /* glsl */`
  if (w13CascadeCount > 0 && receiveShadow && dot(directLight.direction, w13SunView) > 0.99999) {
    directLight.color *= w13SunVisibility(geometryPosition);
  }
`;

export class CascadedShadows {
  constructor(ctx) {
    this.ctx = ctx;
    const { THREE } = ctx;
    this.lights = Array.from({ length: 4 }, (_, index) => {
      const light = new THREE.DirectionalLight();
      light.name = `render.cascade${index + 1}`;
      return light;
    });
    this.uniforms = {
      w13CascadeCount: { value: 0 },
      w13SunView: { value: new THREE.Vector3() },
      w13ShadowRightView: { value: new THREE.Vector3() },
      w13ShadowUpView: { value: new THREE.Vector3() },
      w13StreetShadow: { value: 0 },
      w13DistantShadowFade: { value: 0 },
      w13Soft: { value: 0 },
      w13SliceEnds: { value: [0, 0, 0, 0] },
      w13SliceFades: { value: [0, 0, 0, 0] },
      w13ShadowParams: { value: this.lights.map(() => new THREE.Vector3()) },
      w13ShadowFromView: { value: this.lights.map(() => new THREE.Matrix4()) },
      w13ShadowMaps: { value: [null, null, null, null] },
    };
    this.direction = new THREE.Vector3();
    this.right = new THREE.Vector3();
    this.up = new THREE.Vector3();
    this.referenceUp = new THREE.Vector3();
    this.position = new THREE.Vector3();
    this.forward = new THREE.Vector3();
    this.center = new THREE.Vector3();
    this.materials = new Map();
    // Per cascade: the pose its cached map was rendered with, and whether this frame re-renders it.
    this.cache = [];
    this.refresh = [];
    this.sun = null;
    this.sourceCastShadow = false;
  }

  addMaterial(material) {
    if (this.materials.has(material) || (!material.isMeshStandardMaterial && !material.isMeshPhongMaterial &&
        !material.isMeshLambertMaterial && !material.isMeshToonMaterial && !material.lights)) return;
    const originalCompile = material.onBeforeCompile;
    const originalKey = material.customProgramCacheKey;
    const chunk = this.ctx.THREE.ShaderChunk.lights_fragment_begin;
    const uniforms = this.uniforms;
    const cascadeCount = material.userData?.receiveCascade === false ? { value: 0 } : uniforms.w13CascadeCount;
    const originalShadowSide = material.shadowSide;
    const frontCast = OPEN_BUILDING_SURFACES.has(material.name) && originalShadowSide == null &&
      material.side === this.ctx.THREE.FrontSide;
    if (frontCast) material.shadowSide = this.ctx.THREE.FrontSide;
    material.onBeforeCompile = function (shader, renderer) {
      originalCompile.call(this, shader, renderer);
      if (!shader.fragmentShader.includes(LIGHTS_BEGIN) || !shader.fragmentShader.includes('#include <packing>') ||
          !shader.fragmentShader.includes('#include <lights_pars_begin>')) return;
      Object.assign(shader.uniforms, uniforms);
      shader.uniforms.w13CascadeCount = cascadeCount;
      shader.fragmentShader = shader.fragmentShader.replace(LIGHTS_BEGIN,
        chunk.replace(SUN_LIGHT_INFO, SUN_LIGHT_INFO + SUN_SHADOW));
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_pars_begin>',
        '#include <lights_pars_begin>\n' + GLSL);
    };
    const wrapped = material.onBeforeCompile;
    const defaultKey = this.ctx.THREE.Material.prototype.customProgramCacheKey;
    material.customProgramCacheKey = function () {
      const key = originalKey === defaultKey ? originalCompile.toString() : originalKey.call(this);
      return `${key}:w13-cascades`;
    };
    const wrappedKey = material.customProgramCacheKey;
    const forget = () => this.removeMaterial(material);
    this.materials.set(material, { originalCompile, originalKey, wrapped, wrappedKey, forget, frontCast, originalShadowSide });
    material.addEventListener('dispose', forget);
    material.needsUpdate = true;
  }

  removeMaterial(material) {
    const entry = this.materials.get(material);
    if (!entry) return;
    this.materials.delete(material);
    material.removeEventListener('dispose', entry.forget);
    if (material.onBeforeCompile === entry.wrapped) material.onBeforeCompile = entry.originalCompile;
    if (material.customProgramCacheKey === entry.wrappedKey) material.customProgramCacheKey = entry.originalKey;
    if (entry.frontCast && material.shadowSide === this.ctx.THREE.FrontSide) material.shadowSide = entry.originalShadowSide;
    material.needsUpdate = true;
  }

  findSun() {
    const { services, scene } = this.ctx;
    const preferred = services.sky?.sun;
    if (preferred?.isDirectionalLight) return preferred;
    if (this.sun?.parent) return this.sun;
    let first, caster;
    scene.traverseVisible(object => {
      if (!object.isDirectionalLight) return;
      first ??= object;
      if (object.castShadow) caster ??= object;
    });
    return caster ?? first ?? null;
  }

  // Forget every cached cascade map so the next frame re-renders all of them.
  invalidate() {
    this.cache.length = 0;
  }

  // `exact` renders every cascade this frame (photo captures).
  prepare(camera, preset, enabled, exact = false) {
    const { renderer, THREE, origin } = this.ctx;
    const sun = this.findSun();
    this.sun = sun;
    this.sourceCastShadow = sun?.castShadow ?? false;
    this.uniforms.w13CascadeCount.value = 0;
    if (!sun) return 0;
    const supported = camera.isPerspectiveCamera && renderer.shadowMap.type !== THREE.VSMShadowMap;
    sun.castShadow = enabled && !supported ? this.sourceCastShadow : false;
    if (!enabled) {
      this.lights.forEach(({ shadow }, index) => { if (shadow.map) this.releaseMap(index); });
    }
    if (!enabled || !supported || !sun.visible || sun.intensity <= 0.001) return 0;
    sun.updateWorldMatrix(true, false);
    sun.target.updateWorldMatrix(true, false);
    this.direction.setFromMatrixPosition(sun.matrixWorld)
      .sub(this.center.setFromMatrixPosition(sun.target.matrixWorld)).normalize();
    if (this.direction.lengthSq() < 0.5) return 0;
    const projection = this.projection;
    if (!projection || projection.preset !== preset || projection.near !== camera.near || projection.far !== camera.far ||
        projection.fov !== camera.fov || projection.zoom !== camera.zoom || projection.aspect !== camera.aspect ||
        projection.limit !== renderer.capabilities.maxTextureSize) {
      const halfHeight = Math.tan(camera.getEffectiveFOV() * Math.PI / 360);
      const halfDiagonal = halfHeight * Math.hypot(1, camera.aspect);
      const slices = cascadeSlices(camera.near, camera.far, preset.splits);
      const limit = renderer.capabilities.maxTextureSize;
      const fitted = slices.map((slice, index) => {
        const resolution = Math.min(limit, preset.maps[index]);
        return { ...slice, resolution, ...cascadeFootprint(slices[index - 1]?.fade ?? slice.start,
          slice.end, halfDiagonal, resolution) };
      });
      this.projection = { preset, near: camera.near, far: camera.far, fov: camera.fov, zoom: camera.zoom,
        aspect: camera.aspect, limit, halfWidth: halfHeight * camera.aspect, halfHeight, slices: fitted,
        streetSlices: streetShadowSlices(fitted, halfDiagonal) };
    }
    const { slices, streetSlices, halfWidth, halfHeight } = this.projection;
    if (!slices.length) return 0;

    this.position.setFromMatrixPosition(camera.matrixWorld);
    camera.getWorldDirection(this.forward);
    this.referenceUp.set(0, 1, 0);
    if (Math.abs(this.direction.y) > 0.98) this.referenceUp.set(0, 0, 1);
    this.right.crossVectors(this.referenceUp, this.direction).normalize();
    this.up.crossVectors(this.direction, this.right);
    this.uniforms.w13SunView.value.copy(this.direction).transformDirection(camera.matrixWorldInverse);
    this.uniforms.w13ShadowRightView.value.copy(this.right).transformDirection(camera.matrixWorldInverse);
    this.uniforms.w13ShadowUpView.value.copy(this.up).transformDirection(camera.matrixWorldInverse);
    this.uniforms.w13DistantShadowFade.value = distantShadowFade(this.direction.y);
    const ground = streetSlices !== slices
      ? this.ctx.world?.sampleGround?.(this.position.x + (origin?.e ?? 0), (origin?.n ?? 0) - this.position.z)
      : null;
    const street = isStreetShadowHeight(this.position.y, ground);
    this.uniforms.w13StreetShadow.value = Number(street);
    for (let i = 0; i < this.lights.length; i++) {
      if (!slices[i]) {
        if (this.lights[i].shadow.map) this.releaseMap(i);
        continue;
      }
      const { radius: depthRadius, resolution, offset } = slices[i];
      const slice = (street ? streetSlices : slices)[i];
      const { end, fade } = slice;
      let { radius, texel } = slice;
      this.center.copy(this.position).addScaledVector(this.forward, offset);
      if (street && i === 0) {
        const lightRight = this.uniforms.w13ShadowRightView.value;
        const lightUp = this.uniforms.w13ShadowUpView.value;
        const fit = fitStreetShadow(slice, halfWidth, halfHeight, lightRight, lightUp);
        ({ radius, texel } = fit);
        this.center.addScaledVector(this.right, fit.rightOffset + offset * lightRight.z);
        this.center.addScaledVector(this.up, fit.upOffset + offset * lightUp.z);
      }
      for (const axis of [this.right, this.up]) {
        const absoluteOffset = (origin?.e ?? 0) * axis.x - (origin?.n ?? 0) * axis.z;
        this.center.addScaledVector(axis, snapDelta(this.center.dot(axis), absoluteOffset, texel));
      }
      const light = this.lights[i];
      const { shadow } = light;
      if (shadow.mapSize.x !== resolution) this.releaseMap(i);
      shadow.mapSize.set(resolution, resolution);
      const padding = cascadeDepthPadding(depthRadius, this.direction.y);
      light.target.position.copy(this.center);
      light.position.copy(this.center).addScaledVector(this.direction, depthRadius + padding);
      light.updateMatrixWorld();
      light.target.updateMatrixWorld();
      shadow.camera.up.copy(this.referenceUp);
      const far = 2 * depthRadius + padding + 4;
      if (shadow.camera.right !== radius || shadow.camera.far !== far) {
        Object.assign(shadow.camera, { left: -radius, right: radius, bottom: -radius, top: radius, near: 0.5, far });
        shadow.camera.updateProjectionMatrix();
      }
      this.uniforms.w13SliceEnds.value[i] = end;
      this.uniforms.w13SliceFades.value[i] = fade;
      const interval = preset.shadowInterval?.[i] ?? 1;
      const stride = i > 0 ? this.ctx.load?.shadowStride ?? 1 : 1;
      if (this.chooseRefresh(i, preset.shadowInterval ? Math.round(interval * stride) : interval, exact || (street && i === 0), light, radius, resolution, street)) {
        // A cached cascade keeps the bias terms of the render that produced its map.
        const depthPerMetre = 1 / (far - shadow.camera.near);
        this.uniforms.w13ShadowParams.value[i].set(1 / resolution, texel * depthPerMetre, depthPerMetre);
      }
    }
    return slices.length;
  }

  // Decides whether cascade `index` is drawn this frame and keeps the pose of its cached map. Reads the light that
  // prepare() has just positioned. Every frame draws the cascade when it has no map, its footprint changed or the
  // origin was rebased; otherwise the interval, camera drift, sun turn and cache age decide (see shadowRefreshDue).
  chooseRefresh(index, interval, always, light, radius, resolution, street) {
    const { origin } = this.ctx;
    const { shadow } = light;
    const target = light.target.position;
    const now = performance.now();
    const entry = this.cache[index];
    const e = origin?.e ?? 0, n = origin?.n ?? 0;
    let due = always || !entry || !shadow.map || entry.radius !== radius || entry.resolution !== resolution ||
      entry.street !== street || entry.e !== e || entry.n !== n;
    if (!due) {
      entry.age++;
      due = shadowRefreshDue({ interval, age: entry.age, ageMs: now - entry.time,
        drift: Math.hypot(entry.center.x - target.x, entry.center.y - target.y, entry.center.z - target.z), radius, sunCosine: entry.direction.dot(this.direction) });
    }
    this.refresh[index] = due;
    if (due) {
      const next = entry ?? (this.cache[index] = { center: new this.ctx.THREE.Vector3(), direction: new this.ctx.THREE.Vector3() });
      next.center.copy(target);
      next.direction.copy(this.direction);
      Object.assign(next, { radius, resolution, street, e, n, time: now, age: entry ? 0 : index % Math.max(1, interval) });
    }
    return due;
  }

  render(camera, count, drawShadows) {
    const { renderer, scene } = this.ctx;
    const { shadowMap } = renderer;
    const needsUpdate = shadowMap.needsUpdate;
    const enabled = shadowMap.enabled;
    shadowMap.needsUpdate = true;
    shadowMap.enabled = true;
    // Cascades whose cached map is still current are skipped by the r170 shadow stage.
    for (let i = 0; i < count; i++) {
      const { shadow } = this.lights[i];
      shadow.autoUpdate = false;
      shadow.needsUpdate = this.refresh[i] !== false || !shadow.map;
    }
    try {
      drawShadows.call(shadowMap, this.lights.slice(0, count), scene, camera);
    } finally {
      shadowMap.needsUpdate = needsUpdate;
      shadowMap.enabled = enabled;
    }
    for (let i = 0; i < count; i++) {
      const { shadow } = this.lights[i];
      this.uniforms.w13ShadowMaps.value[i] = shadow.map.texture;
      this.uniforms.w13ShadowFromView.value[i].multiplyMatrices(shadow.matrix, camera.matrixWorld);
    }
    this.uniforms.w13CascadeCount.value = count;
  }

  releaseMap(index) {
    const { shadow } = this.lights[index];
    shadow.dispose();
    shadow.map = null;
    shadow.mapPass = null;
    this.uniforms.w13ShadowMaps.value[index] = null;
  }

  restoreSun() {
    if (this.sun) this.sun.castShadow = this.sourceCastShadow;
    this.uniforms.w13CascadeCount.value = 0;
  }

  dispose() {
    this.restoreSun();
    for (const material of this.materials.keys()) this.removeMaterial(material);
    this.lights.forEach((_, index) => this.releaseMap(index));
  }
}
