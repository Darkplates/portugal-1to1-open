import * as heritage from './heritage-details.js';
import * as details from './national-details.js';
import { LANDMARKS } from './registry.js';
import { ModelBuilder } from './geometry.js';
import { civilDetails } from './civil-details.js';
import { makeMaterials } from './materials.js';
import { monumentNight } from './monument-night.js';
import { addFatimaPaving } from './fatima-paving.js';
import * as lisbon from './lisbon.js';
import * as bridges from './bridges.js';
import * as porto from './porto.js';
import * as country from './country.js';

import { suspensionDetails, cableStayDetails, doubleDeckDetails, arrabidaDetails } from './bridge-details.js';
import { arcadeDetails } from './alcantara-aqueduct.js';
import { rangeDetails } from './convent.js';
import { rosaryDetails } from './fatima-sanctuary.js';

const MODELS = new Map([
  ['torre-de-belem', [lisbon.belem, ['lioz', 'marble', 'dark'], [180, 520], heritage.belemGallery]],
  ['mosteiro-dos-jeronimos', [lisbon.jeronimos, ['lioz', 'marble', 'tile', 'dark'], [300, 800], details.monastery]],
  ['padrao-dos-descobrimentos', [lisbon.descobrimentos, ['lioz', 'marble', 'dark'], [160, 420], details.shields]],
  ['ponte-25-de-abril', [bridges.april25, bridges.APRIL25_PALETTE, [820, 1450], suspensionDetails]],
  ['cristo-rei', [lisbon.cristoRei, ['white', 'concrete', 'dark'], [400, 1500], details.pedestal]],
  ['elevador-de-santa-justa', [lisbon.santaJusta, ['granite', 'iron', 'glass'], [125, 320], lisbon.liftDetails]],
  ['arco-da-rua-augusta', [lisbon.ruaAugusta, ['lioz', 'marble', 'dark'], [120, 350]]],
  ['se-de-lisboa', [lisbon.lisbonCathedral, ['lioz', 'marble', 'dark', 'tile'], [190, 520]]],
  ['aqueduto-das-aguas-livres', [bridges.aqueduct, ['sandstone', 'granite', 'lioz'], [580, 930], arcadeDetails]],
  ['ponte-vasco-da-gama', [bridges.vascoBridge, ['concrete', 'cable'], [540, 940], cableStayDetails]],
  ['torre-vasco-da-gama', [lisbon.vascoTower, ['white', 'glass', 'cable'], [400, 1050]]],
  ['monumento-a-luis-de-camoes', [lisbon.camoes, ['granite', 'lioz', 'bronze'], [90, 230], heritage.poet]],
  ['torre-dos-clerigos', [porto.clerigos, ['granite', 'marble', 'dark', 'iron'], [180, 480], details.campanile]],
  ['ponte-dom-luis-i', [bridges.domLuis, ['granite', 'iron'], [340, 650], doubleDeckDetails]],
  ['ponte-da-arrabida', [bridges.arrabida, ['concrete', 'iron'], [390, 750], arrabidaDetails]],
  ['se-do-porto', [porto.portoCathedral, ['granite', 'marble', 'dark', 'tile'], [190, 520]]],
  ['casa-da-musica', [porto.casaDaMusica, ['concrete', 'glass', 'dark'], [190, 520]]],
  ['palacio-da-pena', [country.pena, ['granite', 'yellow', 'penaRed', 'azulejo'], [350, 950], heritage.penaClock]],
  ['castelo-dos-mouros', [country.mouros, ['granite', 'mourosGranite', 'sandstone', 'dark'], [250, 700], heritage.ramparts]],
  ['convento-de-cristo-charola', [country.charola, ['sandstone', 'marble', 'dark', 'tile'], [180, 520], heritage.rotunda]],
  ['convento-de-cristo', [country.convent, ['limestone', 'weatheredLimestone', 'tile', 'dark'], [250, 700], rangeDetails]],
  ['mosteiro-da-batalha', [country.batalha, ['limestone', 'weatheredLimestone', 'tile', 'dark'], [250, 700], details.westPortal]],
  ['templo-romano-de-evora', [country.evoraTemple, ['granite', 'marble'], [140, 370], heritage.temple]],
  ['torre-da-universidade-de-coimbra', [country.coimbraTower, ['lioz', 'marble', 'dark', 'bronze'], [160, 460], heritage.university]],
  ['bom-jesus-do-monte', [country.bomJesus, ['granite', 'white', 'dark'], [260, 620], details.fountains]],
  ['basilica-do-bom-jesus', [country.basilicaBomJesus, ['granite', 'white', 'tile', 'dark'], [220, 650], details.bells]],
  ['basilica-de-fatima', [country.fatima, ['marble', 'tile', 'glass', 'gold'], [240, 680], rosaryDetails]],
  ['castelo-de-guimaraes', [country.guimaraes, ['granite', 'sandstone', 'dark'], [190, 520]]],
  ['farol-do-cabo-de-sao-vicente', [country.lighthouse, ['white', 'granite', 'lighthouseRed', 'glass'], [180, 580], details.gallery]],
]);

const RECORDS = new Map(LANDMARKS.map(record => [record.id, record]));
// Only these sites use the pale river limestone and saturated ridge render.
// Material instances belong to a single root, texture leases remain shared.
const SITE_COLOURS = {
  'torre-de-belem': { lioz: 0xfff3d9, marble: 0xfffbea, dark: 0x403931 },
  'palacio-da-pena': { yellow: 0xffbd20, penaRed: 0xd5432c, granite: 0x78797e },
};
const QUALITY_LOD_SCALE = { low: .60, medium: .80, high: 1, ultra: 1.10 };
const LEVEL_NAMES = ['Near', 'Middle', 'Far'];
const roots = new WeakMap();
const lodClasses = new WeakMap();
const idleModels = new Set();
let idleRequest;

function scheduleLevel() {
  if (idleRequest !== undefined || !idleModels.size || typeof globalThis.requestIdleCallback !== 'function') return;
  idleRequest = globalThis.requestIdleCallback(deadline => {
    idleRequest = undefined;
    const state = idleModels.values().next().value;
    try {
      if (state) {
        idleModels.delete(state);
        state.buildNext(deadline);
      }
    } finally {
      scheduleLevel();
    }
  });
}

function cancelLevels(state) {
  idleModels.delete(state);
  if (!idleModels.size && idleRequest !== undefined) {
    globalThis.cancelIdleCallback(idleRequest);
    idleRequest = undefined;
  }
}

function lazyLOD(THREE) {
  if (!lodClasses.has(THREE.LOD)) {
    class LandmarkLOD extends THREE.LOD {
      update(camera) {
        const state = roots.get(this);
        if (state?.disposed) return;
        if (state?.firstUpdate) {
          // A camera move between staging and the first frame uses the same
          // initial thresholds as the eager LOD, before hysteresis has history.
          this.levels[state.active].object.visible = false;
          this.levels[0].object.visible = true;
          state.firstUpdate = false;
        }
        super.update(camera);
        if (!state) return;
        state.active = super.getCurrentLevel();
        state.ensure(state.active);
      }

      getCurrentLevel() {
        return roots.get(this)?.active ?? super.getCurrentLevel();
      }
    }
    lodClasses.set(THREE.LOD, LandmarkLOD);
  }
  return new (lodClasses.get(THREE.LOD))();
}

function mountDistance(ctx) {
  if (Number.isFinite(ctx.landmarkDistance)) return Math.max(0, ctx.landmarkDistance);
  const { camera, origin, e, n, groundZ } = ctx;
  if (!camera || !origin || ![e, n, groundZ].every(Number.isFinite)) return 0;
  const { x, y, z } = camera.position;
  return Math.hypot(x - (e - origin.e), y - groundZ, z - (origin.n - n)) / (camera.zoom ?? 1);
}

function createLOD(THREE, record, distances, makeLevel, ctx, streamed) {
  const root = lazyLOD(THREE);
  root.name = record.name;
  const scale = QUALITY_LOD_SCALE[ctx.settings?.quality] ?? 1;
  const thresholds = [0, ...distances.map(distance => distance * scale)];
  const distance = mountDistance(ctx);
  const built = new Map();
  const state = {
    active: distance >= thresholds[2] ? 2 : distance >= thresholds[1] ? 1 : 0,
    firstUpdate: true,
    built,
    ensure(detail) {
      if (this.disposed || built.has(detail)) return;
      const level = makeLevel(detail);
      const slot = root.levels[detail].object;
      if (streamed && built.size) {
        const prepared = new Set();
        level.traverse(mesh => {
          if (!mesh.isMesh) return;
          mesh.userData.meshKey = 'landmark';
          mesh.castShadow = mesh.receiveShadow = true;
          if (prepared.has(mesh.material)) return;
          prepared.add(mesh.material);
          ctx.services?.sky?.patchMaterial?.(mesh.material);
        });
        ctx.services?.render?.prepareTile?.(level);
      }
      slot.add(level);
      // WebGLRenderer selects the LOD after updating the scene matrices.
      if (root.matrixWorld) slot.updateMatrixWorld(true);
      built.set(detail, level);
      if (built.size === thresholds.length) cancelLevels(this);
    },
    buildNext(deadline) {
      const pending = [this.active - 1, this.active + 1, this.active - 2, this.active + 2]
        .find(detail => detail >= 0 && detail < thresholds.length && !built.has(detail));
      if (pending === undefined) return;
      // Builders are synchronous. Start at most one tier per idle callback,
      // and reserve more of the deadline for the expensive near tier.
      if (deadline.timeRemaining() >= (pending === 0 ? 12 : 4)) this.ensure(pending);
      if (built.size < thresholds.length) idleModels.add(this);
    },
  };
  roots.set(root, state);
  for (const [detail, threshold] of thresholds.entries()) {
    const slot = new THREE.Group();
    slot.name = LEVEL_NAMES[detail];
    slot.visible = detail === state.active;
    root.addLevel(slot, threshold, detail === 0 ? 0 : .10);
  }
  state.ensure(state.active);
  if (typeof globalThis.requestIdleCallback === 'function') {
    idleModels.add(state);
    scheduleLevel();
  }
  return root;
}

/** Build an unrotated model in local metres. The caller places and rotates the root. */
export function createLandmark(id, ctx) {
  const definition = MODELS.get(id);
  const record = RECORDS.get(id);
  if (!definition || !record) throw new RangeError('Unknown landmark: ' + id);
  const { THREE } = ctx;
  const [build, palette, distances, decorate] = definition;
  const materials = makeMaterials(THREE, palette, ctx.uniforms?.uNight, {
    monument: monumentNight(record, ctx.settings),
    reach: Math.max(10, Math.min(24, record.heightM * 0.36)),
    sharedMaps: true,
  });
  for (const [key, colour] of Object.entries(SITE_COLOURS[id] ?? {})) {
    materials[key].color.setHex(colour);
  }
  function makeLevel(detail) {
    const builder = new ModelBuilder(THREE, materials, record.name, record.radius);
    build(builder, detail, ctx);
    if (detail < 2) decorate?.(builder, detail);
    civilDetails.get(id)?.(builder, detail);
    return builder.finish();
  }
  const streamed = Number.isFinite(ctx.e) && Number.isFinite(ctx.n) && Boolean(ctx.world);
  let object;
  try {
    object = distances ? createLOD(THREE, record, distances, makeLevel, ctx, streamed) : makeLevel(0);
    let state = roots.get(object);
    if (!state) roots.set(object, state = {});
    state.materials = Object.values(materials);
    if (id === 'basilica-de-fatima') addFatimaPaving(THREE, object, materials, Number.isFinite(ctx.groundZ));
    if (streamed) trackTileDisposal(object, state);
  } catch (error) {
    if (object) disposeLandmark(object);
    else for (const material of Object.values(materials)) material.dispose();
    throw error;
  }
  object.userData.landmark = id;
  return object;
}

function meshResources(object, geometries, materials, disposeInstances) {
  object.traverse(mesh => {
    if (!mesh.isMesh) return;
    if (disposeInstances && mesh.isInstancedMesh) mesh.dispose();
    geometries.add(mesh.geometry);
    if (materials) for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(material);
  });
}

function stopLevels(state) {
  state.disposed = true;
  cancelLevels(state);
  state.untrack?.();
}

function trackTileDisposal(root, state) {
  const initialLevel = state.built?.get(state.active);
  const initialMaterials = new Set(), initialGeometries = new Set();
  meshResources(root, initialGeometries, initialMaterials, false);
  // The adapter collects resources once, when mounting the tile. Use the dispose
  // event of an initial model geometry to release levels added after that sweep.
  const anchor = [...initialGeometries].find(geometry => geometry.addEventListener);
  if (!anchor) return;
  const evict = () => {
    stopLevels(state);
    const lateGeometries = new Set();
    for (const level of state.built?.values() ?? []) {
      if (level !== initialLevel) meshResources(level, lateGeometries, null, true);
    }
    for (const geometry of lateGeometries) if (!initialGeometries.has(geometry)) geometry.dispose();
    for (const material of state.materials) if (!initialMaterials.has(material)) material.dispose();
  };
  anchor.addEventListener('dispose', evict);
  state.untrack = () => anchor.removeEventListener('dispose', evict);
}

/** Materialize all tiers for offline geometry audits and callers that need their bounds. */
export function prepareLandmarkLevels(object) {
  const state = roots.get(object);
  if (state?.ensure) for (let detail = 0; detail < object.levels.length; detail++) state.ensure(detail);
  return object;
}

/** Release GPU resources owned by one root previously created by createLandmark. */
export function disposeLandmark(object) {
  const state = roots.get(object);
  if (state?.disposed) return;
  if (state) stopLevels(state);
  const geometries = new Set(), materials = new Set(), textures = new Set();
  meshResources(object, geometries, materials, true);
  for (const material of state?.materials ?? []) materials.add(material);
  for (const material of materials) if (material?.map) textures.add(material.map);
  geometries.forEach(geometry => geometry.dispose());
  materials.forEach(material => material?.dispose());
  textures.forEach(texture => texture.dispose());
}
