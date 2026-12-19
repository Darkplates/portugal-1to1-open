import { project, tileOf } from '../../../shared/geo.js';
import { LANDMARKS, createLandmark, disposeLandmark } from './index.js';
import { retainRegionalTextures } from './materials.js';
import { cutTerrainApertures, tileApertures } from './w233-apertures.js';

const openings = new Map();
const apertureCuts = new WeakMap();
const sintra = LANDMARKS.find(({ id }) => id === 'palacio-nacional-de-sintra');
const [palaceE, palaceN] = project(0, sintra.lon, sintra.lat);
const sintraNear = '0/0/' + tileOf(0, palaceE, palaceN).join('/');
const sintraParent = '0/1/' + tileOf(1, palaceE, palaceN).join('/');
let renderContext, sintraFallback, sintraNearVisible = false;
let releaseTextures;

function cachedCut(original, apertures) {
  if (apertureCuts.has(original)) return apertureCuts.get(original);
  const cut = cutTerrainApertures(renderContext.THREE, original, apertures);
  apertureCuts.set(original, cut);
  function dispose() {
    original.removeEventListener('dispose', dispose);
    apertureCuts.delete(original);
    cut?.dispose();
  }
  original.addEventListener('dispose', dispose);
  return cut;
}

function addSintraFallback(group, payload) {
  const model = createLandmark(sintra.id, { ...renderContext, groundZ: sintra.groundM }, 2);
  model.position.set(palaceE - payload.originX, sintra.groundM, payload.originY - palaceN);
  model.rotation.y = -sintra.rotationDeg * Math.PI / 180;
  model.visible = !sintraNearVisible;
  model.traverse(child => {
    if (!child.isMesh) return;
    child.castShadow = false;
    renderContext.services?.sky?.patchMaterial?.(child.material);
  });
  group.add(model);
  sintraFallback = model;
}

function removeTile(key) {
  if (key === sintraNear) {
    sintraNearVisible = false;
    if (sintraFallback) sintraFallback.visible = true;
  }
  if (key === sintraParent && sintraFallback) {
    sintraFallback.parent?.remove(sintraFallback);
    disposeLandmark(sintraFallback);
    sintraFallback = undefined;
  }
  removeOpenings(key);
}

function removeOpenings(key) {
  for (const { mesh, original, cut } of openings.get(key) ?? []) {
    if (mesh.geometry === cut) mesh.geometry = original;
  }
  openings.delete(key);
}

// The engine's landmark adapter owns model placement and tile disposal.
export default {
  id: 'landmarks-lisboa',
  order: 70,
  init(ctx) {
    renderContext = ctx;
    releaseTextures = retainRegionalTextures(ctx.THREE);
  },
  onTileAdded(key, group, payload) {
    if (key === sintraNear) {
      sintraNearVisible = true;
      if (sintraFallback) sintraFallback.visible = false;
    }
    if (key === sintraParent && !payload.sea) {
      removeTile(key);
      addSintraFallback(group, payload);
    }
    const apertures = tileApertures(payload);
    if (!apertures.length) return;
    const changed = [];
    group.traverse(mesh => {
      if (mesh.userData.meshKey !== 'gnd.terrain') return;
      const original = mesh.geometry;
      const cut = cachedCut(original, apertures);
      if (!cut) return;
      changed.push({ mesh, original, cut });
      mesh.geometry = cut;
    });
    if (changed.length) openings.set(key, changed);
  },
  onTileRemoved: removeTile,
  dispose() {
    removeTile(sintraNear);
    removeTile(sintraParent);
    for (const key of openings.keys()) removeOpenings(key);
    releaseTextures?.();
    releaseTextures = undefined;
    renderContext = undefined;
  },
  selftest(ctx) {
    const tiles = new Set(LANDMARKS.map(item => tileOf(0, ...project(0, item.lon, item.lat)).join('/')));
    const models = ['basilica-da-estrela', 'estadio-da-luz', 'quinta-da-regaleira',
      'pavilhao-de-portugal', 'telecabine-lisboa', 'castelo-de-sesimbra'];
    for (const id of models) {
      const root = createLandmark(id, ctx);
      try {
        const bounds = new ctx.THREE.Box3().setFromObject(root);
        if (bounds.isEmpty() || ![...bounds.min.toArray(), ...bounds.max.toArray()].every(Number.isFinite)) {
          throw new Error('Invalid model bounds for ' + id);
        }
      } finally {
        disposeLandmark(root);
      }
    }
    return { ok: true, entries: LANDMARKS.length, anchorTiles: tiles.size, modelChecks: models.length };
  },
};
