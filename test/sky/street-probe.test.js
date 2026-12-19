import test from 'node:test';
import assert from 'node:assert/strict';
import { createStreetProbe, probesStreet, STREET_PROBE } from '../../client/sky/street-probe.js';
import { curtainMirrorPars, curtainMirrorReflection } from '../../client/buildings/curtain-mirror.js';
import { glazingFunctions, glazingProbePars, glazingReflection, glazingUniforms } from '../../client/buildings/glazing.js';

class Vector3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
  distanceTo(v) { return Math.hypot(this.x - v.x, this.y - v.y, this.z - v.z); }
}
class Vector4 { copy(v) { Object.assign(this, v); return this; } }

function fakeThree() {
  const cubes = [];
  class WebGLCubeRenderTarget {
    constructor(size, options) { this.size = size; this.options = options; this.texture = { id: cubes.length }; this.disposed = false; cubes.push(this); }
    dispose() { this.disposed = true; }
  }
  class CubeCamera {
    constructor() {
      this.position = new Vector3(); this.layers = { mask: 1 }; this.coordinateSystem = null; this.systems = 0;
      this.children = [0, 1, 2, 3, 4, 5].map(index => ({ index, near: 0, far: 0, userData: {}, updateProjectionMatrix() {} }));
    }
    updateCoordinateSystem() { this.systems++; }
    updateMatrixWorld() {}
  }
  return { cubes, Vector3, Vector4, WebGLCubeRenderTarget, CubeCamera, HalfFloatType: 'half', LinearFilter: 'linear' };
}

function fakeRenderer() {
  const drawn = [];
  const main = { name: 'screen' };
  const renderer = {
    drawn, main, target: main, face: 0, mip: 0, autoClear: true, coordinateSystem: 2000,
    xr: { enabled: true }, shadowMap: { autoUpdate: true, needsUpdate: true },
    state: { viewport(v) { renderer.viewportSet = v; }, buffers: { depth: { setMask() {} } } },
    getRenderTarget: () => renderer.target, getActiveCubeFace: () => renderer.face, getActiveMipmapLevel: () => renderer.mip,
    getCurrentViewport: v => v, setRenderTarget(target, face = 0, mip = 0) { Object.assign(renderer, { target, face, mip }); },
    clear() {},
    render(scene, camera) {
      drawn.push({ target: renderer.target, face: renderer.face, camera: camera.index, near: camera.near, far: camera.far,
        xr: renderer.xr.enabled, shadows: renderer.shadowMap.autoUpdate || renderer.shadowMap.needsUpdate });
    },
  };
  return renderer;
}

const viewAt = position => ({ near: 0.5, far: 9000, layers: { mask: 3 }, getWorldPosition: v => v.copy(position) });
const pace = { stride: 2, rest: 10, fast: 1, move: 3, lose: 45 };

test('the street probe is a High and Ultra pass with its own switch', () => {
  assert.deepEqual(['low', 'medium', 'high', 'ultra'].map(probesStreet), [false, false, true, true]);
  globalThis.PORTUGAL_STREET_PROBE = 0;
  try { assert.equal(probesStreet('high') || probesStreet('ultra'), false); } finally { delete globalThis.PORTUGAL_STREET_PROBE; }
  assert.ok(STREET_PROBE.size.high < STREET_PROBE.size.ultra && STREET_PROBE.size.ultra <= 512);
  assert.ok(STREET_PROBE.stride >= 2 && STREET_PROBE.rest > 6 * STREET_PROBE.stride && STREET_PROBE.move < STREET_PROBE.lose);
});

test('every face asks for the whole streamed scene, not the tiles of one view', () => {
  const THREE = fakeThree();
  let rig;
  THREE.CubeCamera = class extends THREE.CubeCamera { constructor() { super(); rig = this; } };
  createStreetProbe(THREE, { size: 8 });
  assert.deepEqual(rig.children.map(camera => camera.userData.wholeScene), [true, true, true, true, true, true]);
});

test('one face is drawn per turn and panes only ever read a finished cube', () => {
  const THREE = fakeThree(), renderer = fakeRenderer(), position = new Vector3(10, 2, 5);
  const probe = createStreetProbe(THREE, { size: 64, pace });
  const scene = {}, view = viewAt(position);
  assert.equal(THREE.cubes.length, 2);
  assert.equal(THREE.cubes[0].options.generateMipmaps, false);
  // The first frame only learns where the camera is: nothing says yet that it is not in fast flight.
  assert.equal(probe.tick(renderer, scene, view, 0).on, 0);
  assert.equal(renderer.drawn.length, 0);
  const seen = [];
  for (let frame = 1; frame <= 11; frame++) seen.push(probe.tick(renderer, scene, view, frame).on);
  assert.deepEqual(renderer.drawn.map(d => d.face), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(renderer.drawn.map(d => d.camera), [0, 1, 2, 3, 4, 5]);
  assert.ok(renderer.drawn.every(d => d.target === THREE.cubes[0] && d.near === 0.5 && d.far === 9000 && !d.xr && !d.shadows));
  assert.deepEqual(seen, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
  const held = probe.tick(renderer, scene, view, 12);
  assert.equal(held.texture, THREE.cubes[0].texture);
  assert.deepEqual([held.x, held.y, held.z, held.on], [10, 2, 5, 1]);
  // The renderer is handed back as it was found.
  assert.equal(renderer.target, renderer.main);
  assert.deepEqual([renderer.xr.enabled, renderer.shadowMap.autoUpdate, renderer.shadowMap.needsUpdate], [true, true, true]);
  assert.equal(probe.faces, 6);
});

test('a resting cube is redrawn into the other cube after its rest or once the camera has moved', () => {
  const THREE = fakeThree(), renderer = fakeRenderer(), position = new Vector3();
  const probe = createStreetProbe(THREE, { size: 64, pace });
  const scene = {}, view = viewAt(position);
  let frame = 0;
  const run = turns => { let state; for (let i = 0; i < turns; i++) state = probe.tick(renderer, scene, view, frame++); return state; };
  run(12);
  assert.equal(probe.faces, 6);
  run(9);
  assert.equal(probe.faces, 6, 'still resting');
  run(2);
  assert.equal(probe.faces, 7, 'the rest is over');
  assert.equal(renderer.drawn.at(-1).target, THREE.cubes[1]);
  assert.equal(run(1).texture, THREE.cubes[0].texture, 'the finished cube stays in use while the next is drawn');
  const swapped = run(11);
  assert.equal(probe.faces, 12);
  assert.equal(swapped.texture, THREE.cubes[1].texture);
  // A walk of more than `move` metres starts the next cube at once, without waiting for the rest.
  for (let i = 0; i < 5; i++) { position.x += 0.8; run(1); }
  assert.ok(probe.faces > 12);
});

test('fast flight starts no cube and a cube left far behind is not read', () => {
  const THREE = fakeThree(), renderer = fakeRenderer(), position = new Vector3();
  const probe = createStreetProbe(THREE, { size: 64, pace });
  const scene = {}, view = viewAt(position);
  let frame = 0;
  for (; frame < 12; frame++) probe.tick(renderer, scene, view, frame);
  assert.equal(probe.tick(renderer, scene, view, frame++).on, 1);
  let state;
  for (let i = 0; i < 40; i++) { position.x += 5; state = probe.tick(renderer, scene, view, frame++); }
  assert.equal(probe.faces, 6);
  assert.deepEqual([state.on, state.texture], [0, null]);
  // Once the camera slows down the probe starts again where it now is.
  for (let i = 0; i < 13; i++) state = probe.tick(renderer, scene, view, frame++);
  assert.deepEqual([state.on, state.x], [1, 200]);
  probe.dispose();
  assert.ok(THREE.cubes.every(cube => cube.disposed));
});

test('a nested call while a face is being drawn does not start another one', () => {
  const THREE = fakeThree(), renderer = fakeRenderer(), position = new Vector3();
  const probe = createStreetProbe(THREE, { size: 64, pace });
  const view = viewAt(position), scene = {};
  const render = renderer.render;
  let nested = 0;
  renderer.render = (s, camera) => { nested++; assert.equal(probe.busy, true); probe.tick(renderer, s, view, 99); render(s, camera); };
  probe.tick(renderer, scene, view, 0);
  probe.tick(renderer, scene, view, 1);
  assert.deepEqual([nested, probe.faces, probe.busy], [1, 1, false]);
});

test('mirror glass reads the probe where it is on and its old image elsewhere', () => {
  assert.match(glazingProbePars, /uniform samplerCube uBldGlazeProbe;/);
  assert.match(glazingProbePars, /uniform vec4 uBldGlazeProbeAt;/);
  // The declarations are added per tier by the material, so the shared text holds none.
  assert.doesNotMatch(glazingFunctions + curtainMirrorPars, /uBldGlazeProbe/);
  const pane = glazingReflection('w');
  assert.match(pane, /uBldGlazeProbeAt\.w > 0\.5 \? bldGlazeProbe\(/);
  assert.match(pane, /bldGlazeStreet\(/);
  assert.match(curtainMirrorReflection, /uBldGlazeProbeAt\.w > 0\.5 \?/);
  assert.match(curtainMirrorReflection, /bldCurtainCity\(/);
  const texture = { value: null }, at = { value: { w: 0 } };
  const uniforms = glazingUniforms({ tStreetProbe: texture, uStreetProbe: at });
  assert.equal(uniforms.uBldGlazeProbe, texture);
  assert.equal(uniforms.uBldGlazeProbeAt, at);
  assert.equal(glazingUniforms({}).uBldGlazeProbeAt.value.w, 0);
});

test('glass gets the probe uniforms the game makes at boot, before the sky module loads', async () => {
  const { createUniforms } = await import('../../client/engine/plugins.js');
  class Value { constructor(...values) { this.values = values; } }
  class Four { set(x, y, z, w) { Object.assign(this, { x, y, z, w }); return this; } }
  const boot = createUniforms({ Vector2: Value, Vector3: Value, Vector4: Four, Color: Value, Matrix4: Value });
  assert.equal(boot.tStreetProbe.value, null);
  // The sky module fills these with set(): a plain object would not do.
  assert.equal(typeof boot.uStreetProbe.value.set, 'function');
  // Building materials are made first and keep whatever objects they were given, so both must exist by then.
  const glass = glazingUniforms(boot);
  assert.equal(glass.uBldGlazeProbe, boot.tStreetProbe);
  assert.equal(glass.uBldGlazeProbeAt, boot.uStreetProbe);
  boot.uStreetProbe.value.set(1, 2, 3, 1);
  assert.equal(glass.uBldGlazeProbeAt.value.w, 1);
});
