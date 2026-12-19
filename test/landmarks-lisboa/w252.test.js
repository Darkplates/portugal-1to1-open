import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { loadPlugins } from '../../client/engine/plugins.js';
import { createTileAdapter } from '../../client/engine/render.js';
import ilhas from '../../client/landmarks/ilhas/plugin.js';
import { createLandmark, disposeLandmark } from '../../client/landmarks/lisboa/index.js';
import { regionalMaterials } from '../../client/landmarks/lisboa/materials.js';
import lisboa from '../../client/landmarks/lisboa/plugin.js';
import { W233_SURVEY } from '../../client/landmarks/lisboa/w233-data.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { adapter as geometryAdapter } from '../landmarks/elevations.mjs';
import { key, terrainContext, tileWithTerrain } from './w252-terrain.mjs';

test('one Regaleira cut per tile geometry survives ten visibility cycles and an extension', async () => {
  const ctx = terrainContext();
  const modules = [lisboa, ilhas];
  const plugins = await loadPlugins(ctx, {
    ids: modules.map(plugin => plugin.id),
    importer: id => ({ default: modules.find(plugin => plugin.id === id) }),
    warn: (_message, error) => { throw error; },
  });
  const render = await createTileAdapter(ctx, true, () => plugins);
  const tile = tileWithTerrain(emptyTile(0, 0, -215, -188));
  const origin = { e: tile.originX, n: tile.originY };
  // Pico and Regaleira cannot occur in the same real tile. Combine their
  // payloads to exercise the existing ordering and borrowed-buffer contract.
  tile.payload.plugins[ilhas.id] = { pico: { side: 1, mask: Uint8Array.of(255, 0) } };
  try {
    render.mount(tile, origin);
    const terrain = tile.node.children.find(mesh => mesh.userData.meshKey === 'gnd.terrain');
    const original = terrain.geometry;
    const index = original.index;
    let cutCalls = 0;
    // The clipping function reads the input index once, including on a miss.
    Object.defineProperty(original, 'index', { get() { cutCalls++; return index; } });
    let cut;
    for (let i = 0; i < 10; i++) {
      render.show(tile, true);
      cut ??= terrain.geometry;
      assert.notEqual(cut, original);
      assert.equal(terrain.geometry, cut);
      const overlay = tile.node.children.find(mesh => mesh.userData.meshKey === 'landmarks-ilhas.lajido');
      assert.equal(overlay.geometry, cut);
      plugins.update(0);
      assert.equal(overlay.geometry, cut);
      render.show(tile, false);
      assert.equal(terrain.geometry, original);
      assert.equal(overlay.parent, null);
      assert.equal(cut.disposals, undefined);
    }

    render.show(tile, true);
    render.extend(tile, { meshes: [], instances: [], plugins: {} });
    assert.equal(terrain.geometry, cut);
    assert.equal(cutCalls, 1);
    render.dispose(tile);
    assert.equal(terrain.geometry, original);
    assert.equal(original.disposals, 1);
    assert.equal(cut.disposals, 1);

    const replacement = tileWithTerrain(emptyTile(0, 0, -215, -188));
    assert.equal(replacement.key, key);
    render.mount(replacement, origin);
    const freshTerrain = replacement.node.children.find(mesh => mesh.userData.meshKey === 'gnd.terrain');
    const freshOriginal = freshTerrain.geometry;
    render.show(replacement, true);
    const freshCut = freshTerrain.geometry;
    assert.notEqual(freshCut, freshOriginal);
    assert.notEqual(freshCut, cut);
    render.dispose(replacement);
    assert.equal(freshCut.disposals, 1);
  } finally {
    plugins.dispose();
    render.close();
  }
});

test('Lisboa textures survive sequential remounts and release after the plugin and materials', t => {
  const painting = new Proxy({}, { get: () => () => {} });
  const document = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => painting }) };
  t.after(() => {
    if (document === undefined) delete globalThis.document;
    else globalThis.document = document;
  });
  const created = new Map(), disposed = new Map();
  class Texture {
    constructor(canvas) { this.canvas = canvas; }
    set name(name) {
      this.label = name;
      created.set(name, (created.get(name) ?? 0) + 1);
    }
    get name() { return this.label; }
    dispose() { disposed.set(this.name, (disposed.get(this.name) ?? 0) + 1); }
  }
  const THREE = { ...geometryAdapter, CanvasTexture: Texture, DataTexture: Texture,
    SRGBColorSpace: 'srgb', RepeatWrapping: 'repeat' };
  const ctx = { THREE };
  const name = 'landmark.raised-ceramic', poly = 'landmark.polychrome-tiles';
  const getCeramic = root => {
    assert.equal(root.levels.length, 2);
    const [near, far] = root.levels.map(({ object }) =>
      object.children.find(mesh => mesh.material.name === 'landmark.ceramic').material);
    assert.equal(near, far);
    return near;
  };
  const uNight = { value: 0 };

  lisboa.init(ctx);
  t.after(() => lisboa.dispose());
  const first = createLandmark('maat', ctx);
  const overlapping = createLandmark('maat', ctx);
  assert.deepEqual(Object.fromEntries(created), { [name]: 1, 'landmark.lioz': 1 });
  const ceramic = getCeramic(first);
  const { map } = ceramic;
  assert.notEqual(ceramic, getCeramic(overlapping));
  assert.equal(getCeramic(overlapping).map, map);
  assert.equal(map.wrapS, THREE.RepeatWrapping);
  assert.equal(map.anisotropy, 4);
  assert.equal(map.colorSpace, THREE.SRGBColorSpace);
  map.dispose(); // The tile adapter may sweep a raw map as well as its material.
  disposeLandmark(first);
  disposeLandmark(overlapping);
  assert.equal(disposed.has(name), false);

  const remount = createLandmark('maat', ctx);
  assert.equal(getCeramic(remount).map, map);
  const { polychrome: firstPoly } = regionalMaterials(THREE, ['polychrome'], uNight);
  firstPoly.dispose();
  const { polychrome: secondPoly } = regionalMaterials(THREE, ['polychrome'], uNight);
  assert.equal(secondPoly.map, firstPoly.map);
  assert.equal(secondPoly.map.wrapS, undefined);
  assert.equal(secondPoly.map.anisotropy, 4);
  assert.equal(secondPoly.map.colorSpace, THREE.SRGBColorSpace);
  assert.equal(created.get(name), 1);
  assert.equal(created.get(poly), 1);

  lisboa.dispose();
  assert.equal(disposed.has(name), false);
  assert.equal(disposed.has(poly), false);
  disposeLandmark(remount);
  secondPoly.dispose();
  assert.equal(disposed.get(name), 1);
  assert.equal(disposed.get(poly), 1);
});

function digestLevel(level) {
  const hash = createHash('sha256');
  const bytes = array => hash.update(new Uint8Array(array.buffer, array.byteOffset, array.byteLength));
  level.traverse(mesh => {
    if (!mesh.isMesh) return;
    hash.update(JSON.stringify([mesh.material.name, mesh.matrixWorld.elements, mesh.count,
      mesh.geometry.index?.count, mesh.castShadow, mesh.receiveShadow]));
    for (const [name, attribute] of Object.entries(mesh.geometry.attributes).sort()) {
      hash.update(JSON.stringify([name, attribute.itemSize, attribute.normalized]));
      bytes(attribute.array);
    }
    if (mesh.geometry.index?.array) bytes(mesh.geometry.index.array);
    if (mesh.isInstancedMesh) bytes(mesh.instanceMatrix.array);
  });
  return hash.digest('hex');
}

test('Regaleira keeps the baseline geometry, instance matrices and shadow flags at all three tiers', () => {
  const id = 'quinta-da-regaleira';
  const root = createLandmark(id, { THREE: geometryAdapter, settings: { quality: 'high' },
    groundZ: W233_SURVEY[id].groundM });
  try {
    root.updateMatrixWorld(true);
    assert.deepEqual(root.levels.map(({ object }) => digestLevel(object)), [
      '03340d572fd97ec14666f88be06cb969be72a2be0da28b267ee476d84621ce35',
      'ace856c815180f9a225e4cc4c835c29da2920624fa589d7392603b752c105e75',
      'a7487f1d97033c96f0e499de4f8731f90e7e1286dd2283843557df942ef0eb8a',
    ]);
  } finally {
    disposeLandmark(root);
  }
});
