import assert from 'node:assert/strict';
import test from 'node:test';
import { TilePool } from '../../client/engine/pool.js';

function readyFixture(count = 1, options = {}) {
  const workers = [], replies = [], warnings = [];
  const pool = new TilePool(count, () => {
    const listeners = new Map(), jobs = [];
    const worker = {
      jobs, terminated: false,
      addEventListener(type, receive) { listeners.set(type, receive); },
      postMessage(data) { if (data.type === 'load') jobs.push(data); },
      terminate() { this.terminated = true; },
      ready() { listeners.get('message')({ data: { type: 'ready' } }); },
      reply(data) { listeners.get('message')({ data: { id: jobs.at(-1).id, ...data } }); },
    };
    workers.push(worker);
    return worker;
  }, (request, data) => replies.push({ request, data }),
  { jobTimeoutMs: 100, readyTimeoutMs: 1_000, awaitReady: true, warn: message => warnings.push(message), ...options });
  return { pool, workers, replies, warnings };
}

const tile = (key, extra) => ({ key, level: 0, revision: 1, ...extra });

test('workers are created with the pool, before any job', () => {
  const { pool, workers } = readyFixture(3);
  try {
    assert.equal(workers.length, 3);
    assert.ok(workers.every(worker => worker.jobs.length === 0));
  } finally { pool.close(); }
});

test('a job posted before the worker is ready is not timed until the worker announces it is ready', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { pool, workers, replies, warnings } = readyFixture();
  const request = tile('0/0/0/0');
  try {
    pool.sync(new Map([[request.key, request]]));
    assert.equal(workers[0].jobs.length, 1, 'the job is handed over at once and waits in the worker');
    // Importing takes far longer than a job may.
    t.mock.timers.tick(900);
    assert.equal(workers[0].terminated, false);
    workers[0].ready();
    t.mock.timers.tick(99);
    assert.equal(workers[0].terminated, false, 'the job clock started at ready');
    workers[0].reply({ type: 'tile', payload: {} });
    t.mock.timers.tick(1_000);
    assert.equal(workers.length, 1);
    assert.deepEqual(replies.map(({ data }) => data.type), ['tile']);
    assert.equal(warnings.length, 0);
  } finally { pool.close(); }
});

test('on a ready worker the clock starts when the job is posted, and a stuck job is retried once', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { pool, workers, replies, warnings } = readyFixture();
  const request = tile('0/0/0/0');
  try {
    workers[0].ready();
    t.mock.timers.tick(5_000);
    pool.sync(new Map([[request.key, request]]));
    t.mock.timers.tick(100);
    assert.equal(workers[0].terminated, true);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /No reply within 100 ms\. Retrying once/);
    // The replacement must import again: its retry is not timed until it is ready.
    assert.equal(workers[1].jobs[0].request, request);
    t.mock.timers.tick(500);
    assert.equal(workers[1].terminated, false);
    workers[1].ready();
    t.mock.timers.tick(100);
    assert.equal(workers[1].terminated, true);
    assert.equal(replies.length, 1);
    assert.equal(replies[0].data.type, 'error');
    assert.match(replies[0].data.message, /tile build: No reply within 100 ms/);
    assert.equal(pool.pending, 0);
  } finally { pool.close(); }
});

test('a worker that never becomes ready is replaced after the ready timeout', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { pool, workers, warnings } = readyFixture();
  const request = tile('0/0/0/0');
  try {
    pool.sync(new Map([[request.key, request]]));
    t.mock.timers.tick(999);
    assert.equal(workers[0].terminated, false);
    t.mock.timers.tick(1);
    assert.equal(workers[0].terminated, true);
    assert.match(warnings[0], /Worker not ready within 1000 ms\. Retrying once/);
    assert.equal(workers[1].jobs[0].request, request);
  } finally { pool.close(); }
});

test('an idle worker that is not ready yet holds no timer, and a repeated ready is harmless', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { pool, workers, replies } = readyFixture();
  const request = tile('0/0/0/0');
  try {
    t.mock.timers.tick(10_000);
    assert.equal(workers[0].terminated, false);
    workers[0].ready();
    workers[0].ready();
    pool.sync(new Map([[request.key, request]]));
    workers[0].ready();
    t.mock.timers.tick(99);
    workers[0].reply({ type: 'tile', payload: {} });
    assert.equal(replies.length, 1);
    assert.equal(workers[0].terminated, false);
  } finally { pool.close(); }
});

test('without awaitReady a worker counts as ready at once', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { pool, workers } = readyFixture(1, { awaitReady: false });
  const request = tile('0/0/0/0');
  try {
    pool.sync(new Map([[request.key, request]]));
    t.mock.timers.tick(100);
    assert.equal(workers[0].terminated, true);
  } finally { pool.close(); }
});
