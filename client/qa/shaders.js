import * as THREE from 'three';
import { createBuildingMaterials } from '../buildings/materials.js';
import { Character } from '../characters/model.js';
import { createModels as createDecorModels } from '../decor/models.js';
import { loadLandmarkSources } from '../engine/landmarks.js';
import { tileKey } from '../engine/lod.js';
import { Multiplayer } from '../engine/multiplayer.js';
import { FloatingOrigin } from '../engine/origin.js';
import { Player } from '../engine/player.js';
import { createMaterialRegistry, createUniforms, drawFrame, loadPlugins } from '../engine/plugins.js';
import { createTileAdapter } from '../engine/render.js';
import { createClock, QUALITY, TILE_BUDGET_MB } from '../engine/settings.js';
import { createSky } from '../engine/sky.js';
import { localTimeToUtc, timeZoneFor } from '../engine/solar.js';
import { World } from '../engine/world.js';
import { paintGroundTexture } from '../ground/build.js';
import { createGroundMaterials } from '../ground/materials.js';
import { makePreviewTile } from '../ground/preview-tile.js';
import { build as buildLandscape } from '../landscape/build.js';
import { LifeModels } from '../life/models.js';
import { VEHICLES } from '../life/simulation.js';
import { CONSISTS } from '../life/transit.js';
import { build as buildOcean } from '../ocean/build.js';
import { PLUGIN_IDS } from '../plugins.js';
import { CAR_MODELS } from '../props/catalog.js';
import { createPropModels } from '../props/models.js';
import { project, unproject, zoneForLonLat } from '../../shared/geo.js';
import { watchPrograms } from './diagnostics.js';
import { fixtureMeshes, indexMeshFixtures, landscapeModelFixture } from './fixtures.js';
import { disposeProbe, enumerateObjects, tinyProbe, trackRegistry } from './probes.js';

const DAY = '2026-06-21';
const TIMES = { day: 15, night: 1 };
const LANDMARK_SOURCES = ['national', ...PLUGIN_IDS.filter(id => id.startsWith('landmarks-'))];
const nextTurn = () => new Promise(resolve => setTimeout(resolve, 0));
const matrix = new THREE.Matrix4().makeTranslation(102, 8, -242).toArray();
const instance = new Float32Array(matrix);

function baseCatalogue(ctx) {
  const materials = { ...createGroundMaterials(ctx), ...createBuildingMaterials(ctx) };
  const keys = Object.keys(materials);
  for (const material of Object.values(materials)) material.dispose();
  return keys;
}

function modelCollection(models) {
  const root = new THREE.Group();
  for (const [name, { geometry, material, instanceColor }] of models) {
    const mesh = new THREE.InstancedMesh(geometry, material, 1);
    mesh.name = name;
    mesh.setMatrixAt(0, new THREE.Matrix4());
    if (instanceColor) mesh.setColorAt(0, new THREE.Color(0xffffff));
    mesh.receiveShadow = true;
    root.add(mesh);
  }
  return root;
}

function decorFixture() {
  const models = createDecorModels(THREE);
  const batches = Object.keys(models).map(model => ({
    model, matrices: instance, colors: new Uint8Array([221, 193, 148]),
  }));
  for (const geometry of new Set(Object.values(models))) geometry.dispose();
  return {
    batches, draws: batches.length + 1,
    labels: [{ x: 104, y: 242, h: 10, yaw: 0, w: 1, height: 0.3, title: 'Shader QA', subtitle: 'Lisboa', theme: 'street' }],
  };
}

async function setup(ctx, quality, warn) {
  let runtime;
  const registration = trackRegistry(ctx.services.materials);
  const expected = baseCatalogue(ctx);
  const adapter = await createTileAdapter(ctx, true, () => runtime);
  const world = ctx.world = new World({ adapter, origin: ctx.origin, mock: true, quality,
    maxBytes: TILE_BUDGET_MB[quality] * 1024 ** 2,
    createPool: () => ({ pending: 0, close() {} }) });
  const ground = makePreviewTile();
  const e = ground.originX + 100, n = ground.originY + 235;
  ctx.player.teleport(0, e, n);
  Object.assign(ctx.player, { h: 8, spawning: false });
  world.rebase(e, n, true);
  ctx.camera.position.set(0, 10, 8);
  ctx.camera.lookAt(0, 9, -35);
  ctx.camera.updateMatrixWorld();
  runtime = await loadPlugins(ctx, { warn });
  adapter.syncPlugins();

  const fixtures = indexMeshFixtures(fixtureMeshes(quality));
  const meshes = [...fixtures.values()].flatMap(layouts => [...layouts.values()]);
  const key = tileKey(ground.zone, ground.level, ground.x, ground.y);
  const data = {
    landscape: buildLandscape(ground, { quality }).data,
    decor: decorFixture(),
    ocean: buildOcean(ground, { quality }).data,
  };
  const bitmap = await paintGroundTexture(ground, 64);
  const payload = { ...ground, key, meshes, bitmap, instances: [], plugins: data };
  const tile = { ...payload, payload };
  adapter.setDebug(true);
  adapter.mount(tile, ctx.origin);
  adapter.setDebug(false);
  adapter.show(tile, true);

  // The unpainted terrain and the painted, landscape-patched terrain are
  // separate program variants. Leave the mask on the real painted tile.
  const plainPayload = { ...payload, key: 'qa/plain-terrain', bitmap: undefined, plugins: {},
    meshes: meshes.filter(mesh => mesh.key === 'gnd.terrain') };
  const plain = { ...plainPayload, payload: plainPayload };
  adapter.mount(plain, ctx.origin);
  adapter.show(plain, true);

  const scatter = landscapeModelFixture(0, e, n, ctx.player.h);
  runtime.onTileAdded('qa/scatter-models', new THREE.Group(), { meshes: [], plugins: { landscape: scatter } });

  const props = Object.entries(createPropModels(ctx)).map(([key, model]) =>
    [`prop.${key}`, { ...model, instanceColor: CAR_MODELS.includes(key.replace(/@far$/, '')) }]);
  const modelRoot = modelCollection([...props, ...registration.models()]);
  const multiplayer = new Multiplayer({ THREE, scene: ctx.scene, camera: ctx.camera });
  const peers = new THREE.Group();
  for (const [name, geometry, material] of [
    ['multiplayer.capsule', multiplayer.geometry, multiplayer.material],
    ['multiplayer.marker', multiplayer.markerGeometry, multiplayer.markerMaterial],
  ]) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    peers.add(mesh);
  }
  const life = new LifeModels(ctx);
  const lifeKeys = [...Object.keys(VEHICLES), ...Object.values(CONSISTS).flatMap(({ front, middle }) => [front, middle]),
    'tram', 'funicular', 'ferry', 'catamaran', 'rabelo', 'moliceiro', 'walkerNear', 'walkerFar'];
  for (const key of lifeKeys) life.batch(key);
  const characterMaterial = ctx.services.characters?.local?.material;
  const characters = ['near', 'mid', 'far'].map(lod => {
    const model = new Character(THREE, undefined, characterMaterial);
    model.update(0, {}, { quality, lod, camera: ctx.camera.position });
    return { lod, model };
  });
  const fallbackSky = runtime.has('sky') ? null : createSky(THREE, ctx.scene, ctx.uniforms);
  return {
    runtime, adapter, registration, expected, fixtures, modelRoot, characters, peers, fallbackSky,
    close() {
      adapter.dispose(plain);
      adapter.dispose(tile);
      for (const { model } of characters) model.dispose();
      multiplayer.close();
      life.dispose();
      for (const mesh of modelRoot.children) mesh.dispose();
      for (const resource of new Set(props.flatMap(([, model]) => [model.geometry, model.material]))) resource.dispose();
      world.close();
      runtime.dispose();
      fallbackSky?.dispose();
    },
  };
}

function compileCandidates(ctx, monitor, suite, candidates, group) {
  const { renderer, camera, scene } = ctx;
  const single = new THREE.Scene();
  let probes = 0;
  for (const { name, object, material, start, tileMaterial } of candidates) {
    const probe = tinyProbe(THREE, object, material, start);
    if (!probe) continue;
    probe.name = name;
    // The landscape clone already inherits the adapter and cascade hooks.
    // Applying them again would create a shader the actual game cannot use.
    if (!ctx.services.landscapeMaterial?.isApplied(material)) {
      suite.adapter.prepareMaterial(material);
      if (tileMaterial) ctx.services.render?.registerMaterial?.(material);
    }
    const slot = group.children.length;
    probe.position.set((slot % 12 - 5) * 0.8, 8 + Math.floor(slot / 12) % 5 * 0.55, -12 - Math.floor(slot / 60) * 3);
    single.add(probe);
    try { monitor.withMaterial(name, material, () => renderer.compile(single, camera, scene)); }
    catch (error) { disposeProbe(probe); throw error; }
    group.add(probe);
    probes++;
  }
  return probes;
}

async function checkLandmarks(ctx, monitor, suite, sources, run) {
  const group = new THREE.Group();
  for (const [index, source] of sources.entries()) {
    const label = LANDMARK_SOURCES[index];
    if (!source?.LANDMARKS || !source.createLandmark) {
      run.failures.push(`Missing landmark registry: ${label}`);
      continue;
    }
    let count = 0;
    for (const entry of source.LANDMARKS) {
      let model;
      try {
        const zone = zoneForLonLat(entry.lon, entry.lat);
        const [e, n] = project(zone, entry.lon, entry.lat);
        model = source.createLandmark(entry.id, { ...ctx, zone, e, n, groundZ: entry.heightRef === 'sea' ? 0 : 8 });
        if (!model) throw new Error('Empty model');
        const candidates = enumerateObjects(model, `${label}/${entry.id}/`);
        for (const candidate of candidates) {
          candidate.tileMaterial = true;
          if (candidate.object.isMesh) candidate.object.castShadow = candidate.object.receiveShadow = true;
        }
        const probes = compileCandidates(ctx, monitor, suite, candidates, group);
        if (!probes) throw new Error('No renderable material');
        count++;
        run.probes += probes;
      } catch (error) {
        run.failures.push(`${label}/${entry.id}: ${error.message}`);
      } finally {
        for (const probe of [...group.children]) disposeProbe(probe);
        if (model) source.disposeLandmark?.(model);
      }
      if (count % 12 === 0) await nextTurn();
    }
    run.landmarks[label] = count;
  }
}

export async function runShaders(report) {
  const status = document.getElementById('status');
  const out = document.getElementById('results');
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setSize(320, 180);
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  document.getElementById('viewport').append(renderer.domElement);
  const sources = await loadLandmarkSources();
  let current, seen;
  const monitor = watchPrograms(renderer, (record, source) => {
    if (!current || seen.has(record)) return;
    seen.add(record);
    current.programs++;
    if (record.error) report.issues.push({ quality: current.quality, lighting: current.lighting, source,
      material: record.material, defines: record.defines, ...record.error, linked: record.linked, validated: record.validated });
  });
  renderer.debug.onShaderError = () => {}; // watchPrograms already records the compiler's complete diagnostic.
  try {
    for (const quality of Object.keys(QUALITY)) {
      const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(67, 320 / 180, 0.1, 125000);
      camera.rotation.order = 'YXZ';
      renderer.shadowMap.enabled = quality !== 'low';
      const settings = { quality, date: null, timeScale: 0 };
      const clock = createClock(settings, localTimeToUtc(DAY, TIMES.day, timeZoneFor(0)));
      const ctx = { THREE, renderer, scene, camera, settings, origin: new FloatingOrigin(), player: new Player(),
        world: null, events: new EventTarget(), uniforms: createUniforms(THREE),
        services: { materials: createMaterialRegistry() } };
      const failures = [];
      current = { quality, lighting: 'init', programs: 0 };
      seen = new Set();
      const suite = await setup(ctx, quality, (message, error) => failures.push(`${message} ${error?.message ?? error}`));
      const target = ctx.services.render?.hdr ? new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }) : null;
      try {
        for (const [lighting, hour] of Object.entries(TIMES)) {
          status.textContent = `Compiling ${quality} · ${lighting}`;
          await nextTurn();
          const run = { quality, lighting, probes: 0, programs: 0, keys: [], landmarks: {}, failures: [] };
          report.runs.push(run);
          current = run;
          seen = new Set();
          clock.set(localTimeToUtc(DAY, hour, timeZoneFor(ctx.player.zone)));
          ctx.events.dispatchEvent(new CustomEvent('timechange', { detail: { day: DAY, hour, date: settings.date, timeScale: 0 } }));
          if (suite.fallbackSky) {
            const [lon, lat] = unproject(0, ctx.origin.e, ctx.origin.n);
            suite.fallbackSky.update(camera, ctx.player, lat, lon, settings.date.getTime(), quality !== 'low');
          }
          suite.runtime.update(1 / 60);
          const aliases = new Map([...suite.registration.materials()].map(([key, material]) => [material, key]));
          const props = enumerateObjects(suite.modelRoot).map(candidate => ({ ...candidate, tileMaterial: true }));
          const candidates = [...enumerateObjects(scene, '', aliases), ...props, ...enumerateObjects(suite.peers),
            ...suite.characters.flatMap(({ lod, model }) => enumerateObjects(model.object, `characters.${lod}/`))];
          run.keys = [...new Set(candidates.filter(({ object }) => object.isSprite || object.geometry?.attributes.position?.count)
            .map(({ name }) => name))].sort();
          for (const key of suite.expected) {
            if (!suite.fixtures.has(key)) run.failures.push(`Missing builder geometry for ${key}`);
          }
          for (const key of suite.registration.materials().keys()) {
            if (!run.keys.includes(key)) run.failures.push(`Missing registered material geometry for ${key}`);
          }
          const terrain = candidates.find(({ material }) => ctx.services.landscapeMaterial?.isApplied(material));
          if (!terrain) run.failures.push('The landscape terrain patch was not exercised');
          const group = new THREE.Group();
          try {
            renderer.setRenderTarget(target);
            run.probes += compileCandidates(ctx, monitor, suite, candidates, group);
            await checkLandmarks(ctx, monitor, suite, sources, run);
            renderer.setRenderTarget(null);
            scene.add(group);
            drawFrame(ctx, suite.runtime);
            const photo = ctx.services.render?.photo;
            if (photo?.setActive(true)) {
              try {
                photo.setOptions({ aperture: 1.5 });
                drawFrame(ctx, suite.runtime);
              } finally { photo.setActive(false); }
            }
          } finally {
            renderer.setRenderTarget(null);
            for (const probe of [...group.children]) disposeProbe(probe);
            group.removeFromParent();
          }
          run.night = ctx.uniforms.uNight.value;
          if (lighting === 'night' ? run.night < 0.75 : run.night > 0.25) {
            run.failures.push(`Unexpected ${lighting} value for uNight: ${run.night}`);
          }
          run.plugins = suite.runtime.plugins.map(plugin => plugin.id);
          for (const id of PLUGIN_IDS) if (!run.plugins.includes(id)) run.failures.push(`Plugin unavailable: ${id}`);
          run.failures.push(...failures);
          run.ok = run.probes > 0 && run.programs > 0 && !run.failures.length &&
            !report.issues.some(issue => issue.quality === quality && [lighting, 'init'].includes(issue.lighting));
          out.textContent = report.runs.map(run =>
            `${run.quality} / ${run.lighting}: ${run.probes} probes, ${run.programs} programs · ${run.ok ? 'PASS' : 'FAIL'}`).join('\n');
        }
      } finally {
        target?.dispose();
        suite.close();
      }
    }
    report.ok = report.runs.length === Object.keys(QUALITY).length * Object.keys(TIMES).length &&
      report.runs.every(run => run.ok) && report.issues.length === 0;
    Object.assign(report, { status: 'done' });
    status.textContent = report.ok ? 'Shader QA passed' : 'Shader QA failed';
    const first = report.issues[0];
    if (first) out.textContent += `\n\n${first.material} · ${first.stage}\n${first.message}`;
  } finally {
    monitor.close();
  }
}
