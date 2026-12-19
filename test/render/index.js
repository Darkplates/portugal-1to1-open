import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { createLisbonLut, gradeLisbon } from '../../client/render/grade.js';
import { PhotoMode } from '../../client/render/photo.js';
import { goldenExposure, RenderPipeline, twilightExposure } from '../../client/render/pipeline.js';
import { BOUNCE, cascadeDepthPadding, cascadeFootprint, cascadeSlices, DEPTH_PREPASS_LAYER, distantShadowFade, jitterFor, PRESETS, SCATTER, scatterDensity, SHADOW_CACHE, shadowRefreshDue, snapDelta,
  targetSize } from '../../client/render/settings.js';
import { CascadedShadows } from '../../client/render/shadows.js';
import { PassTimers } from '../../client/render/timers.js';
import './ssr.test.js';

class Vector {
  constructor(x = 0, y = 0, z = 0) { this.set(x, y, z); }
  set(x, y, z = 0) { this.x = x; this.y = y; this.z = z; return this; }
  copy(value) { return this.set(value.x, value.y, value.z); }
  multiplyScalar(scale) { return this.set(this.x * scale, this.y * scale, this.z * scale); }
  addScaledVector(value, scale) { return this.set(this.x + value.x * scale, this.y + value.y * scale, this.z + value.z * scale); }
  applyQuaternion() { return this; }
  transformDirection() { return this; }
  setFromMatrixPosition(matrix) { return this.set(...matrix.elements.slice(12, 15)); }
  sub(other) { return this.addScaledVector(other, -1); }
  dot(other) { return this.x*other.x + this.y*other.y + this.z*other.z; }
  crossVectors(a, b) { return this.set(a.y*b.z - a.z*b.y, a.z*b.x - a.x*b.z, a.x*b.y - a.y*b.x); }
  lengthSq() { return this.x ** 2 + this.y ** 2 + this.z ** 2; }
  normalize() { return this.multiplyScalar(1 / Math.sqrt(this.lengthSq())); }
}

class Matrix {
  constructor() { this.elements = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; }
  copy(matrix) { this.elements = [...matrix.elements]; return this; }
  invert() { return this; }
  multiplyMatrices(a) { return this.copy(a); }
  decompose(position) { position.set(...this.elements.slice(12, 15)); }
}

class Scene {
  constructor() { this.children = []; }
  add(value) { this.children.push(value); }
  traverse(callback) { callback(this); this.children.forEach(callback); }
  traverseVisible(callback) { this.traverse(callback); }
}

class Target {
  constructor(width, height, options) {
    this.texture = { isTexture: true };
    this.setSize(width, height);
    this.options = options;
  }
  setSize(width, height) { Object.assign(this, { width, height }); }
  dispose() { this.disposed = true; }
}

class Material extends EventTarget {
  constructor(options) { super(); Object.assign(this, options); }
  onBeforeCompile() {}
  customProgramCacheKey() { return this.onBeforeCompile.toString(); }
  dispose() { this.disposed = true; this.dispatchEvent(new Event('dispose')); }
}

class SMAA {
  constructor() {
    this.materialWeights = { defines: {} };
    this.materialEdges = {};
    this.materialBlend = {};
    this.areaTexture = this.searchTexture = { image: { complete: true, naturalWidth: 16 } };
  }
  setSize(width, height) { this.size = [width, height]; }
  render(renderer, _, input) { renderer.commands.push(['smaa', input]); }
  dispose() { this.disposed = true; }
}

function fixture(quality = 'ultra', hdr = true) {
  const THREE = {
    Vector2: Vector, Vector3: Vector, Color: Vector, Matrix4: Matrix, Material, Euler: class {},
    DirectionalLight: class {
      position = new Vector();
      matrixWorld = new Matrix();
      target = { position: new Vector(), matrixWorld: new Matrix(), updateMatrixWorld() {}, updateWorldMatrix() {} };
      shadow = { map: null, mapSize: new Vector(), camera: {
        up: new Vector(), updates: 0, updateProjectionMatrix() { this.updates++; },
      }, dispose() {} };
      updateMatrixWorld() {}
      updateWorldMatrix() {}
    },
    Scene, Camera: class {}, ShaderMaterial: Material,
    BufferGeometry: class { setAttribute() {} dispose() {} },
    Float32BufferAttribute: class {},
    Mesh: class { constructor(geometry) { this.geometry = geometry; this.material = new Material(); } },
    Data3DTexture: class {
      constructor(data, width, height, depth) { this.image = { data, width, height, depth }; }
      dispose() {}
    },
    WebGLRenderTarget: Target, HalfFloatType: 1, UnsignedByteType: 2, DepthTexture: class {},
    SRGBColorSpace: 'srgb', VSMShadowMap: 4, ShaderChunk: {
      lights_fragment_begin: 'getDirectionalLightInfo( directionalLight, directLight );',
    },
  };
  const camera = {
    isPerspectiveCamera: true, aspect: 16 / 9, fov: 47, near: 0.1, far: 1000, zoom: 1,
    position: new Vector(), projectionMatrix: new Matrix(), projectionMatrixInverse: new Matrix(),
    matrixWorld: new Matrix(), matrixWorldInverse: new Matrix(), updateWorldMatrix() {},
    getEffectiveFOV() { return this.fov; },
    getWorldDirection(target) { return target.set(0, 0, -1); },
    updateProjectionMatrix() {}, clearViewOffset() {}, quaternion: {}, rotation: {}, scale: new Vector(1, 1, 1),
    clone() { return { ...this, position: new Vector(), rotation: {}, quaternion: {} }; },
  };
  const scene = new Scene();
  const gl = { getExtension: () => null, isContextLost: () => false };
  const renderer = {
    commands: [], stateTarget: null, scissor: true, autoClear: false, outputColorSpace: 'srgb',
    toneMappingExposure: 1.7, clearColor: new Vector(0.7, 0.5, 0.3), clearAlpha: 0.4,
    extensions: { has: () => hdr }, capabilities: { maxTextureSize: 4096 },
    shadowMap: { render() {}, enabled: true, needsUpdate: false, type: 1 },
    info: { autoReset: true, reset() {} },
    getContext: () => gl, getDrawingBufferSize: size => size.set(640, 360),
    getRenderTarget() { return this.stateTarget; }, setRenderTarget(value) { this.stateTarget = value; },
    getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
    getScissorTest() { return this.scissor; }, setScissorTest(value) { this.scissor = value; },
    getClearColor(value) { return value.copy(this.clearColor); }, getClearAlpha() { return this.clearAlpha; },
    setClearColor(value, alpha) { this.clearColor = value ? new Vector().copy(value) : new Vector(); this.clearAlpha = alpha; },
    render(world, view) {
      this.shadowMap.render([], world, view);
      this.commands.push([world === scene ? 'world' : world.children[0].material.name, this.stateTarget]);
    },
    domElement: { toBlob(callback, mime) { callback(new Blob(['PNG payload'], { type: mime })); } },
  };
  return { THREE, scene, camera, renderer, services: {}, events: new EventTarget(),
    settings: { quality }, origin: { e: -90_000, n: -100_000 }, uniforms: { uSunDir: { value: new Vector(0, 1, 0) } } };
}

test('presets scale the cascade, spatial and temporal sample budgets', () => {
  assert.deepEqual(Object.values(PRESETS).map(preset => preset.splits.length), [3, 3, 3, 4]);
  assert.deepEqual(Object.values(PRESETS).map(preset => preset.aa), ['SMAA', 'SMAA', 'TAA', 'TAA']);
  assert.ok(PRESETS.high.aoSamples < PRESETS.ultra.aoSamples);
  assert.deepEqual(targetSize(2560, 1440, 0.75, 4096), [1920, 1080]);
  assert.deepEqual(targetSize(2560, 1440, 1, 1024), [1024, 576]);
  assert.deepEqual(targetSize(0, 0, 1, 4096), [1, 1]);
});

test('overlapping cascade slices stop at far plane and snap in absolute metres across origin shifts', () => {
  const slices = cascadeSlices(0.1, 90, PRESETS.high.splits);
  assert.deepEqual(slices.map(slice => slice.end), [40, 90]);
  assert.equal(slices[1].start, slices[0].end);
  for (const slice of slices) assert.ok(slice.start < slice.fade && slice.fade < slice.end);
  const position = -100_371.1683, step = 0.0975625;
  const snap = offset => position + snapDelta(position - offset, offset, step);
  for (const offset of [-120_005.1, -100_001.5, -35_338.7, 0, 15_983.6]) {
    assert.ok(Math.abs(snap(offset) - snap(0)) < 1e-10);
  }
});

test('all presets cover the receiver frustum and their transition bands after texel snapping', () => {
  for (const preset of Object.values(PRESETS)) {
    for (const fov of [45, 67, 100]) {
      for (const aspect of [4 / 3, 16 / 9, 21 / 9]) {
        const halfY = Math.tan(fov * Math.PI / 360);
        const halfX = halfY * aspect;
        const slices = cascadeSlices(0.1, 125_000, preset.splits);
        for (const [i, slice] of slices.entries()) {
          const start = slices[i - 1]?.fade ?? slice.start;
          const { radius, texel, offset } = cascadeFootprint(start, slice.end,
            Math.hypot(halfX, halfY), preset.maps[i]);
          for (const depth of [start, slice.end]) {
            const corner = Math.hypot(depth * halfX, depth * halfY, depth - offset);
            assert.ok(corner + Math.SQRT1_2 * texel < radius);
          }
          if (i === 0) {
            const lowSun = Math.sin(5 * Math.PI / 180);
            assert.ok(cascadeDepthPadding(radius, lowSun) * lowSun >= 32);
            assert.ok(cascadeDepthPadding(radius, lowSun) > cascadeDepthPadding(radius, 0.6));
            assert.ok(cascadeDepthPadding(radius, 0.0001) <= 400);
          }
        }
      }
    }
  }
});

test('the 16-frame subpixel sequence is bounded, nondegenerate and repeatable', () => {
  const samples = Array.from({ length: 16 }, (_, i) => jitterFor(i));
  assert.equal(new Set(samples.map(sample => sample.join())).size, 16);
  assert.ok(samples.every(pair => pair.every(value => value >= -0.5 && value < 0.5)));
  assert.deepEqual(jitterFor(16), samples[0]);
  assert.ok(Math.abs(samples.reduce((sum, [x]) => sum + x / 16, 0)) < 0.04);
});

test('Luz de Lisboa is an RGB-major deterministic 32³ grade with lift, warmth and white-point preservation', () => {
  const lut = createLisbonLut();
  assert.equal(lut.name, 'Luz de Lisboa');
  assert.equal(lut.data.length, 131_072);
  assert.deepEqual([...lut.data.slice(0, 4)], [1, 1, 1, 255]);
  assert.deepEqual([...lut.data.slice(-4)], [255, 255, 255, 255]);
  const [r, g, b] = gradeLisbon(0.5, 0.5, 0.5);
  assert.ok(r > g && g > b && gradeLisbon(0.93, 0.93, 0.93)[1] > 0.93);
  const offset = (3 + 5 * 32 + 7 * 32 ** 2) * 4;
  assert.deepEqual([...lut.data.slice(offset, offset + 3)],
    gradeLisbon(3 / 31, 5 / 31, 7 / 31).map(value => Math.round(value * 255)));
  assert.throws(() => createLisbonLut(1), RangeError);
});

test('twilight exposure preserves clear low-sun contrast and the grade cools shadows', () => {
  const sunrise = Math.sin(3 * Math.PI / 180);
  assert.equal(twilightExposure(sunrise, 0.2), 1);
  assert.equal(twilightExposure(sunrise, 0.9), 0);
  assert.equal(twilightExposure(-0.2), 0);
  assert.equal(twilightExposure(0.7), 0);
  assert.equal(twilightExposure(undefined), 0);
  assert.equal(goldenExposure(Math.sin(8 * Math.PI / 180), 0.2), 1);
  assert.equal(goldenExposure(Math.sin(3 * Math.PI / 180), 0.2), 0);
  assert.equal(goldenExposure(Math.sin(8 * Math.PI / 180), 0.72), 0);
  assert.equal(goldenExposure(-0.2), 0);
  assert.equal(goldenExposure(0.7), 0);
  const shadow = gradeLisbon(0.05, 0.05, 0.05);
  const highlight = gradeLisbon(0.75, 0.75, 0.75);
  assert.ok(shadow[2] > shadow[1] && shadow[1] > shadow[0]);
  assert.ok(highlight[0] > highlight[1] && highlight[1] > highlight[2]);
});

test('GPU timers poll asynchronously, reuse handles and discard a disjoint interval', () => {
  let time = 0, ready = false, disjoint = false, created = 0, ended = 0;
  const deleted = [];
  const gl = {
    getExtension: () => ({ GPU_DISJOINT_EXT: 1, TIME_ELAPSED_EXT: 2 }),
    createQuery: () => ++created,
    beginQuery: () => {},
    endQuery: () => ended++,
    getParameter: () => disjoint,
    QUERY_RESULT_AVAILABLE: 3, QUERY_RESULT: 4,
    getQueryParameter: (_, type) => type === 3 ? ready : 1_600_000,
    deleteQuery: query => deleted.push(query),
  };
  const timers = new PassTimers(gl, () => time);
  timers.measure('Scene', () => { time += 0.75; });
  assert.deepEqual(timers.snapshot().passes, [{ name: 'Scene', gpuMs: null, cpuMs: 0.75, samples: 0 }]);
  timers.beginFrame();
  assert.equal(timers.pending.length, 1);
  ready = true;
  timers.beginFrame();
  timers.measure('Scene', () => { time += 0.75; });
  assert.equal(timers.snapshot().passes[0].gpuMs, 1.6);
  assert.equal(created, 1);
  disjoint = true;
  timers.beginFrame();
  assert.deepEqual(deleted, [1]);
  assert.throws(() => timers.measure('Bad pass', () => { throw Error('Bad draw'); }), /Bad draw/);
  assert.equal(ended, 3);
  // A pass drawn between frames, such as the sky's cloud march, is listed with the frame that follows it.
  timers.beginFrame();
  assert.equal(timers.measureAhead('Clouds', () => 7), 7);
  timers.beginFrame();
  timers.measure('Scene', () => {});
  assert.deepEqual(timers.snapshot().passes.map(pass => pass.name), ['Clouds', 'Scene']);
  timers.beginFrame();
  assert.deepEqual(timers.snapshot().passes, []);
  assert.equal(ended, 5);
  timers.dispose();
  assert.deepEqual(deleted, [1, 2, 3, 4]);
});

test('CSM composes the standard material hooks and restores them on release', () => {
  const shadows = new CascadedShadows(fixture());
  const userHook = function (shader) { shader.uniforms.user = { value: 7 }; };
  const material = new Material({ isMeshStandardMaterial: true, onBeforeCompile: userHook });
  const originalKey = material.customProgramCacheKey();
  shadows.addMaterial(material);
  const fragmentShader = '#include <packing>\n#include <lights_pars_begin>\n#include <lights_fragment_begin>';
  const compiled = { fragmentShader, uniforms: {} };
  material.onBeforeCompile(compiled, null);
  assert.equal(compiled.uniforms.user.value, 7);
  assert.equal(compiled.uniforms.w13CascadeCount, shadows.uniforms.w13CascadeCount);
  assert.match(compiled.fragmentShader, /w13SunVisibility\(geometryPosition\)/);
  assert.equal(material.customProgramCacheKey(), originalKey + ':w13-cascades');
  material.dispose();
  assert.equal(shadows.materials.size, 0);
  assert.equal(material.onBeforeCompile, userHook);
  assert.equal(material.customProgramCacheKey(), originalKey);
});

test('open facade and roof shells render front-facing depth and use the rasterized plane for bias', () => {
  const ctx = fixture();
  ctx.THREE.FrontSide = 0;
  const shadows = new CascadedShadows(ctx);
  for (const configuration of [
    { name: 'bld.facade', shadowSide: null, expected: 0 },
    { name: 'bld.roof.flat', shadowSide: null, expected: 0 },
    { name: 'bld.roof.tile', shadowSide: 2, expected: 2 },
    { name: 'gnd.calcada', shadowSide: null, expected: null },
    { name: 'landmark.stone', shadowSide: null, expected: null },
  ]) {
    const material = new Material({ ...configuration, side: 0, isMeshStandardMaterial: true });
    shadows.addMaterial(material);
    assert.equal(material.shadowSide, configuration.expected);
    const shader = { uniforms: {}, fragmentShader: [
      '#include <packing>', '#include <lights_pars_begin>', '#include <normal_fragment_begin>',
      '#include <lights_fragment_begin>',
    ].join('\n') };
    material.onBeforeCompile(shader);
    assert.match(shader.fragmentShader, /cross\(dFdx\(position\), dFdy\(position\)\)/);
    material.dispose();
    assert.equal(material.shadowSide, configuration.shadowSide);
  }
});

test('CSM reuses fitted projections when the sun and camera optics are stationary', () => {
  const ctx = fixture('high');
  const sun = new ctx.THREE.DirectionalLight();
  sun.isDirectionalLight = sun.visible = sun.castShadow = true;
  sun.intensity = 1.8;
  sun.matrixWorld.elements[12] = 100;
  sun.matrixWorld.elements[13] = 8.75;
  ctx.services.sky = { sun };
  const cascades = new CascadedShadows(ctx);
  assert.equal(cascades.prepare(ctx.camera, PRESETS.high, true), 3);
  assert.equal(sun.castShadow, false);
  const first = cascades.lights[0].shadow;
  assert.equal(first.mapSize.x, 2048);
  assert.equal(cascades.uniforms.w13DistantShadowFade.value, 0.9);
  assert.ok(cascades.uniforms.w13ShadowParams.value[0].z > 0);
  assert.ok(first.camera.far - 2*first.camera.right - 4 > 360);
  assert.equal(first.camera.updates, 1);
  cascades.restoreSun();
  assert.equal(sun.castShadow, true);
  assert.equal(cascades.prepare(ctx.camera, PRESETS.high, true), 3);
  assert.equal(first.camera.updates, 1);
  cascades.restoreSun();
  ctx.camera.fov = 90;
  assert.equal(cascades.prepare(ctx.camera, PRESETS.high, true), 3);
  assert.equal(first.camera.updates, 2);
  cascades.restoreSun();
});

test('only the far High and Ultra cascades are time-sliced', () => {
  for (const [name, preset] of Object.entries(PRESETS)) {
    const interval = preset.shadowInterval;
    if (name === 'low' || name === 'medium') { assert.equal(interval, undefined, name); continue; }
    assert.equal(interval.length, preset.maps.length, name);
    assert.deepEqual(interval.slice(0, 2), [1, 1], `${name}: the two nearest cascades render every frame`);
    assert.ok(interval.every(value => Number.isInteger(value) && value >= 1 && value <= 6), name);
    assert.ok(interval.at(-1) > 1, name);
  }
});

test('a cached cascade is refreshed on its interval, on camera drift, a sun turn or age', () => {
  const base = { interval: 4, age: 1, ageMs: 10, drift: 0, radius: 600, sunCosine: 1 };
  assert.equal(shadowRefreshDue({ ...base, interval: 1 }), true);
  assert.equal(shadowRefreshDue({ ...base, interval: undefined }), true);
  assert.equal(shadowRefreshDue(base), false);
  assert.equal(shadowRefreshDue({ ...base, age: 3 }), false);
  assert.equal(shadowRefreshDue({ ...base, age: 4 }), true);
  assert.equal(shadowRefreshDue({ ...base, drift: SHADOW_CACHE.driftScale * 600 + 0.01 }), true);
  assert.equal(shadowRefreshDue({ ...base, drift: SHADOW_CACHE.driftScale * 600 - 0.01 }), false);
  assert.equal(shadowRefreshDue({ ...base, sunCosine: SHADOW_CACHE.sunCosine - 1e-6 }), true);
  assert.equal(shadowRefreshDue({ ...base, ageMs: SHADOW_CACHE.maxAgeMs + 1 }), true);
});

test('CSM draws a time-sliced cascade on its interval and the near ones every frame', () => {
  const ctx = fixture('high');
  const preset = { ...PRESETS.high, shadowInterval: [1, 1, 2] };
  const sun = new ctx.THREE.DirectionalLight();
  sun.isDirectionalLight = sun.visible = sun.castShadow = true;
  sun.intensity = 1.8;
  sun.matrixWorld.elements[12] = 100;
  sun.matrixWorld.elements[13] = 80;
  ctx.services.sky = { sun };
  const cascades = new CascadedShadows(ctx);
  const frame = (camera = ctx.camera, exact = false) => {
    assert.equal(cascades.prepare(camera, preset, true, exact), 3);
    cascades.lights.forEach(({ shadow }) => { shadow.map ??= { texture: {} }; });
    cascades.restoreSun();
    return cascades.refresh.slice(0, 3);
  };
  assert.deepEqual(frame(), [true, true, true], 'no cached maps yet');
  const params = cascades.uniforms.w13ShadowParams.value[2].z;
  assert.deepEqual(frame(), [true, true, false]);
  assert.deepEqual(frame(), [true, true, true]);
  assert.deepEqual(frame(), [true, true, false]);
  assert.equal(cascades.uniforms.w13ShadowParams.value[2].z, params, 'a cached map keeps its depth scale');
  assert.deepEqual(frame(ctx.camera, true), [true, true, true], 'exact mode draws everything');
  frame();
  cascades.invalidate();
  assert.deepEqual(frame(), [true, true, true], 'invalidate drops the cache');
  frame();
  ctx.origin.e += 1000;
  assert.deepEqual(frame(), [true, true, true], 'an origin rebase moves every cached map');
  frame();
  ctx.camera.matrixWorld.elements[12] = 50;
  assert.deepEqual(frame(), [true, true, true], 'camera drift past 1 percent of the cascade radius');
});

test('CSM skips the shadow stage for cascades whose cache is current', () => {
  const ctx = fixture('high');
  const cascades = new CascadedShadows(ctx);
  cascades.lights.forEach(({ shadow }, index) => { shadow.map = { texture: { index } }; shadow.matrix = new Matrix(); });
  cascades.refresh = [true, false, true];
  const drawn = [];
  cascades.render({ matrixWorld: new Matrix() }, 3, function (lights) {
    lights.forEach((light, index) => drawn.push([index, light.shadow.autoUpdate, light.shadow.needsUpdate]));
  });
  assert.deepEqual(drawn, [[0, false, true], [1, false, false], [2, false, true]]);
  assert.equal(cascades.uniforms.w13CascadeCount.value, 3);
});

test('distant shadow attenuation fades out smoothly as the sun rises', () => {
  const weight = degrees => distantShadowFade(Math.sin(degrees * Math.PI / 180));
  assert.equal(weight(8), 0.9);
  assert.ok(weight(10) > weight(12) && weight(12) > weight(15) && weight(15) > 0);
  assert.equal(weight(16), 0);
  assert.equal(weight(70), 0);
});

test('render-scoped shadow hook uses Three r170 active scene state before timing scene draw', () => {
  const ctx = fixture();
  const pipeline = new RenderPipeline(ctx, SMAA);
  const received = [];
  let active = false;
  const defaultRender = ctx.renderer.render.bind(ctx.renderer);
  ctx.renderer.render = (...args) => {
    active = true;
    try { defaultRender(...args); } finally { active = false; }
  };
  const original = ctx.renderer.shadowMap.render = (lights, scene, camera) => {
    assert.equal(active, true);
    assert.equal(scene, ctx.scene);
    assert.equal(camera, ctx.camera);
    received.push(lights);
  };
  pipeline.shadows.render = (camera, count, shadowRender) => {
    assert.equal(count, 3);
    shadowRender(['cascade'], ctx.scene, camera);
  };
  pipeline.drawScene(new Target(640, 360), ctx.camera, 3);
  assert.deepEqual(received, [['cascade'], []]);
  assert.equal(ctx.renderer.shadowMap.render, original);
  assert.deepEqual(pipeline.timers.snapshot().passes.map(pass => pass.name), ['Cascaded shadows', 'HDR scene']);
});

test('High and Ultra lay wall depth first, with the wall programs\' own vertex offset, and keep it for the colour pass', () => {
  const run = (quality, configure) => {
    const ctx = fixture(quality);
    ctx.THREE.MeshBasicMaterial = Material;
    ctx.camera.layers = { mask: 1, set(layer) { this.mask = 1 << layer; } };
    ctx.scene.background = 'sky';
    ctx.renderer.autoClearDepth = true;
    const pipeline = new RenderPipeline(ctx, SMAA);
    pipeline.setPrepass({ pars: 'attribute vec4 aAppearance;', project: 'gl_Position.z += aAppearance.w;' });
    configure?.(pipeline);
    const draws = [];
    let shadows = 0;
    ctx.renderer.shadowMap.render = (lights, world) => { if (world === ctx.scene) shadows++; };
    ctx.renderer.render = (world, view) => {
      ctx.renderer.shadowMap.render([], world, view);
      if (world === ctx.scene) draws.push({ layers: view.layers.mask, override: world.overrideMaterial ?? null,
        background: world.background, clearDepth: ctx.renderer.autoClearDepth, target: ctx.renderer.stateTarget });
    };
    assert.equal(pipeline.render(ctx.camera), true);
    assert.equal(ctx.renderer.autoClearDepth, true);
    assert.equal(ctx.camera.layers.mask, 1);
    assert.equal(ctx.scene.background, 'sky');
    return { pipeline, draws, shadows, names: pipeline.timers.snapshot().passes.map(pass => pass.name) };
  };

  for (const quality of ['high', 'ultra']) {
    const { pipeline, draws, shadows, names } = run(quality);
    const prepass = pipeline.prepass;
    assert.equal(prepass.colorWrite, false);
    assert.ok(prepass.polygonOffset && prepass.polygonOffsetFactor === 0 && prepass.polygonOffsetUnits > 0);
    const shader = { vertexShader: 'void main() {\n#include <project_vertex>\n}' };
    prepass.onBeforeCompile(shader);
    assert.match(shader.vertexShader, /^attribute vec4 aAppearance;\n/);
    assert.match(shader.vertexShader, /#include <project_vertex>\ngl_Position\.z \+= aAppearance\.w;/);
    pipeline.setPrepass({ pars: '', project: '' });
    assert.equal(pipeline.prepass, prepass);
    const hdr = pipeline.targets.get('scene');
    assert.deepEqual(draws, [
      { layers: 2 ** DEPTH_PREPASS_LAYER, override: prepass, background: null, clearDepth: true, target: hdr },
      { layers: 1, override: null, background: 'sky', clearDepth: false, target: hdr },
    ]);
    // The pre-pass draws no shadow map; the colour pass still does.
    assert.equal(shadows, 1);
    assert.equal(names[0], 'Depth prepass');
    assert.ok(names.includes('HDR scene'));
    pipeline.dispose();
    assert.equal(prepass.disposed, true);
  }

  const off = run('high', pipeline => { pipeline.depthPrepass = false; });
  assert.deepEqual(off.draws.map(draw => [draw.layers, draw.clearDepth]), [[1, true]]);
  assert.ok(!off.names.includes('Depth prepass'));
  for (const quality of ['low', 'medium']) {
    const { draws, names } = run(quality);
    assert.equal(PRESETS[quality].depthPrepass, undefined);
    assert.deepEqual(draws.map(draw => [draw.layers, draw.override, draw.clearDepth]), [[1, null, true]]);
    assert.ok(!names.includes('Depth prepass'));
  }
});

test('ultra runs the full graph, alternates history, resets after rebasing and releases it on quality changes', () => {
  const ctx = fixture();
  const { renderer } = ctx;
  const pipeline = new RenderPipeline(ctx, SMAA);
  const shafts = { isTexture: true };
  let shaftInput;
  pipeline.shaftsProvider = value => { shaftInput = value; return { texture: shafts, strength: 0.25 }; };
  pipeline.setPass('contact', true);
  const oldTarget = new Target(1, 1);
  renderer.setRenderTarget(oldTarget);
  const oldProjection = [...ctx.camera.projectionMatrix.elements];
  assert.equal(pipeline.render(ctx.camera), true);
  assert.deepEqual(pipeline.timers.snapshot().passes.map(pass => pass.name), [
    'HDR scene', 'SSAO + contact', 'Occlusion filter', 'Occlusion resolve', 'TAA', 'Light shafts',
    'Auto exposure', 'Bloom downsample', 'Bloom upsample', 'Display transform',
  ]);
  assert.equal(shaftInput.depth, pipeline.targets.get('scene').depthTexture);
  assert.equal(pipeline.targets.get('scene').options.type, ctx.THREE.HalfFloatType);
  assert.equal(pipeline.materials.get('temporal').uniforms.uHistoryValid.value, false);
  assert.equal(pipeline.materials.get('shafts').uniforms.tShafts.value, shafts);
  assert.equal(pipeline.materials.get('display').uniforms.uFilter.value, 1);
  assert.equal(pipeline.materials.get('display').uniforms.uTonemap.value, 3);
  assert.equal(renderer.getRenderTarget(), oldTarget);
  assert.equal(renderer.toneMappingExposure, 1.7);
  assert.equal(renderer.getScissorTest(), true);
  assert.deepEqual(ctx.camera.projectionMatrix.elements, oldProjection);
  pipeline.render(ctx.camera, { aperture: 2, filter: 'neutral', focusDistance: 16, exposureEV: 1.5 });
  assert.equal(pipeline.historyIndex, 0);
  assert.equal(pipeline.materials.get('temporal').uniforms.uHistoryValid.value, true);
  assert.equal(pipeline.materials.get('display').uniforms.uFilter.value, 0);
  assert.equal(pipeline.materials.get('display').uniforms.uExposureEV.value, 1.5);
  assert.equal(pipeline.materials.get('bloomDown').uniforms.uExposureEV.value, 1.5);
  assert.ok(pipeline.timers.snapshot().passes.some(pass => pass.name === 'Bokeh depth of field'));
  ctx.origin.e += 2500;
  pipeline.render(ctx.camera);
  assert.equal(pipeline.materials.get('temporal').uniforms.uHistoryValid.value, false);
  const oldHistory = pipeline.targets.get('history0');
  ctx.settings.quality = 'low';
  ctx.settings.renderScale = 0.75;
  pipeline.render(ctx.camera);
  assert.equal(oldHistory.disposed, true);
  assert.equal(pipeline.targets.has('occlusion'), false);
  assert.equal(pipeline.targets.has('occlusionFiltered'), false);
  assert.equal(pipeline.targets.get('scene').width, 480);
  assert.deepEqual(pipeline.smaa.size, [640, 360]);
  assert.equal(pipeline.smaa.materialWeights.defines.SMAA_MAX_SEARCH_STEPS, 4);
  const smaa = pipeline.smaa;
  pipeline.setPass('aa', false);
  pipeline.setPass('exposure', false);
  pipeline.render(ctx.camera);
  assert.equal(smaa.disposed, true);
  assert.equal(pipeline.targets.has('exposure0'), false);
  pipeline.dispose();
  assert.equal(pipeline.targets.size, 0);
});

test('render failures restore renderer state and the unjittered projection', () => {
  const ctx = fixture();
  const pipeline = new RenderPipeline(ctx, SMAA);
  const original = ctx.renderer.shadowMap.render;
  ctx.renderer.render = () => { throw new Error('test draw failure'); };
  assert.throws(() => pipeline.render(ctx.camera), /test draw failure/);
  assert.equal(ctx.renderer.autoClear, false);
  assert.equal(ctx.renderer.info.autoReset, true);
  assert.equal(ctx.renderer.shadowMap.render, original);
  assert.equal(ctx.camera.projectionMatrix.elements[8], 0);
  assert.equal(ctx.camera.projectionMatrix.elements[9], 0);
});

test('golden hour retains its meter ceiling and context reset discards frame history', () => {
  const ctx = fixture('high');
  ctx.uniforms.uSunDir.value.y = Math.sin(8 * Math.PI / 180);
  const pipeline = new RenderPipeline(ctx, SMAA);
  assert.equal(pipeline.render(ctx.camera), true);
  assert.equal(pipeline.materials.get('exposure').uniforms.uGolden.value, 1);
  const meter = pipeline.materials.get('meter').uniforms;
  assert.equal(meter.tDepth.value, pipeline.targets.get('scene').depthTexture);
  assert.equal(meter.uMeasureCoverage.value, true);
  pipeline.render(ctx.camera, { autoExposure: false });
  assert.equal(pipeline.exposureValid, false);
  pipeline.render(ctx.camera);
  const previousTimers = pipeline.timers;
  const gl = ctx.renderer.getContext();
  gl.isContextLost = () => true;
  assert.equal(pipeline.render(ctx.camera), false);
  assert.equal(pipeline.exposureValid, false);
  assert.equal(pipeline.historyValid, false);
  gl.isContextLost = () => false;
  pipeline.restoreContext();
  assert.notEqual(pipeline.timers, previousTimers);
  assert.equal(pipeline.render(ctx.camera), true);
  assert.equal(pipeline.materials.get('exposure').uniforms.uExposureValid.value, false);
  pipeline.dispose();
});

test('deep night bypasses the shaft provider and the HDR composite', () => {
  const ctx = fixture();
  ctx.uniforms.uNight = { value: 1 };
  const pipeline = new RenderPipeline(ctx, SMAA);
  pipeline.shaftsProvider = () => assert.fail('shaft provider executed in darkness');
  pipeline.render(ctx.camera);
  assert.ok(!pipeline.timers.snapshot().passes.some(pass => pass.name === 'Light shafts'));
  pipeline.dispose();
});

test('photo camera is independent, retains its absolute position through rebases and renders before PNG export', async () => {
  const ctx = fixture();
  let rendered = 0;
  const photo = new PhotoMode(ctx, () => { rendered++; });
  assert.equal(photo.setActive(true), true);
  assert.notEqual(photo.camera, ctx.camera);
  const { aperture, fov, autoExposure } = photo.setOptions({ aperture: 9, fov: 5, autoExposure: false });
  assert.equal(aperture, 4);
  assert.equal(fov, 24);
  assert.equal(autoExposure, false);
  photo.keys.add('KeyW');
  photo.update(1);
  assert.equal(photo.camera.position.z, -9);
  assert.equal(ctx.camera.position.z, 0);
  photo.keys.clear();
  ctx.origin.n += 3100;
  photo.update(0);
  assert.equal(photo.camera.position.z, 3091);
  const blob = await photo.capture();
  assert.equal(rendered, 1);
  assert.equal(blob.type, 'image/png');
  photo.dispose();
  assert.equal(photo.active, false);
});

test('wave-2 plugin loads through its r170 dependency boundary, shares tile materials and falls back without HDR', async () => {
  const loader = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === 'three/addons/postprocessing/SMAAPass.js') {
        return { url: 'data:text/javascript,export class SMAAPass {}', shortCircuit: true };
      }
      return next(specifier, context);
    },
  });
  let module;
  try { module = await import('../../client/render/plugin.js'); } finally { loader.deregister(); }
  const plugin = module.createRenderPlugin();
  assert.equal(plugin.id, 'render');
  assert.equal(plugin.order, 0);
  const ctx = fixture();
  ctx.uniforms.uNight = { value: 0 };
  ctx.THREE.BufferAttribute = class {
    constructor(array, itemSize, normalized) { Object.assign(this, { array, itemSize, normalized }); }
  };
  await plugin.init(ctx);
  const material = new Material({ name: 'gnd.asphalt', isMeshStandardMaterial: true });
  const group = { traverse: callback => callback({ material }) };
  plugin.onTileAdded('a', group);
  plugin.onTileAdded('b', group);
  plugin.onTileRemoved('a');
  assert.match(material.customProgramCacheKey(), /street-pools-v2:w317:w13-cascades/);
  plugin.onTileRemoved('b');
  assert.doesNotMatch(material.customProgramCacheKey(), /w13-cascades/);
  assert.match(material.customProgramCacheKey(), /street-pools/);
  const checker = new Material({ name: 'landmark.tomar-paving', isMeshStandardMaterial: true,
    userData: { streetSurface: true } });
  checker.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance = vec3(0.0);');
  };
  const stone = new Material({ name: 'landmark.dark', isMeshStandardMaterial: true });
  const wall = new Material({ name: 'landmark.lioz', isMeshStandardMaterial: true });
  for (const surface of [checker, stone, wall]) {
    ctx.services.render.registerMaterial(surface);
    const shader = { uniforms: {}, vertexShader: '#include <begin_vertex>',
      fragmentShader: '#include <emissivemap_fragment>\n#include <lights_fragment_begin>' };
    surface.onBeforeCompile(shader);
    if (surface === checker) {
      assert.equal(shader.uniforms.uStreetPoolNight, ctx.uniforms.uNight);
      assert.match(shader.fragmentShader, /totalEmissiveRadiance = vec3\(0.0\);[\s\S]*totalEmissiveRadiance \+= pavingLight \* power/);
    } else {
      assert.equal(shader.uniforms.uStreetPoolNight, undefined);
      assert.doesNotMatch(shader.fragmentShader, /pavingLight/);
    }
  }
  const receiver = (x, attrs = {}) => ({
    attributes: { position: { array: Float32Array.of(x, 2, -10) }, ...attrs },
    setAttribute(key, attribute) { this.attributes[key] = attribute; },
    deleteAttribute(key) { delete this.attributes[key]; },
  });
  const geometry = receiver(10);
  const paving = { geometry, material, userData: { meshKey: 'gnd.asphalt' } };
  const road = { ...paving, geometry: receiver(10, { aStreetProfiles: {}, aStreetPools: {} }) };
  const distant = { ...paving, geometry: receiver(80) };
  const lampFixture = { isInstancedMesh: true, userData: { meshKey: 'prop.lamp-ornate' },
    boundingBox: { distanceToPoint: () => 10 } };
  plugin.onTileAdded('plaza', { traverse: callback => callback(paving) }, { instances: [] });
  assert.equal(geometry.attributes.aPavingPool, undefined);
  assert.equal(geometry.attributes.aStreetIrradiance, undefined);
  const events = [];
  const plaza = { parent: { dispatchEvent: event => events.push(event) },
    traverse(callback) { [paving, road, distant, lampFixture].forEach(callback); } };
  const at = x => ({ instances: [{ model: 'lamp-ornate',
    matrices: Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 2, -10, 1) }] });
  const payload = at(10);
  plugin.onTileAdded('plaza', plaza, payload);
  assert.deepEqual(geometry.attributes.aPavingPool.array, Uint8Array.of(255));
  assert.equal(geometry.attributes.aPavingPool.normalized, true);
  assert.deepEqual(events, [{ type: 'pavinglightschanged', child: plaza }]);
  const light = geometry.attributes.aStreetIrradiance;
  assert.deepEqual(light.array, Uint8Array.of(133, 80, 40));
  assert.equal(light.itemSize, 3);
  assert.equal(light.normalized, true);
  assert.deepEqual(road.geometry.attributes.aStreetIrradiance.array, Uint8Array.of(6, 4, 2));
  assert.equal(road.geometry.attributes.aPavingPool, undefined);
  assert.equal(distant.geometry.attributes.aStreetIrradiance, undefined);

  plugin.onTileRemoved('plaza');
  payload.instances[0] = at(23).instances[0];
  road.geometry = receiver(23, { aStreetProfiles: {}, aStreetPools: {} });
  plugin.onTileAdded('plaza', plaza, payload);
  assert.equal(geometry.attributes.aStreetIrradiance, light);
  assert.equal(light.needsUpdate, true);
  assert.ok(light.array[0] > 0 && light.array[0] < 133);
  assert.deepEqual(road.geometry.attributes.aStreetIrradiance.array, Uint8Array.of(6, 4, 2));
  assert.deepEqual(events, [{ type: 'pavinglightschanged', child: plaza }]);

  payload.instances[0] = at(160).instances[0];
  plugin.onTileAdded('plaza', plaza, payload);
  assert.equal(geometry.attributes.aStreetIrradiance, undefined);
  assert.equal(road.geometry.attributes.aStreetIrradiance, undefined);
  assert.deepEqual(geometry.attributes.aPavingPool.array, Uint8Array.of(255));
  plugin.onTileRemoved('plaza');
  assert.equal(plugin.render(ctx), true);
  assert.match(module.formatTimings(ctx.services.render.timings()), /CPU submission ms/);
  plugin.dispose();
  assert.equal(ctx.services.render, undefined);
  const fallback = fixture('low', false);
  await plugin.init(fallback);
  assert.equal(fallback.services.render.hdr, false);
  assert.equal(fallback.services.render.photo, null);
  assert.equal(plugin.render(fallback), false);
  plugin.dispose();
});

test('High renders reflections between occlusion and TAA once history exists, and skips them on the first frame', () => {
  const ctx = fixture('high');
  const { renderer } = ctx;
  const pipeline = new RenderPipeline(ctx, SMAA);
  const reflectanceDuringScene = [];
  const draw = renderer.render.bind(renderer);
  renderer.render = (world, view) => {
    if (world === ctx.scene) reflectanceDuringScene.push(pipeline.reflectance.value);
    draw(world, view);
  };
  assert.equal(pipeline.render(ctx.camera), true);
  const names = () => pipeline.timers.snapshot().passes.map(pass => pass.name);
  assert.ok(!names().includes('Reflections'), 'no history on the first frame');
  assert.ok(!renderer.commands.some(([name]) => name === 'render.reflections'));
  assert.equal(pipeline.materials.has('reflections'), false);
  renderer.commands.length = 0;
  assert.equal(pipeline.render(ctx.camera), true);
  assert.deepEqual(reflectanceDuringScene, [1, 1], 'the scene is drawn with the reflectance write on');
  assert.equal(pipeline.reflectance.value, 0, 'and it is switched off again afterwards');
  const order = renderer.commands.map(([name]) => name);
  const march = order.indexOf('render.reflections'), composite = order.indexOf('render.applyReflections');
  assert.ok(order.indexOf('render.applyOcclusion') < march && march < composite && composite < order.indexOf('render.temporal'), order.join());
  assert.ok(names().indexOf('Reflections') > names().indexOf('Occlusion resolve') && names().indexOf('Reflections') < names().indexOf('TAA'));
  const marchUniforms = pipeline.materials.get('reflections').uniforms;
  assert.equal(marchUniforms.uSteps.value, 24);
  assert.equal(marchUniforms.uDistance.value, 120);
  assert.equal(marchUniforms.uStrength.value, pipeline.look.reflection);
  assert.equal(marchUniforms.uHasEnvironment.value, false);
  assert.equal(marchUniforms.tScene.value, pipeline.targets.get('scene').texture);
  assert.equal(marchUniforms.tHistory.value, pipeline.targets.get(`history${pipeline.historyIndex === 0 ? 1 : 0}`).texture);
  assert.equal(pipeline.targets.get('reflections').width, 320);
  assert.equal(pipeline.materials.get('applyReflections').uniforms.tReflection.value, pipeline.targets.get('reflections').texture);
  assert.deepEqual(pipeline.materials.get('reflections').defines.CUBEUV_MAX_MIP, '8.0');
  pipeline.dispose();
});

test('reflections are skipped with the pass off, a zero look weight, an orthographic camera, logarithmic depth and on Low and Medium', () => {
  const run = (quality, prepare) => {
    const ctx = fixture(quality);
    const pipeline = new RenderPipeline(ctx, SMAA);
    const seen = [];
    const draw = ctx.renderer.render.bind(ctx.renderer);
    ctx.renderer.render = (world, view) => {
      if (world === ctx.scene) seen.push(pipeline.reflectance.value);
      draw(world, view);
    };
    prepare?.(pipeline, ctx);
    pipeline.render(ctx.camera);
    ctx.renderer.commands.length = 0;
    pipeline.render(ctx.camera);
    const ran = ctx.renderer.commands.some(([name]) => name === 'render.reflections');
    pipeline.dispose();
    return { ran, seen };
  };
  assert.deepEqual(run('high'), { ran: true, seen: [1, 1] });
  assert.deepEqual(run('ultra'), { ran: true, seen: [1, 1] });
  for (const quality of ['low', 'medium']) assert.deepEqual(run(quality), { ran: false, seen: [0, 0] }, quality);
  assert.deepEqual(run('high', pipeline => pipeline.setPass('reflections', false)), { ran: false, seen: [0, 0] });
  assert.deepEqual(run('high', pipeline => pipeline.setLook({ reflection: 0 })), { ran: false, seen: [0, 0] });
  assert.deepEqual(run('high', (_, ctx) => { ctx.camera.isPerspectiveCamera = false; ctx.camera.isOrthographicCamera = true; }),
    { ran: false, seen: [0, 0] });
  assert.deepEqual(run('high', (_, ctx) => { ctx.renderer.capabilities.logarithmicDepthBuffer = true; }),
    { ran: false, seen: [0, 0] });
  // With the aa pass off the frame is SMAA-only, so there is no history to read.
  assert.deepEqual(run('high', pipeline => pipeline.setPass('aa', false)), { ran: false, seen: [0, 0] });
});

test('toggling the reflections pass resets TAA history', () => {
  const pipeline = new RenderPipeline(fixture('high'), SMAA);
  pipeline.historyValid = true;
  pipeline.setPass('reflections', false);
  assert.equal(pipeline.historyValid, false);
  pipeline.historyValid = true;
  pipeline.setPass('reflections', false);
  assert.equal(pipeline.historyValid, true, 'no change, no reset');
  assert.throws(() => pipeline.setPass('nonsense', true), RangeError);
  pipeline.dispose();
});

test('a render failure never leaves the reflectance write on', () => {
  const ctx = fixture('high');
  const pipeline = new RenderPipeline(ctx, SMAA);
  ctx.renderer.render = () => { throw new Error('scene draw failure'); };
  assert.throws(() => pipeline.render(ctx.camera), /scene draw failure/);
  assert.equal(pipeline.reflectance.value, 0);
});

test('reflection programs are warmed on High and Ultra only, and not with logarithmic depth', async () => {
  const warmed = async (quality, logarithmic = false) => {
    const ctx = fixture(quality);
    ctx.renderer.capabilities.logarithmicDepthBuffer = logarithmic;
    const names = [];
    ctx.services.programs = {
      pass: () => ({}), prepare: () => { names.push(pipeline.quad.material.name); return Promise.resolve(); },
    };
    const pipeline = new RenderPipeline(ctx, SMAA);
    await pipeline.warmPrograms();
    pipeline.dispose();
    return names;
  };
  for (const quality of ['high', 'ultra']) {
    const names = await warmed(quality);
    assert.ok(names.includes('render.reflections') && names.includes('render.applyReflections'), quality);
  }
  for (const quality of ['low', 'medium']) {
    const names = await warmed(quality);
    assert.ok(!names.some(name => /eflections/.test(name)), quality);
    assert.ok(names.includes('render.temporal') && names.includes('render.display'), quality);
  }
  assert.ok(!(await warmed('high', true)).some(name => /eflections/.test(name)));
});

test('a PMREM environment is bound with its own cube-UV defines and rotation', () => {
  const ctx = fixture('high');
  ctx.THREE.CubeUVReflectionMapping = 306;
  ctx.scene.environment = { mapping: 306, image: { height: 512 } };
  ctx.scene.environmentIntensity = 0.55;
  const pipeline = new RenderPipeline(ctx, SMAA);
  pipeline.render(ctx.camera);
  pipeline.render(ctx.camera);
  const material = pipeline.materials.get('reflections');
  assert.equal(material.uniforms.uHasEnvironment.value, true);
  assert.equal(material.uniforms.tEnvironment.value, ctx.scene.environment);
  assert.equal(material.uniforms.uEnvironmentIntensity.value, 0.55);
  assert.equal(material.defines.CUBEUV_MAX_MIP, '7.0');
  assert.equal(material.defines.CUBEUV_TEXEL_HEIGHT, 1 / 512);
  assert.equal(material.needsUpdate, true);
  // A non-PMREM environment is ignored rather than sampled through the wrong layout.
  ctx.scene.environment = { mapping: 301, image: { height: 512 } };
  pipeline.render(ctx.camera);
  assert.equal(material.uniforms.uHasEnvironment.value, false);
  pipeline.dispose();
});

function bounceFixture(quality = 'high') {
  const ctx = fixture(quality);
  const pipeline = new RenderPipeline(ctx, SMAA);
  return { ctx, pipeline, order: () => ctx.renderer.commands.map(([name]) => name),
    timers: () => pipeline.timers.snapshot().passes.map(pass => pass.name) };
}

test('High adds bounce light between reflections and TAA once history exists, and skips it on the first frame', () => {
  const { ctx, pipeline, order, timers } = bounceFixture('high');
  assert.equal(pipeline.render(ctx.camera), true);
  assert.ok(!timers().includes('Bounce light'), 'no history on the first frame');
  assert.ok(!order().includes('render.bounce'));
  assert.equal(pipeline.materials.has('bounce'), false);
  ctx.renderer.commands.length = 0;
  assert.equal(pipeline.render(ctx.camera), true);
  const names = order();
  const reflect = names.indexOf('render.applyReflections'), march = names.indexOf('render.bounce');
  const blur = names.indexOf('render.bounceBlur'), composite = names.indexOf('render.applyBounce');
  const temporal = names.indexOf('render.temporal');
  assert.ok(reflect >= 0 && reflect < march && march < blur && blur < composite && composite < temporal, names.join());
  assert.equal(names.filter(name => name === 'render.bounceBlur').length, 2, 'horizontal and vertical blur');
  assert.ok(timers().indexOf('Bounce light') > timers().indexOf('Reflections') && timers().indexOf('Bounce light') < timers().indexOf('TAA'));
  const uniforms = pipeline.materials.get('bounce').uniforms;
  assert.equal(uniforms.uRays.value, 4);
  assert.equal(uniforms.uSteps.value, 8);
  assert.equal(uniforms.uHasEnvironment.value, false);
  assert.equal(uniforms.tScene.value, pipeline.targets.get('scene').texture);
  assert.equal(uniforms.tHistory.value, pipeline.targets.get(`history${pipeline.historyIndex === 0 ? 1 : 0}`).texture);
  assert.equal(pipeline.targets.get('bounce').width, 320);
  const blurUniforms = pipeline.materials.get('bounceBlur').uniforms;
  assert.equal(blurUniforms.tBounce.value, pipeline.targets.get('bounceBlur').texture, 'the vertical pass reads the horizontal one');
  assert.deepEqual([blurUniforms.uDirection.value.x, blurUniforms.uDirection.value.y], [0, 1]);
  const apply = pipeline.materials.get('applyBounce').uniforms;
  assert.equal(apply.tBounce.value, pipeline.targets.get('bounce').texture);
  assert.equal(apply.uStrength.value, pipeline.look.bounce);
  assert.equal(apply.uDaylight.value, 1);
  assert.equal(pipeline.materials.get('bounce').defines.CUBEUV_MAX_MIP, '8.0');
  pipeline.dispose();
});

test('Ultra traces more rays with more steps', () => {
  const { ctx, pipeline } = bounceFixture('ultra');
  pipeline.render(ctx.camera);
  pipeline.render(ctx.camera);
  const uniforms = pipeline.materials.get('bounce').uniforms;
  assert.deepEqual([uniforms.uRays.value, uniforms.uSteps.value], [6, 10]);
  pipeline.dispose();
});

test('bounce light is skipped with the pass off, a zero look weight, an orthographic camera, logarithmic depth, no TAA and on Low and Medium, and keeps running at night', () => {
  const run = (quality, prepare) => {
    const { ctx, pipeline, order } = bounceFixture(quality);
    prepare?.(pipeline, ctx);
    pipeline.render(ctx.camera);
    ctx.renderer.commands.length = 0;
    pipeline.render(ctx.camera);
    const ran = order().includes('render.bounce');
    pipeline.dispose();
    return ran;
  };
  assert.equal(run('high'), true);
  assert.equal(run('ultra'), true);
  for (const quality of ['low', 'medium']) assert.equal(run(quality), false, quality);
  assert.equal(run('high', pipeline => pipeline.setPass('bounce', false)), false);
  assert.equal(run('high', pipeline => pipeline.setLook({ bounce: 0 })), false);
  // Lit shopfronts, rooms and lamp pools still spill onto the street at full night.
  assert.ok(BOUNCE.night > 0 && BOUNCE.night <= 1);
  assert.equal(run('high', (_, ctx) => { ctx.uniforms = { uNight: { value: 1 } }; }), true);
  assert.equal(run('high', (_, ctx) => { ctx.camera.isPerspectiveCamera = false; ctx.camera.isOrthographicCamera = true; }), false);
  assert.equal(run('high', (_, ctx) => { ctx.renderer.capabilities.logarithmicDepthBuffer = true; }), false);
  assert.equal(run('high', pipeline => pipeline.setPass('aa', false)), false);
  // Bounce light is independent of reflections.
  assert.equal(run('high', pipeline => pipeline.setPass('reflections', false)), true);
});

test('bounce light eases to its night weight with the night factor and toggling the pass resets TAA history', () => {
  const { ctx, pipeline } = bounceFixture('high');
  ctx.uniforms = { uNight: { value: 0.25 } };
  pipeline.render(ctx.camera);
  pipeline.render(ctx.camera);
  assert.equal(pipeline.materials.get('applyBounce').uniforms.uDaylight.value, 1 - 0.25 * (1 - BOUNCE.night));
  assert.equal(pipeline.materials.get('bounce').uniforms.uNight.value, 0.25);
  ctx.uniforms.uNight.value = 1;
  pipeline.render(ctx.camera);
  assert.ok(Math.abs(pipeline.materials.get('applyBounce').uniforms.uDaylight.value - BOUNCE.night) < 1e-12);
  assert.equal(pipeline.materials.get('bounce').uniforms.uNight.value, 1);
  pipeline.historyValid = true;
  pipeline.setPass('bounce', false);
  assert.equal(pipeline.historyValid, false);
  pipeline.historyValid = true;
  pipeline.setPass('bounce', false);
  assert.equal(pipeline.historyValid, true, 'no change, no reset');
  pipeline.dispose();
});

test('bounce programs are warmed on High and Ultra only, and not with logarithmic depth', async () => {
  const warmed = async (quality, logarithmic = false) => {
    const ctx = fixture(quality);
    ctx.renderer.capabilities.logarithmicDepthBuffer = logarithmic;
    const names = [];
    ctx.services.programs = {
      pass: () => ({}), prepare: () => { names.push(pipeline.quad.material.name); return Promise.resolve(); },
    };
    const pipeline = new RenderPipeline(ctx, SMAA);
    await pipeline.warmPrograms();
    pipeline.dispose();
    return names;
  };
  for (const quality of ['high', 'ultra']) {
    const names = await warmed(quality);
    assert.ok(['render.bounce', 'render.bounceBlur', 'render.applyBounce'].every(name => names.includes(name)), quality);
  }
  for (const quality of ['low', 'medium']) {
    const names = await warmed(quality);
    assert.ok(!names.some(name => /bounce/i.test(name)), quality);
    assert.ok(names.includes('render.temporal') && names.includes('render.display'), quality);
  }
  assert.ok(!(await warmed('high', true)).some(name => /bounce/i.test(name)));
});

test('a PMREM environment resize updates the cube-UV defines of both environment programs', () => {
  const { ctx, pipeline } = bounceFixture('high');
  ctx.THREE.CubeUVReflectionMapping = 306;
  ctx.scene.environment = { mapping: 306, image: { height: 512 } };
  ctx.scene.environmentIntensity = 0.55;
  pipeline.render(ctx.camera);
  pipeline.render(ctx.camera);
  for (const name of ['reflections', 'bounce']) {
    const material = pipeline.materials.get(name);
    assert.equal(material.uniforms.uHasEnvironment.value, true, name);
    assert.equal(material.uniforms.tEnvironment.value, ctx.scene.environment, name);
    assert.equal(material.uniforms.uEnvironmentIntensity.value, 0.55, name);
    assert.equal(material.defines.CUBEUV_MAX_MIP, '7.0', name);
  }
  pipeline.dispose();
});

// Sun scatter: the shadow cascades are stubbed (the fixture has no sun light), everything else is the real pipeline.
function scatterFixture(quality = 'high', { count, up = 0.2, intensity = 3 } = {}) {
  const ctx = fixture(quality);
  ctx.uniforms = { uSunDir: { value: new Vector(0, up, 1) }, uFogDensity: { value: 0.0003 } };
  const pipeline = new RenderPipeline(ctx, SMAA);
  const { shadows } = pipeline;
  const cascades = count ?? PRESETS[quality].splits.length;
  shadows.prepare = () => {
    shadows.sun = { intensity, color: { r: 1, g: 0.5, b: 0.25 } };
    shadows.direction.set(0.6, up, -0.4);
    shadows.uniforms.w13CascadeCount.value = cascades;
    return cascades;
  };
  shadows.render = () => {};
  return { ctx, pipeline, order: () => ctx.renderer.commands.map(([name]) => name),
    timers: () => pipeline.timers.snapshot().passes.map(pass => pass.name) };
}

test('High adds sun scatter after bounce light and before TAA once history exists, and skips it on the first frame', () => {
  const { ctx, pipeline, order, timers } = scatterFixture('high');
  assert.equal(pipeline.render(ctx.camera), true);
  assert.ok(!timers().includes('Sun scatter'), 'no history on the first frame');
  assert.equal(pipeline.materials.has('sunScatter'), false);
  ctx.renderer.commands.length = 0;
  assert.equal(pipeline.render(ctx.camera), true);
  const names = order();
  const bounce = names.indexOf('render.applyBounce'), march = names.indexOf('render.sunScatter');
  const composite = names.indexOf('render.applyScatter'), temporal = names.indexOf('render.temporal');
  assert.ok(bounce >= 0 && bounce < march && march < composite && composite < temporal, names.join());
  assert.ok(timers().indexOf('Sun scatter') > timers().indexOf('Bounce light') &&
    timers().indexOf('Sun scatter') < timers().indexOf('TAA'));
  const uniforms = pipeline.materials.get('sunScatter').uniforms;
  assert.equal(uniforms.uSteps.value, 12);
  assert.equal(uniforms.uRange.value, 220);
  assert.equal(uniforms.w13CascadeCount.value, 3);
  assert.equal(uniforms.w13ShadowMaps.value, pipeline.shadows.uniforms.w13ShadowMaps.value);
  assert.equal(uniforms.w13ShadowFromView.value, pipeline.shadows.uniforms.w13ShadowFromView.value);
  assert.equal(uniforms.tDepth.value, pipeline.targets.get('scene').depthTexture);
  assert.equal(pipeline.targets.get('scatter').width, 160);
  assert.equal(pipeline.targets.get('scatter').height, 90);
  assert.deepEqual([uniforms.uTargetSize.value.x, uniforms.uTargetSize.value.y], [160, 90]);
  // Density: clear air + fog, times the look weight; radiance: sun colour * intensity.
  assert.deepEqual([uniforms.uDensity.value.x, uniforms.uDensity.value.y],
    scatterDensity(0.0003, pipeline.look.scatter));
  assert.deepEqual([uniforms.uSunRadiance.value.x, uniforms.uSunRadiance.value.y, uniforms.uSunRadiance.value.z],
    [3 * SCATTER.gain, 1.5 * SCATTER.gain, 0.75 * SCATTER.gain]);
  const apply = pipeline.materials.get('applyScatter').uniforms;
  assert.equal(apply.tScatter.value, pipeline.targets.get('scatter').texture);
  pipeline.dispose();
});

test('Ultra scatters at half resolution with more steps over a longer range', () => {
  const { ctx, pipeline } = scatterFixture('ultra');
  pipeline.render(ctx.camera);
  pipeline.render(ctx.camera);
  const uniforms = pipeline.materials.get('sunScatter').uniforms;
  assert.deepEqual([uniforms.uSteps.value, uniforms.uRange.value, uniforms.w13CascadeCount.value], [20, 400, 4]);
  assert.equal(pipeline.targets.get('scatter').width, 320);
  pipeline.dispose();
});

test('sun scatter is skipped without cascades, with shadows or the pass off, a zero look weight, full night, a low sun, an orthographic camera, logarithmic depth, no TAA and on Low and Medium', () => {
  const run = (quality, prepare, options) => {
    const { ctx, pipeline, order } = scatterFixture(quality, options);
    prepare?.(pipeline, ctx);
    pipeline.render(ctx.camera);
    ctx.renderer.commands.length = 0;
    pipeline.render(ctx.camera);
    const ran = order().includes('render.sunScatter');
    pipeline.dispose();
    return ran;
  };
  assert.equal(run('high'), true);
  assert.equal(run('ultra'), true);
  for (const quality of ['low', 'medium']) assert.equal(run(quality), false, quality);
  assert.equal(run('high', pipeline => pipeline.setPass('scatter', false)), false);
  assert.equal(run('high', pipeline => pipeline.setPass('shadows', false)), false);
  assert.equal(run('high', pipeline => pipeline.setLook({ scatter: 0 })), false);
  assert.equal(run('high', undefined, { count: 0 }), false, 'no cascade maps this frame');
  assert.equal(run('high', undefined, { up: 0 }), false, 'sun on the horizon');
  assert.equal(run('high', undefined, { up: -0.2 }), false, 'sun below the horizon');
  assert.equal(run('high', undefined, { intensity: 0 }), false, 'sun off');
  assert.equal(run('high', (_, ctx) => { ctx.uniforms.uNight = { value: 1 }; }), false);
  assert.equal(run('high', (_, ctx) => { ctx.camera.isPerspectiveCamera = false; ctx.camera.isOrthographicCamera = true; }), false);
  assert.equal(run('high', (_, ctx) => { ctx.renderer.capabilities.logarithmicDepthBuffer = true; }), false);
  assert.equal(run('high', pipeline => pipeline.setPass('aa', false)), false);
  // Independent of reflections and bounce light.
  assert.equal(run('high', pipeline => pipeline.setPass('reflections', false)), true);
  assert.equal(run('high', pipeline => pipeline.setPass('bounce', false)), true);
});

test('sun scatter fades with the night factor and toggling the pass resets TAA history', () => {
  const { ctx, pipeline } = scatterFixture('high');
  ctx.uniforms.uNight = { value: 0.25 };
  pipeline.render(ctx.camera);
  pipeline.render(ctx.camera);
  const radiance = pipeline.materials.get('sunScatter').uniforms.uSunRadiance.value;
  assert.ok(Math.abs(radiance.x - 3 * 0.75 * SCATTER.gain) < 1e-12);
  pipeline.historyValid = true;
  pipeline.setPass('scatter', false);
  assert.equal(pipeline.historyValid, false);
  pipeline.historyValid = true;
  pipeline.setPass('scatter', false);
  assert.equal(pipeline.historyValid, true, 'no change, no reset');
  pipeline.dispose();
});

test('sun scatter programs are warmed on High and Ultra only, and not with logarithmic depth', async () => {
  const warmed = async (quality, logarithmic = false) => {
    const ctx = fixture(quality);
    ctx.renderer.capabilities.logarithmicDepthBuffer = logarithmic;
    const names = [];
    ctx.services.programs = {
      pass: () => ({}), prepare: () => { names.push(pipeline.quad.material.name); return Promise.resolve(); },
    };
    const pipeline = new RenderPipeline(ctx, SMAA);
    await pipeline.warmPrograms();
    pipeline.dispose();
    return names;
  };
  for (const quality of ['high', 'ultra']) {
    const names = await warmed(quality);
    assert.ok(['render.sunScatter', 'render.applyScatter'].every(name => names.includes(name)), quality);
  }
  for (const quality of ['low', 'medium']) {
    const names = await warmed(quality);
    assert.ok(!names.some(name => /scatter/i.test(name)), quality);
  }
  assert.ok(!(await warmed('high', true)).some(name => /scatter/i.test(name)));
});

test('the look\'s night exposure and night bloom follow the night factor and leave the day untouched', () => {
  const display = (look, night) => {
    const ctx = fixture('high');
    ctx.uniforms.uNight = { value: night };
    const pipeline = new RenderPipeline(ctx, SMAA);
    pipeline.setLook(look);
    pipeline.render(ctx.camera);
    const { uExposureEV, uBloom } = pipeline.materials.get('display').uniforms;
    const result = { exposure: uExposureEV.value, bloom: uBloom.value };
    pipeline.dispose();
    return result;
  };
  const night = { bloomStrength: 2, nightExposure: 1, nightBloom: 2 };
  const plain = { bloomStrength: 2 };
  // By day the night fields change nothing.
  assert.deepEqual(display(night, 0), display(plain, 0));
  // At full night the exposure gains the full compensation and the bloom the full multiplier.
  const dark = display(night, 1), darkPlain = display(plain, 1);
  assert.ok(Math.abs(dark.exposure - darkPlain.exposure - 1) < 1e-9);
  assert.ok(Math.abs(dark.bloom - darkPlain.bloom * 2) < 1e-9);
  // In between they ease with the night factor.
  const dusk = display(night, 0.5), duskPlain = display(plain, 0.5);
  assert.ok(Math.abs(dusk.exposure - duskPlain.exposure - 0.5) < 1e-9);
  assert.ok(Math.abs(dusk.bloom - duskPlain.bloom * 1.5) < 1e-9);
});
