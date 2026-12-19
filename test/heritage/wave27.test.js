import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { patchWallMasonry, STONE, finishLandmarkMasonry } from '../../client/heritage/masonry.js';
import { build } from '../../client/heritage/build.js';
import { createHeritagePlugin } from '../../client/heritage/plugin.js';
import { wallMeshPrefix } from '../../client/heritage/wall-masks.js';
import { createLandmark, disposeLandmark } from '../../client/landmarks/centro/index.js';
import { readUrbanTile } from '../buildings/urban-audit.mjs';
import { HEADLESS_THREE } from '../landmarks/headless-three.js';

function wallHash(mesh) {
  const hash = createHash('sha256');
  for (const view of [mesh.positions, mesh.normals, mesh.colors, mesh.indices]) {
    hash.update(new Uint8Array(view.buffer, view.byteOffset, view.byteLength));
  }
  return hash.digest('hex');
}

test('real Óbidos curtains use limestone with unchanged walls, towers and merlons', {
  skip: !existsSync('data/tiles-v8/0/0/-173/-66.bin.gz'),
}, async () => {
  const hooks = registerHooks({ load(url, context, next) {
    if (!url.endsWith('?oldHeritage')) return next(url, context);
    const source = execFileSync('git', ['show', '11662b2:client/heritage/build.js'], { encoding: 'utf8' });
    return { format: 'module', source, shortCircuit: true };
  } });
  let baseline;
  try { baseline = (await import('../../client/heritage/build.js?oldHeritage')).build; }
  finally { hooks.deregister(); }
  const tile = readUrbanTile('data/tiles-v8', 0, -173, -66), opts = { quality: 'high' };
  const before = baseline(tile, opts), after = build(tile, opts);
  const key = wallMeshPrefix + 'castelo-e-muralhas-de-obidos';
  const wall = after.meshes.find(mesh => mesh.key === key);
  assert.ok(wall);
  assert.deepEqual(after.data, before.data);
  assert.deepEqual(after.meshes.map(wallHash), before.meshes.map(wallHash));
  for (let i = 0; i < wall.attrs.aHeritageStone.array.length; i += 3) {
    assert.equal(wall.attrs.aHeritageStone.array[i], STONE.limestone);
  }
});

test('the Óbidos landmark keeps its material hooks and geometry while gaining the shared masonry', () => {
  const material = { name: 'landmark.sandstone', customProgramCacheKey: () => 'original',
    onBeforeCompile(shader) { shader.uniforms.original = 1; } };
  const position = { count: 6 }, attributes = { position };
  const geometry = { attributes, setAttribute: (name, value) => (attributes[name] = value) };
  const object = { userData: { landmark: 'castelo-e-muralhas-de-obidos' },
    traverse: visit => { visit(object); visit({ geometry, material }); } };
  const THREE = { BufferAttribute: class { constructor(array, itemSize) { Object.assign(this, { array, itemSize }); } } };
  const patched = new WeakSet();
  finishLandmarkMasonry(object, THREE, patched);
  const key = material.customProgramCacheKey();
  finishLandmarkMasonry(object, THREE, patched);
  assert.equal(key, material.customProgramCacheKey());
  assert.equal(geometry.attributes.position, position);
  assert.equal(geometry.attributes.aHeritageStone.array.length, 18);

  const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>',
    fragmentShader: '#include <common>\n#include <color_fragment>' };
  material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.original, 1);
  assert.match(shader.vertexShader, /USE_INSTANCING/);
  assert.match(shader.fragmentShader, /smoothstep\(0.045, 0.20/);
  assert.equal(shader.fragmentShader.match(/vec3 heritageMasonry\(\)/g)?.length, 1);
  const generic = {};
  patchWallMasonry(generic);
  assert.ok(generic.customProgramCacheKey().endsWith(key.split('/').at(-1)));
});

test('the active Óbidos model receives the same finish on merged and instanced stone', () => {
  const THREE = { ...HEADLESS_THREE, BufferAttribute: HEADLESS_THREE.Float32BufferAttribute };
  const ctx = { THREE, settings: { quality: 'high' } };
  const model = createLandmark('castelo-e-muralhas-de-obidos', ctx);
  const plugin = createHeritagePlugin();
  plugin.init(ctx);
  try {
    plugin.onTileAdded('obidos', { children: [model] }, { level: 0 });
    const kinds = new Set();
    model.traverse(object => {
      if (!object.isMesh) return;
      const { material, geometry } = object;
      const isStone = material.name === 'landmark.sandstone' || material.name === 'landmark.lioz';
      const { aHeritageStone: attribute, position } = geometry.attributes;
      if (!isStone) return assert.equal(attribute, undefined);
      kinds.add(Boolean(object.isInstancedMesh));
      assert.equal(attribute.count, position.count);
      assert.equal(attribute.array[0], STONE.limestone);
      assert.match(material.customProgramCacheKey(), /heritage-masonry/);
    });
    assert.deepEqual(kinds, new Set([false, true]));
  } finally {
    plugin.dispose();
    disposeLandmark(model);
  }
});
