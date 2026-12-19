import assert from 'node:assert/strict';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { bakeReader } from '../bake.mjs';
import { encodePng } from '../../tools/qa/png.mjs';
import { withArchivedRevision } from '../shared/paired-timing.mjs';
import { THREE } from './civic-matrix.mjs';
import { frame } from './traffic-scene.mjs';
import { layerFor } from './civic-scene.mjs';
import views from '../../tools/qa/cameras/polish-w358-r13.json' with { type: 'json' };

export const revision = 'f14721f';
const root = new URL('../../', import.meta.url);
const readTile = bakeReader();
const fov = 67, ratio = 16 / 9;
const pluginIds = ['decor', 'life'];
const subjectPatterns = {
  terrace: /^civic-diner/,
  bench: /^civic-(elder|news)/,
  market: /^civic-stall/,
  dog: /^civic-dog/,
  cards: /^civic-cards/,
  shopper: /^civic-shopper/,
};

function copyBridgeAdapters(base) {
  const landmarks = new URL('client/landmarks/', root);
  const paths = new Set(['bridge-decks.js', 'bridge-line-profile.js']);
  for (const path of paths) {
    const source = new URL(path, landmarks);
    const destination = new URL('client/landmarks/' + path, base);
    mkdirSync(new URL('./', destination), { recursive: true });
    cpSync(source, destination);
    for (const [, specifier] of readFileSync(source, 'utf8').matchAll(/\bfrom\s+['"]([.][^'"]+)['"]/g)) {
      const dependency = new URL(specifier, source);
      if (dependency.href.startsWith(landmarks.href)) paths.add(dependency.href.slice(landmarks.href.length));
    }
  }
}

export function withBundle(candidate, run, {
  decor = true, transitSurfaces = false, baseRevision = revision, lifeTree, landscape = false,
} = {}) {
  return withArchivedRevision(baseRevision, 'life-client-', async base => {
    if (decor || candidate || transitSurfaces || landscape) {
      const budgets = 'client/engine/quality-budgets.js';
      cpSync(new URL(budgets, root), new URL(budgets, base));
    }
    if (decor) cpSync(new URL('client/decor/', root), new URL('client/decor/', base), { recursive: true });
    if (candidate) {
      cpSync(lifeTree ?? new URL('client/life/', root), new URL('client/life/', base), { recursive: true });
      if (!transitSurfaces) copyBridgeAdapters(base);
    }
    if (transitSurfaces) for (const owner of ['ground', 'props', 'landmarks'])
      cpSync(new URL('client/' + owner + '/', root), new URL('client/' + owner + '/', base), { recursive: true });
    if (landscape) cpSync(new URL('client/landscape/', root), new URL('client/landscape/', base), { recursive: true });
    return run(base);
  });
}

function initialiseClock(view, zone, solar, settingsModule) {
  const settings = { quality: 'high', date: null, timeScale: 0, lifeDiagnostics: true };
  settingsModule.createClock(settings, solar.localTimeToUtc(view.date, view.time, solar.timeZoneFor(zone)));
  return settings;
}

function canvasFactory(width, height) {
  const canvas = new Proxy({ measureText: text => ({ width: text.length * 8 }) }, {
    get(target, key) { return target[key] ?? (() => {}); },
  });
  return { width, height, getContext: () => canvas };
}

function tileGroup(payload, origin) {
  const group = new THREE.Group();
  group.position.set(...origin.local(payload.originX, payload.originY));
  for (const mesh of payload.meshes) {
    const node = new THREE.Object3D();
    node.userData.meshKey = mesh.key;
    node.geometry = { attributes: { position: { array: mesh.positions } }, index: { array: mesh.indices } };
    group.add(node);
  }
  for (const batch of payload.instances) {
    const node = new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial(), batch.matrices.length / 16);
    node.userData.meshKey = 'prop.' + batch.model;
    node.instanceMatrix.array.set(batch.matrices);
    if (batch.colors) node.instanceColor = new THREE.InstancedBufferAttribute(batch.colors.slice(), 3);
    group.add(node);
  }
  return group;
}

function loadedWorker(listenForTiles) {
  let handler, queue;
  const worker = {
    addEventListener(type, receive) {
      assert.equal(type, 'message');
      handler = receive;
    },
    postMessage(data, transfer) { queue = structuredClone(data, { transfer }); },
  };
  listenForTiles(worker, async ({ zone, x, y, level }) => level === 0 ? readTile(zone, x, y) : null);
  return async request => {
    queue = undefined;
    await handler({ data: { id: 1, type: 'load', request } });
    assert.equal(queue?.type, 'tile', queue?.message ?? request.key);
    return queue.payload;
  };
}

export const gatheringModel = /^civic-(?:quay-kit|quay-rail|dockhand|gather[01]|wait|passenger(?:-seated)?[0-4])(?:@far)?$/;

function published(models, camera) {
  const result = { pedestrians: 0, walkerInstances: 0, civic: 0, roles: {}, triangleClaim: 0, civicCalls: 0,
    gatheringCalls: 0, gatheringTriangles: 0 };
  if (!models.group.visible || !models.group.parent) return result;
  const frustum = new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  const sphere = new THREE.Sphere(new THREE.Vector3(), .64);
  const walkers = new Set();
  for (const [name, batch] of models.batches) {
    const mesh = batch.mesh;
    if (!mesh.visible || !mesh.count || !mesh.parent) continue;
    const walker = /^walker(?:Near|Mid|Far)$/.test(name);
    if (!walker && !name.startsWith('civic-')) continue;
    const array = mesh.instanceMatrix.array;
    assert.equal(batch.used, mesh.count);
    for (let i = 0; i < mesh.count * 16; i += 16) {
      assert.ok(array.subarray(i, i + 16).every(Number.isFinite), name);
      assert.equal(array[i + 15], 1, name);
      sphere.center.set(array[i + 12], array[i + 13] + .86, array[i + 14]);
      if (!frustum.intersectsSphere(sphere)) continue;
      if (walker) walkers.add([array[i + 12], array[i + 13], array[i + 14]].map(m => Math.round(m * 100)).join('/'));
      else {
        result.civic++;
        result.roles[name] = (result.roles[name] ?? 0) + 1;
      }
    }
    if (walker) result.walkerInstances += mesh.count;
    else {
      result.triangleClaim += batch.triangles * mesh.count;
      result.civicCalls++;
      if (gatheringModel.test(name)) {
        result.gatheringCalls++;
        result.gatheringTriangles += batch.triangles * mesh.count;
      }
    }
  }
  result.pedestrians = walkers.size;
  return result;
}

const defaultThree = THREE;
export async function makeClientProbe(base, THREE = defaultThree, {
  railMarkings = false, workerIds = pluginIds, frameLayer = layerFor, beforeFrame,
} = {}) {
  const load = path => import(new URL(path, base));
  const [tileWorker, pluginsModule, collisionModule, originModule, solar, settingsModule, weatherModule,
    decorModule, lifeModule, merger] = await Promise.all([
    'client/workers/tile-worker.js', 'client/engine/plugins.js', 'client/engine/collision.js',
    'client/engine/origin.js', 'client/engine/solar.js', 'client/engine/settings.js', 'client/sky/weather.js',
    'client/decor/plugin.js', 'client/life/plugin.js', 'client/workers/merge.js',
  ].map(load));
  const worker = loadedWorker(tileWorker.listenForTiles);
  return async (view, raster = false, inspect) => {
    const zone = zoneForLonLat(view.lon, view.lat);
    const [e, n] = project(zone, view.lon, view.lat);
    const [cx, cy] = tileOf(0, e, n);
    // Keep a non-zero camera translation so an origin/view mix-up fails.
    const origin = new originModule.FloatingOrigin(cx * 512, cy * 512);
    const player = { zone, e, n, h: view.h, mode: 'fly' };
    const camera = new THREE.PerspectiveCamera(fov, ratio, .1, 125_000);
    camera.position.set(...origin.local(e, n, view.h));
    camera.rotation.set(view.pitch, view.yaw, 0, 'YXZ');
    camera.updateMatrixWorld();
    const settings = initialiseClock(view, zone, solar, settingsModule);
    const weather = weatherModule.createWeather({ fairGoldenHourStart: true });
    weather.setPreset(view.weather);
    const collisions = new collisionModule.CollisionWorld();
    const scene = new THREE.Group(), events = new EventTarget();
    const world = {
      sampleGround: (x, y) => collisions.ground(zone, x, y)?.h ?? null,
      collideCircle: (x, y, ...args) => collisions.collide(zone, x, y, ...args),
    };
    const uniforms = pluginsModule.createUniforms(THREE);
    uniforms.uNight.value = Number(view.time >= 20);
    const ctx = { THREE, player, origin, camera, scene, world, settings, events, uniforms,
      services: { weather: { getState: weather.getState }, materials: pluginsModule.createMaterialRegistry() } };
    const plugins = await pluginsModule.loadPlugins(ctx, {
      ids: ['life', 'decor'],
      importer: async id => ({
        default: id === 'life' ? lifeModule.createLifePlugin() : decorModule.createDecorPlugin({ canvasFactory }),
      }),
      warn(message, cause) { throw new Error(message, { cause }); },
    });
    const tiles = [];
    let disposeFrame;
    try {
      for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) {
        // The real stream sends the ground base before the detail extensions.
        const key = [zone, 0, x, y].join('/');
        const request = { zone, level: 0, x, y, key, time: view.time, quality: 'high', pluginIds: workerIds };
        const payload = await worker({ ...request, baseOnly: true });
        if (payload.sea) continue;
        const node = tileGroup(payload, origin);
        assert.equal(payload.plugins.life, undefined, 'Base showed Life before the extension');
        scene.add(node);
        collisions.add(payload);
        plugins.onTileAdded(key, node, payload);
        const detail = await worker({ ...request, extension: true });
        assert.ok(detail.plugins.life?.edges instanceof Int32Array, `Worker detail dropped Life in ${key}`);
        assert.equal(detail.plugins.life.zone, zone);
        assert.equal(detail.plugins.life.originX, x * 512);
        assert.equal(detail.plugins.life.originY, y * 512);
        plugins.onTileRemoved(key);
        node.removeFromParent();
        payload.instances = merger.mergeTileInstances([...detail.instances, ...payload.instances]);
        payload.meshes.push(...detail.meshes);
        Object.assign(payload.plugins, detail.plugins);
        payload.streetScene = true;
        const detailed = tileGroup(payload, origin);
        scene.add(detailed);
        plugins.onTileAdded(key, detailed, payload);
        tiles.push(payload);
      }
      assert.ok(tiles.length, view.name);
      disposeFrame = await beforeFrame?.(ctx, tiles, view);
      events.dispatchEvent(new Event('teleport'));
      function step(dt) {
        const state = weather.update(dt, { instant: settings.date.getTime(), zone, lat: view.lat, lon: view.lon, hour: view.time });
        uniforms.uWetness.value = state.wetness;
        uniforms.uWindSpeed.value = state.wind;
        uniforms.uWindDir.value.set(...state.windDir);
        uniforms.uTime.value += dt;
        camera.updateMatrixWorld();
        plugins.update(dt);
      }
      // Match the fixed playback of the approved headless scenes.
      step(0);
      for (let i = 0; i < 9; i++) step(.5);
      for (let i = 0; i < 16; i++) step(.25);
      for (let i = 0; i < 8; i++) step(1 / 30);
      step(0);
      const life = ctx.services.life;
      assert.ok(plugins.has('life') && plugins.has('decor'));
      assert.ok(!life.civicWarnings?.size, [...life.civicWarnings ?? []].join(', '));
      assert.equal(life.activityHour, view.time);
      const report = { ...published(life.models, camera), day: life.civilDay, weekday: life.weekday,
        graphTiles: life.simulation.graph.tiles.size };
      inspect?.({ life, tiles });
      if (!raster) return report;
      // Leave the Three matrices intact. The software proof uses their
      // contents and labels the actual published instances.
      Object.assign(camera.matrixWorldInverse, { position: camera.position, yaw: view.yaw, pitch: view.pitch });
      const layer = frameLayer(view, ctx.services.streetFurniture);
      layer.linearLife = Boolean(THREE.REVISION || THREE.linearColors);
      layer.railMarkings = railMarkings;
      return { ...report, ...frame({ tiles }, life, undefined, layer) };
    } finally {
      try { disposeFrame?.(); } finally { plugins.dispose(); }
    }
  };
}

if (import.meta.main) {
  const names = process.argv.slice(2).filter(s => !s.startsWith('--'));
  const selected = views.filter(view => !names.length || names.includes(view.name));
  const pure = process.argv.includes('--pure-head');
  const control = await withBundle(false, async base => {
    const probe = await makeClientProbe(base);
    const counts = new Map();
    for (const view of selected) {
      const report = await probe(view);
      if (pure) console.log(view.name, report.pedestrians);
      counts.set(view.name, report);
    }
    return counts;
  }, { decor: !pure });
  if (!pure) await withBundle(true, async base => {
    const probe = await makeClientProbe(base);
    for (const view of selected) {
      const { rgba, subjects, ...p } = await probe(view, true);
      const hits = subjects.filter(s => s.name.startsWith('civic-'));
      console.log(view.name, control.get(view.name).pedestrians, p.pedestrians, p.civic, JSON.stringify(p.roles),
        hits.slice(0, 9).map(s => [s.name, s.pixels, s.dogPixels].filter(v => v !== undefined).join('/')).join(' '));
      assert.ok(p.pedestrians >= control.get(view.name).pedestrians,
        `${view.name}: ${control.get(view.name).pedestrians} → ${p.pedestrians} pedestrians`);
      assert.ok(p.civic > 0, view.name);
      const expected = subjectPatterns[view.name.split('-')[0]];
      assert.ok(hits.some(p => expected.test(p.name) && p.pixels >= 180), `${view.name}: civic subject is occluded`);
      if (view.name.startsWith('dog-')) assert.ok(hits.some(p => p.dogPixels >= 90), `${view.name}: dog is occluded`);
      if (process.argv.includes('--png')) {
        const dir = new URL('r13/', import.meta.url);
        mkdirSync(dir, { recursive: true });
        writeFileSync(new URL(view.name + '.png', dir), encodePng({ width: 1280, height: 720, rgba }));
      }
    }
  });
}
