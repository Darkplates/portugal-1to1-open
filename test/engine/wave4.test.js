import assert from 'node:assert/strict';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { START } from '../../client/engine/mock.js';
import { FloatingOrigin } from '../../client/engine/origin.js';
import { createFrameProfile } from '../../client/engine/profile.js';
import { createMaterialRegistry, loadPlugins } from '../../client/engine/plugins.js';
import { compareTileRequests } from '../../client/engine/pool.js';
import { World } from '../../client/engine/world.js';
import { meshBounds } from '../../client/workers/bounds.js';

test('a live update spreads admissions across frames and fixed steps retain the original limit', () => {
  let time = 0, send, requests;
  const mounted = [];
  const adapter = {
    mount(tile) { mounted.push(tile.key); time += 4; },
    show() {}, position() {}, dispose() {},
  };
  const world = new World({ adapter, origin: new FloatingOrigin(), quality: 'high', admissionClock: () => time,
    createPool: receive => {
      send = receive;
      return { sync(next) { requests = next; }, pending: 0, close() {} };
    },
  });
  const [e, n] = project(0, START.lon, START.lat);
  world.beginSpawn(e, n, 0);
  world.update(e, n, 15, 0);
  const ready = [...requests.values()].filter(request => request.level === 0).sort(compareTileRequests).slice(0, 5);
  for (const request of ready.slice().reverse()) send(request, { type: 'tile', payload: {
    ...request, meshes: [], colliders: [], places: [],
  } });
  world.update(e, n, 15, 16);
  assert.deepEqual(mounted, [ready[0].key]);
  assert.equal(world.stats().pending, 4);
  assert.ok(ready.every(request => !requests.has(request.key)));
  world.update(e, n, 15, 32, Infinity);
  assert.deepEqual(mounted, ready.slice(0, 4).map(request => request.key));
  assert.equal(world.stats().pending, 1);
  world.update(e, n, 15, 48, Infinity);
  assert.deepEqual(mounted, ready.map(request => request.key));
  world.close();
});

test('worker bounds include negative tile-local coordinates and allow old payloads', () => {
  const buffers = { positions: new Float32Array([-8, 6, 18, 409, -7, -515, 2, 20, -3]) };
  assert.equal(meshBounds(buffers), buffers);
  assert.deepEqual(buffers.bounds, [-8, -7, -515, 409, 20, 18]);
  assert.equal(meshBounds({ positions: new Float32Array() }).bounds, undefined);
  assert.equal(meshBounds({ positions: new Float32Array([0, NaN, 0]) }).bounds, undefined);
});

test('profiling is opt-in and reports wall intervals and per-plugin hook CPU time', async () => {
  let clock = 0;
  const profile = createFrameProfile(() => clock);
  const plugin = { id: 'render', order: 0,
    update() { clock += 2; },
    render() { clock += 3; return true; },
  };
  const runtime = await loadPlugins({ services: { materials: createMaterialRegistry() }, profile },
    { ids: ['render'], importer: async () => ({ default: plugin }) });
  profile.begin(0);
  runtime.update(1 / 60);
  profile.end();
  assert.equal(profile.stop().frames, 0);
  profile.start();
  for (const timestamp of [0, 16, 80]) {
    profile.begin(timestamp);
    runtime.update(1 / 60);
    runtime.render();
    profile.end();
  }
  const result = profile.stop();
  assert.equal(result.frames, 3);
  assert.equal(result.cpuMs.p95, 5);
  assert.equal(result.frameMs.p99, 64);
  assert.equal(result.over50Ms, 1);
  assert.equal(result.phases['plugin.render.update'].p50, 2);
  assert.equal(result.phases['plugin.render.render'].p50, 3);
  assert.equal(profile.stop().frameMs, null);
});
