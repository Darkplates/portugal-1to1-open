import assert from 'node:assert/strict';
import test from 'node:test';
import { buildWater } from '../../client/ground/build.js';
import { indexLandmarks, loadLandmarkSources } from '../../client/engine/landmarks.js';
import { MapTileStore, mapPoint, mapTileRequests } from '../../client/engine/map-data.js';
import { createMaterialRegistry, createUniforms, drawFrame, loadPlugins } from '../../client/engine/plugins.js';
import { CREDITS, sourceCredits } from '../../client/engine/settings-menu.js';
import { SETTINGS_KEY, createClock, loadSettings, qualityForBenchmark, saveSettings } from '../../client/engine/settings.js';
import { civilTime, goldenHour, localTimeToUtc, solarPosition, timeZoneFor } from '../../client/engine/solar.js';
import { PLUGIN_IDS } from '../../client/plugins.js';
import { buildTilePayload, transferables } from '../../client/workers/tile-worker.js';
import { AREA, LC, ROAD, RF, TILE_SIZE } from '../../shared/enums.js';
import { tileOf } from '../../shared/geo.js';
import { emptyTile } from '../../shared/tilecodec.js';

const fakeContext = () => ({ services: { materials: createMaterialRegistry() }, events: new EventTarget() });

test('plugin loader imports optional modules, initializes in order and rolls back a failed init', async () => {
  const ctx = fakeContext();
  const calls = [], warnings = [];
  const material = {};
  const modules = {
    decor: { id: 'decor', order: 40, init: () => calls.push('decor') },
    sky: { id: 'sky', order: 10, async init(context) {
      await Promise.resolve();
      context.services.weather = { cloud: 0 };
      context.services.materials.register('sky.sample', material);
      calls.push('sky');
    } },
    ocean: { id: 'ocean', order: 20, init(context) {
      assert.equal(context.services.weather.cloud, 0);
      context.services.ocean = {};
      context.services.materials.register('ocean.failed', {});
      throw new Error('init failed');
    }, dispose() { calls.push('ocean disposed'); } },
  };
  const runtime = await loadPlugins(ctx, {
    ids: ['decor', 'missing', 'ocean', 'sky', 'import-error'],
    importer: async id => {
      if (!modules[id]) throw new Error(id === 'missing' ? '404' : 'module evaluation failed');
      return { default: modules[id] };
    },
    warn: message => warnings.push(message),
  });
  assert.equal(PLUGIN_IDS.length, 17);
  assert.deepEqual(runtime.plugins.map(plugin => plugin.id), ['sky', 'decor']);
  assert.deepEqual(calls, ['sky', 'ocean disposed', 'decor']);
  assert.equal(warnings.length, 3);
  assert.equal(ctx.services.ocean, undefined);
  assert.equal(ctx.services.materials.get('ocean.failed'), undefined);
  assert.equal(ctx.services.materials.get('sky.sample'), material);
});

test('frame updates, visible tile hooks and teardown follow plugin lifecycle and order', async () => {
  const ctx = fakeContext(), calls = [], notices = [];
  const tile = { plugins: { life: { ids: new Uint8Array([5]) } } }, group = {};
  const runtime = await loadPlugins(ctx, {
    ids: ['life', 'sky', 'audio'], warn: message => notices.push(message),
    importer: async id => ({ default: {
      id, order: { sky: 10, life: 50, audio: 60 }[id],
      onTileAdded(key, node, payload) {
        assert.equal(key, 'tile');
        assert.equal(node, group);
        assert.equal(payload, tile);
        calls.push(`add ${id}`);
      },
      onTileRemoved: () => calls.push(`remove ${id}`),
      update(dt, context) {
        assert.equal(dt, 0.125);
        assert.equal(context, ctx);
        calls.push(`update ${id}`);
        if (id === 'life') throw new Error('runtime error');
      },
      dispose: () => calls.push(`dispose ${id}`),
    } }),
  });
  runtime.onTileAdded('tile', group, tile);
  runtime.onTileAdded('tile', group, tile);
  runtime.update(0.125);
  assert.deepEqual(runtime.plugins.map(plugin => plugin.id), ['sky', 'audio']);
  runtime.onTileRemoved('tile');
  runtime.onTileRemoved('tile');
  runtime.dispose();
  assert.deepEqual(calls, [
    'add sky', 'add life', 'add audio', 'update sky', 'update life', 'remove life', 'dispose life',
    'update audio', 'remove sky', 'remove audio', 'dispose audio', 'dispose sky',
  ]);
  assert.equal(notices.length, 1);
});

test('only render can take over, and false or an exception uses the base renderer', async () => {
  let action = () => true;
  const ctx = { ...fakeContext(), scene: {}, camera: {}, renderer: {} };
  let draws = 0, renderCalls = 0, warnings = 0;
  ctx.renderer.render = (scene, camera) => {
    assert.equal(scene, ctx.scene);
    assert.equal(camera, ctx.camera);
    draws++;
  };
  const runtime = await loadPlugins(ctx, {
    ids: ['sky', 'render'],
    importer: async id => ({ default: {
      id, order: 0, render(context) {
        assert.equal(context, ctx);
        assert.equal(id, 'render');
        renderCalls++;
        return action();
      },
    } }),
    warn: () => warnings++,
  });
  drawFrame(ctx, runtime);
  action = () => false;
  drawFrame(ctx, runtime);
  action = () => { throw new Error('failed to render'); };
  drawFrame(ctx, runtime);
  drawFrame(ctx, runtime);
  assert.deepEqual({ draws, renderCalls, warnings }, { draws: 3, renderCalls: 3, warnings: 1 });
});

test('self-test awaits every active check and reports coverage and errors', async () => {
  const checks = { sky: async () => ({ ok: true }), ocean: () => false, life: () => { throw new Error('broken'); } };
  const runtime = await loadPlugins(fakeContext(), {
    ids: ['sky', 'life', 'ocean', 'audio'],
    importer: async id => ({ default: { id, order: 10, selftest: checks[id] } }),
  });
  const report = await runtime.selftest();
  assert.equal(report.ok, false);
  assert.deepEqual(report.results.map(({ id, status }) => [id, status]),
    [['sky', 'pass'], ['life', 'fail'], ['ocean', 'fail'], ['audio', 'skip']]);
  assert.equal(report.results[1].error, 'broken');
});

test('all Wave 2 uniforms have distinct shared wrappers and model keys have collision protection', () => {
  class Value { constructor(...components) { this.components = components; } }
  const uniforms = createUniforms({ Vector3: Value, Vector2: Value, Vector4: Value, Color: Value, Matrix4: Value });
  assert.deepEqual(Object.keys(uniforms), ['uTime', 'uNight', 'uSunDir', 'uSunColor', 'uSunIntensity',
    'uMoonDir', 'uSkyAmbient', 'uFogColor', 'uFogDensity', 'uWetness', 'uCloudCover', 'uWindDir',
    'uWindSpeed', 'uSeason', 'tTransmittance', 'tSkyView', 'tAerialPerspective', 'tCloudShadow', 'uCloudShadowMatrix',
    'tStreetProbe', 'uStreetProbe']);
  assert.equal(new Set(Object.values(uniforms)).size, 21);
  assert.equal(uniforms.tSkyView.value, null);
  const registry = createMaterialRegistry(), model = { geometry: {}, material: {} };
  const unregister = registry.registerModel('landscape.vine', model);
  assert.equal(registry.getModel('landscape.vine'), model);
  assert.throws(() => registry.registerModel('landscape.vine', {}), /already registered/);
  unregister();
  assert.equal(registry.getModel('landscape.vine'), undefined);
});

test('worker merges plugin buffers and transfers per-id data while isolating a failed builder', async t => {
  const warning = t.mock.method(console, 'warn', () => {});
  const tile = emptyTile(0, 0, -1, 2);
  const request = { zone: 0, level: 0, x: -1, y: 2, key: '0/0/-1/2', time: 18 };
  const modules = {
    props: { buildProps: () => ({ instances: [{ model: 'legacy', matrices: new Float32Array(16) }] }) },
    plugins: {
      invalid: () => { throw new Error('bad builder'); },
      ocean(input, opts) {
        assert.equal(input, tile);
        assert.deepEqual(opts, { detail: 1, level: 0, time: 18 });
        return { data: { cells: new Uint8Array([12, 34]) } };
      },
      decor: () => ({
        meshes: [{ key: 'decor.sample', positions: new Float32Array(9), indices: new Uint32Array([0, 1, 2]) }],
        instances: [{ model: 'decor.model', matrices: new Float32Array(16) }],
      }),
    },
  };
  const data = await buildTilePayload(request, tile, modules);
  const copy = structuredClone(data, { transfer: transferables(data) });
  assert.equal(data.plugins.ocean.cells.byteLength, 0);
  assert.deepEqual([...copy.plugins.ocean.cells], [12, 34]);
  assert.deepEqual(Object.keys(copy.plugins), ['ocean']);
  assert.equal(copy.meshes.at(-1).key, 'decor.sample');
  assert.deepEqual(copy.instances.map(batch => batch.model), ['legacy', 'decor.model']);
  await buildTilePayload(request, tile, modules);
  assert.equal(warning.mock.callCount(), 1);
});

test('fallback sea batches can be hidden without hiding lakes in the same decoded tile', async () => {
  const tile = emptyTile(0, 0, -1, 0);
  tile.landcover.cls[0] = LC.GRASS;
  tile.areas.push({ cls: AREA.WATER, z: 2, rings: [new Float32Array([4, 4, 10, 4, 10, 10, 4, 10])] });
  const payload = await buildTilePayload(tile, tile, { ground: { buildWater } });
  const water = payload.meshes.filter(mesh => mesh.key === 'gnd.water');
  assert.equal(water.length, 2);
  assert.ok(water.some(mesh => !mesh.seaSurface && mesh.positions[1] === 2));
  assert.ok(water.some(mesh => mesh.seaSurface && mesh.positions[1] === 0));
});

test('regional registries use their own factories and replace duplicate national IDs', async () => {
  const replacement = { id: 'torre-de-belem', name: 'Regional model', lat: 38.69, lon: -9.21 };
  const island = { id: 'pico', name: 'Pico', lat: 38.47, lon: -28.4 };
  const lisboa = () => 'lisboa', ilhas = () => 'ilhas';
  const inputs = await loadLandmarkSources(async (id, file) => {
    assert.equal(file, 'index.js');
    if (id === 'landmarks-lisboa') return { LANDMARKS: [replacement], createLandmark: lisboa };
    if (id === 'landmarks-ilhas') return { LANDMARKS: [island], createLandmark: ilhas };
    throw new Error('absent region');
  });
  const index = indexLandmarks(inputs);
  assert.equal(index.entries.size, inputs[0].LANDMARKS.length + 1);
  assert.equal(index.entries.get(replacement.id).create, lisboa);
  const entry = index.entries.get(island.id);
  assert.equal(entry.create, ilhas);
  assert.equal(entry.zone, 3);
  assert.deepEqual(index.byTile.get(`3/0/${tileOf(0, entry.e, entry.n).join('/')}`), [entry]);
});

test('settings persistence survives corrupt data, unavailable storage and invalid fields', () => {
  const records = new Map(), storage = { getItem: key => records.get(key), setItem: (key, value) => records.set(key, value) };
  assert.equal(loadSettings(storage).quality, null);
  const prefs = { quality: 'high', renderScale: 0.75, fov: 84, day: '2024-02-29',
    hour: 18.5, timeScale: 60, weather: 'fog_sintra', volume: 0.45, muted: true, look: 'anime' };
  assert.equal(saveSettings(storage, prefs), true);
  assert.deepEqual(loadSettings(storage), prefs);
  records.set(SETTINGS_KEY, JSON.stringify({ ...prefs, quality: 'constructor', renderScale: 99, day: '2025-02-29' }));
  assert.deepEqual(loadSettings(storage), { ...prefs, quality: null, renderScale: 1.5, day: null });
  for (const look of ['nope', 'toString', 7]) {
    records.set(SETTINGS_KEY, JSON.stringify({ ...prefs, look }));
    assert.equal(loadSettings(storage).look, null);
  }
  records.set(SETTINGS_KEY, JSON.stringify({ quality: 'high' }));
  assert.equal(loadSettings(storage).look, null);
  records.set(SETTINGS_KEY, '{bad');
  assert.equal(loadSettings(storage).quality, null);
  assert.equal(saveSettings({ setItem() { throw new Error('blocked'); } }, prefs), false);
  assert.equal(qualityForBenchmark([2, 2, 100], 16384), 'ultra');
  assert.equal(qualityForBenchmark([9, 12, 16], 16384), 'low');
});

test('golden-hour clock tracks the descending sun and rolls over under fixed steps', () => {
  const day = '2026-06-21', lat = 38.7107, lon = -9.1432;
  const localHour = goldenHour(day, lat, lon, 0);
  const utc = hour => localTimeToUtc(day, hour, timeZoneFor(0));
  assert.ok(Math.abs(solarPosition(lat, lon, utc(localHour)).elevation - 5) < 0.1);
  assert.ok(solarPosition(lat, lon, utc(localHour - 0.1)).elevation > 5);
  const settings = { timeScale: 60 };
  const clock = createClock(settings, utc(23 + 59 / 60));
  for (let i = 0; i < 60; i++) clock.advance(1 / 60);
  assert.deepEqual(civilTime(settings.date, 0), { day: '2026-06-22', hour: 0 });
  settings.timeScale = 0;
  const before = +settings.date;
  clock.advance(1);
  assert.equal(+settings.date, before);
});

test('map tile selection and inverse click coordinates handle negative tiles and both coarse levels', () => {
  const view = { zone: 0, e: -TILE_SIZE[2], n: -TILE_SIZE[2], scale: 16 };
  const requests = mapTileRequests(view, 100, 100);
  assert.deepEqual(new Set(requests.map(request => request.key)), new Set(['0/2/-2/-2', '0/2/-1/-2', '0/2/-2/-1', '0/2/-1/-1']));
  assert.ok(mapTileRequests({ ...view, scale: 80 }, 100, 100).every(request => request.level === 3));
  assert.deepEqual(mapPoint(view, 100, 100, 75, 25), [-7792, -7792]);
});

test('map data caches open sea, retains major roads and cancels abandoned loads', async () => {
  const pending = new Map(), requested = [], changed = [];
  const store = new MapTileStore((request, signal) => {
    requested.push(request.key);
    return new Promise((resolve, reject) => {
      pending.set(request.key, resolve);
      signal.addEventListener('abort', () => reject(signal.reason));
    });
  }, () => changed.push(true), 2, 1);
  const flush = () => new Promise(resolve => setImmediate(resolve));
  store.sync([{ key: 'abandoned' }]);
  await flush();
  store.sync([{ key: 'sea' }, { key: 'land' }]);
  await flush();
  pending.get('sea')(null);
  await flush();
  const tile = emptyTile(0, 2, -1, -1);
  const pts = new Float32Array([1, 2, 3, 4]);
  tile.roads = [{ cls: ROAD.PRIMARY, pts, flags: 0 }, { cls: ROAD.PRIMARY, pts, flags: RF.TUNNEL }];
  pending.get('land')(tile);
  await flush();
  store.sync([{ key: 'sea' }, { key: 'land' }]);
  await flush();
  assert.deepEqual(requested, ['abandoned', 'sea', 'land']);
  assert.deepEqual(changed, [true, true]);
  assert.equal(store.get('sea'), null);
  assert.deepEqual(store.get('land').roads, [{ cls: ROAD.PRIMARY, pts }]);
  assert.notEqual(store.get('land').landcover.cls, tile.landcover.cls);
  store.close();
});

test('credits add active sources from manifests once', () => {
  assert.deepEqual(sourceCredits([null, { credits: ['© OpenStreetMap contributors, ODbL.', 'Regional terrain source'] },
    { credits: ['Regional terrain source'] }]), [...CREDITS, 'Regional terrain source']);
});
