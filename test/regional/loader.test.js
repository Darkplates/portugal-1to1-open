import assert from 'node:assert/strict';
import test from 'node:test';
import { createRegionalData, prepare, cells } from '../../shared/regional-data.js';
import { prepareTileBuilders } from '../../client/workers/tile-worker.js';

const box = (x, y, width = 4096) => ({ minX: x, minY: y, maxX: x + width, maxY: y + width });
const index = JSON.stringify({ version: 1, zones: { 0: { '-1_0': true, '0_0': true, '1_0': ['0_0'] } } });

test('regional preparation is half-open, shares concurrent work and skips absent cells', async () => {
  const reads = [];
  const source = createRegionalData({
    root: new URL('https://fixture.invalid/client/regional/'),
    read: async url => {
      reads.push(url.pathname);
      return url.pathname.endsWith('index.json') ? index : JSON.stringify({ coast: url.pathname });
    },
  });
  assert.equal(source.isPrepared('coast', 0, box(-4096, 0)), false);
  assert.deepEqual(await Promise.all([
    source.prepare('coast', 0, box(-4096, 0)), source.prepare('coast', 0, box(-4096, 0)),
  ]), [true, true]);
  assert.equal(await source.prepare('coast', 0, box(-8192, 0)), true);
  assert.deepEqual(source.cells('coast', 0, box(-8192, 0)), []);
  assert.deepEqual(reads, ['/client/regional/coast/index.json', '/client/regional/coast/0/-1_0.json']);
  assert.equal(source.cells('coast', 0, box(-4096, 0))[0].x, -1);
  assert.equal(await source.prepare('coast', 0, box(4096, 0)), true);
  assert.equal(reads.at(-1), '/client/regional/coast/0/0_0.json');
});

test('regional LRU evicts old cells and accounts bounded raw bytes', async () => {
  const reads = [];
  const source = createRegionalData({ maxEntries: 2, read: async url => {
    reads.push(url.pathname);
    return url.pathname.endsWith('index.json') ? index : '{}';
  } });
  assert.equal(await source.prepare('coast', 0, box(-4096, 0)), true);
  assert.equal(await source.prepare('coast', 0, box(0, 0)), true);
  assert.equal(source.isPrepared('coast', 0, box(-4096, 0)), false);
  assert.deepEqual(source.cells('coast', 0, box(-4096, 0)), []);
  assert.equal(await source.prepare('coast', 0, box(-4096, 0)), true);
  assert.equal(reads.filter(path => path.endsWith('-1_0.json')).length, 2);
  assert.equal(source.stats().entries, 2);
  assert.equal(source.stats().rawBytes, Buffer.byteLength(index) + 2);
  const tiny = createRegionalData({ maxBytes: Buffer.byteLength(index) + 1,
    read: async url => url.pathname.endsWith('index.json') ? index : '{}' });
  assert.equal(await tiny.prepare('coast', 0, box(0, 0)), false);
  assert.ok(tiny.stats().rawBytes <= tiny.stats().maxBytes);
});

test('abort releases the wait while another tile can use the shared read', async () => {
  const started = Promise.withResolvers(), shard = Promise.withResolvers();
  const source = createRegionalData({ read: async url => {
    if (url.pathname.endsWith('index.json')) return index;
    started.resolve();
    return shard.promise;
  } });
  const controller = new AbortController();
  const tile = box(0, 0);
  const cancelled = source.prepare('coast', 0, tile, controller.signal);
  await started.promise;
  const other = source.prepare('coast', 0, tile);
  controller.abort();
  await assert.rejects(cancelled, { name: 'AbortError' });
  assert.equal(source.stats().pending, 1);
  shard.resolve('{}');
  assert.equal(await other, true);
  assert.equal(source.stats().pending, 0);
});

test('missing and invalid indexed assets fall back and can be retried', async () => {
  let valid = false;
  const source = createRegionalData({ retryMs: 0, read: async url => {
    if (url.pathname.endsWith('index.json')) return index;
    if (url.pathname.endsWith('-1_0.json')) throw new Error('Missing fixture');
    return valid ? '{}' : 'invalid JSON';
  } });
  assert.equal(await source.prepare('coast', 0, box(-4096, 0)), false);
  assert.equal(await source.prepare('coast', 0, box(0, 0)), false);
  valid = true;
  assert.equal(await source.prepare('coast', 0, box(0, 0)), true);
});

test('the default Node loader reads generated JSON via file URLs', async () => {
  const nearEspichel = box(-95_500, -139_000, 512);
  assert.equal(await prepare('coast', 0, nearEspichel), true);
  assert.ok(cells('coast', 0, nearEspichel)[0].data.chains.length);
});

test('tile worker waits for every prepare hook and aborts even when a hook ignores the signal', async () => {
  const tile = { zone: 0, size: 512 }, first = Promise.withResolvers(), second = Promise.withResolvers();
  const controller = new AbortController(), timings = {};
  const hook = gate => ({ prepare(value, signal) {
    assert.equal(value, tile);
    assert.equal(signal, controller.signal);
    return gate.promise;
  } });
  let built = false;
  const pending = prepareTileBuilders(tile, [['a', hook(first)], ['b', hook(second)]], controller.signal, timings)
    .then(() => { built = true; });
  first.resolve();
  await Promise.resolve();
  assert.equal(built, false);
  second.resolve();
  await pending;
  assert.equal(built, true);
  assert.ok(timings.prepare >= 0);
  const blocked = Promise.withResolvers();
  const cancelled = prepareTileBuilders(tile, [['a', hook(blocked)]], controller.signal);
  controller.abort();
  await assert.rejects(cancelled, { name: 'AbortError' });
  blocked.resolve();
});
