import assert from 'node:assert/strict';
import test from 'node:test';
import { createFrameRenderer } from '../../client/engine/frame.js';
import { createProgramCompiler } from '../../client/render/programs.js';

class Node {
  children = [];
  visible = true;
  parent = null;
  userData = {};
  add(child) { child.parent = this; this.children.push(child); }
  addEventListener() {}
  traverseVisible(visit) {
    if (!this.visible) return;
    visit(this);
    for (const child of this.children) child.traverseVisible(visit);
  }
}

function fixture(watchedTiles, slow = new Set()) {
  const scene = Object.assign(new Node(), { isScene: true });
  const camera = { updateWorldMatrix() {} };
  const THREE = {
    Group: Node, Object3D: Node, Scene: class extends Node { isScene = true; },
    WebGLRenderTarget: class { dispose() {} },
    Matrix4: class { multiplyMatrices() {} },
    Frustum: class { setFromProjectionMatrix() {} },
    Box3: class {},
  };
  const scheduled = [], props = new WeakMap();
  const info = { render: { calls: 0, triangles: 0 }, reset() { this.render.calls = this.render.triangles = 0; } };
  const renderer = {
    info, extensions: { has: () => true }, clippingPlanes: [], shadowMap: {},
    state: { buffers: { depth: { getReversed: () => false } } },
    getRenderTarget: () => null, setRenderTarget() {},
    getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
    properties: { get: material => props.get(material) },
    compileAsync(group) {
      // A program in `slow` never finishes linking, like a driver compile that outlasts the test.
      if (group.children.some(({ material }) => slow.has(material.customProgramCacheKey()))) return new Promise(() => {});
      for (const { material } of group.children) props.set(material, {});
      return Promise.resolve();
    },
    render(renderScene, view) {
      renderScene.traverseVisible(object => {
        if (object.isMesh) this.renderBufferDirect(view, renderScene, object.geometry, object.material, object, null);
      });
    },
    renderBufferDirect() { info.render.calls++; },
  };
  const services = {};
  const ctx = { THREE, renderer, scene, camera, services };
  services.programs = createProgramCompiler(ctx, { schedule: run => scheduled.push(run) });
  const frame = createFrameRenderer(ctx, () => [], { watchedTiles });
  const geometry = { attributes: {}, morphAttributes: {} };
  const material = key => ({
    type: 'MeshStandardMaterial', version: 0, visible: true, customProgramCacheKey: () => key,
    onBeforeCompile() {}, dispose() {}, clone() { return { ...this }; },
  });
  function mesh(key, standIn) {
    const surface = material(key);
    if (standIn) surface.standIn = material(standIn);
    return Object.assign(new Node(), { isMesh: true, geometry, material: surface });
  }
  function tile(key, ...meshes) {
    const node = new Node();
    node.userData.tileKey = key;
    const inner = new Node();
    node.add(inner);
    for (const item of meshes) inner.add(item);
    scene.add(node);
  }
  async function flush() {
    while (scheduled.length) scheduled.shift()();
    await Promise.resolve();
    await Promise.resolve();
  }
  return { frame: () => frame(() => renderer.render(scene, camera)), mesh, tile, flush, scheduled };
}

test('draws of watched tiles withheld by the program gate are counted until their programs are ready', async () => {
  let watched = new Set(['0/0/0/0']);
  const { frame, mesh, tile, flush } = fixture(() => watched);
  tile('0/0/0/0', mesh('near-a'), mesh('near-b'));
  tile('0/0/5/5', mesh('far'));
  const first = frame();
  assert.equal(first.draws, 0);
  assert.equal(first.withheldNear, 2, 'only the watched tile counts');
  assert.equal(first.standInNear, 0);
  await flush();
  const second = frame();
  assert.equal(second.draws, 3);
  assert.deepEqual([second.withheldNear, second.standInNear], [0, 0]);
  watched = undefined;
  assert.equal('withheldNear' in frame(), false, 'nothing is reported when nothing is watched');
});

test('a draw that falls back to its stand-in counts as a stand-in draw, not a withheld one', async () => {
  const { frame, mesh, tile, flush } = fixture(() => new Set(['0/0/0/0']), new Set(['facade']));
  tile('0/0/0/0', mesh('facade', 'facade.standin'));
  const first = frame();
  assert.deepEqual([first.draws, first.withheldNear, first.standInNear], [0, 1, 0]);
  await flush();
  const second = frame();
  assert.deepEqual([second.draws, second.withheldNear, second.standInNear], [1, 0, 1]);
});

test('without a watch list the frame result keeps its shape', () => {
  const { frame, mesh, tile } = fixture(undefined);
  tile('0/0/0/0', mesh('near'));
  assert.deepEqual(Object.keys(frame()).sort(), ['byPrefix', 'draws', 'passes', 'tris']);
});
