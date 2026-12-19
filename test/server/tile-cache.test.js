import assert from 'node:assert/strict';
import test from 'node:test';
import { TileBodyCache } from '../../server/tile-cache.mjs';

test('tile cache coalesces reads, makes hits recent and bounds retained compressed bytes', async () => {
  const cache = new TileBodyCache(4, 3);
  const body = Buffer.of(1, 2);
  let release, reads = 0;
  const first = cache.read('first', 2, () => {
    reads++;
    return new Promise(resolve => { release = resolve; });
  });
  const second = cache.read('first', 2, () => assert.fail('duplicates an in-flight read'));
  release(body);
  assert.equal(await first, body);
  assert.equal(await second, body);
  await cache.read('older', 2, () => body);
  assert.equal(await cache.read('first', 2, () => assert.fail('misses a cached tile')), body);
  await cache.read('third', 2, () => body);
  assert.equal(await cache.read('first', 2, () => assert.fail('evicts the most recent tile')), body);
  await cache.read('older', 2, () => { reads++; return body; });
  assert.equal(reads, 2);
  assert.equal(await cache.read('large', 4, () => assert.fail('buffers an oversized tile')), null);
});
