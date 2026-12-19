import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { ModelBuilder } from '../../client/landmarks/geometry.js';
import { FLOODLIGHT_FOOTING_ATTRIBUTE as footing, makeMaterials } from '../../client/landmarks/materials.js';
import { createLandmark, disposeLandmark, prepareLandmarkLevels } from '../../client/landmarks/models.js';
import { HEADLESS_THREE as THREE } from './headless-three.js';

const id = 'torre-de-belem';
const builtTiers = root => root.levels.map(({ object }) => Boolean(object.children.length));

test('mount selects the distant tier, LOD update builds on a jump and eviction cancels idle work', t => {
  const pending = new Map();
  let handle = 0;
  const request = globalThis.requestIdleCallback, cancel = globalThis.cancelIdleCallback;
  globalThis.requestIdleCallback = run => { pending.set(++handle, run); return handle; };
  globalThis.cancelIdleCallback = id => pending.delete(id);
  t.after(() => {
    globalThis.requestIdleCallback = request;
    globalThis.cancelIdleCallback = cancel;
  });
  function idle(remaining) {
    const [id, run] = pending.entries().next().value;
    pending.delete(id);
    run({ timeRemaining: () => remaining });
  }
  class Geometry extends THREE.BufferGeometry {
    addEventListener(_type, onDispose) { this.onDispose = onDispose; }
    removeEventListener() { this.onDispose = undefined; }
    dispose() { this.onDispose?.(); super.dispose(); }
  }
  const sky = new Set(), prepared = [];
  const camera = new THREE.Object3D();
  camera.zoom = 1;
  camera.position.set(563, 12, 4);
  const root = createLandmark(id, {
    THREE: { ...THREE, BufferGeometry: Geometry }, camera, world: {}, origin: { e: 100, n: 200 },
    e: 103, n: 196, groundZ: 12, settings: { quality: 'high' },
    services: { sky: { patchMaterial: material => sky.add(material) }, render: { prepareTile: level => prepared.push(level) } },
  });
  assert.equal(root.getCurrentLevel(), 2);
  assert.deepEqual(builtTiers(root), [false, false, true]);
  assert.equal(pending.size, 1);
  idle(1);
  assert.deepEqual(builtTiers(root), [false, false, true]);
  idle(8);
  assert.deepEqual(builtTiers(root), [false, true, true]);
  assert.equal(pending.size, 1);

  // The host sweeps only the initial tier on eviction. Geometry.dispose is its
  // notification that already-built, formerly hidden tiers must be cleaned up.
  const late = [];
  root.levels[1].object.traverse(mesh => { if (mesh.isMesh) late.push(mesh); });
  assert.ok(late.length && late.every(mesh => mesh.castShadow && mesh.receiveShadow && sky.has(mesh.material)));
  assert.equal(prepared.length, 1);
  const far = [];
  root.levels[2].object.traverse(mesh => { if (mesh.isMesh) far.push(mesh); });
  const anchor = far.find(mesh => mesh.geometry.onDispose).geometry;
  anchor.dispose();
  assert.equal(pending.size, 0);
  assert.ok(late.every(mesh => mesh.geometry.disposed && (!mesh.isInstancedMesh || mesh.disposed)));
  for (const material of new Set(far.map(mesh => mesh.material))) material.dispose();

  const jump = createLandmark(id, { THREE, landmarkDistance: 560 });
  jump.position.set(3, 12, 4);
  jump.updateMatrixWorld(true);
  camera.position.set(4, 12, 4);
  camera.updateMatrixWorld(true);
  jump.update(camera);
  assert.deepEqual(builtTiers(jump), [true, false, true]);
  assert.deepEqual(jump.levels.map(level => level.object.visible), [true, false, false]);
  const leaf = jump.levels[0].object.children[0].children[0];
  assert.equal(leaf.matrixWorld.elements[13], 12 + leaf.position.y);
  assert.equal(prepareLandmarkLevels(jump), jump);
  assert.deepEqual(builtTiers(jump), [true, true, true]);
  assert.equal(pending.size, 0);
  disposeLandmark(jump);
});

test('a second live mount reuses stone, terracotta and azulejo texture objects until the last release', t => {
  const canvas = globalThis.OffscreenCanvas;
  const noop = () => {};
  const ctx = new Proxy({}, { get: (_, name) => name === 'createLinearGradient' ? () => ({ addColorStop: noop }) : noop });
  globalThis.OffscreenCanvas = class { getContext() { return ctx; } };
  t.after(() => { globalThis.OffscreenCanvas = canvas; });
  let created = 0, disposed = 0;
  class Texture {
    constructor() { created++; this.isTexture = true; }
    dispose() { disposed++; }
  }
  const adapter = { ...THREE, DataTexture: Texture, CanvasTexture: Texture };
  for (const [site, expected] of [['mosteiro-dos-jeronimos', 2], ['palacio-da-pena', 3]]) {
    const context = { THREE: adapter, landmarkDistance: 1500 };
    const initial = created, initialDisposals = disposed;
    const first = createLandmark(site, context);
    assert.equal(created - initial, expected);
    const second = createLandmark(site, context);
    assert.equal(created - initial, expected);
    let texture;
    first.traverse(mesh => { if (mesh.material?.map) texture = mesh.material.map; });
    texture.dispose(); // The streaming adapter can also see and dispose raw maps.
    disposeLandmark(first);
    assert.equal(disposed, initialDisposals);
    disposeLandmark(second);
    disposeLandmark(second);
    assert.equal(disposed - initialDisposals, expected);
  }
});

test('instance batch growth preserves the eager matrix digest including near-antiparallel beams', () => {
  const model = new ModelBuilder(THREE, makeMaterials(THREE, ['white']), 'Matrix controls');
  const legacy = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0);
  const expected = new Float32Array(81 * 16);
  function instance(i, position, scale, yaw, direction) {
    legacy.position.set(...position);
    legacy.scale.set(...scale);
    if (direction) legacy.quaternion.setFromUnitVectors(up, new THREE.Vector3(...direction).normalize());
    else legacy.rotation.set(0, yaw, 0);
    legacy.updateMatrix();
    expected.set(legacy.matrix.clone().elements, i * 16);
  }
  for (let i = 0; i < 80; i++) {
    const pos = [i / 7, -i / 11, i / 13];
    if (i % 2) {
      const end = [pos[0] + 1e-8, pos[1] - i, pos[2] + i / 3];
      const dir = end.map((value, j) => value - pos[j]);
      model.beam('white', pos, end, .3, .7);
      instance(i, pos.map((value, j) => value + dir[j] / 2), [.3, Math.hypot(...dir), .7], 0, dir);
    } else {
      model.instance('white', 'box', pos, [.3, i + 1, .7], i / 5);
      instance(i, pos, [.3, i + 1, .7], i / 5);
    }
  }
  model.beam('white', [0, 2, 0], [0, 0, 0], .3);
  instance(80, [0, 1, 0], [.3, 2, .3], 0, [0, -2, 0]);
  const root = model.finish();
  const digest = array => createHash('sha256').update(Buffer.from(array.buffer, array.byteOffset, array.byteLength)).digest('hex');
  assert.equal(digest(root.children[0].instanceMatrix.array), digest(expected));
  disposeLandmark(root);
});

test('merge keeps the local floodlight datum, indexed triangles, UVs and the culling radius', () => {
  const night = { value: 1 };
  const materials = makeMaterials(THREE, ['sandstone'], night);
  const builder = new ModelBuilder(THREE, materials, 'Bank', 15);
  function add(points, uv, index, x = 0) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    if (index) geometry.setIndex(index);
    const mesh = builder.mesh('sandstone', geometry);
    mesh.position.x = x;
    return mesh;
  }
  const wall = [0, -4, 0, 0, 0, 0, 12, 1, 0, 0, -4, 0, 12, 1, 0, 12, -3, 0];
  const uv = [0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0];
  const cap = [0, 0, 1, 2, 0, 1, 0, 0, 2], capUV = [0, 0, 1, 0, 0, 1];
  add(wall, uv);
  add(cap, capUV, [0, 1, 2], 8);
  const remote = add(cap, capUV, [0, 1, 2], 50);
  const root = builder.finish();
  assert.equal(root.children.length, 2);
  assert.equal(root.children[1], remote);
  const [mesh] = root.children;
  const { position, uv: mergedUV } = mesh.geometry.attributes;
  assert.deepEqual([...position.array], [...wall, 8, 0, 1, 10, 0, 1, 8, 0, 2]);
  assert.deepEqual([...mesh.geometry.index.array], [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual([...mergedUV.array], [...uv, ...capUV]);
  assert.deepEqual([...mesh.geometry.attributes[footing].array], [-4, -4, -3, -4, -3, -3, 0, 0, 0]);
  root.position.set(12, 52, -14);
  root.updateMatrixWorld(true);
  const shader = { uniforms: {}, vertexShader: '', fragmentShader: '' };
  materials.sandstone.onBeforeCompile(shader);
  mesh.onBeforeRender();
  assert.equal(shader.uniforms.uLandmarkBase.value, 52);
  assert.equal(shader.uniforms.uLandmarkNight, night);
  disposeLandmark(root);
});
