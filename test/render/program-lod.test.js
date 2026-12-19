import assert from 'node:assert/strict';
import test from 'node:test';
import { createFrameRenderer } from '../../client/engine/frame.js';
import { createProgramCompiler } from '../../client/render/programs.js';

class Node {
  children = [];
  visible = true;
  listeners = new Map();

  add(child) {
    this.children.push(child);
    this.listeners.get('childadded')?.({ target: this, child });
  }

  addEventListener(type, fn) { this.listeners.set(type, fn); }

  traverseVisible(visit) {
    if (!this.visible) return;
    visit(this);
    for (const child of this.children) child.traverseVisible(visit);
  }
}

class LOD extends Node {
  isLOD = true;
  levels = [];

  addLevel(object, distance) {
    object.visible = !this.levels.length;
    this.levels.push({ object, distance });
    this.add(object);
  }

  update(distance) {
    const active = this.levels.findLast(level => distance >= level.distance);
    for (const level of this.levels) level.object.visible = level === active;
  }
}

function fixture() {
  const scene = Object.assign(new Node(), { isScene: true });
  const camera = { distance: 0, updateWorldMatrix() {} };
  const THREE = {
    Group: Node, Object3D: Node, Scene: class extends Node { isScene = true; },
    WebGLRenderTarget: class { dispose() {} },
    Matrix4: class { multiplyMatrices() {} },
    Frustum: class { setFromProjectionMatrix() {} },
    Box3: class {},
  };
  const compiled = [], scheduled = [], props = new WeakMap();
  const info = {
    render: { calls: 0, triangles: 0 },
    reset() { this.render.calls = this.render.triangles = 0; },
  };
  let bound = null, attempted = 0;
  const renderer = {
    info, extensions: { has: () => true }, clippingPlanes: [], shadowMap: {},
    state: { buffers: { depth: { getReversed: () => false } } },
    getRenderTarget: () => bound, setRenderTarget: target => { bound = target; },
    getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
    properties: { get: material => props.get(material) },
    async compileAsync(group) {
      for (const { material, isInstancedMesh } of group.children) {
        compiled.push([material.customProgramCacheKey(), Boolean(isInstancedMesh)]);
        props.set(material, {});
      }
    },
    render(renderScene, view) {
      renderScene.traverseVisible(object => {
        if (object.isLOD) object.update(view.distance);
        if (object.isMesh && object.material.visible) {
          attempted++;
          this.renderBufferDirect(view, renderScene, object.geometry, object.material, object, null);
        }
      });
    },
    renderBufferDirect() { info.render.calls++; },
  };
  const services = {};
  const ctx = { THREE, renderer, scene, camera, services };
  const compiler = services.programs = createProgramCompiler(ctx, { schedule: run => scheduled.push(run) });
  const frame = createFrameRenderer(ctx, () => []);
  function draw(distance) {
    camera.distance = distance;
    attempted = 0;
    const { draws } = frame(() => renderer.render(scene, camera));
    return { draws, gated: attempted - draws };
  }
  const geometry = { attributes: {}, morphAttributes: {} };
  function mesh(key, instanced = false) {
    const material = {
      type: 'MeshStandardMaterial', version: 0, visible: true,
      customProgramCacheKey: () => key,
      onBeforeCompile() {}, dispose() {}, clone() { return { ...this }; },
    };
    return Object.assign(new Node(), { isMesh: true, isInstancedMesh: instanced, geometry, material });
  }
  async function flush() {
    while (scheduled.length) scheduled.shift()();
    await Promise.resolve();
  }
  return { compiler, scene, compiled, draw, mesh, flush };
}

test('hidden LOD roots prepare distinct material and instancing keys before the first Far draw', async () => {
  const { compiler, scene, compiled, draw, mesh, flush } = fixture();
  const tile = new Node(), lod = new LOD(), middle = new Node(), far = new Node();
  tile.visible = false;
  scene.add(tile);
  tile.add(lod);
  const hidden = mesh('suppressed sea');
  hidden.visible = false;
  tile.add(hidden);
  lod.addLevel(mesh('stone'), 0);
  middle.add(mesh('plaster'));
  lod.addLevel(middle, 50);
  far.add(mesh('stone', true));
  far.add(mesh('stone', true));
  const hiddenDetail = mesh('hidden detail');
  hiddenDetail.visible = false;
  far.add(hiddenDetail);
  lod.addLevel(far, 100);
  try {
    const staged = compiler.prepareWorld(tile);
    assert.equal(far.visible, false);
    await flush();
    await staged;
    assert.deepEqual(compiled, [['stone', false], ['plaster', false], ['stone', true]]);
    tile.visible = true;
    assert.deepEqual(draw(0), { draws: 1, gated: 0 });
    assert.deepEqual(draw(110), { draws: 2, gated: 0 });
    assert.deepEqual(draw(60), { draws: 1, gated: 0 });
    assert.equal(compiler.pending, 0);
    assert.equal(compiler.prepareWorld(tile), undefined);
  } finally { await compiler.close(); }
});

test('a late LOD level and content attached to a placeholder queue on insertion', async () => {
  const { compiler, scene, compiled, draw, mesh, flush } = fixture();
  const lod = new LOD(), far = new Node();
  scene.add(lod);
  lod.addLevel(mesh('stone'), 0);
  lod.addLevel(far, 100);
  try {
    const staged = compiler.prepareWorld(lod);
    await flush();
    await staged;
    lod.addLevel(mesh('plaster:sky:shadow'), 50);
    far.add(mesh('stone:sky:shadow', true));
    assert.equal(compiler.pending, 2);
    assert.deepEqual(draw(0), { draws: 1, gated: 0 });
    await flush();
    assert.deepEqual(compiled.slice(1), [['plaster:sky:shadow', false], ['stone:sky:shadow', true]]);
    assert.deepEqual(draw(110), { draws: 1, gated: 0 });
    assert.deepEqual(draw(60), { draws: 1, gated: 0 });
    assert.equal(compiler.pending, 0);
  } finally { await compiler.close(); }
});
