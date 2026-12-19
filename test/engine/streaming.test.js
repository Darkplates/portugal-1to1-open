import assert from 'node:assert/strict';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { TileAdmissions } from '../../client/engine/admissions.js';
import { createHud } from '../../client/engine/hud.js';
import { selectTiles, spawnRefinement, tileKey } from '../../client/engine/lod.js';
import { compareTileRequests, TilePool } from '../../client/engine/pool.js';
import { FloatingOrigin } from '../../client/engine/origin.js';
import { World } from '../../client/engine/world.js';

test('Ribeira prioritises the occupied L0, then L1 placeholders and complete sibling families', () => {
  const [e, n] = project(0, -8.61342, 41.14048);
  const focus = spawnRefinement(selectTiles(0, e, n, 'ultra'));
  assert.equal(focus.nearby.length, 9);
  assert.equal(focus.parents.size, 2);
  assert.equal(focus.bases.size, 32);
  let requests;
  const world = new World({ origin: new FloatingOrigin(e, n), adapter: {},
    createPool: () => ({ sync(next) { requests = next; }, pending: 0, close() {} }) });
  try {
    world.beginSpawn(e, n, 0);
    world.update(e, n, 15, 0);
    const ordered = [...requests.values()].sort(compareTileRequests);
    assert.equal(ordered[0].key, focus.nearby[0].key);
    assert.deepEqual(new Set(ordered.slice(1, 3).map(node => node.key)), new Set(focus.parents.keys()));
    assert.ok([...focus.bases.keys()].every(key => requests.get(key)?.baseOnly));
    assert.ok(ordered.filter(job => job.level === 0).every((job, i, jobs) =>
      i === 0 || jobs[i - 1].distance <= job.distance));
  } finally { world.close(); }
});

test('a landing across an L0 boundary resets visibility and uses the original arrival clock', () => {
  let requests, receive;
  const priority = key => requests.get(key)?.priority;
  const original = tileKey(0, 0, -1, 0), landing = tileKey(0, 0, 0, 0);
  const world = new World({ origin: new FloatingOrigin(-5, 250),
    adapter: { dispose() {}, mount() {}, show() {} },
    createPool: onResult => {
      receive = onResult;
      return { sync(next) { requests = next; }, pending: 0, close() {} };
    } });
  try {
    world.beginSpawn(-5, 250, 10);
    world.update(-5, 250, 15, 20);
    assert.ok(priority(original) > priority(landing));
    const request = requests.get(original);
    receive(request, { type: 'tile', payload: { ...request, meshes: [], colliders: [], places: [] } });
    world.update(-5, 250, 15, 25);
    assert.equal(world.stats().startup.firstL0Ms, 15);
    world.retargetSpawn(2, 250);
    world.update(2, 250, 15, 30);
    assert.ok(priority(landing) > 3);
    assert.equal(world.stats().startup.firstL0Ms, null);
    const next = requests.get(landing);
    receive(next, { type: 'tile', payload: { ...next, meshes: [], colliders: [], places: [] } });
    world.update(2, 250, 15, 40);
    assert.equal(world.stats().startup.firstL0Ms, 30);
  } finally { world.close(); }
});

test('the occupied L0 can complete after the arrival budget while the player remains on it', () => {
  let requests, receive;
  const occupied = tileKey(0, 0, 0, 0);
  const world = new World({ origin: new FloatingOrigin(2, 250),
    adapter: { dispose() {}, mount() {}, show() {} },
    createPool: onResult => {
      receive = onResult;
      return { sync(next) { requests = next; }, pending: 0, close() {} };
    } });
  try {
    world.beginSpawn(2, 250, 0);
    world.update(2, 250, 15, 0);
    const request = requests.get(occupied);
    world.update(2, 250, 15, 5_001);
    assert.equal([...requests.values()].sort(compareTileRequests)[0].key, occupied);
    world.update(-1, 250, 15, 5_010);
    assert.notEqual(requests.get(occupied)?.priority, request.priority);
    world.update(2, 250, 15, 5_020);
    assert.equal(requests.get(occupied)?.priority, request.priority);
    receive(request, { type: 'tile', payload: { ...request, meshes: [], colliders: [], places: [] } });
    world.update(2, 250, 15, 6_000);
    assert.equal(world.stats().startup.firstL0Ms, 6_000);
  } finally { world.close(); }
});

test('the loading status stays visible until the landing L0 is visible', () => {
  const elements = new Map();
  const previous = globalThis.document;
  globalThis.document = { getElementById(id) {
    if (!elements.has(id)) elements.set(id, { hidden: true, addEventListener() {} });
    return elements.get(id);
  } };
  try {
    const hud = createHud({});
    const boot = elements.get('boot-state');
    const metrics = { fps: 0, draws: 0, tris: 0, tiles: {}, pending: 0, memMB: 0,
      startup: { firstVisibleL0Ms: null } };
    const player = { mode: 'walk', speed: 0, h: 8, teleportPending: false };
    hud.update({ lat: 38, lon: -9, player, metrics });
    hud.ready();
    assert.equal(boot.hidden, false);
    assert.equal(boot.textContent, 'Loading ground…');
    metrics.startup.firstVisibleL0Ms = 501;
    hud.update({ lat: 38, lon: -9, player, metrics });
    hud.ready();
    assert.equal(boot.hidden, true);
    player.teleportPending = true;
    hud.update({ lat: 38, lon: -9, player, metrics });
    hud.ready();
    assert.equal(boot.hidden, false);
    player.teleportPending = false;
    player.spawning = true;
    metrics.startup.firstVisibleL0Ms = null;
    metrics.startup.groundUnavailable = true;
    hud.update({ lat: 38, lon: -9, player, metrics });
    hud.ready('Loading ground…');
    assert.equal(boot.textContent, 'Ground unavailable here · F to change mode');
    player.spawning = false;
    player.mode = 'fly';
    hud.update({ lat: 38, lon: -9, player, metrics });
    hud.ready();
    assert.equal(boot.hidden, true);
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});

test('the pool pumps behind a fast worker and pauses when completed payloads back up', () => {
  const workers = [], completions = [];
  class Slot extends EventTarget {
    sent = [];
    postMessage(data) { this.sent.push(data); }
    complete() { this.dispatchEvent(new MessageEvent('message', { data: { id: this.sent.at(-1).id, type: 'tile' } })); }
    terminate() {}
  }
  const pool = new TilePool(2, () => {
    const slot = new Slot();
    workers.push(slot);
    return slot;
  }, request => completions.push(request.key));
  const requests = new Map(Array.from({ length: 5 }, (_, i) => [i, { key: i, distance: i }]));
  pool.sync(requests);
  workers[1].complete();
  assert.equal(workers[1].sent.at(-1).request.key, 2);
  workers[1].complete();
  assert.equal(workers[1].sent.length, 2);
  assert.deepEqual(completions, [1, 2]);
  pool.sync(new Map([...requests].filter(([key]) => key !== 1 && key !== 2)), 1);
  assert.equal(workers[1].sent.at(-1).request.key, 3);
  pool.close();
});

test('the time budget admits one tile even when it exceeds the budget, then stops before the next tile', () => {
  const queue = new TileAdmissions();
  const order = [];
  let now = 0, closed = 0;
  for (const distance of [25, 10, 20, 5, 15]) {
    queue.push({ key: String(distance), distance }, { payload: { bitmap: { close() { closed++; } } } });
  }
  const mount = request => { order.push(request.distance); now += 4; };
  queue.drain(compareTileRequests, mount, { clock: () => now, budgetMs: 3, limit: 3 });
  assert.deepEqual(order, [5]);
  queue.drain(compareTileRequests, mount, { clock: () => now, budgetMs: Infinity, limit: 3 });
  assert.deepEqual(order, [5, 10, 15, 20]);
  queue.clear();
  assert.equal(closed, 1);
  assert.equal(queue.length, 0);
});

test('a plain sea fallback uses less admission capacity while coastal payloads keep their full cost', () => {
  const queue = new TileAdmissions();
  const sea = { type: 'tile', payload: { sea: true, meshes: [{ key: 'fallback.sea' }], plugins: {} } };
  const coast = { ...sea, payload: { ...sea.payload, plugins: { ocean: { implicitPlatform: null } } } };
  for (let distance = 0; distance < 8; distance++) queue.push({ distance }, sea);
  queue.push({ distance: 8 }, coast);
  queue.push({ distance: 9 }, sea);
  assert.equal(queue.weight, 3.25);
  const admitted = [];
  queue.drain(compareTileRequests, (request, data) => admitted.push(data), { clock: () => 0, budgetMs: 3, limit: 3 });
  assert.deepEqual(admitted, [...Array(8).fill(sea), coast]);
  assert.equal(queue.length, 1);
  assert.equal(queue.weight, 0.25);
  queue.clear();
  assert.equal(queue.weight, 0);
});
