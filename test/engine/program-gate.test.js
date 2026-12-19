import assert from 'node:assert/strict';
import test from 'node:test';
import { FloatingOrigin } from '../../client/engine/origin.js';
import { World } from '../../client/engine/world.js';
import { createProgramCompiler } from '../../client/render/programs.js';

class Node {
  constructor() {
    this.children = [];
    this.visible = true;
  }
  add(child) { this.children.push(child); }
  traverseVisible(visit) {
    if (!this.visible) return;
    visit(this);
    for (const child of this.children) child.traverseVisible(visit);
  }
}

function compilerFixture(extension = true) {
  const scene = Object.assign(new Node(), { isScene: true });
  const camera = {};
  const THREE = {
    Group: Node, Object3D: Node, Scene: class extends Node { isScene = true; },
    WebGLRenderTarget: class { dispose() {} },
  };
  const compile = Promise.withResolvers();
  const calls = [], scheduled = [];
  const properties = new Map();
  let bound = null, reflected = 0;
  const renderer = {
    extensions: { has: () => extension }, shadowMap: {}, clippingPlanes: [],
    state: { buffers: { depth: { getReversed: () => false } } },
    getRenderTarget: () => bound, setRenderTarget: value => { bound = value; },
    getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
    properties: { get: material => properties.get(material) },
    compileAsync(root, view, lights) {
      assert.equal(view, camera);
      assert.equal(lights.isScene, true);
      calls.push({ linear: Boolean(bound), count: root.children.length });
      for (const object of root.children) {
        properties.set(object.material, { programs: new Map([['program', {
          isReady: () => true, getUniforms() { reflected++; },
        }]]) });
      }
      return compile.promise;
    },
  };
  const compiler = createProgramCompiler({ THREE, renderer, scene, camera, services: {} },
    { schedule: run => scheduled.push(run) });
  const geometry = { attributes: {}, morphAttributes: {} };
  const material = { name: 'gnd.terrain', type: 'MeshStandardMaterial', version: 1, visible: true,
    customProgramCacheKey: () => 'terrain', onBeforeCompile() {}, dispose() {},
    clone() { return { ...this }; } };
  const mesh = () => Object.assign(new Node(), { isMesh: true, geometry, material: material.clone() });
  return { compiler, scene, camera, renderer, calls, scheduled, compile, mesh,
    get reflected() { return reflected; } };
}

test('parallel compile shares the terrain link across tiles and reflects it before the first draw', async () => {
  const fixture = compilerFixture();
  const { compiler, scene, camera, renderer, scheduled, calls, compile, mesh } = fixture;
  const pass = compiler.pass(scene, camera, true);
  const detached = new Node(), a = mesh(), b = mesh();
  detached.visible = false;
  detached.add(a);
  detached.add(b);
  const pending = compiler.prepare(detached, pass);
  assert.ok(pending);
  assert.equal(compiler.accepts(a, a.geometry, a.material, pass), false);
  assert.equal(calls.length, 0);
  scheduled.shift()();
  assert.deepEqual(calls, [{ linear: true, count: 1 }]);
  assert.equal(renderer.getRenderTarget(), null);
  assert.equal(compiler.accepts(b, b.geometry, b.material, pass), false);
  compile.resolve();
  await pending;
  assert.equal(fixture.reflected, 1);
  assert.equal(compiler.accepts(b, b.geometry, b.material, pass), true);
  assert.equal(compiler.prepare(detached, pass), undefined);
  assert.equal(compiler.accepts(a, a.geometry, a.material, compiler.pass(scene, camera, false)), false);
  compiler.close();
});

test('a renderer without the extension uses immediate admission', () => {
  const { compiler, scheduled, calls } = compilerFixture(false);
  assert.equal(compiler, null);
  assert.deepEqual(scheduled, []);
  assert.deepEqual(calls, []);
});

test('the world keeps the previous LOD while a child links and discards stale staged tiles', async () => {
  const pending = new Map(), shown = new Set(), disposed = [];
  let requests, receive;
  const origin = new FloatingOrigin(-10, -10);
  const world = new World({ origin, adapter: {
    stage(tile) { return pending.get(tile.key)?.promise; },
    show(tile, visible) { if (visible) shown.add(tile.key); else shown.delete(tile.key); },
    dispose(tile) { disposed.push(tile.key); shown.delete(tile.key); },
  }, createPool: onResult => {
    receive = onResult;
    return { sync(next) { requests = next; }, pending: 0, close() {} };
  } });
  const update = () => world.update(-10, -10, 15, 20, Infinity);
  function reply(key) {
    const request = requests.get(key);
    assert.ok(request, key);
    receive(request, { type: 'tile', payload: { ...request, meshes: [], colliders: [], places: [] } });
  }
  try {
    world.beginSpawn(-10, -10, 0);
    update();
    const parent = '0/1/-1/-1', child = '0/0/-1/-1';
    const [rootX, rootY] = [-1, -1];
    reply(`0/3/${rootX}/${rootY}`);
    update();
    // Load complete siblings down to the L1 stand-in.
    for (const level of [2, 1]) {
      for (let y = -4; y < 0; y++) for (let x = -4; x < 0; x++) {
        const key = `0/${level}/${x}/${y}`;
        if (requests.has(key)) reply(key);
      }
      for (let i = 0; i < 7; i++) update();
    }
    assert.ok(shown.has(parent));
    const link = Promise.withResolvers();
    pending.set(child, link);
    for (let y = -4; y < 0; y++) for (let x = -4; x < 0; x++) reply(`0/0/${x}/${y}`);
    for (let i = 0; i < 7; i++) update();
    assert.ok(shown.has(parent));
    assert.ok(!world.cache.has(child));
    assert.ok(!requests.has(child));
    assert.ok(world.stats().pending > 0);
    link.resolve();
    await link.promise;
    update();
    assert.ok(!shown.has(parent));
    assert.ok(shown.has(child));

    const another = [...requests.values()].find(request => request.level === 0 && !request.extension);
    assert.ok(another);
    const stale = Promise.withResolvers();
    pending.set(another.key, stale);
    reply(another.key);
    update();
    world.setZone(1);
    stale.resolve();
    await stale.promise;
    assert.equal(disposed.filter(key => key === another.key).length, 1);
    assert.ok(!shown.has(another.key));
  } finally { world.close(); }
});

test('a slow program with a stand-in links alone and the tile waits only for the stand-in', async () => {
  const scene = Object.assign(new Node(), { isScene: true });
  const camera = {};
  const THREE = {
    Group: Node, Object3D: Node, Scene: class extends Node { isScene = true; },
    WebGLRenderTarget: class { dispose() {} },
  };
  const scheduled = [], batches = [];
  const properties = new Map();
  const renderer = {
    extensions: { has: () => true }, shadowMap: {}, clippingPlanes: [],
    state: { buffers: { depth: { getReversed: () => false } } },
    getRenderTarget: () => null, setRenderTarget() {},
    getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
    properties: { get: material => properties.get(material) },
    compileAsync(root) {
      const link = Promise.withResolvers();
      for (const object of root.children) {
        properties.set(object.material, { programs: new Map([['program', { isReady: () => true, getUniforms() {} }]]) });
      }
      batches.push({ names: root.children.map(object => object.material.name), link });
      return link.promise;
    },
  };
  const compiler = createProgramCompiler({ THREE, renderer, scene, camera, services: {} },
    { schedule: run => scheduled.push(run) });
  const geometry = { attributes: {}, morphAttributes: {} };
  const surface = name => ({ name, type: 'MeshStandardMaterial', version: 1, visible: true,
    customProgramCacheKey: () => name, onBeforeCompile() {}, dispose() {}, clone() { return { ...this }; } });
  const standIn = surface('bld.facade.standin');
  const facade = Object.assign(surface('bld.facade'), { standIn });
  const kerb = surface('gnd.kerb');
  const pass = compiler.pass(scene, camera, true);
  const tile = new Node();
  const wall = Object.assign(new Node(), { isMesh: true, geometry, material: facade });
  tile.add(wall);
  tile.add(Object.assign(new Node(), { isMesh: true, geometry, material: kerb }));
  let staged = false;
  compiler.prepare(tile, pass).then(() => { staged = true; });
  while (scheduled.length) scheduled.shift()();
  assert.deepEqual(batches.map(batch => batch.names), [['bld.facade'], ['bld.facade.standin', 'gnd.kerb']]);
  batches[1].link.resolve();
  await batches[1].link.promise;
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(staged, true);
  assert.equal(compiler.accepts(wall, geometry, facade, pass), false);
  assert.equal(compiler.accepts(wall, geometry, standIn, pass), true);
  assert.equal(compiler.pending, 1);
  batches[0].link.resolve();
  await batches[0].link.promise;
  await Promise.resolve();
  assert.equal(compiler.accepts(wall, geometry, facade, pass), true);
  // Once the full program has linked, a new tile no longer asks for the stand-in.
  assert.equal(compiler.prepare(tile, pass), undefined);
  compiler.close();
});
