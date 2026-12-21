import { glassMirrorF0 } from './gloss.js';
import { createLisbonLut, FILTERS } from './grade.js';
import { NEUTRAL_LOOK, resolveLook } from './looks.js';
import { nightFactor } from './night-lighting.js';
import { CascadedShadows } from './shadows.js';
import { BOUNCE, DEFAULT_ENVIRONMENT_HEIGHT, DEFAULT_PASSES, DEPTH_PREPASS_LAYER, PASS_NAMES, SCATTER, clamp, cubeUvDefines, jitterFor, presetFor,
  scatterDensity, targetSize } from './settings.js';
import * as shader from './shaders.js';
import { PassTimers } from './timers.js';

const FRAGMENTS = {
  occlusion: shader.OCCLUSION, blurOcclusion: shader.BLUR_OCCLUSION, applyOcclusion: shader.APPLY_OCCLUSION,
  wideOcclusion: shader.WIDE_OCCLUSION, wideBlur: shader.WIDE_BLUR_OCCLUSION, applyWideOcclusion: shader.APPLY_WIDE_OCCLUSION,
  reflections: shader.REFLECTIONS, applyReflections: shader.APPLY_REFLECTIONS,
  bounce: shader.BOUNCE, bounceBlur: shader.BLUR_BOUNCE, applyBounce: shader.APPLY_BOUNCE, temporal: shader.TEMPORAL,
  sunScatter: shader.SUN_SCATTER, applyScatter: shader.APPLY_SCATTER,
  stylize: shader.STYLIZE, shafts: shader.SHAFTS, dof: shader.DOF, bloomDown: shader.BLOOM_DOWN, bloomUp: shader.BLOOM_UP,
  meter: shader.METER, meterReduce: shader.METER_REDUCE, exposure: shader.EXPOSURE, display: shader.DISPLAY,
};
const FILTER_CODES = { 'luz-de-lisboa': 1, neutral: 0, atlantic: 2, monochrome: 3 };
const TONE_CODES = { agx: 1, aces: 2, filmic: 3 };
const WIDE_PROGRAMS = ['wideOcclusion', 'wideBlur', 'applyWideOcclusion'];
const SSR_PROGRAMS = ['reflections', 'applyReflections'];
const GI_PROGRAMS = ['bounce', 'bounceBlur', 'applyBounce'];
const SCATTER_PROGRAMS = ['sunScatter', 'applyScatter'];
// Programs that read scene.environment through three's cube_uv chunk (they need the CUBEUV_* defines).
const ENVIRONMENT_PROGRAMS = ['reflections', 'bounce'];
const smooth = value => value * value * (3 - 2 * value);

export function twilightExposure(sunUp, cloudCover = 0) {
  if (!Number.isFinite(sunUp)) return 0;
  const rise = clamp((sunUp + 0.14) / 0.19, 0, 1);
  const fall = clamp((0.39 - sunUp) / 0.29, 0, 1);
  const clear = Number.isFinite(cloudCover) ? clamp((0.88 - cloudCover) / 0.44, 0, 1) : 1;
  return smooth(rise) * smooth(fall) * smooth(clear);
}

export function goldenExposure(sunUp, cloudCover = 0) {
  if (!Number.isFinite(sunUp)) return 0;
  const rise = clamp((sunUp - 0.07) / 0.035, 0, 1);
  const fall = clamp((0.38 - sunUp) / 0.17, 0, 1);
  const clear = Number.isFinite(cloudCover) ? clamp((0.70 - cloudCover) / 0.38, 0, 1) : 1;
  return smooth(rise) * smooth(fall) * smooth(clear);
}

export class RenderPipeline {
  constructor(ctx, SMAAPass) {
    const { THREE, renderer } = ctx;
    this.ctx = ctx;
    this.SMAAPass = SMAAPass;
    this.hdr = renderer.extensions.has('EXT_color_buffer_float') ||
      renderer.extensions.has('EXT_color_buffer_half_float');
    this.timers = new PassTimers(renderer.getContext());
    this.passes = { ...DEFAULT_PASSES };
    // Depth-only material of the building pre-pass (see setPrepass), and its runtime switch.
    this.prepass = null;
    this.depthPrepass = true;
    this.toneMapping = 'filmic';
    this.exposureEV = 0;
    this.look = resolveLook('current');
    this.dt = 1 / 60;
    this.targets = new Map();
    this.usedTargets = new Set();
    this.materials = new Map();
    this.historyValid = false;
    this.historyIndex = 0;
    this.exposureValid = false;
    this.exposureIndex = 0;
    this.jitterFrame = 0;
    this.drawingSize = new THREE.Vector2();
    this.pixel = new THREE.Vector2();
    this.occlusionNearFar = new THREE.Vector2();
    this.invProjection = new THREE.Matrix4();
    this.viewProjection = new THREE.Matrix4();
    this.invViewProjection = new THREE.Matrix4();
    this.previousViewProjection = new THREE.Matrix4();
    this.originalProjection = new THREE.Matrix4();
    // Shared with gloss.js (uSsrOn): 1 only while the scene is drawn for a frame that will run the reflections pass.
    this.reflectance = { value: 0 };
    this.environmentHeight = DEFAULT_ENVIRONMENT_HEIGHT;
    this.sunView = new THREE.Vector3();
    this.sunRadiance = new THREE.Vector3();
    this.scatterDensity = new THREE.Vector2();
    this.scatterSize = new THREE.Vector2();
    this.clearColor = new THREE.Color();
    this.shadows = this.hdr ? new CascadedShadows(ctx) : null;
    if (!this.hdr) return;

    this.screen = new THREE.Scene();
    this.screenCamera = new THREE.Camera();
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.quad = new THREE.Mesh(this.geometry);
    this.initialMaterial = this.quad.material;
    this.quad.frustumCulled = false;
    this.screen.add(this.quad);
    const { name, size, data } = createLisbonLut();
    this.lut = new THREE.Data3DTexture(data, size, size, size);
    this.lut.name = name;
    this.lut.format = THREE.RGBAFormat;
    this.lut.minFilter = this.lut.magFilter = THREE.LinearFilter;
    this.lut.needsUpdate = true;
  }

  setLook(nameOrObject) {
    this.look = resolveLook(nameOrObject);
  }

  // Building walls fill most of a street view, overlap each other many times along a street and run the
  // most expensive programs of the frame. On High and Ultra their depth is laid first, so the colour pass
  // shades each pixel once and skips the sky, ground and props hidden behind them.
  // `vertex` carries what the wall programs add to the projected position: both passes must rasterise
  // the same depth, or the colour pass would fail its own depth test.
  setPrepass(vertex) {
    if (this.prepass || !this.hdr) return;
    const { THREE } = this.ctx;
    const material = new THREE.MeshBasicMaterial({ colorWrite: false, fog: false });
    material.name = 'render.prepass';
    // A few depth units of slack absorb last-bit differences between the two vertex programs. It stays far
    // below the bias the facade program uses to order coincident walls.
    material.polygonOffset = true;
    material.polygonOffsetFactor = 0;
    material.polygonOffsetUnits = 4;
    material.customProgramCacheKey = () => 'render.prepass';
    material.onBeforeCompile = shader => {
      shader.vertexShader = `${vertex.pars}\n${shader.vertexShader}`
        .replace('#include <project_vertex>', `#include <project_vertex>\n${vertex.project}`);
    };
    this.prepass = material;
  }

  drawPrepass(hdr, camera, material) {
    const { renderer, scene } = this.ctx;
    const map = renderer.shadowMap;
    const drawShadows = map.render;
    const layers = camera.layers.mask, background = scene.background, override = scene.overrideMaterial;
    // The cascades are drawn by the colour pass; this one reads no shadows.
    map.render = () => {};
    // The lights join the pass although nothing in it is lit. A pass that saw none would change the light state of
    // the scene, and three.js would then look up the program of every lit mesh again on every frame.
    for (const child of scene.children) if (child.isLight) child.layers.enable(DEPTH_PREPASS_LAYER);
    camera.layers.set(DEPTH_PREPASS_LAYER);
    scene.background = null;
    scene.overrideMaterial = material;
    try {
      this.timers.measure('Depth prepass', () => {
        renderer.setRenderTarget(hdr);
        renderer.render(scene, camera);
      });
    } finally {
      map.render = drawShadows;
      camera.layers.mask = layers;
      scene.background = background;
      scene.overrideMaterial = override;
    }
  }

  setPass(name, enabled) {
    if (!PASS_NAMES.includes(name)) throw new RangeError(`Unknown render pass: ${name}`);
    const value = Boolean(enabled);
    if (this.passes[name] === value) return;
    this.passes[name] = value;
    if (['aa', 'ao', 'contact', 'shadows', 'reflections', 'bounce', 'scatter'].includes(name)) this.resetHistory();
    if (name === 'exposure') this.exposureValid = false;
  }

  resetHistory() {
    this.historyValid = false;
    this.jitterFrame = 0;
    this.shadows?.invalidate();
  }

  resetFrameState() {
    this.resetHistory();
    this.exposureValid = false;
  }

  restoreContext() {
    this.resetFrameState();
    this.timers = new PassTimers(this.ctx.renderer.getContext());
  }

  target(name, width, height, { depth = false, byte = false, nearest = false } = {}) {
    const { THREE } = this.ctx;
    let target = this.targets.get(name);
    if (!target) {
      target = new THREE.WebGLRenderTarget(width, height, {
        type: byte ? THREE.UnsignedByteType : THREE.HalfFloatType,
        minFilter: nearest ? THREE.NearestFilter : THREE.LinearFilter,
        magFilter: nearest ? THREE.NearestFilter : THREE.LinearFilter,
        depthBuffer: depth,
      });
      target.texture.name = `render.${name}`;
      if (depth) target.depthTexture = new THREE.DepthTexture(width, height, THREE.UnsignedIntType);
      this.targets.set(name, target);
    } else {
      target.setSize(width, height);
    }
    this.usedTargets.add(name);
    return target;
  }

  compositeTarget(input) {
    const name = input === this.targets.get('composite0') ? 'composite1' : 'composite0';
    return this.target(name, this.width, this.height);
  }

  materialFor(name) {
    const { THREE } = this.ctx;
    let material = this.materials.get(name);
    if (!material) {
      material = new THREE.ShaderMaterial({
        name: `render.${name}`, glslVersion: THREE.GLSL3, vertexShader: shader.FULLSCREEN_VERTEX,
        fragmentShader: FRAGMENTS[name], depthTest: false, depthWrite: false,
        blending: THREE.NoBlending, toneMapped: false,
        uniforms: {},
        // The reflection and bounce passes read scene.environment through three's cube_uv chunk, which needs these defines.
        ...(ENVIRONMENT_PROGRAMS.includes(name) ? { defines: cubeUvDefines(this.environmentHeight) } : {}),
      });
      this.materials.set(name, material);
    }
    return material;
  }

  warmPrograms() {
    const compiler = this.ctx.services.programs;
    if (!this.hdr || !compiler) return undefined;
    const { renderer } = this.ctx;
    const offscreen = compiler.pass(this.screen, this.screenCamera, true);
    const canvas = compiler.pass(this.screen, this.screenCamera, false);
    const previous = this.quad.material;
    const pending = [];
    for (const name of Object.keys(FRAGMENTS)) {
      if (['shafts', 'dof'].includes(name)) continue;
      // The drawn-style pass compiles only for a look that draws.
      if (name === 'stylize' && !this.wantsStyle()) continue;
      if (renderer.capabilities.logarithmicDepthBuffer === true &&
          ['occlusion', 'blurOcclusion', 'applyOcclusion', 'temporal', ...WIDE_PROGRAMS, ...SSR_PROGRAMS, ...GI_PROGRAMS, ...SCATTER_PROGRAMS].includes(name)) continue;
      if (WIDE_PROGRAMS.includes(name) && !(presetFor(this.ctx.settings?.quality).wideAoScale > 0)) continue;
      if (SSR_PROGRAMS.includes(name) && !(presetFor(this.ctx.settings?.quality).ssrScale > 0)) continue;
      if (GI_PROGRAMS.includes(name) && !(presetFor(this.ctx.settings?.quality).giScale > 0)) continue;
      if (SCATTER_PROGRAMS.includes(name) && !(presetFor(this.ctx.settings?.quality).scatterScale > 0)) continue;
      this.quad.material = this.materialFor(name);
      const pass = name === 'display' && presetFor(this.ctx.settings?.quality).aa === 'TAA' ? canvas : offscreen;
      pending.push(compiler.prepare(this.screen, pass));
      if (name === 'display' && pass !== canvas) pending.push(compiler.prepare(this.screen, canvas));
    }
    this.quad.material = previous;
    return Promise.all(pending);
  }

  draw(name, output, values) {
    const { renderer } = this.ctx;
    const material = this.materialFor(name);
    for (const [key, value] of Object.entries(values)) (material.uniforms[key] ??= {}).value = value;
    this.quad.material = material;
    renderer.setRenderTarget(output);
    renderer.render(this.screen, this.screenCamera);
  }

  programReady(material, linear = true) {
    const compiler = this.ctx.services.programs;
    return !compiler || compiler.accepts(this.quad, this.geometry, material,
      compiler.pass(this.screen, this.screenCamera, linear));
  }

  occlusion(input, depth, camera, preset) {
    const samples = this.passes.ao ? preset.aoSamples : 0;
    const sun = this.ctx.uniforms?.uSunDir?.value;
    const steps = this.passes.contact && sun?.y > 0.025 ? preset.contactSteps : 0;
    if (!(samples || steps)) return input;
    const { THREE } = this.ctx;
    const [width, height] = targetSize(this.width, this.height, preset.aoScale, Infinity);
    const ao = this.target('occlusion', width, height, { byte: true, nearest: true });
    const out = this.compositeTarget(input);
    const depthUniforms = { tDepth: depth, uInverseProjection: this.invProjection, uPixel: this.pixel,
      uNearFar: this.occlusionNearFar.set(camera.near, camera.far), uOrthographic: Boolean(camera.isOrthographicCamera) };
    const scale = new THREE.Vector2(camera.projectionMatrix.elements[0], camera.projectionMatrix.elements[5]);
    if (steps) this.sunView.copy(sun).transformDirection(camera.matrixWorldInverse);
    const label = samples && steps ? 'SSAO + contact' : samples ? 'SSAO' : 'Contact shadows';
    this.timers.measure(label, () => this.draw('occlusion', ao, {
      ...depthUniforms, uProjection: camera.projectionMatrix, uSunView: this.sunView,
      uSamples: samples, uContactSteps: steps,
      uSurfaceScale: scale.multiplyScalar(0.5),
    }));
    const filtered = samples ? this.target('occlusionFiltered', width, height, { byte: true, nearest: true }) : ao;
    // The wide term needs the contact AO pass (it only exists with AO on) and a perspective camera. It shares
    // the existing timer labels so the pass list is unchanged. Strength 0 skips it.
    const wide = samples && preset.wideAoScale > 0 && !camera.isOrthographicCamera && this.look.aoStrength > 0.001;
    if (samples) this.timers.measure('Occlusion filter', () => {
      this.draw('blurOcclusion', filtered, { ...depthUniforms, tAO: ao.texture });
      if (wide) this.wideField(depthUniforms, scale, preset);
    });
    let result = out;
    this.timers.measure('Occlusion resolve', () => {
      this.draw('applyOcclusion', out, { ...depthUniforms, tColor: input.texture, tAO: filtered.texture });
      if (wide) {
        result = this.compositeTarget(out);
        this.draw('applyWideOcclusion', result, { ...depthUniforms, tColor: out.texture,
          tAO: this.targets.get('wideOcclusion').texture, uWideRange: preset.wideAoRange,
          uWideStrength: this.look.aoStrength });
      }
    });
    return result;
  }

  // Horizon search, then a separable depth-aware blur, at the wide AO resolution. The result stays in the 'wideOcclusion' target (red channel).
  wideField(depthUniforms, scale, preset) {
    const { THREE } = this.ctx;
    const [width, height] = targetSize(this.width, this.height, preset.wideAoScale, Infinity);
    const raw = this.target('wideOcclusion', width, height, { byte: true, nearest: true });
    const blurred = this.target('wideOcclusionBlur', width, height, { byte: true, nearest: true });
    this.draw('wideOcclusion', raw, { ...depthUniforms, uSurfaceScale: scale, uWideRange: preset.wideAoRange,
      uWideDirections: preset.wideAoDirections, uWideSteps: preset.wideAoSteps });
    this.draw('wideBlur', blurred, { ...depthUniforms, tAO: raw.texture, uWideRange: preset.wideAoRange,
      uBlurDirection: new THREE.Vector2(1, 0) });
    this.draw('wideBlur', raw, { ...depthUniforms, tAO: blurred.texture, uWideRange: preset.wideAoRange,
      uBlurDirection: new THREE.Vector2(0, 1) });
  }

  // True when this frame's scene draw should write reflectance and the reflections pass can run (High and Ultra).
  wantsReflections(camera, preset, taa) {
    return taa && this.passes.reflections && preset.ssrScale > 0 && preset.ssrSteps > 0 &&
      this.ctx.renderer.capabilities.logarithmicDepthBuffer !== true && !camera.isOrthographicCamera && this.look.reflection > 0.001;
  }

  // scene.environment as the cube-UV texture three samples for standard materials, or null.
  environmentTexture() {
    const { THREE, scene } = this.ctx;
    const environment = scene?.environment;
    if (!environment || environment.mapping !== THREE.CubeUVReflectionMapping || !(environment.image?.height > 0)) return null;
    return environment;
  }

  // Keeps the cube-UV defines of every environment-reading program in step with the size of scene.environment, and
  // returns that texture (or null).
  syncEnvironment() {
    const environment = this.environmentTexture();
    const height = environment?.image.height ?? this.environmentHeight;
    if (height !== this.environmentHeight) {
      this.environmentHeight = height;
      for (const name of ENVIRONMENT_PROGRAMS) {
        const material = this.materials.get(name);
        if (!material) continue;
        material.defines = cubeUvDefines(height);
        material.needsUpdate = true;
      }
    }
    return environment;
  }

  // Uniforms of the ENVIRONMENT_SAMPLE shader chunk.
  environmentUniforms(environment, camera) {
    const { THREE } = this.ctx;
    const scene = this.ctx.scene;
    const rotation = this.environmentRotation ??= THREE.Matrix3 ? new THREE.Matrix3()
      : { elements: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
    if (THREE.Matrix3 && THREE.Matrix4 && scene.environmentRotation) {
      this.environmentMatrix ??= new THREE.Matrix4();
      rotation.setFromMatrix4(this.environmentMatrix.makeRotationFromEuler(scene.environmentRotation));
    } else if (THREE.Matrix3) rotation.identity();
    return { tEnvironment: environment, uHasEnvironment: Boolean(environment),
      uEnvironmentIntensity: Number.isFinite(scene.environmentIntensity) ? scene.environmentIntensity : 1,
      uEnvironmentRotation: rotation, uCameraWorld: camera.matrixWorld };
  }

  // Screen-space reflections: march the scene depth, fetch last frame's TAA output at the hit, add what the
  // environment term did not already provide. Skipped without valid TAA history (nothing to fetch) and until both
  // programs are compiled.
  reflections(input, hdr, camera, preset) {
    if (!this.historyValid) return input;
    const march = this.materialFor('reflections');
    const composite = this.materialFor('applyReflections');
    const environment = this.syncEnvironment();
    if (!this.programReady(march) || !this.programReady(composite)) return input;
    const [width, rows] = targetSize(this.width, this.height, preset.ssrScale, Infinity);
    const reflection = this.target('reflections', width, rows, { nearest: true });
    const history = this.target(`history${this.historyIndex}`, this.width, this.height);
    const out = this.compositeTarget(input);
    const depthUniforms = { tDepth: hdr.depthTexture, uInverseProjection: this.invProjection, uPixel: this.pixel,
      uNearFar: this.occlusionNearFar.set(camera.near, camera.far), uOrthographic: false };
    this.timers.measure('Reflections', () => {
      this.draw('reflections', reflection, { ...depthUniforms, tScene: hdr.texture, tHistory: history.texture,
        ...this.environmentUniforms(environment, camera), uProjection: camera.projectionMatrix,
        uInverseViewProjection: this.invViewProjection, uPreviousViewProjection: this.previousViewProjection,
        uSteps: preset.ssrSteps, uDistance: preset.ssrDistance, uStrength: this.look.reflection,
        uGlassF0: glassMirrorF0(this.look), uFrame: this.jitterFrame % 64 });
      this.draw('applyReflections', out, { ...depthUniforms, tColor: input.texture, tScene: hdr.texture,
        tReflection: reflection.texture });
    });
    return out;
  }

  // True when this frame should add screen-space bounce light (High and Ultra; by night at the BOUNCE.night weight).
  wantsBounce(camera, preset, taa) {
    return taa && this.passes.bounce && preset.giScale > 0 && preset.giRays > 0 && preset.giSteps > 0 &&
      this.ctx.renderer.capabilities.logarithmicDepthBuffer !== true && !camera.isOrthographicCamera &&
      this.look.bounce > 0.001 && (BOUNCE.night > 0 || nightFactor(this.ctx.uniforms?.uNight?.value) < 1);
  }

  // One-bounce GI: trace cosine rays through the scene depth from one pixel of each 2x2 block, gather last frame's TAA
  // output at the hits, light the pixel's estimated albedo with it and add the result before TAA. Skipped without valid
  // TAA history (nothing to gather) and until both programs are compiled.
  bounce(input, hdr, camera, preset) {
    if (!this.historyValid) return input;
    const { THREE } = this.ctx;
    const march = this.materialFor('bounce');
    const blur = this.materialFor('bounceBlur');
    const composite = this.materialFor('applyBounce');
    const environment = this.syncEnvironment();
    if (!this.programReady(march) || !this.programReady(blur) || !this.programReady(composite)) return input;
    const [width, rows] = targetSize(this.width, this.height, preset.giScale, Infinity);
    const gathered = this.target('bounce', width, rows, { nearest: true });
    const scratch = this.target('bounceBlur', width, rows, { nearest: true });
    const history = this.target(`history${this.historyIndex}`, this.width, this.height);
    const out = this.compositeTarget(input);
    const night = nightFactor(this.ctx.uniforms?.uNight?.value);
    const depthUniforms = { tDepth: hdr.depthTexture, uInverseProjection: this.invProjection, uPixel: this.pixel,
      uNearFar: this.occlusionNearFar.set(camera.near, camera.far), uOrthographic: false };
    this.timers.measure('Bounce light', () => {
      this.draw('bounce', gathered, { ...depthUniforms, tScene: hdr.texture, tHistory: history.texture,
        ...this.environmentUniforms(environment, camera), uProjection: camera.projectionMatrix,
        uInverseViewProjection: this.invViewProjection, uPreviousViewProjection: this.previousViewProjection,
        uRays: preset.giRays, uSteps: preset.giSteps, uFrame: this.jitterFrame % 64, uNight: night });
      this.draw('bounceBlur', scratch, { tBounce: gathered.texture, uDirection: new THREE.Vector2(1, 0) });
      this.draw('bounceBlur', gathered, { tBounce: scratch.texture, uDirection: new THREE.Vector2(0, 1) });
      this.draw('applyBounce', out, { ...depthUniforms, tColor: input.texture, tBounce: gathered.texture,
        uStrength: this.look.bounce, uDaylight: 1 - night * (1 - BOUNCE.night) });
    });
    return out;
  }

  // True when this frame should add the shadowed volumetric sun light (High and Ultra, sun up, cascade maps rendered
  // this frame).
  wantsScatter(camera, preset, taa, cascadeCount) {
    const sun = this.shadows.sun;
    return taa && cascadeCount > 0 && this.passes.scatter && this.passes.shadows && preset.scatterScale > 0 &&
      preset.scatterSteps > 0 && preset.scatterRange > 0 && this.ctx.renderer.capabilities.logarithmicDepthBuffer !== true &&
      !camera.isOrthographicCamera && this.look.scatter > 0.001 && this.shadows.direction.y > 0.01 &&
      sun?.intensity > 0.001 && nightFactor(this.ctx.uniforms?.uNight?.value) < 1;
  }

  // Light shafts from the sun through the air: march the view ray through the cascade shadow maps at a fraction of the
  // render size, then upsample depth-aware and add to the colour before TAA (the jittered march is integrated there). Skipped
  // without valid TAA history and until both programs are compiled.
  scatter(input, hdr, camera, preset) {
    if (!this.historyValid) return input;
    const march = this.materialFor('sunScatter');
    const composite = this.materialFor('applyScatter');
    if (!this.programReady(march) || !this.programReady(composite)) return input;
    const sun = this.shadows.sun;
    const [width, rows] = targetSize(this.width, this.height, preset.scatterScale, Infinity);
    const scattered = this.target('scatter', width, rows, { nearest: true });
    const out = this.compositeTarget(input);
    const daylight = 1 - nightFactor(this.ctx.uniforms?.uNight?.value);
    const [clear, fog] = scatterDensity(this.ctx.uniforms?.uFogDensity?.value, this.look.scatter);
    const depthUniforms = { tDepth: hdr.depthTexture, uInverseProjection: this.invProjection, uPixel: this.pixel,
      uNearFar: this.occlusionNearFar.set(camera.near, camera.far), uOrthographic: false };
    const { uniforms } = this.shadows;
    this.timers.measure('Sun scatter', () => {
      this.draw('sunScatter', scattered, { ...depthUniforms,
        w13CascadeCount: uniforms.w13CascadeCount.value, w13SunView: uniforms.w13SunView.value,
        w13DistantShadowFade: uniforms.w13DistantShadowFade.value, w13SliceEnds: uniforms.w13SliceEnds.value,
        w13ShadowParams: uniforms.w13ShadowParams.value, w13ShadowFromView: uniforms.w13ShadowFromView.value,
        w13ShadowMaps: uniforms.w13ShadowMaps.value, uCameraWorld: camera.matrixWorld,
        uSunRadiance: this.sunRadiance.set(sun.color.r, sun.color.g, sun.color.b).multiplyScalar(sun.intensity * SCATTER.gain * daylight),
        uDensity: this.scatterDensity.set(clear, fog), uTargetSize: this.scatterSize.set(width, rows),
        uSteps: preset.scatterSteps, uRange: preset.scatterRange, uFrame: this.jitterFrame % 64 });
      this.draw('applyScatter', out, { ...depthUniforms, tColor: input.texture, tScatter: scattered.texture });
    });
    return out;
  }

  // Drawn styles: ink lines and the paint filter (look fields outline and paint).
  wantsStyle() {
    return this.look.outline > 0.001 || this.look.paint > 0.25;
  }

  stylize(input, hdr, camera) {
    const material = this.materialFor('stylize');
    if (!this.programReady(material)) return input;
    const out = this.compositeTarget(input);
    const look = this.look;
    // Widths are given in pixels at 1440 rows.
    const rows = this.height / 1440;
    this.timers.measure('Drawn style', () => this.draw('stylize', out, {
      tColor: input.texture, tDepth: hdr.depthTexture, uInverseProjection: this.invProjection, uPixel: this.pixel,
      uNearFar: this.occlusionNearFar.set(camera.near, camera.far), uOrthographic: Boolean(camera.isOrthographicCamera),
      uOutline: look.outline, uOutlineWidth: Math.max(1, Math.round(look.outlineWidth * rows)),
      uOutlineInk: look.outlineInk, uPaint: look.paint * rows,
    }));
    return out;
  }

  applyTemporal(input, depth) {
    const read = this.target(`history${this.historyIndex}`, this.width, this.height);
    const write = this.target(`history${1 - this.historyIndex}`, this.width, this.height);
    this.timers.measure('TAA', () => this.draw('temporal', write, {
      tColor: input.texture, tDepth: depth, tHistory: read.texture, uPixel: this.pixel,
      uInverseProjection: this.invProjection, uInverseViewProjection: this.invViewProjection,
      uPreviousViewProjection: this.previousViewProjection, uHistoryValid: this.historyValid,
    }));
    this.historyIndex = 1 - this.historyIndex;
    this.historyValid = true;
    this.previousViewProjection.copy(this.viewProjection);
    return write;
  }

  applyShafts(input, depth, camera) {
    if (!this.passes.shafts || nightFactor(this.ctx.uniforms?.uNight?.value) === 1) return input;
    const sky = this.ctx.services.sky;
    const provider = this.shaftsProvider ?? sky?.renderLightShafts?.bind(sky);
    if (!provider) return input;
    return this.timers.measure('Light shafts', () => {
      const { renderer } = this.ctx;
      const result = provider({ renderer, camera, color: input.texture, depth,
        width: this.width, height: this.height, ctx: this.ctx, dt: this.dt });
      if (!result?.texture?.isTexture) return input;
      if (!this.programReady(this.materialFor('shafts'))) return input;
      const out = this.compositeTarget(input);
      this.draw('shafts', out, { tColor: input.texture, tShafts: result.texture,
        uStrength: Number.isFinite(result.strength) ? clamp(result.strength, 0, 4) : 1 });
      return out;
    });
  }

  defocus(input, depth, preset, photo) {
    if (!this.passes.dof || !photo?.aperture) return input;
    if (!this.programReady(this.materialFor('dof'))) return input;
    const out = this.compositeTarget(input);
    this.timers.measure('Bokeh depth of field', () => this.draw('dof', out, {
      tColor: input.texture, tDepth: depth, uInverseProjection: this.invProjection,
      uPixel: this.pixel, uFocus: photo.focusDistance, uAperture: photo.aperture,
      uRadius: clamp(this.height * 0.012, 5, 28), uSamples: preset.dofSamples,
    }));
    return out;
  }

  meter(input, depth, preset) {
    if (!this.passes.exposure) return null;
    return this.timers.measure('Auto exposure', () => {
      const { THREE } = this.ctx;
      const sunUp = this.ctx.uniforms?.uSunDir?.value?.y;
      const cloudCover = this.ctx.uniforms?.uCloudCover?.value;
      const golden = goldenExposure(sunUp, cloudCover);
      let size = preset.meterSize;
      let level = this.target(`meter${size}`, size, size, { nearest: true });
      this.draw('meter', level, {
        tColor: input.texture, tDepth: depth, uMeasureCoverage: golden > 0,
        uCell: new THREE.Vector2(1 / size, 1 / size),
      });
      while (size > 1) {
        size /= 4;
        const next = this.target(`meter${size}`, size, size, { nearest: true });
        this.draw('meterReduce', next, { tColor: level.texture });
        level = next;
      }
      const read = this.target(`exposure${this.exposureIndex}`, 1, 1, { nearest: true });
      const write = this.target(`exposure${1 - this.exposureIndex}`, 1, 1, { nearest: true });
      this.draw('exposure', write, { tMeter: level.texture, tPrevious: read.texture,
        uDt: this.dt, uExposureValid: this.exposureValid, uNight: nightFactor(this.ctx.uniforms?.uNight?.value),
        uTwilight: twilightExposure(sunUp, cloudCover), uGolden: golden * this.look.goldenMeter });
      this.exposureIndex = 1 - this.exposureIndex;
      this.exposureValid = true;
      return write.texture;
    });
  }

  bloom(input, levels, exposure, exposureEV) {
    if (!this.passes.bloom) return null;
    const { THREE } = this.ctx;
    const pyramid = [];
    const night = nightFactor(this.ctx.uniforms?.uNight?.value);
    this.timers.measure('Bloom downsample', () => {
      let source = input;
      for (let i = 0; i < levels && Math.max(source.width, source.height) > 1; i++) {
        const next = this.target(`bloomDown${i}`, Math.max(1, Math.floor(source.width / 2)),
          Math.max(1, Math.floor(source.height / 2)));
        this.draw('bloomDown', next, { tColor: source.texture,
          uPixel: new THREE.Vector2(1 / source.width, 1 / source.height), uPrefilter: i === 0,
          uLookThresholdShift: this.look.bloomThreshold - NEUTRAL_LOOK.bloomThreshold,
          tExposure: exposure, uAutoExposure: Boolean(exposure) && i === 0, uExposureEV: exposureEV, uNight: night });
        pyramid.push(next);
        source = next;
      }
    });
    let blurred = pyramid.at(-1);
    if (pyramid.length > 1) {
      this.timers.measure('Bloom upsample', () => {
        for (let i = pyramid.length - 2; i >= 0; i--) {
          const level = pyramid[i];
          const next = this.target(`bloomUp${i}`, level.width, level.height);
          this.draw('bloomUp', next, { tColor: level.texture, tSmall: blurred.texture,
            uPixel: new THREE.Vector2(1 / blurred.width, 1 / blurred.height), uNight: night,
            uLookRadius: this.look.bloomRadius });
          blurred = next;
        }
      });
    }
    return blurred?.texture ?? null;
  }

  display(input, exposure, exposureEV, bloom, preset, photo, spatialAA, outputWidth, outputHeight) {
    const { THREE, renderer } = this.ctx;
    const night = nightFactor(this.ctx.uniforms?.uNight?.value);
    const look = this.look;
    let smaaReady = false;
    if (spatialAA) {
      if (!this.smaa) {
        this.smaa = new this.SMAAPass(outputWidth, outputHeight);
        for (const material of [this.smaa.materialEdges, this.smaa.materialWeights, this.smaa.materialBlend]) {
          material.depthTest = material.depthWrite = false;
        }
      }
      smaaReady = [this.smaa.areaTexture, this.smaa.searchTexture]
        .every(texture => texture.image?.complete && texture.image.naturalWidth > 0);
      if (smaaReady) {
        const { materialEdges, materialWeights, materialBlend } = this.smaa;
        if (materialWeights.defines.SMAA_MAX_SEARCH_STEPS !== preset.smaaSteps) {
          materialWeights.defines.SMAA_MAX_SEARCH_STEPS = preset.smaaSteps;
          materialWeights.needsUpdate = true;
        }
        smaaReady = [
          this.programReady(materialEdges), this.programReady(materialWeights),
          this.programReady(materialBlend, false), this.programReady(this.materialFor('display')),
        ].every(Boolean);
      }
    } else if (this.smaa) {
      this.smaa.dispose();
      this.smaa = null;
    }
    const intermediate = smaaReady ? this.target('smaaInput', outputWidth, outputHeight, { byte: true }) : null;
    this.timers.measure('Display transform', () => this.draw('display', intermediate, {
      tColor: input.texture, tExposure: exposure, tBloom: bloom, tLisbon: this.lut,
      uLutSize: this.lut.image.width, uBloom: bloom ? (0.055 + 0.045 * (1 - night)) * look.bloomStrength * (1 + (look.nightBloom - 1) * night) : 0, uPixel: this.pixel,
      uNight: night,
      uAutoExposure: Boolean(exposure), uExposureEV: exposureEV + look.exposureEV + look.nightExposure * night,
      uLookWarmth: look.warmth, uLookContrastDelta: look.contrast - 1, uLookSaturationDelta: look.saturation - 1,
      uLookLift: look.lift, uLookLiftColor: look.liftColor,
      uLookShadowTint: look.shadowTint, uLookShadowStrength: look.shadowTintStrength,
      uLookHighlightTint: look.highlightTint, uLookHighlightStrength: look.highlightTintStrength,
      uStyleBands: look.bands, uStyleHalftone: look.halftone, uStyleMisprint: look.misprint * this.height / 1440,
      uTonemap: this.passes.toneMapping ? TONE_CODES[this.toneMapping] : 0,
      uFilter: this.passes.grade ? FILTER_CODES[photo?.filter ?? FILTERS[0]] ?? 0 : 0,
      uVignette: this.passes.vignette ? look.vignette ?? 0.12 : 0, uSharpen: this.passes.sharpen ? preset.sharpen : 0,
      uChromatic: this.passes.chromatic && photo ? 0.006 : 0,
      uEncode: renderer.outputColorSpace === THREE.SRGBColorSpace,
    }));
    if (!smaaReady) return;
    this.timers.measure('SMAA', () => {
      this.smaa.setSize(outputWidth, outputHeight);
      renderer.getClearColor(this.clearColor);
      const alpha = renderer.getClearAlpha();
      renderer.setClearColor(0, 0);
      try {
        this.smaa.clear = true;
        this.smaa.renderToScreen = true;
        this.smaa.render(renderer, null, intermediate);
      } finally {
        renderer.setClearColor(this.clearColor, alpha);
      }
    });
  }

  drawScene(hdr, camera, cascadeCount, prepass = null) {
    const { renderer, scene } = this.ctx;
    const clearDepth = renderer.autoClearDepth, matrixUpdate = scene.matrixWorldAutoUpdate;
    if (prepass) this.drawPrepass(hdr, camera, prepass);
    const map = renderer.shadowMap;
    const drawShadows = map.render;
    let finishScene;
    const timers = this.timers;
    const cascades = this.shadows;
    map.render = function (lights, shadowScene, shadowCamera) {
      if (!finishScene && shadowScene === scene && shadowCamera === camera) {
        // The r170 renderer initializes render state and clipping immediately before this hook.
        if (cascadeCount) timers.measure('Cascaded shadows', () => cascades.render(camera, cascadeCount, drawShadows));
        finishScene = timers.start('HDR scene');
      }
      return drawShadows.call(this, lights, shadowScene, shadowCamera);
    };
    try {
      renderer.setRenderTarget(hdr);
      // Keep the depth the pre-pass laid; the colour is still cleared.
      if (prepass) {
        renderer.autoClearDepth = false;
        // The pre-pass has just brought every world matrix up to date.
        scene.matrixWorldAutoUpdate = false;
      }
      renderer.render(scene, camera);
    } finally {
      if (prepass) scene.matrixWorldAutoUpdate = matrixUpdate;
      if (prepass) renderer.autoClearDepth = clearDepth;
      map.render = drawShadows;
      finishScene?.();
    }
  }

  render(camera, photo = null) {
    if (!this.hdr) return false;
    const { ctx } = this;
    const { renderer, origin, settings } = ctx;
    if (renderer.getContext().isContextLost()) {
      this.resetFrameState();
      return false;
    }
    if (renderer.xr?.isPresenting) return false;
    const preset = presetFor(settings?.quality);
    const screen = renderer.getDrawingBufferSize(this.drawingSize);
    const limit = renderer.capabilities.maxTextureSize;
    const [outputWidth, outputHeight] = targetSize(screen.x, screen.y, 1, limit);
    const scale = clamp((Number.isFinite(settings?.renderScale) ? settings.renderScale : 1) * (ctx.load?.scale ?? 1), 0.35, 1);
    const [width, height] = targetSize(outputWidth, outputHeight, scale, limit);
    const taa = this.passes.aa && preset.aa === 'TAA' && camera.isPerspectiveCamera &&
      renderer.capabilities.logarithmicDepthBuffer !== true;
    const spatialAA = this.passes.aa && !taa;
    const target = renderer.getRenderTarget();
    const face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
    const { autoClear, toneMappingExposure } = renderer;
    const scissor = renderer.getScissorTest();
    const resetInfo = renderer.info.autoReset;
    const cameraState = [camera, camera.fov, camera.zoom, camera.aspect, camera.near, camera.far,
      origin?.e, origin?.n, width, height, preset, taa];
    if (!this.cameraState || cameraState.some((value, i) => value !== this.cameraState[i])) this.resetHistory();
    this.cameraState = cameraState;
    this.width = width;
    this.height = height;
    this.pixel.set(1 / width, 1 / height);
    this.timers.beginFrame();
    this.usedTargets.clear();
    let jittered = false;
    try {
      renderer.setScissorTest(false);
      renderer.info.autoReset = false;
      renderer.info.reset();
      renderer.toneMappingExposure = 1;
      camera.updateWorldMatrix(true, false);
      const m = camera.matrixWorld.elements;
      const previousPose = this.previousPose;
      if (previousPose && (Math.hypot(m[12] - previousPose[0], m[13] - previousPose[1], m[14] - previousPose[2]) > 60 ||
          m[8] * previousPose[3] + m[9] * previousPose[4] + m[10] * previousPose[5] < 0.78)) this.resetHistory();
      this.previousPose = [m[12], m[13], m[14], m[8], m[9], m[10]];
      const cascadeCount = this.shadows.prepare(camera, preset, this.passes.shadows, Boolean(photo));
      // TAA resolves the per-frame rotation of the soft shadow filter; SMAA presets keep their fixed filters.
      this.shadows.uniforms.w13Soft.value = taa ? 1 + this.jitterFrame % 64 : 0;

      const depthEffects = renderer.capabilities.logarithmicDepthBuffer !== true;
      const reflect = this.wantsReflections(camera, preset, taa);
      const light = this.wantsBounce(camera, preset, taa);
      const shafts = this.wantsScatter(camera, preset, taa, cascadeCount);
      const hdr = this.target('scene', width, height, { depth: true });
      if (taa) {
        this.originalProjection.copy(camera.projectionMatrix);
        jittered = true;
        const [x, y] = jitterFor(this.jitterFrame++);
        camera.projectionMatrix.elements[8] -= 2 * x / width;
        camera.projectionMatrix.elements[9] -= 2 * y / height;
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      }
      this.invProjection.copy(camera.projectionMatrixInverse);
      this.viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      this.invViewProjection.copy(this.viewProjection).invert();
      renderer.autoClear = true;
      // Standard materials write `1 - reflectance` into the scene alpha only while this is 1 (see gloss.js).
      this.reflectance.value = reflect ? 1 : 0;
      try {
        this.drawScene(hdr, camera, cascadeCount, preset.depthPrepass && this.depthPrepass ? this.prepass : null);
      } finally {
        this.reflectance.value = 0;
      }
      renderer.autoClear = false;
      let input = depthEffects ? this.occlusion(hdr, hdr.depthTexture, camera, preset) : hdr;
      if (reflect) input = this.reflections(input, hdr, camera, preset);
      if (light) input = this.bounce(input, hdr, camera, preset);
      if (shafts) input = this.scatter(input, hdr, camera, preset);
      if (depthEffects && this.wantsStyle()) input = this.stylize(input, hdr, camera);
      if (taa) input = this.applyTemporal(input, hdr.depthTexture);
      input = this.applyShafts(input, hdr.depthTexture, camera);
      const exposure = photo?.autoExposure === false ? null : this.meter(input, hdr.depthTexture, preset);
      if (exposure === null) this.exposureValid = false;
      if (depthEffects) input = this.defocus(input, hdr.depthTexture, preset, photo);
      const exposureEV = this.exposureEV + (photo?.exposureEV ?? 0);
      const bloom = this.bloom(input, preset.bloomLevels, exposure, exposureEV);
      this.display(input, exposure, exposureEV, bloom, preset, photo, spatialAA, outputWidth, outputHeight);
    } finally {
      this.shadows.restoreSun();
      if (jittered) {
        camera.projectionMatrix.copy(this.originalProjection);
        camera.projectionMatrixInverse.copy(this.originalProjection).invert();
      }
      renderer.setRenderTarget(target, face, mip);
      renderer.setScissorTest(scissor);
      renderer.info.autoReset = resetInfo;
      renderer.autoClear = autoClear;
      renderer.toneMappingExposure = toneMappingExposure;
      for (const [name, buffer] of this.targets) {
        if (this.usedTargets.has(name)) continue;
        this.targets.delete(name);
        buffer.dispose();
      }
    }
    return true;
  }

  dispose() {
    this.shadows?.dispose();
    this.timers.dispose();
    this.geometry?.dispose();
    this.initialMaterial?.dispose();
    this.prepass?.dispose();
    this.lut?.dispose();
    this.smaa?.dispose();
    for (const target of this.targets.values()) target.dispose();
    for (const material of this.materials.values()) material.dispose();
    this.targets.clear();
    this.materials.clear();
  }
}
