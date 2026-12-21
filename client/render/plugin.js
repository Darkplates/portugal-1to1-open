import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { createStreetLightGrid } from '../props/street-light-profile.js';
import { AREA_SURFACES, createPavingLightSampler, cullStreetFixtures, isStreetFixture, isStreetSurface, patchStreetPools,
  PAVING_LIGHTS_CHANGED, usesStreetIrradiance } from './night-lighting.js';
import { PhotoMode } from './photo.js';
import { patchWindowDepth } from './window-depth.js';
import { createGloss } from './gloss.js';
import { RenderPipeline } from './pipeline.js';
import { DEPTH_PREPASS_LAYER } from './settings.js';

export function formatTimings({ gpuSupported, passes }) {
  const heading = gpuSupported ? 'Render · GPU ms' : 'Render · CPU submission ms';
  return [heading, ...passes.map(pass => {
    const value = gpuSupported ? pass.gpuMs : pass.cpuMs;
    return `${pass.name}  ${value === null ? '—' : value.toFixed(2)}`;
  })].join('\n');
}

// Meshes whose material describes its depth-only vertex program join the pipeline's depth pre-pass.
function joinPrepass(object) {
  if (object.isMesh && object.material?.depthVertex) object.layers?.enable(DEPTH_PREPASS_LAYER);
}

// three.js draws every plain shadow caster with one shared depth material and looks its program up again each time
// it alternates between single, instanced and tinted instanced meshes. One material per kind keeps the lookups away.
// The pixels are the same: the renderer copies side, wireframe and visibility from the drawn material.
function createDepthKinds(THREE) {
  if (!THREE.MeshDepthMaterial) return () => {};
  const kinds = [false, true].map(() => new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }));
  // Marks them as replaceable by a material that deforms the shadow of its mesh.
  for (const kind of kinds) kind.userData = { plain: true };
  return object => {
    const { material } = object;
    if (!object.isInstancedMesh || object.morphTexture || object.customDepthMaterial || !material ||
        Array.isArray(material) || material.displacementMap || material.alphaTest > 0 || material.clipShadows) return;
    object.customDepthMaterial = kinds[Number(Boolean(object.instanceColor))];
  };
}

function materialsIn(group, visit) {
  const materials = new Set();
  group.traverse(object => {
    visit?.(object);
    if (!object.material) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (material) materials.add(material);
    }
  });
  return materials;
}

export function createRenderPlugin() {
  let pipeline, gloss, photo, service, context, timingPanel, ownsPanel, hudElapsed;
  let eye, localEye, streetNight, splitDepth;
  const attachments = new Map();
  const streetTiles = new Map();
  const references = new Map();
  const permanent = new WeakSet();
  const eventHandlers = [];

  function joinPasses(object) {
    joinPrepass(object);
    splitDepth(object);
  }

  function bindEvent(type, handler) {
    context.events?.addEventListener(type, handler);
    eventHandlers.push([type, handler]);
  }

  function registerMaterial(material) {
    if (material.standIn) registerMaterial(material.standIn);
    permanent.add(material);
    prepareSurface(material);
    pipeline.shadows?.addMaterial(material);
    if (material.depthVertex) pipeline.setPrepass(material.depthVertex);
  }

  function prepareSurface(material) {
    patchWindowDepth(material);
    gloss?.patchMaterial(material);
    if (isStreetSurface(material)) patchStreetPools(material, streetNight);
  }

  function restoreContext() {
    pipeline.restoreContext();
  }

  function draw() {
    const renderCamera = photo?.camera ?? context.camera;
    if (streetTiles.size) cullStreetFixtures(streetTiles, renderCamera, context.settings?.quality, eye, localEye);
    return pipeline.render(renderCamera, photo?.active ? photo.options : null);
  }

  return {
    id: 'render',
    order: 0,
    async init(ctx) {
      if (pipeline) return;
      context = ctx;
      eye = new ctx.THREE.Vector3();
      localEye = new ctx.THREE.Vector3();
      streetNight = ctx.uniforms?.uNight ?? { value: 0 };
      splitDepth = createDepthKinds(ctx.THREE);
      pipeline = new RenderPipeline(ctx, SMAAPass);
      // Before any program compiles: patches the physical shader chunks and shares the gloss/specular uniforms.
      gloss = createGloss(ctx.THREE);
      gloss.apply(pipeline.look);
      // The pipeline switches the reflectance write on for the frames that run the reflections pass.
      pipeline.reflectance = gloss.uniforms.uSsrOn;
      // Profiling builds (?profile=1) expose the pipeline for pass inspection probes.
      if (ctx.profile) globalThis.__renderPipeline = pipeline;
      if (pipeline.hdr) photo = new PhotoMode(ctx, () => {
        if (!draw()) ctx.renderer.render(ctx.scene, photo.camera ?? ctx.camera);
      });
      service = {
        hdr: pipeline.hdr,
        compiledSun: view => view.isPerspectiveCamera && ctx.renderer.shadowMap.type !== ctx.THREE.VSMShadowMap
          ? pipeline.shadows?.findSun() : undefined,
        prepareTile(group) {
          for (const material of materialsIn(group, joinPasses)) registerMaterial(material);
        },
        warmPrograms: () => pipeline.warmPrograms(),
        timings: () => pipeline.timers.snapshot(),
        measureAhead: (name, operation) => pipeline.timers.measureAhead(name, operation),
        setPass: (name, enabled) => pipeline.setPass(name, enabled),
        setToneMapping(name) {
          if (name !== 'agx' && name !== 'aces' && name !== 'filmic') {
            throw new RangeError('Choose Filmic, AgX or ACES');
          }
          pipeline.toneMapping = name;
        },
        setExposureEV(value) {
          if (!Number.isFinite(value)) throw new TypeError('Expected a finite exposure compensation');
          pipeline.exposureEV = Math.min(8, Math.max(-8, value));
        },
        setLook(nameOrObject) {
          const result = pipeline.setLook(nameOrObject);
          gloss.apply(pipeline.look);
          // Read by the building materials (uBldFacadeFx in client/buildings/materials.js).
          if (ctx.uniforms) (ctx.uniforms.uLookWallDetail ??= { value: 2 }).value = pipeline.look.wallDetail;
          return result;
        },
        getLook: () => structuredClone(pipeline.look),
        setLightShafts(provider) {
          if (provider != null && typeof provider !== 'function') throw new TypeError('Expected a light shafts provider');
          pipeline.shaftsProvider = provider;
        },
        resetHistory: () => pipeline.resetHistory(),
        registerMaterial,
        photo: photo ? {
          get active() { return photo.active; },
          get camera() { return photo.camera; },
          setActive: active => photo.setActive(active),
          setOptions: options => photo.setOptions(options),
          capture: () => photo.capture(),
        } : null,
      };
      ctx.services.render = service;
      if (!pipeline.hdr) return;
      for (const material of materialsIn(ctx.scene, joinPasses)) registerMaterial(material);
      ctx.renderer.domElement?.addEventListener?.('webglcontextrestored', restoreContext);
      bindEvent('teleport', () => { photo.setActive(false); pipeline.resetHistory(); });
      bindEvent('qualitychange', () => {
        service.resetHistory();
        pipeline.timers.reset();
      });
      for (const type of ['timechange', 'photomodechange']) bindEvent(type, service.resetHistory);
      const doc = ctx.renderer.domElement?.ownerDocument;
      timingPanel = doc?.querySelector('[data-render-timings]');
      const debug = doc?.getElementById('debug');
      ownsPanel = !timingPanel && Boolean(debug);
      if (ownsPanel) {
        timingPanel = doc.createElement('pre');
        timingPanel.dataset.renderTimings = '';
        timingPanel.style.cssText = 'font:inherit;margin:7px 0 0;white-space:pre-wrap';
        debug.append(timingPanel);
      }
      hudElapsed = Infinity;
    },
    onTileAdded(key, group, payload) {
      if (!pipeline || !group) return;
      this.onTileRemoved(key);
      const fixtures = [];
      const paving = [];
      const receivers = new Set();
      const materials = materialsIn(group, object => {
        joinPrepass(object);
        if (isStreetFixture(object)) fixtures.push(object);
        const geometry = object.geometry;
        if (AREA_SURFACES.has(object.userData?.meshKey) && geometry?.attributes.position) {
          if (!geometry.attributes.aStreetPools && !geometry.attributes.aPavingPool) paving.push(geometry);
          if (usesStreetIrradiance(object.material)) receivers.add(geometry);
        }
      });
      if (fixtures.length) streetTiles.set(key, { group, fixtures });
      if (fixtures.length && paving.length && payload?.instances?.length) {
        const sample = createPavingLightSampler(payload.instances);
        let changed = false;
        for (const geometry of paving) {
          const values = sample(geometry.attributes.position.array);
          if (!values) continue;
          geometry.setAttribute('aPavingPool', new context.THREE.BufferAttribute(values, 1, true));
          changed = true;
        }
        if (changed) group.parent?.dispatchEvent({ type: PAVING_LIGHTS_CHANGED, child: group });
      }
      if (receivers.size) {
        const sample = payload?.instances?.length ? createStreetLightGrid(payload.instances) : undefined;
        // A staged attachment can keep the geometry and change its lamp batches.
        // Sample the current positions and clear any contribution that disappeared.
        for (const geometry of receivers) {
          const { position, aStreetProfiles, aStreetIrradiance } = geometry.attributes;
          const values = sample?.(position.array, Boolean(aStreetProfiles));
          if (!values) {
            if (aStreetIrradiance) geometry.deleteAttribute('aStreetIrradiance');
          } else if (aStreetIrradiance?.array.length === values.length) {
            aStreetIrradiance.array.set(values);
            aStreetIrradiance.needsUpdate = true;
          } else {
            geometry.setAttribute('aStreetIrradiance', new context.THREE.BufferAttribute(values, 3, true));
          }
        }
      }
      for (const material of materials) prepareSurface(material);
      if (!pipeline.hdr) return;
      attachments.set(key, materials);
      for (const material of materials) {
        references.set(material, (references.get(material) ?? 0) + 1);
        pipeline.shadows.addMaterial(material);
      }
    },
    onTileRemoved(key) {
      streetTiles.delete(key);
      const materials = attachments.get(key);
      if (!materials) return;
      attachments.delete(key);
      for (const material of materials) {
        const count = references.get(material) - 1;
        if (count) references.set(material, count);
        else {
          references.delete(material);
          if (!permanent.has(material)) pipeline.shadows.removeMaterial(material);
        }
      }
    },
    update(dt) {
      if (!pipeline) return;
      pipeline.dt = Number.isFinite(dt) ? Math.min(0.25, Math.max(0, dt)) : 0;
      // The ambient hue correction follows the sky: none at night, neutral without direct sun, warm under it.
      gloss?.setDaylight(1 - (context.uniforms?.uNight?.value ?? 0), context.uniforms?.uSunIntensity?.value ?? 0);
      photo?.update(pipeline.dt);
      hudElapsed += pipeline.dt;
    },
    render() {
      if (!pipeline) return false;
      const rendered = draw();
      if (timingPanel && (hudElapsed >= 0.2 || pipeline.dt === 0)) {
        timingPanel.textContent = formatTimings(service.timings());
        hudElapsed = 0;
      }
      return rendered;
    },
    selftest() {
      return { hdr: pipeline?.hdr ?? false, ...pipeline?.timers.snapshot() };
    },
    dispose() {
      if (!pipeline) return;
      for (const [type, handler] of eventHandlers) context.events?.removeEventListener(type, handler);
      eventHandlers.length = 0;
      context.renderer.domElement?.removeEventListener?.('webglcontextrestored', restoreContext);
      if (ownsPanel) timingPanel.remove();
      photo?.dispose();
      pipeline.dispose();
      gloss?.dispose();
      attachments.clear();
      streetTiles.clear();
      references.clear();
      if (context.services.render === service) delete context.services.render;
      context = pipeline = gloss = photo = service = timingPanel = null;
    },
  };
}

export default createRenderPlugin();
