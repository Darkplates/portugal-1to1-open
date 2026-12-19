import { applyRemediosClearance, createLandmark, disposeLandmark, LANDMARKS } from './index.js';
import { createLandmarkBridgeService } from '../../engine/landmarks.js';
import { createBridgeNight } from '../bridge-night.js';
import { fitDamNormals } from './dam-normals.js';
import { damKerbIndices, damsForTile, damWaterIndices, fitDamSurface, fitDamWater } from './dam-sites.js';
import { createCorridorMask, isCorridorSurface } from './w286-corridors.js';

const damMeshes = new Map([
  ['gnd.terrain', 'terrain'], ['fallback.terrain', 'terrain'], ['gnd.bank', 'bank'],
  ['gnd.asphalt', 'road'], ['gnd.sett', 'road'], ['gnd.calcada', 'road'], ['gnd.dirt', 'road'],
]);

function createDamSurfaceHooks(THREE) {
  const pending = new Map();
  function remove(key) {
    for (const restore of pending.get(key) ?? []) restore();
    pending.delete(key);
  }
  return {
    remove,
    add(key, group, payload) {
      remove(key);
      if (!payload || !THREE) return;
      const sites = damsForTile(payload);
      const corridors = payload.plugins?.['landmarks-norte']?.corridors;
      const edits = [];
      applyRemediosClearance(THREE, group, payload, edits);
      if (!sites.length && !corridors?.length) {
        if (edits.length) pending.set(key, edits);
        return;
      }
      const mask = corridors?.length && createCorridorMask(corridors);
      for (const mesh of group.children) {
        const meshKey = mesh.userData.meshKey, kind = damMeshes.get(meshKey);
        const cut = meshKey === 'gnd.water' ? damWaterIndices : meshKey === 'gnd.kerb' ? damKerbIndices : null;
        const { geometry } = mesh;
        if (mask && isCorridorSurface(meshKey) && geometry?.index?.array) {
          const index = geometry.index, position = geometry.getAttribute('position');
          const retained = position && mask(meshKey, position.array, index.array, geometry.boundingBox,
            meshKey === 'gnd.kerb' ? geometry.getAttribute('aGroundStyle')?.array : undefined);
          if (retained && retained !== index.array) {
            const adjusted = new THREE.BufferAttribute(retained, 1);
            geometry.setIndex(adjusted);
            edits.push(() => { if (geometry.index === adjusted) geometry.setIndex(index); });
          }
        }
        if (!sites.length || !kind && !cut) continue;
        const position = geometry?.getAttribute('position');
        if (!position) continue;
        if (cut) {
          const index = geometry.index;
          if (!index?.array) continue;
          let indices = index.array;
          for (const site of sites) indices = cut(site, payload, position.array, indices);
          if (indices !== index.array) {
            const adjusted = new THREE.BufferAttribute(indices, 1);
            geometry.setIndex(adjusted);
            edits.push(() => { if (geometry.index === adjusted) geometry.setIndex(index); });
          }
          if (meshKey === 'gnd.water') {
            let positions = position.array;
            for (const site of sites) positions = fitDamWater(site, payload, positions);
            if (positions !== position.array) {
              const adjusted = new THREE.BufferAttribute(positions, 3);
              geometry.setAttribute('position', adjusted);
              geometry.boundingBox = geometry.boundingSphere = null;
              edits.push(() => {
                if (geometry.getAttribute('position') !== adjusted) return;
                geometry.setAttribute('position', position);
                geometry.boundingBox = geometry.boundingSphere = null;
              });
            }
          }
          continue;
        }
        const normal = geometry.getAttribute('normal'), indices = geometry.index?.array;
        if (!normal || !indices) continue;
        let positions = position.array;
        for (const site of sites) positions = fitDamSurface(site, payload, positions, kind);
        if (positions === position.array) continue;
        const adjusted = new THREE.BufferAttribute(positions, 3);
        const normals = fitDamNormals(position.array, positions, indices, normal.array);
        geometry.setAttribute('position', adjusted);
        geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3, normal.normalized));
        geometry.boundingBox = geometry.boundingSphere = null;
        edits.push(() => {
          if (geometry.getAttribute('position') !== adjusted) return;
          geometry.setAttribute('position', position);
          geometry.setAttribute('normal', normal);
          geometry.boundingBox = geometry.boundingSphere = null;
        });
      }
      if (edits.length) pending.set(key, edits);
    },
    dispose() {
      for (const key of pending.keys()) remove(key);
    },
  };
}

let service, restoreGround, damSurfaces, bridgeNight;
export default {
  id: 'landmarks-norte',
  order: 70,
  init(ctx) {
    damSurfaces = createDamSurfaceHooks(ctx.THREE);
    service = createLandmarkBridgeService();
    bridgeNight = createBridgeNight(ctx);
    ctx.services.landmarks = service;
    const { world, player } = ctx;
    const original = world?.ground;
    const ownGround = world && Object.getOwnPropertyDescriptor(world, 'ground');
    const ground = original && function (e, n) {
      const terrain = original.call(this, e, n);
      return service.deckGround(this.zone, e, n, player.h, terrain, player.mode) ?? terrain;
    };
    if (ground) world.ground = ground;
    restoreGround = () => {
      if (ground && world.ground === ground) {
        if (ownGround) Object.defineProperty(world, 'ground', ownGround);
        else delete world.ground;
      }
      if (ctx.services.landmarks === service) delete ctx.services.landmarks;
    };
  },
  onTileAdded(key, group, payload) {
    service.onTileAdded(key, group, payload);
    bridgeNight?.add(key, group);
    damSurfaces.add(key, group, payload);
  },
  onTileRemoved(key) {
    damSurfaces.remove(key);
    service.onTileRemoved(key);
    bridgeNight?.remove(key);
  },
  update() {
    bridgeNight?.update();
  },
  dispose() {
    restoreGround?.();
    service?.dispose();
    damSurfaces?.dispose();
    bridgeNight?.dispose();
    restoreGround = service = damSurfaces = bridgeNight = undefined;
  },
  selftest(ctx) {
    let built = 0;
    for (const { id } of LANDMARKS) {
      const object = createLandmark(id, ctx);
      if (object.children.length) built++;
      disposeLandmark(object);
    }
    return { ok: built === LANDMARKS.length, built };
  },
};
