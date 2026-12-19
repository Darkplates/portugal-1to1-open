import { instanceBatchKey, mergeTileInstances } from '../workers/merge.js';
import { sampleTerrain } from './collision.js';
import { indexLandmarks, loadLandmarkSources } from './landmarks.js';
import { distanceToTileBounds, propDetail, showStaticProp, staticPropKind } from './prop-lod.js';
import { connectTeleport } from './teleport.js';

const optional = promise => promise.catch(() => null);

export async function createTileAdapter(ctx, mock, getPlugins = () => undefined) {
  const { THREE, scene } = ctx;
  const [ground, buildings, props, sources] = await Promise.all([
    optional(import('../ground/materials.js')),
    optional(import('../buildings/materials.js')),
    optional(import('../props/models.js')),
    mock ? [] : loadLandmarkSources(),
  ]);
  const materials = {
    ...ground?.createGroundMaterials?.(ctx),
    ...buildings?.createBuildingMaterials?.(ctx),
  };
  const propModels = props?.createPropModels?.(ctx) ?? {};
  const { entries, byTile: landmarks } = indexLandmarks(sources);
  const places = [...entries.values()];
  const disconnectTeleport = connectTeleport(ctx, places, mock);
  const shared = new Map();
  const shown = new Set();
  const seaMeshes = new Set();
  const patchedMaterials = new WeakSet();
  let ocean = false;
  const debugColors = [0xffaf67, 0x85e2a8, 0x67caff, 0xbb9bff].map(color => new THREE.LineBasicMaterial({
    color, depthTest: false, transparent: true, opacity: 0.8,
  }));
  const warnings = new Set();
  let debugOn = false;
  let propRevision = 0, lastPropRevision = -1, lastPropE, lastPropN, lastPropQuality;
  const modelBounds = new WeakMap();

  function patchAtmosphere(material) {
    if (material?.standIn) patchAtmosphere(material.standIn);
    const sky = ctx.services?.sky;
    if (!sky?.patchMaterial || !material?.isMeshStandardMaterial || patchedMaterials.has(material)) return;
    sky.patchMaterial(material);
    patchedMaterials.add(material);
  }

  function materialFor(key, vertexColors) {
    const registered = ctx.services?.materials.get(key);
    if (registered) return registered;
    if (materials[key]) return materials[key];
    const ref = `${key}/${vertexColors}`;
    if (!shared.has(ref)) {
      const color = key.includes('water') || key.includes('sea') ? 0x3e778a :
        key.includes('road') || key.includes('asphalt') || key.includes('sett') ? 0x746e64 :
          key.includes('roof') ? 0x9d6652 : key.includes('terrain') ? 0x8b9b66 : 0xc3b49b;
      shared.set(ref, new THREE.MeshLambertMaterial({ color: vertexColors ? 0xffffff : color, vertexColors }));
    }
    return shared.get(ref);
  }

  function groundMaterial(tile, base) {
    if (tile.paintedMaterial) return tile.paintedMaterial;
    if (ground?.createTerrainMaterial) {
      tile.paintedMaterial = ground.createTerrainMaterial(ctx, tile.bitmap);
      tile.texture = tile.paintedMaterial.map;
      return tile.paintedMaterial;
    }
    const texture = new THREE.Texture(tile.bitmap);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.flipY = false;
    texture.anisotropy = Math.min(4, ctx.renderer.capabilities.getMaxAnisotropy());
    texture.needsUpdate = true;
    const material = base.clone();
    if (material.uniforms) {
      for (const [name, uniform] of Object.entries(ctx.uniforms)) {
        if (name in material.uniforms) material.uniforms[name] = uniform;
      }
      for (const name of ['uGroundMap', 'uGroundTexture', 'uMap', 'uTexture', 'map']) {
        if (name in material.uniforms) material.uniforms[name].value = texture;
      }
    } else {
      material.map = texture;
      material.color?.setHex(0xffffff);
      if (!base.onBeforeCompile || !materials['gnd.terrain']) {
        texture.repeat.y = -1;
        texture.offset.y = 1;
      } else {
        material.onBeforeCompile = base.onBeforeCompile;
        material.customProgramCacheKey = base.customProgramCacheKey;
      }
      material.needsUpdate = true;
    }
    tile.texture = texture;
    return tile.paintedMaterial = material;
  }

  const colorLut = new Uint8Array(256).map((_, value) => {
    const channel = value / 255;
    return Math.round(255 * (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
  });

  function addStatic(tile, mesh) {
    mesh.matrixAutoUpdate = false;
    mesh.matrixWorldAutoUpdate = false;
    mesh.matrixWorld.copy(tile.node.matrixWorld);
    tile.staticMeshes.push(mesh);
    tile.node.add(mesh);
  }

  function fitInstanceBounds(mesh, far) {
    const near = mesh.geometry;
    if (!near.boundingBox) near.computeBoundingBox();
    let box = modelBounds.get(near);
    if (!box || box.far !== far) {
      const bounds = near.boundingBox.clone();
      if (far) {
        if (!far.boundingBox) far.computeBoundingBox();
        bounds.union(far.boundingBox);
      }
      box = { far, center: bounds.getCenter(new THREE.Vector3()), half: bounds.getSize(new THREE.Vector3()).multiplyScalar(0.5) };
      modelBounds.set(near, box);
    }
    const { center, half } = box, matrices = mesh.instanceMatrix.array;
    const result = mesh.boundingBox = new THREE.Box3();
    const { min, max } = result;
    // An affine transform maps a box's centre and its half-extents to an AABB
    // without transforming each of its eight corners for every instance.
    for (let i = 0; i < matrices.length; i += 16) {
      const x = matrices[i] * center.x + matrices[i + 4] * center.y + matrices[i + 8] * center.z + matrices[i + 12];
      const y = matrices[i + 1] * center.x + matrices[i + 5] * center.y + matrices[i + 9] * center.z + matrices[i + 13];
      const z = matrices[i + 2] * center.x + matrices[i + 6] * center.y + matrices[i + 10] * center.z + matrices[i + 14];
      const dx = Math.abs(matrices[i]) * half.x + Math.abs(matrices[i + 4]) * half.y + Math.abs(matrices[i + 8]) * half.z;
      const dy = Math.abs(matrices[i + 1]) * half.x + Math.abs(matrices[i + 5]) * half.y + Math.abs(matrices[i + 9]) * half.z;
      const dz = Math.abs(matrices[i + 2]) * half.x + Math.abs(matrices[i + 6]) * half.y + Math.abs(matrices[i + 10]) * half.z;
      min.set(Math.min(min.x, x - dx), Math.min(min.y, y - dy), Math.min(min.z, z - dz));
      max.set(Math.max(max.x, x + dx), Math.max(max.y, y + dy), Math.max(max.z, z + dz));
    }
    mesh.boundingSphere = result.getBoundingSphere(new THREE.Sphere());
  }

  function addMesh(tile, buffers) {
    if (!buffers.indices.length) return;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(buffers.positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(buffers.normals, 3));
    if (buffers.uvs) geometry.setAttribute('uv', new THREE.BufferAttribute(buffers.uvs, 2));
    if (buffers.colors) {
      if (buffers.key.startsWith('fallback.')) {
        for (let i = 0; i < buffers.colors.length; i++) buffers.colors[i] = colorLut[buffers.colors[i]];
      }
      geometry.setAttribute('color', new THREE.BufferAttribute(buffers.colors, 3, true));
    }
    for (const [name, { array, itemSize, normalized }] of Object.entries(buffers.attrs ?? {})) {
      geometry.setAttribute(name, new THREE.BufferAttribute(array, itemSize, normalized));
    }
    geometry.setIndex(new THREE.BufferAttribute(buffers.indices, 1));
    if (buffers.bounds) {
      geometry.boundingBox = new THREE.Box3(new THREE.Vector3(...buffers.bounds.slice(0, 3)),
        new THREE.Vector3(...buffers.bounds.slice(3)));
      geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new THREE.Sphere());
    }
    const base = materialFor(buffers.key, Boolean(buffers.colors));
    const material = buffers.key === 'gnd.terrain' && (ground?.createTerrainMaterial || tile.bitmap)
      ? groundMaterial(tile, base) : base;
    patchAtmosphere(material);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.userData.meshKey = buffers.key;
    if (buffers.seaSurface || buffers.key === 'fallback.sea') {
      mesh.visible = !ocean;
      seaMeshes.add(mesh);
      tile.seaMeshes.push(mesh);
    }
    mesh.castShadow = tile.level === 0 && (buffers.key.startsWith('bld.') || buffers.key === 'fallback.buildings');
    mesh.receiveShadow = tile.level <= 1;
    tile.ownedGeometries.add(geometry);
    addStatic(tile, mesh);
  }

  function addInstances(tile, batches) {
    for (const batch of batches ?? []) {
      const { model, matrices, colors } = batch;
      const prop = ctx.services?.materials.getModel(model) ?? propModels[model];
      if (!prop || matrices.length % 16 !== 0 || !matrices.length) continue;
      patchAtmosphere(prop.material);
      const mesh = new THREE.InstancedMesh(prop.geometry, prop.material, matrices.length / 16);
      mesh.userData.meshKey = model.includes('.') ? model : `prop.${model}`;
      mesh.instanceMatrix = new THREE.InstancedBufferAttribute(matrices, 16);
      if (colors?.length === mesh.count * 3) mesh.instanceColor = new THREE.InstancedBufferAttribute(colors, 3);
      mesh.castShadow = tile.level === 0;
      mesh.receiveShadow = tile.level === 0;
      const far = propModels[model + '@far'];
      const lod = tile.level === 0 && far?.material === prop.material ? far.geometry : undefined;
      fitInstanceBounds(mesh, lod);
      addStatic(tile, mesh);
      tile.instanced.push(mesh);
      tile.instanceMeshes.set(batch, mesh);
      if (lod) tile.staticProps.push({ mesh, near: prop.geometry, far: lod, kind: staticPropKind(model, Boolean(colors)) });
    }
  }

  function removeInstanceBatch(tile, batch) {
    const mesh = tile?.instanceMeshes.get(batch);
    if (!mesh) return;
    tile.instanceMeshes.delete(batch);
    tile.staticMeshes.splice(tile.staticMeshes.indexOf(mesh), 1);
    tile.instanced.splice(tile.instanced.indexOf(mesh), 1);
    const lodIndex = tile.staticProps.findIndex(prop => prop.mesh === mesh);
    if (lodIndex !== -1) tile.staticProps.splice(lodIndex, 1);
    mesh.removeFromParent();
    mesh.dispose();
  }

  const landmarkResources = new Map();
  function addLandmarks(tile) {
    for (const landmark of landmarks.get(tile.key) ?? []) {
      const { id, e, n, heightRef, rotationDeg, create } = landmark;
      const x = e - tile.originX, y = n - tile.originY;
      const h = heightRef === 'sea' ? 0 : sampleTerrain(tile.terrain, tile.size, x, y);
      let model;
      try {
        model = create(id, { ...ctx, zone: tile.zone, e, n, groundZ: h });
      } catch (error) {
        adapter.problem(tile.key, `Landmark ${id}: ${error.message}`);
        continue;
      }
      if (!model) continue;
      model.position.set(x, h, -y);
      model.rotation.y -= (rotationDeg ?? 0) * Math.PI / 180;
      model.traverse(child => {
        if (child.geometry) tile.landmarkResources.add(child.geometry);
        for (const material of child.material ? [child.material].flat() : []) {
          patchAtmosphere(material);
          tile.landmarkResources.add(material);
          for (const value of Object.values(material)) if (value?.isTexture) tile.landmarkResources.add(value);
        }
        if (child.isMesh) {
          child.userData.meshKey = 'landmark';
          child.castShadow = tile.level === 0;
          child.receiveShadow = tile.level === 0;
        }
        if (child.isInstancedMesh) tile.instanced.push(child);
      });
      tile.node.add(model);
    }
    for (const resource of tile.landmarkResources) landmarkResources.set(resource, (landmarkResources.get(resource) ?? 0) + 1);
  }

  function outline(tile) {
    const geometry = new THREE.BufferGeometry();
    const positions = [];
    for (let side = 0; side < 4; side++) {
      for (let i = 0; i < 16; i++) {
        const t = tile.size * i / 16;
        const x = [t, tile.size, tile.size - t, 0][side];
        const y = [0, t, tile.size, tile.size - t][side];
        positions.push(x, sampleTerrain(tile.terrain, tile.size, x, y) + 1, -y);
      }
    }
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    const line = new THREE.LineLoop(geometry, debugColors[tile.level]);
    line.renderOrder = 20;
    line.userData.meshKey = 'debug.tile';
    tile.ownedGeometries.add(geometry);
    addStatic(tile, line);
    return line;
  }

  function computeBounds(tile) {
    const node = tile.node;
    tile.worldRenderBounds = new THREE.Box3().setFromObject(node);
    if (!tile.worldRenderBounds.isEmpty()) tile.worldRenderBounds.expandByScalar(16);
  }

  function positionWorld(tile) {
    const { node, staticMeshes } = tile;
    scene.updateWorldMatrix(true, false);
    node.matrixWorld.multiplyMatrices(scene.matrixWorld, node.matrix);
    for (const mesh of staticMeshes) mesh.matrixWorld.copy(node.matrixWorld);
  }

  const adapter = {
    landmarkIds: [...entries.keys()],
    places,
    visibleTiles: () => shown,
    updatePropDetail(camera, origin, quality) {
      const e = camera.position.x + origin.e, n = origin.n - camera.position.z;
      if (e === lastPropE && n === lastPropN && quality === lastPropQuality && propRevision === lastPropRevision) return;
      lastPropE = e;
      lastPropN = n;
      lastPropQuality = quality;
      lastPropRevision = propRevision;
      for (const tile of shown) {
        if (!tile.staticProps.length) continue;
        const distance = distanceToTileBounds(e, n, tile);
        const detail = propDetail(quality, distance, tile.farProps);
        tile.farProps = detail.far;
        for (const { mesh, near, far, kind } of tile.staticProps) {
          mesh.visible = showStaticProp(quality, kind, distance, !mesh.visible);
          const geometry = detail.far ? far : near;
          if (mesh.geometry !== geometry) mesh.geometry = geometry;
          mesh.castShadow = detail.castShadow;
        }
      }
    },
    pluginIds: () => getPlugins()?.plugins.map(plugin => plugin.id) ?? [],
    syncPlugins() {
      const next = getPlugins()?.has('ocean') ?? false;
      if (next === ocean) return;
      ocean = next;
      for (const mesh of seaMeshes) mesh.visible = !ocean;
    },
    prepareMaterial: patchAtmosphere,
    ...(ctx.services.programs && {
      stage(tile, origin, extension) {
        adapter.mount(tile, origin, extension);
        ctx.services.render?.prepareTile?.(tile.node);
        return ctx.services.programs.prepareWorld(tile.node);
      },
    }),
    warmPrograms() {
      if (!ctx.services.programs) return undefined;
      const group = new THREE.Group();
      const geometry = new THREE.BufferGeometry();
      const add = object => { ctx.services.render?.prepareTile?.(object); group.add(object); };
      const groundPaint = ground?.createTerrainMaterial?.(ctx, { width: 1, height: 1 });
      if (groundPaint) add(new THREE.Mesh(geometry, groundPaint));
      const bareTerrain = ground?.createTerrainMaterial?.(ctx);
      if (bareTerrain) add(new THREE.Mesh(geometry, bareTerrain));
      for (const key of ['gnd.water', 'gnd.sand', 'bld.facade', 'bld.roof.tile', 'bld.roof.flat']) {
        const material = materials[key];
        if (!material) continue;
        patchAtmosphere(material);
        add(new THREE.Mesh(geometry, material));
      }
      const foliage = propModels.jacaranda ?? Object.values(propModels).find(model => model.material?.vertexColors);
      if (foliage) {
        patchAtmosphere(foliage.material);
        const tree = new THREE.InstancedMesh(foliage.geometry, foliage.material, 1);
        tree.setColorAt(0, new THREE.Color(0xffffff));
        add(tree);
      }
      const pending = ctx.services.programs.prepareWorld(group);
      geometry.dispose();
      bareTerrain?.dispose();
      groundPaint?.map.dispose();
      groundPaint?.dispose();
      return pending;
    },
    mount(tile, origin, extension = false) {
      tile.node = new THREE.Group();
      tile.node.userData.tileKey = tile.key;
      tile.node.userData.tileLevel = tile.level;
      tile.node.visible = false;
      tile.node.matrixAutoUpdate = false;
      tile.node.matrixWorldAutoUpdate = false;
      tile.ownedGeometries = new Set();
      tile.landmarkResources = new Set();
      tile.instanced = [];
      tile.instanceMeshes = new Map();
      tile.staticMeshes = [];
      tile.staticProps = [];
      tile.farProps = false;
      tile.seaMeshes = [];
      adapter.position(tile, origin);
      for (const mesh of tile.meshes) addMesh(tile, mesh);
      addInstances(tile, tile.instances);
      if (!extension) {
        addLandmarks(tile);
        adapter.debug(tile);
      }
      if (tile.texture) {
        const at = ctx.profile?.mark();
        ctx.renderer.initTexture?.(tile.texture);
        ctx.profile?.record('tile.textureUpload', at);
      }
    },
    position(tile, origin) {
      const { node, worldRenderBounds } = tile;
      const x = tile.originX - origin.e, z = origin.n - tile.originY;
      if (node.visible && worldRenderBounds) {
        worldRenderBounds.translate(new THREE.Vector3(x - node.position.x, 0, z - node.position.z));
      }
      node.position.set(x, 0, z);
      node.updateMatrix();
      if (node.visible) positionWorld(tile);
    },
    show(tile, visible) {
      if (!tile?.node || tile.node.visible === visible) return;
      tile.node.visible = visible;
      propRevision++;
      if (visible) {
        scene.add(tile.node);
        positionWorld(tile);
        shown.add(tile);
        getPlugins()?.onTileAdded(tile.key, tile.node, tile.payload);
        computeBounds(tile);
      } else {
        shown.delete(tile);
        getPlugins()?.onTileRemoved(tile.key);
        tile.node.removeFromParent();
      }
    },
    extend(tile, addition, staged) {
      const visible = tile.node.visible;
      if (visible) adapter.show(tile, false);
      const { meshes, instances, plugins } = tile.payload;
      meshes.push(...addition.meshes);
      const toMount = [];
      const slots = new Map(instances.map((batch, i) => [instanceBatchKey(batch), i]));
      for (const batch of addition.instances) {
        const index = slots.get(instanceBatchKey(batch));
        if (index === undefined) {
          instances.push(batch);
          if (!staged) toMount.push(batch);
          continue;
        }
        // Match full-build order within the batch: ordinary props, then yard props.
        const base = instances[index];
        const [merged] = mergeTileInstances([batch, base]);
        removeInstanceBatch(tile, base);
        removeInstanceBatch(staged, batch);
        instances[index] = merged;
        toMount.push(merged);
      }
      Object.assign(plugins, addition.plugins);
      if (staged) {
        for (const geometry of staged.ownedGeometries) tile.ownedGeometries.add(geometry);
        tile.instanced.push(...staged.instanced);
        for (const [batch, mesh] of staged.instanceMeshes) tile.instanceMeshes.set(batch, mesh);
        tile.staticProps.push(...staged.staticProps);
        tile.seaMeshes.push(...staged.seaMeshes);
        for (const mesh of staged.staticMeshes) addStatic(tile, mesh);
      } else {
        for (const mesh of addition.meshes) addMesh(tile, mesh);
      }
      addInstances(tile, toMount);
      if (visible) adapter.show(tile, true);
    },
    dispose(tile) {
      adapter.show(tile, false);
      tile.node?.removeFromParent();
      for (const mesh of tile.seaMeshes ?? []) seaMeshes.delete(mesh);
      for (const geometry of tile.ownedGeometries ?? []) geometry.dispose();
      for (const mesh of tile.instanced ?? []) mesh.dispose();
      for (const resource of tile.landmarkResources ?? []) {
        const count = landmarkResources.get(resource) - 1;
        if (count) landmarkResources.set(resource, count);
        else {
          landmarkResources.delete(resource);
          resource.dispose();
        }
      }
      tile.paintedMaterial?.dispose();
      tile.texture?.dispose();
      tile.bitmap?.close();
    },
    close() {
      disconnectTeleport();
      const assets = new Set([...Object.values(materials), ...shared.values(), ...debugColors]);
      for (const { geometry, material } of Object.values(propModels)) {
        assets.add(geometry);
        assets.add(material);
      }
      for (const asset of assets) asset.dispose();
    },
    setDebug(value) { debugOn = value; },
    debug(tile) {
      if (debugOn && !tile.outline) tile.outline = outline(tile);
      if (tile.outline) tile.outline.visible = debugOn;
    },
    problem(key, message) {
      if (warnings.has(message)) return;
      warnings.add(message);
      console.warn('Tile stream:', key, message);
    },
  };
  return adapter;
}
