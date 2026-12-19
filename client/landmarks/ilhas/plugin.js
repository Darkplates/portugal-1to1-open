import { seatBuilding } from './building-seating.js';
import { createLandmark, disposeLandmark, LANDMARKS } from './index.js';
import { replacementId } from './registry.js';
import { PICO_PLANTS, PICO_WALL } from './pico-geometry.js';
import { createLajidoMaterial, createPicoPlants, createPicoWall, picoLeafCover } from './pico-materials.js';
import { terrainSampler } from '../../ground/terrain.js';
import { isRunwayTile } from './madeira-tiles.js';
import { seatArieiro } from './arieiro-seating.js';
import { applySummitSurface } from './summit-terrain.js';

const service = Object.freeze({ entries: LANDMARKS, createLandmark, disposeLandmark, replacementId });
let context, plants, wall, unregister = [], lastSeasonHour;
const overlays = new Map();
const summitSurfaces = new Map();
let runwayGround;
const pendingRunwayShore = new WeakSet();

function settleRunwayShore(ctx, group, payload, { runwaySubgrade, capRunwayShore }) {
  const { n, heights } = payload.terrain;
  const lowered = runwaySubgrade(payload, payload.size, n, heights);
  if (lowered === heights) return;
  const sample = terrainSampler({ ...payload, terrain: { n, heights: lowered } });
  const { THREE } = ctx;
  const gradient = [0, 0];
  for (const mesh of group.children) {
    const key = mesh.userData.meshKey;
    if (key !== 'gnd.terrain' && !key?.startsWith('landscape.cliff.')) continue;
    const { geometry } = mesh;
    const position = geometry.getAttribute('position');
    const adjusted = capRunwayShore(payload, position.array, sample);
    if (adjusted === position.array) continue;
    const normals = geometry.getAttribute('normal').array.slice();
    for (let i = 0; i < adjusted.length; i += 3) {
      const before = position.array[i + 1], after = adjusted[i + 1];
      if (before === after) continue;
      const cap = sample(adjusted[i], -adjusted[i + 2], gradient) + .06;
      const weight = Math.min(1, (before - after) / (before - cap));
      const scale = weight / Math.hypot(gradient[0], gradient[1], 1);
      const x = normals[i] * (1 - weight) - gradient[0] * scale;
      const y = normals[i + 1] * (1 - weight) + scale;
      const z = normals[i + 2] * (1 - weight) + gradient[1] * scale;
      const length = Math.hypot(x, y, z) || 1;
      normals[i] = x / length; normals[i + 1] = y / length; normals[i + 2] = z / length;
    }
    geometry.setAttribute('position', new THREE.BufferAttribute(adjusted, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.boundingBox = null;
    geometry.boundingSphere = null;
  }
}

function adjustRunwayShore(ctx, group, payload) {
  if (!isRunwayTile(payload) || !payload.terrain ||
      !group.children.some(mesh => mesh.userData.meshKey?.startsWith('landscape.cliff.'))) return;
  if (runwayGround) {
    settleRunwayShore(ctx, group, payload, runwayGround);
  } else if (!pendingRunwayShore.has(group)) {
    pendingRunwayShore.add(group);
    import('../../ground/madeira-landmarks.js').then(module => {
      runwayGround = module;
      if (context === ctx && group.visible) settleRunwayShore(ctx, group, payload, module);
    }).catch(error => console.warn('Madeira runway shore:', error)).finally(() => pendingRunwayShore.delete(group));
  }
}

function removeOverlay(key) {
  const overlay = overlays.get(key);
  if (!overlay) return;
  overlays.delete(key);
  overlay.mesh.removeFromParent();
  overlay.mesh.material.dispose();
  overlay.mask.dispose();
}

function removeTile(key) {
  removeOverlay(key);
  summitSurfaces.get(key)?.();
  summitSurfaces.delete(key);
}

export default {
  id: 'landmarks-ilhas',
  order: 70,
  init(ctx) {
    context = ctx;
    ctx.services['landmarks-ilhas'] = service;
    wall = createPicoWall(ctx.THREE);
    plants = createPicoPlants(ctx.THREE);
    const materials = ctx.services.materials;
    if (materials) unregister = [materials.register(PICO_WALL, wall), materials.register(PICO_PLANTS, plants)];
    lastSeasonHour = undefined;
  },
  onTileAdded(key, group, payload) {
    removeTile(key);
    adjustRunwayShore(context, group, payload);
    const releaseSummit = applySummitSurface(context, group, payload);
    if (releaseSummit) summitSurfaces.set(key, releaseSummit);
    const island = payload?.plugins?.['landmarks-ilhas'];
    for (const root of group.children) {
      if (root.userData.awaitBuildingClaim) {
        root.visible = island?.claims?.includes(root.userData.landmark) ?? false;
      }
      if (root.userData.furnasLOD || root.userData.landmark === 'baia-de-machico') root.traverse(object => {
        if (object.userData.furnasSteam || object.userData.terrainSurface) object.castShadow = false;
      });
      if (root.children?.[0]?.userData?.foundation && payload?.terrain) seatBuilding(root,payload,context.world);
      if (root.userData.seatArieiro && payload?.terrain) {
        const terrain = group.children.find(child => child.userData.meshKey === 'gnd.terrain')?.geometry;
        if (terrain) seatArieiro(root, payload, {
          position: terrain.attributes.position.array, index: terrain.index?.array,
        });
      }
      if (!root.userData.seatFumaroles || !payload?.terrain) continue;
      const sample = terrainSampler(payload);
      const rotation = root.rotation.y, c = Math.cos(rotation), s = Math.sin(rotation);
      root.userData.seatFumaroles((x, z) => {
        const e = root.position.x + c * x + s * z;
        const n = -root.position.z + s * x - c * z;
        const height = e >= 0 && n >= 0 && e <= payload.size && n <= payload.size
          ? sample(e, n)
          : context.world?.sampleGround(payload.originX + e, payload.originY + n);
        return Number.isFinite(height) ? height - root.position.y : undefined;
      });
    }
    const pico = island?.pico;
    if (!pico?.mask.length || !pico.mask.some((value, i) => i % 2 === 0 && value)) return;
    const terrain = group.children.find(child => child.userData.meshKey === 'gnd.terrain');
    if (!terrain) return;
    const { THREE, services } = context;
    const mask = new THREE.DataTexture(pico.mask, pico.side, pico.side, THREE.RGFormat, THREE.UnsignedByteType);
    mask.minFilter = mask.magFilter = THREE.LinearFilter;
    mask.needsUpdate = true;
    const material = createLajidoMaterial(THREE, mask, payload.size);
    services.sky?.patchMaterial?.(material);
    // The overlay borrows the live geometry. It honours terrain cuts and is
    // detached without disposing the geometry when the tile leaves the scene.
    const mesh = new THREE.Mesh(terrain.geometry, material);
    mesh.userData.meshKey = 'landmarks-ilhas.lajido';
    mesh.receiveShadow = true;
    group.add(mesh);
    overlays.set(key, { mesh, terrain, mask });
  },
  onTileRemoved: removeTile,
  update() {
    const date = context.settings?.date;
    const hour = Number.isFinite(date?.getTime()) ? Math.floor(+date / 3_600_000) : null;
    if (hour !== lastSeasonHour) {
      lastSeasonHour = hour;
      plants.userData.picoSeason.value = picoLeafCover(date);
    }
    for (const { mesh, terrain } of overlays.values()) mesh.geometry = terrain.geometry;
  },
  selftest(ctx) {
    let triangles = 0;
    const samples = ['se-do-funchal', 'portas-da-cidade', 'vulcao-dos-capelinhos'];
    for (const id of samples) {
      const object = createLandmark(id, ctx);
      try {
        object.traverse(mesh => {
          if (!mesh.isMesh) return;
          const count = mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count;
          triangles += count / 3 * (mesh.count ?? 1);
        });
      } finally {
        disposeLandmark(object);
      }
    }
    return { ok: LANDMARKS.length >= 35 && triangles > 0, landmarks: LANDMARKS.length, samples: samples.length, triangles };
  },
  dispose() {
    for (const key of overlays.keys()) removeOverlay(key);
    for (const key of summitSurfaces.keys()) removeTile(key);
    for (const release of unregister) release();
    unregister = [];
    wall?.dispose();
    plants?.dispose();
    if (context?.services['landmarks-ilhas'] === service) delete context.services['landmarks-ilhas'];
    context = undefined;
  },
};
