import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { AREA, LC, PT, ROAD, TREE } from '../../shared/enums.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { project, tileOf } from '../../shared/geo.js';
import { FloatingOrigin } from '../../client/engine/origin.js';
import { createMaterialRegistry } from '../../client/engine/plugins.js';
import { buildTilePayload, transferables } from '../../client/workers/tile-worker.js';
import { buildAreas, buildTerrain } from '../../client/ground/build.js';
import { createTerrainMaterial } from '../../client/ground/materials.js';
import { patchMaterial } from '../../client/sky/chunks.js';
import { createSnowClimate, snowUniforms, updateSnowUniforms } from '../../client/sky/snow-climate.js';
import { buildProps } from '../../client/props/build.js';
import { build, MODEL } from '../../client/landscape/build.js';
import { createLandscapePlugin } from '../../client/landscape/plugin.js';
import { createHeritagePlugin } from '../../client/heritage/plugin.js';
import { makePreviewTile, rectangle } from '../../client/landscape/preview-fixture.js';
import { BEACH_HEIGHT } from '../../client/landscape/marinha.js';
import { MARINHA_BEACHES } from '../../client/landscape/marinha-survey.js';
import { createOcean } from '../../client/ocean/plugin.js';
import { build as buildOcean } from '../../client/ocean/build.js';
import { readGroundTile } from '../../client/landscape/tor-audit.mjs';
import { createRegionalData } from '../../shared/regional-data.js';
import { prepareCliffMount } from '../../client/landscape/cliff-job.js';
import { loadHeadland } from './headland-audit.mjs';
import { percentile } from '../shared/paired-timing.mjs';

import { Group, Attribute, Geometry, Mesh, InstancedMesh, Material, DataTexture, THREE } from './scatter-scene.mjs';

test('only nearby tors cast shadows when the Torre foreground has snow', () => {
  const [e, n] = project(0, -7.61120, 40.32312);
  const h = 1990.55;
  const scene = new Group(), uniforms = {}, plugin = createLandscapePlugin();
  const ctx = { THREE, scene, uniforms, services: {}, settings: { quality: 'high' },
    player: { zone: 0 }, origin: new FloatingOrigin(e, n), camera: { position: { x: 0, y: h, z: 0 } } };
  plugin.init(ctx);
  try {
    plugin.onTileAdded('tors', new Group(), { plugins: { landscape: {
      zone: 0, originX: e, originY: n, size: 512,
      groups: [{ model: MODEL.TOR, values: Float32Array.of(
        5, h - 2, -3, 0, 4, 3, 4, 0, 0.3, 0,
        100, h - 2, -3, 0, 4, 3, 4, 0, 0.3, 0,
      ) }],
    } } });
    plugin.update(0, ctx);
    const root = scene.children[0];
    const batch = model => root.children.find(mesh => mesh.geometry.getAttribute('aLandscapeInstance').array[0] === model);
    const near = batch(MODEL.TOR_NEAR), far = batch(MODEL.TOR);
    assert.ok(near && far && !near.castShadow && !far.castShadow);

    const climate = createSnowClimate(), state = snowUniforms(uniforms);
    updateSnowUniforms(state, climate(Date.UTC(2027, 2, 15, 12, 30), 0), e, n);
    plugin.update(0, ctx);
    assert.ok(near.castShadow && !far.castShadow);

    ctx.camera.position.y = 2120;
    plugin.update(0, ctx);
    assert.ok(!near.visible && !near.castShadow && !far.castShadow);

    ctx.camera.position.y = h;
    updateSnowUniforms(state, climate(Date.UTC(2027, 4, 1, 12, 30), 0), e, n);
    plugin.update(0, ctx);
    assert.ok(near.visible && !near.castShadow && !far.castShadow);
  } finally {
    plugin.dispose();
  }
});

test('L1 volcanic finish blends on the live terrain and releases the filtered mask on hide', async () => {
  const [x, y] = tileOf(1, ...project(1, -17.005, 32.655));
  const tile = emptyTile(1, 1, x, y);
  tile.landcover.cls.fill(LC.ROCK);
  const { n, heights } = tile.terrain;
  for (let i = 0; i < heights.length; i++) heights[i] = 100 + 16 * (i % n);
  const [source] = buildTerrain(tile).meshes;
  const payload = await buildTilePayload({ ...tile, extension: true }, tile, { plugins: { landscape: build } });
  assert.equal(payload.landcover, undefined);
  const { volcanicCover } = payload.plugins.landscape;
  assert.equal(volcanicCover.side, 64);
  assert.ok(transferables(payload).includes(volcanicCover.pixels.buffer));
  const scene = new Group(), group = new Group();
  const plugin = createLandscapePlugin();
  plugin.init({ THREE, scene, services: {} });
  const original = new Geometry();
  const shifted = Float32Array.from(source.positions, (value, i) => value + (i % 3 === 1 ? 17 : 0));
  const position = new Attribute(shifted, 3), normal = new Attribute(source.normals, 3);
  original.setAttribute('position', position);
  original.setAttribute('normal', normal);
  original.setAttribute('aGroundUv', new Attribute(source.attrs.aGroundUv.array, 2));
  original.setIndex(new Attribute(source.indices, 1));
  const sourceMaterial = createTerrainMaterial({ THREE });
  const terrain = new Mesh(original, sourceMaterial);
  terrain.userData.meshKey = 'gnd.terrain';
  group.add(terrain);
  plugin.onTileAdded('girao-l1', group, payload);
  const volcanicMaterial = terrain.material;
  assert.equal(volcanicMaterial, sourceMaterial);
  assert.equal(volcanicMaterial.customProgramCacheKey(), 'gnd.terrain');
  const shader = {
    uniforms: {},
    vertexShader: '#include <common>\n#include <begin_vertex>',
    fragmentShader: '#include <common>\n#include <map_fragment>\n#include <roughnessmap_fragment>',
  };
  volcanicMaterial.onBeforeCompile(shader);
  assert.match(shader.vertexShader, /vLsCliff = position/);
  assert.match(shader.fragmentShader, /lsCliffFace = cross\(lsCliffDx, lsCliffDy\)/);
  assert.match(shader.fragmentShader, /if \(lsVolcanicEnabled > 0.5\)/);
  assert.equal(shader.uniforms.lsVolcanicEnabled.value, 1);
  assert.match(shader.fragmentShader, /diffuseColor\.rgb = mix\(diffuseColor\.rgb, lsCliffRock, lsCliffWeight\)/);
  assert.deepEqual(shader.uniforms.lsCliffOrigin.value, [tile.originX, -tile.originY]);
  const texture = shader.uniforms.lsCliffCover.value;
  assert.equal(texture.data, volcanicCover.pixels);
  assert.equal(texture.magFilter, THREE.LinearFilter);
  assert.equal(texture.minFilter, THREE.LinearMipmapLinearFilter);
  assert.equal(texture.generateMipmaps, true);
  assert.equal(terrain.geometry.getAttribute('position'), position);
  assert.equal(terrain.geometry.getAttribute('normal'), normal);
  assert.equal(terrain.geometry.index.array, source.indices);
  plugin.onTileRemoved('girao-l1');
  assert.equal(terrain.geometry, original);
  assert.deepEqual(group.children, [terrain]);
  assert.equal(terrain.material, sourceMaterial);
  assert.equal(shader.uniforms.lsVolcanicEnabled.value, 0);
  assert.equal(shader.uniforms.lsCliffCover.value, null);
  assert.equal(volcanicMaterial.disposed, undefined);
  assert.equal(texture.disposed, true);
  plugin.dispose();
});

test('cliff geometry mounts in the base stage and releases its replacement on hide', async () => {
  const tile = emptyTile(0, 0, -94, -561);
  tile.terrain.heights.fill(19);
  const payload = await buildTilePayload({ ...tile, key: 'piedade', baseOnly: true }, tile, { ground: { buildTerrain } });
  assert.equal(payload.plugins.landscape, undefined);
  class Color {
    setHex() { return this; }
    lerp() { return this; }
  }
  class StoneMaterial extends Material {
    constructor(options) {
      super(options);
      this.color = new Color();
      this.emissive = new Color();
    }
  }
  const scene = new Group(), group = new Group();
  const ctx = { THREE: { ...THREE, Color, MeshStandardMaterial: StoneMaterial }, scene, services: {} };
  const plugin = createLandscapePlugin();
  plugin.init(ctx);
  const geometry = new Geometry();
  geometry.setAttribute('position', new Attribute(payload.meshes[0].positions, 3));
  const terrain = new Mesh(geometry, new Material({ name: 'gnd.terrain' }));
  terrain.userData.meshKey = 'gnd.terrain';
  group.add(terrain);

  plugin.onTileAdded('piedade', group, payload);
  const face = group.children.find(mesh => mesh.name === 'landscape.algarve-cliff');
  assert.ok(face && face.geometry.getAttribute('position').array.length > 2000);
  const count = group.children.length;
  assert.notEqual(terrain.geometry, geometry);
  const replacement = terrain.geometry;
  assert.ok(face.castShadow && face.receiveShadow);
  assert.strictEqual(face.parent, group);
  const material = face.material;
  plugin.onTileRemoved('piedade');
  assert.strictEqual(terrain.geometry, geometry);
  assert.equal(replacement.disposed, true);
  assert.equal(face.geometry.disposed, true);
  assert.equal(face.parent, null);
  assert.equal(geometry.disposed, undefined);
  assert.equal(material.disposed, undefined);

  plugin.onTileAdded('piedade', group, payload);
  assert.equal(group.children.length, count);
  assert.strictEqual(group.children.find(mesh => mesh.name === face.name).material, material);
  plugin.dispose();
  assert.equal(group.children.length, 1);
  assert.strictEqual(terrain.geometry, geometry);
  assert.equal(material.disposed, true);
});

test('a late regional shard mounts only on a still-visible base tile', async () => {
  const tile = emptyTile(0, 0, -94, -561);
  tile.terrain.heights.fill(19);
  const payload = await buildTilePayload({ ...tile, key: 'piedade', baseOnly: true }, tile, { ground: { buildTerrain } });
  const gate = Promise.withResolvers();
  const loader = createRegionalData({ read: async url => {
    if (!url.pathname.endsWith('/index.json')) await gate.promise;
    return readFile(url, 'utf8');
  } });
  const scene = new Group(), group = new Group();
  const plugin = createLandscapePlugin({ regionalData: loader });
  plugin.init({ THREE, scene, services: {} });
  const geometry = new Geometry();
  geometry.setAttribute('position', new Attribute(payload.meshes[0].positions, 3));
  const terrain = new Mesh(geometry, new Material({ name: 'gnd.terrain' }));
  terrain.userData.meshKey = 'gnd.terrain';
  group.add(terrain);

  const removed = plugin.onTileAdded('piedade', group, payload);
  plugin.onTileRemoved('piedade');
  await removed;
  assert.deepEqual(group.children, [terrain]);
  const visible = plugin.onTileAdded('piedade', group, payload);
  assert.equal(terrain.geometry, geometry);
  gate.resolve();
  await visible;
  assert.ok(group.children.some(mesh => mesh.name === 'landscape.algarve-cliff'));
  assert.notEqual(terrain.geometry, geometry);
  plugin.dispose();
  assert.deepEqual(group.children, [terrain]);
  assert.equal(terrain.geometry, geometry);
});

test('coastal tile staging submits the live attributes, discards hidden jobs and mounts finished buffers', async t => {
  class Color {
    setHex() { return this; }
    lerp() { return this; }
  }
  class StoneMaterial extends Material {
    constructor(options) {
      super(options);
      this.color = new Color();
      this.emissive = new Color();
    }
  }
  const implementation = globalThis.Worker;
  let agent;
  globalThis.Worker = class {
    constructor() { agent = this; }
    postMessage(data, transfer) { this.job = structuredClone(data, { transfer }); }
    terminate() { this.closed = true; }
  };
  const plugin = createLandscapePlugin();
  plugin.init({ THREE: { ...THREE, Color, MeshStandardMaterial: StoneMaterial }, scene: new Group(),
    settings: { development: true }, services: {} });
  try {
    for (const [site, coordinate] of Object.entries({ sagres: '-142/-577', 'cabo-da-roca': '-232/-191', espichel: '-186/-271' })) {
      const { tiles } = await loadHeadland(site, 1);
      if (!tiles.size) {
        t.diagnostic('v10 fixtures unavailable for cliff mount latency');
        return;
      }
      const { tile, mesh, shards, extras } = tiles.get(coordinate);
      const payload = { ...tile, meshes: [mesh, ...extras] };
      const group = new Group();
      for (const buffer of payload.meshes.filter(({ key }) => ['gnd.terrain', 'gnd.sand', 'gnd.platform'].includes(key))) {
        const geometry = new Geometry();
        geometry.setAttribute('position', new Attribute(buffer.positions, 3));
        if (buffer.normals) geometry.setAttribute('normal', new Attribute(buffer.normals, 3));
        if (buffer.indices) geometry.setIndex(new Attribute(buffer.indices, 1));
        const object = new Mesh(geometry, new Material({}));
        object.userData.meshKey = buffer.key;
        group.add(object);
      }
      const [terrain] = group.children, original = terrain.geometry;
      const removed = plugin.onTileAdded(site, group, payload);
      const positions = [agent.job.input.terrain[0].positions, mesh.positions].map(array =>
        Buffer.from(array.buffer, array.byteOffset, array.byteLength));
      assert.ok(positions[0].equals(positions[1]), `${site}: live position snapshot differs`);
      assert.ok(terrain.geometry === original, `${site}: mount must wait for the worker result`);
      const reply = prepareCliffMount(agent.job.input, shards);
      assert.ok(reply.patches[0]);
      plugin.onTileRemoved(site);
      agent.onmessage({ data: { id: agent.job.id, result: reply } });
      await removed;
      assert.ok(terrain.geometry === original, `${site}: cancelled work must stay hidden`);
      const timings = [];
      for (let i = 0; i < 24; i++) {
        const start = performance.now();
        const mounted = plugin.onTileAdded(site, group, payload);
        const dispatch = performance.now() - start;
        const begin = performance.now();
        agent.onmessage({ data: { id: agent.job.id, result: reply } });
        await mounted;
        if (i >= 4) timings.push(dispatch + performance.now() - begin);
        assert.ok(terrain.geometry.getAttribute('normal').array === reply.patches[0].ground.normals,
          `${site}: the returned normals must be installed without rebuilding them`);
        plugin.onTileRemoved(site);
        assert.ok(terrain.geometry === original, `${site}: removal restores the terrain`);
      }
      t.diagnostic(`${site} main-thread staging and attachment p95 ${percentile(timings, 0.95).toFixed(3)} ms (Node, render objects stubbed)`);
    }
  } finally {
    plugin.dispose();
    if (implementation) globalThis.Worker = implementation;
    else delete globalThis.Worker;
  }
});

test('Marinha mounts one calcarenite draw and reuses the sand draw through base and extension stages', async () => {
  const tile = emptyTile(0, 0, -49, -559);
  tile.terrain.heights.fill(19);
  const [id, rings] = MARINHA_BEACHES.find(([id]) => id === 120164558);
  // Use a fragment inside the tile, away from the sand survey boundary.
  const points = rings[0].filter(([e, n]) => e > tile.originX && n > tile.originY);
  const [e, n] = points.reduce(([x, y], p) => [x + p[0] / points.length, y + p[1] / points.length], [0, 0]);
  const x = e - tile.originX, y = n - tile.originY;
  tile.areas.push({ id, cls: AREA.BEACH, z: 19, rings: [rectangle(x, y, 1, 1)] });
  const payload = await buildTilePayload({ ...tile, key: 'marinha', baseOnly: true }, tile,
    { ground: { buildAreas, buildTerrain } });
  class Color {
    setHex() { return this; }
    lerp() { return this; }
  }
  class StoneMaterial extends Material {
    color = new Color();
    emissive = new Color();
  }
  const base = new Group();
  const ctx = { THREE: { ...THREE, Color, MeshStandardMaterial: StoneMaterial }, scene: new Group(), services: {} };
  const plugin = createLandscapePlugin();
  plugin.init(ctx);
  const nodes = ['gnd.terrain', 'gnd.sand'].map(key => {
    const buffers = payload.meshes.find(mesh => mesh.key === key);
    const geometry = new Geometry();
    geometry.setAttribute('position', new Attribute(buffers.positions, 3));
    const mesh = new Mesh(geometry, new Material({ name: key }));
    mesh.userData.meshKey = key;
    base.add(mesh);
    return { mesh, geometry };
  });
  for (const stage of [payload, { ...payload, plugins: { landscape: build(tile).data } }]) {
    plugin.onTileAdded('marinha', base, stage);
    const rock = base.children.filter(node => node.name === 'landscape.algarve-cliff');
    assert.equal(rock.length, 1);
    assert.equal(rock[0].material.name, 'landscape.cliff.calcarenite');
    assert.equal(base.children.length, 3);
    const replacement = nodes[1].mesh.geometry;
    assert.notEqual(replacement, nodes[1].geometry);
    assert.ok(replacement.getAttribute('position').array.some((value, i) => i % 3 === 1 && Math.abs(value - BEACH_HEIGHT) < 0.001));
    plugin.onTileRemoved('marinha');
    assert.equal(replacement.disposed, true);
    assert.equal(rock[0].geometry.disposed, true);
    assert.equal(base.children.length, 2);
    for (const { mesh, geometry } of nodes) assert.equal(mesh.geometry, geometry);
  }
  plugin.dispose();
});

test('Ocean lowers live Marinha terrain before Landscape, and either removal order restores the mesh', () => {
  let tile;
  try {
    tile = readGroundTile(8, -49, -560);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    tile = emptyTile(0, 0, -49, -560);
    for (let j = 62; j < tile.terrain.n; j++) tile.terrain.heights.fill(19, j * 129, (j + 1) * 129);
    for (let j = 62; j < tile.landcover.n; j++) tile.landcover.cls.fill(LC.ROCK, j * 128, (j + 1) * 128);
  }
  class Color {
    setHex() { return this; }
    lerp() { return this; }
  }
  class StoneMaterial extends Material {
    color = new Color();
    emissive = new Color();
  }
  const ctx = { THREE: { ...THREE, Color, MeshStandardMaterial: StoneMaterial, ShaderMaterial: Material,
    DataArrayTexture: DataTexture, Vector2: THREE.Vector4, Vector3: THREE.Vector4, Plane: class {},
    PerspectiveCamera: class {}, PlaneGeometry: Geometry, Points: Mesh },
  scene: new Group(), services: {}, uniforms: {}, camera: { far: 118000 }, settings: { development: true } };
  const [buffer] = buildTerrain(tile).meshes;
  const payload = { ...tile, meshes: [buffer], plugins: { ocean: buildOcean(tile).data } };
  const key = '0/0/-49/-560';
  const original = new Geometry();
  const position = new Attribute(buffer.positions, 3);
  original.setAttribute('position', position);
  original.boundingBox = { original: 'box' };
  original.boundingSphere = { original: 'sphere' };
  const originalBox = original.boundingBox, originalSphere = original.boundingSphere;
  const base = new StoneMaterial({});
  const mesh = new Mesh(original, base);
  mesh.userData.meshKey = buffer.key;
  const group = new Group();
  group.add(mesh);
  const ocean = createOcean(ctx);
  const landscape = createLandscapePlugin();
  landscape.init(ctx);
  const removeOcean = () => ocean.removeTile(key);
  const removeLandscape = () => landscape.onTileRemoved(key);
  try {
    for (const [first, second] of [[removeLandscape, removeOcean], [removeOcean, removeLandscape]]) {
      ocean.addTile(key, group, payload);
      const live = original.getAttribute('position');
      assert.notEqual(live, position);
      const deep = live.array.findIndex((value, i) => i % 3 === 1 && value < buffer.positions[i] - 3);
      assert.ok(deep > 0, 'Ocean lowers a submerged grid vertex');
      landscape.onTileAdded(key, group, payload);
      const patch = mesh.geometry;
      assert.notEqual(patch, original);
      assert.ok(patch.getAttribute('position').array[deep] <= live.array[deep] + 0.0001);
      const face = group.children.find(child => child.userData.meshKey === 'landscape.cliff.calcarenite');
      assert.ok(face?.geometry.getAttribute('position').array.length > 0);
      first();
      second();
      assert.equal(mesh.geometry, original);
      assert.equal(mesh.material, base);
      assert.equal(original.getAttribute('position'), position);
      assert.equal(original.boundingBox, originalBox);
      assert.equal(original.boundingSphere, originalSphere);
      assert.equal(group.children.length, 1);
      assert.ok(patch.disposed && face.geometry.disposed);
    }
  } finally {
    landscape.dispose();
    ocean.dispose();
  }
});

function shaderFixture() {
  return {
    uniforms: {},
    vertexShader: '#include <common>\nvoid main(){\n#include <color_vertex>\n#include <begin_vertex>\n#include <worldpos_vertex>\n}',
    fragmentShader: `#include <common>
      void main() {
      #include <map_fragment>
      #include <color_fragment>
      #include <roughnessmap_fragment>
      #include <normal_fragment_maps>
      #include <lights_fragment_end>
      #include <opaque_fragment>
      #include <fog_fragment>
      }`,
  };
}

test('engine worker transfers the landscape payload and the plugin pairs terrain resources with visible tiles', async () => {
  const tile = makePreviewTile('DOURO');
  const payload = await buildTilePayload({ ...tile, key: 'douro', time: 0 }, tile, { ground: { buildTerrain },
    plugins: { landscape: build } });
  const buffers = transferables(payload);
  assert.ok(buffers.includes(payload.plugins.landscape.mask.buffer));
  assert.ok(buffers.includes(payload.plugins.landscape.groups[0].values.buffer));

  const scene = new Group(), group = new Group();
  const camera = { position: { x: 241, y: 306, z: -228 } };
  const origin = new FloatingOrigin(tile.originX, tile.originY), player = { zone: tile.zone };
  const uniforms = { uSeason: { value: 0.6 }, uWetness: { value: 0.2 }, tAerialPerspective: { value: null } };
  const ctx = { THREE, scene, camera, origin, player, uniforms, services: {}, settings: { quality: 'high' } };
  ctx.services.materials = createMaterialRegistry();
  ctx.services.sky = { patchMaterial: material => patchMaterial(material, ctx) };
  const plugin = createLandscapePlugin();
  await plugin.init(ctx);
  const base = ctx.services.sky.patchMaterial(createTerrainMaterial(ctx));
  const geometry = new Geometry();
  geometry.setAttribute('position', new Attribute(payload.meshes[0].positions, 3));
  const mesh = new Mesh(geometry, base);
  mesh.userData.meshKey = 'gnd.terrain';
  group.add(mesh);
  scene.add(group);
  plugin.onTileAdded('douro', group, payload);
  assert.equal(mesh.material, base);
  const applied = mesh.material;
  const shader = shaderFixture();
  applied.onBeforeCompile(shader);
  assert.match(shader.fragmentShader, /lsShadeTerrain\(diffuseColor/);
  assert.match(shader.fragmentShader, /roughnessFactor = mix\(roughnessFactor, 0.34, lsMoisture\)/);
  assert.match(shader.fragmentShader, /portugalCloudShadow/);
  assert.match(shader.vertexShader, /lsGround = vec3/);
  assert.strictEqual(shader.uniforms.lsSeason, uniforms.uSeason);
  assert.strictEqual(shader.uniforms.portugalWet, uniforms.uWetness);
  const texture = shader.uniforms.lsMask.value;
  assert.equal(texture.width, 128);

  plugin.update(0, ctx);
  const root = scene.children.find(object => object.name === 'landscape.scatter');
  const batches = [...root.children];
  assert.ok(plugin.selftest().draws > 0);
  assert.equal(plugin.selftest().triangles, batches.reduce((n, batch) =>
    n + batch.count * batch.geometry.attrs.position.array.length / 9, 0));
  assert.ok(batches.every(batch => batch.boundsCount === batch.count && batch.receiveShadow && !batch.castShadow));
  const scatterShader = shaderFixture();
  batches[0].material.onBeforeCompile(scatterShader);
  assert.match(scatterShader.vertexShader, /aLandscapeInstance/);
  assert.match(scatterShader.fragmentShader, /portugalLocalFog/);

  origin.rebase(tile.originX + 512, tile.originY + 512, true);
  camera.position.x -= 512;
  camera.position.z += 512;
  plugin.update(0, ctx);
  assert.deepEqual(root.coords, [241 - 512, 0, 512 - 228]);
  assert.deepEqual(root.children, batches);
  ctx.settings.quality = 'low';
  plugin.update(0, ctx);
  assert.equal(shader.uniforms.lsQuality.value, 0);
  assert.ok(plugin.selftest().triangles <= 28000);

  plugin.onTileRemoved('douro');
  plugin.update(0, ctx);
  assert.equal(plugin.selftest().draws, 0);
  assert.equal(mesh.material, base);
  assert.equal(texture.disposed, true);
  assert.equal(shader.uniforms.lsMaskEnabled.value, 0);
  assert.equal(shader.uniforms.lsMask.value, null);
  assert.equal(applied.disposed, undefined);
  plugin.dispose();
  assert.ok(batches.every(batch => batch.disposed && batch.geometry.disposed));
  assert.equal(root.parent, null);
  assert.equal(ctx.services.landscapeMaterial, undefined);
  assert.equal(ctx.services.materials.get('landscape.scatter'), undefined);
});

test('both aerial foliage batches upload smooth normals, pigment and unsheared contact shade', () => {
  const tile = emptyTile(0, 0, -213, -190);
  tile.landcover.cls.fill(LC.FOREST_MIXED);
  tile.terrain.heights.fill(400);
  const origin = new FloatingOrigin(tile.originX, tile.originY), scene = new Group();
  const ctx = { THREE, scene, origin, services: {}, settings: { quality: 'high' }, player: { zone: tile.zone },
    camera: { position: { x: 256, y: 640, z: -256 } } };
  const plugin = createLandscapePlugin();
  plugin.init(ctx);
  plugin.onTileAdded('forest', new Group(), { plugins: { landscape: build(tile).data } });
  plugin.update(0, ctx);
  assert.equal(plugin.selftest().draws, 2);
  const batches = scene.children[0].children;
  for (const batch of batches) {
    const { position, normal, aLandscapeCrownColor: pigment } = batch.geometry.attrs;
    assert.equal(position.array.length, normal.array.length);
    assert.equal(pigment.itemSize, 4);
    const [r, g, b, contact] = pigment.array;
    assert.ok(g > r && g > b);
    assert.equal(contact, 1);
    assert.equal(batch.instanceMatrix.array[1], 0, 'crown contact must not shear the model');
  }
  assert.equal(batches[0].material, batches[1].material);
  const shader = shaderFixture();
  batches[0].material.onBeforeCompile(shader);
  assert.match(shader.vertexShader, /vColor\.rgb \*= aLandscapeCrownColor\.rgb \* contact/);
  assert.match(shader.fragmentShader, /lsCrownDetail\(lsStone, length\(lsStoneWidth\), variation\)/);
  plugin.dispose();
});

test('forest handoff compacts only procedural forest props and restores the original mesh buffers', async () => {
  const tile = emptyTile(0, 0, -213, -190);
  tile.landcover.cls.fill(LC.FOREST_MIXED);
  tile.landcover.cls.fill(LC.PARK, 64 * 128);
  tile.terrain.heights.fill(450);
  tile.points.push({ kind: PT.TREE, attr: TREE.OAK, id: 8, x: 120.32, y: 120.45, z: 450, dir: 0 });
  const payload = await buildTilePayload({ ...tile, extension: true }, tile, { props: { buildProps },
    plugins: { landscape: build } });
  const data = payload.plugins.landscape;
  assert.ok(transferables(payload).includes(data.mappedTrees.buffer));

  const scene = new Group(), group = new Group();
  const plugin = createLandscapePlugin();
  plugin.init({ THREE, scene, services: {} });
  const mesh = new InstancedMesh(new Geometry(), new Material(), 4);
  mesh.userData = { meshKey: 'prop.oak' };
  const original = mesh.instanceMatrix;
  original.array[12] = data.mappedTrees[0];
  original.array[14] = data.mappedTrees[1];
  original.array[16 + 12] = 120;
  original.array[16 + 14] = -128;
  original.array[32 + 12] = 126;
  original.array[32 + 14] = -134;
  original.array[48 + 12] = 120;
  original.array[48 + 14] = -300;
  const forestOnly = new InstancedMesh(new Geometry(), new Material(), 1);
  forestOnly.userData = { meshKey: 'prop.eucalyptus@far' };
  forestOnly.instanceMatrix.array.set(original.array.subarray(16, 32));
  const bench = new InstancedMesh(new Geometry(), new Material(), 1);
  bench.userData = { meshKey: 'prop.bench' };
  bench.instanceMatrix.array.set(original.array.subarray(16, 32));
  group.add(mesh, forestOnly, bench);
  for (let i = 0; i < 2; i++) {
    plugin.onTileAdded('forest', group, payload);
    assert.equal(mesh.count, 2);
    assert.equal(forestOnly.count, 0);
    assert.equal(bench.count, 1);
    assert.ok(mesh.disposed);
    assert.deepEqual(mesh.instanceMatrix.array, Float32Array.of(...original.array.subarray(0, 16),
      ...original.array.subarray(48)));
    plugin.onTileRemoved('forest');
    assert.equal(forestOnly.count, 1);
    assert.equal(mesh.count, 4);
    assert.equal(mesh.instanceMatrix, original);
  }
  plugin.dispose();
});

test('mounting and removing a landmark refreshes legacy scatter without moving the observer', async () => {
  const tile = emptyTile(0, 0, -2, -1);
  tile.landcover.cls.fill(LC.BUILTUP);
  const line = (id, y, tags) => ({ id, cls: ROAD.WALL, pts: Float32Array.of(16, y, 24, y), tags });
  tile.roads = [line(157691212, 20), line(-157691212, 36), line(55470193, 52),
    line(432, 64, { wall: 'castle_wall' })];
  const payload = await buildTilePayload({ ...tile, extension: true }, tile, { plugins: { landscape: build } });
  const groups = payload.plugins.landscape.groups.filter(group => group.model === MODEL.WALL);
  assert.deepEqual(groups.map(group => group.lineId), [undefined, 157691212]);

  const scene = new Group();
  const origin = new FloatingOrigin(tile.originX, tile.originY);
  const camera = { position: { x: 20, y: 1, z: -25 } };
  const ctx = { THREE, scene, camera, origin, player: { zone: 0 }, services: {}, settings: { quality: 'high' } };
  const landscape = createLandscapePlugin(), heritage = createHeritagePlugin();
  landscape.init(ctx);
  heritage.init(ctx);
  landscape.onTileAdded('walls', new Group(), payload);
  const count = () => { landscape.update(0, ctx); return ctx.services.landscape.stats().count; };
  const model = { userData: { landmark: 'monsaraz' } };
  const modelGroup = { children: [model] };
  assert.equal(count(), 2);
  heritage.onTileAdded('distant-anchor', modelGroup, { level: 1 });
  assert.equal(count(), 2);
  const revision = ctx.services.heritage.revision;
  heritage.onTileAdded('distant-anchor', modelGroup, { level: 0 });
  assert.ok(ctx.services.heritage.revision > revision);
  assert.equal(count(), 1);
  heritage.onTileRemoved('distant-anchor');
  assert.equal(count(), 2);
  heritage.onTileAdded('distant-anchor', modelGroup, { level: 0 });
  assert.equal(count(), 1);
  heritage.dispose();
  assert.equal(count(), 2);
  landscape.dispose();
});
