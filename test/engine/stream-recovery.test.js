import assert from 'node:assert/strict';
import test from 'node:test';
import { FloatingOrigin } from '../../client/engine/origin.js';
import { TilePool } from '../../client/engine/pool.js';
import { World } from '../../client/engine/world.js';
import { tileKey } from '../../client/engine/lod.js';
import { centreControl } from '../workers/urban-cache-fixture.mjs';

function poolFixture(count = 2) {
  const workers = [], replies = [], warnings = [];
  const pool = new TilePool(count, () => {
    const listeners = new Map(), jobs = [];
    const worker = {
      jobs, terminated: false,
      addEventListener(type, receive) { listeners.set(type, receive); },
      postMessage(data) { if (data.type === 'load') jobs.push(data); },
      terminate() { this.terminated = true; },
      reply(data) { listeners.get('message')({ data: { id: jobs.at(-1).id, ...data } }); },
      crash() { listeners.get('error')({ message: 'Injected worker crash' }); },
    };
    workers.push(worker);
    return worker;
  }, (request, data) => replies.push({ request, data }), { jobTimeoutMs: 25, warn: message => warnings.push(message) });
  return { pool, workers, replies, warnings };
}

test('a silent urban leader is terminated, releases its siblings, and retries once without sharing', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { pool, workers, replies, warnings } = poolFixture();
  const { neighbourhood, owners: [first, sibling] } = centreControl(-94, -94);
  const leader = { ...first, priority: 1 };
  const other = { key: '0/1/0/0', level: 1 };
  const wanted = new Map([leader, sibling, other].map(request => [request.key, request]));
  const scope = new Set([neighbourhood.key]);
  try {
    pool.sync(wanted, 0, scope);
    assert.equal(workers[0].jobs[0].urbanPlan, true);
    assert.equal(workers[1].jobs[0].request, other);
    workers[1].reply({ type: 'tile', payload: {} });
    wanted.delete(other.key);
    pool.sync(wanted, 0, scope);
    assert.equal(pool.queued, 1);
    t.mock.timers.tick(25);
    assert.equal(workers[0].terminated, true);
    assert.deepEqual(new Set([workers[1], workers[2]].map(worker => worker.jobs.at(-1).request)), new Set([leader, sibling]));
    assert.ok([workers[1], workers[2]].every(worker => worker.jobs.at(-1).urbanPlan === undefined));
    const siblingWorker = [workers[1], workers[2]].find(worker => worker.jobs.at(-1).request === sibling);
    siblingWorker.reply({ type: 'tile', payload: {} });
    let closed = 0;
    workers[0].reply({ type: 'tile', payload: { bitmap: { close() { closed++; } } } });
    assert.equal(closed, 1);
    t.mock.timers.tick(25);
    assert.equal(pool.pending, 0);
    assert.deepEqual(replies.map(({ data }) => data.type), ['tile', 'tile', 'error']);
    assert.equal(replies.at(-1).request, leader);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /0\/0\/-94\/-94 \(urban plan\).*25 ms/);
  } finally { pool.close(); }
});

test('a worker crash followed by a reported build error settles after two attempts', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { pool, workers, replies, warnings } = poolFixture(1);
  const broken = { key: '0/0/0/0', level: 0, revision: 1 };
  try {
    pool.sync(new Map([[broken.key, broken]]));
    workers[0].crash();
    pool.sync(new Map([[broken.key, { ...broken }]]));
    workers[1].reply({ type: 'error', message: 'Injected build error' });
    assert.equal(replies.length, 1);
    assert.match(replies[0].data.message, /tile build: Injected build error/);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /0\/0\/0\/0 \(tile build\)/);
    t.mock.timers.tick(1_000);
    assert.equal(workers.flatMap(worker => worker.jobs).length, 2);
    assert.equal(pool.pending, 0);
  } finally { pool.close(); }
});

test('a cancelled job that never acknowledges cancellation releases its slot without a retry', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { pool, workers, replies, warnings } = poolFixture(1);
  const first = { key: '0/0/0/0', level: 0, revision: 1 };
  const revised = { ...first, revision: 2 };
  try {
    pool.sync(new Map([[first.key, first]]));
    pool.sync(new Map([[revised.key, revised]]));
    t.mock.timers.tick(25);
    assert.equal(workers[0].terminated, true);
    assert.equal(workers[1].jobs[0].request, revised);
    assert.equal(warnings.length, 0);
    assert.equal(replies.length, 0);
  } finally { pool.close(); }
  t.mock.timers.tick(25);
  assert.equal(workers.length, 2);
});

test('World admits through a stuck program wait and streams around terminal base and extension failures', async () => {
  const occupied = tileKey(0, 0, 0, 0), stalled = tileKey(0, 0, 1, 0), incomplete = tileKey(0, 0, 0, 1);
  const link = Promise.withResolvers();
  const visible = new Set(), problems = [], attempted = [];
  let requests, receive;
  const world = new World({
    origin: new FloatingOrigin(250, 250), programWaitMs: 50, quality: 'low',
    adapter: {
      stage(tile) { if (tile.key === stalled && tile.baseOnly) return link.promise; },
      show(tile, on) { if (on) visible.add(tile.key); else visible.delete(tile.key); },
      dispose() {}, extend() {}, problem(key, message) { problems.push({ key, message }); },
    },
    createPool: onResult => {
      receive = onResult;
      return { sync(next) { requests = next; }, get pending() { return requests?.size ?? 0; }, close() {} };
    },
  });
  function reply(request, data) {
    attempted.push(request);
    receive(request, data ?? { type: 'tile', payload: { ...request, meshes: [], colliders: [], places: [] } });
  }
  try {
    world.beginSpawn(250, 250, 0);
    world.update(250, 250, 15, 0, Infinity);
    reply(requests.get(stalled));
    reply(requests.get(incomplete));
    world.update(250, 250, 15, 0, Infinity);
    assert.equal(world.cache.has(stalled), false);
    assert.equal(requests.has(stalled), false);
    world.update(250, 250, 15, 50, Infinity);
    assert.equal(world.cache.has(stalled), true);
    reply(requests.get(occupied), { type: 'error', message: 'Injected terminal failure' });
    world.update(250, 250, 15, 50, Infinity);
    assert.equal(world.stats().startup.groundUnavailable, true);
    for (let frame = 0; frame < 500 && !world.streamReady; frame++) {
      for (const request of [...requests.values()].slice(0, 3)) {
        reply(request, request.key === incomplete && request.extension
          ? { type: 'error', message: 'Injected extension failure' } : undefined);
      }
      world.update(250, 250, 15, 51 + frame, Infinity);
    }
    assert.equal(world.streamReady, true);
    assert.equal(world.stats().pending, 0);
    assert.equal(visible.has(stalled), true);
    assert.equal(visible.has(occupied), false);
    assert.equal(visible.has(incomplete), true);
    assert.equal(world.cache.peek(incomplete).baseOnly, true);
    assert.equal(attempted.filter(request => request.key === occupied).length, 1);
    assert.equal(attempted.filter(request => request.key === incomplete && request.extension).length, 1);
    assert.match(problems.find(problem => problem.key === stalled).message, /Program preparation timed out/);
    link.reject(new Error('Late compilation rejection'));
    await link.promise.catch(() => {});
    assert.equal(problems.filter(problem => problem.key === stalled).length, 1);
    assert.equal(world.stats().pending, 0);
    world.beginSpawn(250, 250, 1_000);
    world.update(250, 250, 15, 1_000, Infinity);
    assert.ok(requests.has(occupied));
    assert.equal(world.stats().startup.groundUnavailable, false);
  } finally { world.close(); }
});
