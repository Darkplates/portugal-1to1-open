import assert from 'node:assert/strict';
import test from 'node:test';
import { FloatingOrigin } from '../../client/engine/origin.js';
import { TilePool } from '../../client/engine/pool.js';
import { World } from '../../client/engine/world.js';
import { centreControl } from '../workers/urban-cache-fixture.mjs';

test('the world retains a centre while its owners are selected and releases it on departure', () => {
  const { neighbourhood, owners: [owner] } = centreControl(-94, -94);
  const scopes = [];
  const world = new World({
    adapter: {}, origin: new FloatingOrigin(), quality: 'high',
    createPool: () => ({ sync(_requests, _buffered, keys) { scopes.push(new Set(keys)); }, close() {} }),
  });
  try {
    world.update(owner.x * 512 + 256, owner.y * 512 + 256, 16, 0);
    assert.ok(scopes.at(-1).has(neighbourhood.key));
    world.update(0, 0, 16, 1_000);
    assert.ok(!scopes.at(-1).has(neighbourhood.key));
  } finally { world.close(); }
});

test('the pool prefers an already warm idle slot without delaying a job for a busy slot', () => {
  const { neighbourhood, owners } = centreControl(-94, -94);
  const slots = [];
  const pool = new TilePool(2, () => {
    const callbacks = {}, messages = [];
    const slot = {
      addEventListener(type, receive) { callbacks[type] = receive; },
      postMessage(data) { messages.push(data); },
      terminate() {},
      messages,
      reply() {
        const { id } = messages.findLast(({ type }) => type === 'load');
        callbacks.message({ data: { id, type: 'tile', payload: {} } });
      },
    };
    slots.push(slot);
    return slot;
  }, () => {});
  const busy = { key: 'other', priority: 2, level: 1 };
  const scope = new Set([neighbourhood.key]);
  function sync(requests, keys = scope) {
    pool.sync(new Map(requests.map(request => [request.key, request])), 0, keys);
  }
  try {
    sync([busy, owners[0]]);
    assert.equal(slots[0].messages.at(-1).request, busy);
    assert.equal(slots[1].messages.at(-1).request, owners[0]);
    slots[0].reply();
    slots[1].reply();
    sync([owners[1]]);
    assert.equal(slots[1].messages.at(-1).request, owners[1]);
    sync([owners[1], owners[2]]);
    assert.equal(slots[0].messages.at(-1).request, owners[2]);
    sync([], new Set());
    for (const { messages } of slots) assert.deepEqual(messages.at(-1), { type: 'urban-scope', keys: [] });
  } finally { pool.close(); }
});
