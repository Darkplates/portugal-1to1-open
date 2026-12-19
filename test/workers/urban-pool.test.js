import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { serialize } from 'node:v8';
import { TilePool } from '../../client/engine/pool.js';
import { coldBuildingColliders, findTeleportSpot, teleportTileRequests } from '../../client/engine/teleport.js';
import { prepareUrbanBuildingInput } from '../../client/engine/urban-neighbours.js';
import { LANDMARKS } from '../../client/landmarks/centro/registry.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { listenForTiles } from '../../client/workers/tile-worker.js';
import { readUrbanTile } from '../buildings/urban-audit.mjs';
import { centreControl, controls, scopedWorker } from './urban-cache-fixture.mjs';
import { urbanFixture } from './urban-fixture.mjs';

const request = { pluginIds: ['landscape'], landmarkIds: LANDMARKS.map(({ id }) => id), baseOnly: true,
  quality: 'high', time: 16, profile: true };
const digest = value => createHash('sha256').update(serialize(value)).digest('hex');

function* orders(items) {
  if (!items.length) yield [];
  for (const address of items) {
    for (const rest of orders(items.filter(other => other !== address))) yield [address, ...rest];
  }
}

function fixturePool(load, receive, count = 6) {
  const slots = [];
  const plans = [];
  const pool = new TilePool(count, () => {
    const listeners = {};
    let handle, terminated = false;
    listenForTiles({
      addEventListener(_type, callback) { handle = callback; },
      postMessage(data, buffers) {
        const reply = structuredClone(data, { transfer: buffers });
        queueMicrotask(() => {
          if (terminated) return;
          if (reply.type === 'urban-plan' && reply.owners) plans.push(reply);
          listeners.message({ data: reply });
        });
      },
    }, load);
    const slot = {
      jobs: [],
      addEventListener(type, callback) { listeners[type] = callback; },
      postMessage(data) {
        if (data.type === 'load') slot.jobs.push(data);
        queueMicrotask(() => { if (!terminated) handle({ data: structuredClone(data) }); });
      },
      terminate() { terminated = true; },
      crash() { listeners.error({ message: 'Injected worker crash' }); },
    };
    slots.push(slot);
    return slot;
  }, receive);
  return { pool, slots, plans };
}

for (const [site, x, y] of controls) {
  const data = process.env.PT_TEST_TILES ?? 'data/tiles-v8';
  test(`${site}: one pooled plan gives identical worker payloads and cold arrivals in all 24 orders`, {
    skip: !existsSync(`${data}/0/0/${x}/${y}.bin.gz`),
  }, async () => {
    const { neighbourhood, owners } = centreControl(x, y);
    const source = new Map(neighbourhood.requests.map(({ key, zone, x, y }) => [key, readUrbanTile(data, zone, x, y)]));
    const load = ({ key }) => structuredClone(source.get(key) ?? null);
    const worker = scopedWorker(listenForTiles, load);
    const baseline = new Map();
    const inputs = new Map();
    for (const address of owners) {
      const { payload, type, message } = await worker.run({ ...address, ...request });
      assert.equal(type, 'tile', message);
      baseline.set(address.key, payload);
      const tile = source.get(address.key);
      const input = await prepareUrbanBuildingInput(tile, request, ({ key }) => source.get(key));
      inputs.set(address.key, input);
      assert.deepEqual(coldBuildingColliders(tile, input, styleRuralBuildings, { includeOutlines: false }), payload.colliders);
    }

    let arrivals, finished;
    const { pool, plans } = fixturePool(load, (address, reply) => {
      arrivals.set(address.key, reply);
      if (arrivals.size === owners.length) finished.resolve();
    });
    const scope = new Set([neighbourhood.key]);
    try {
      for (const order of orders(owners)) {
        finished = Promise.withResolvers();
        arrivals = new Map();
        plans.length = 0;
        pool.sync(new Map(order.map(address => [address.key, { ...address, ...request }])), 0, scope);
        await finished.promise;
        assert.equal(plans.length, 1);
        assert.equal(plans[0].owners.size, owners.length);
        for (const address of owners) {
          const { type, message, payload, profile } = arrivals.get(address.key);
          assert.equal(type, 'tile', message);
          assert.deepEqual(payload, baseline.get(address.key));
          assert.equal(digest(payload), digest(baseline.get(address.key)));
          assert.equal(profile.timings[address === order[0] ? 'build.urbanPlanRuns' : 'build.infillShared'], 1);
          const tile = source.get(address.key);
          const { bounds } = payload.colliders.find(collider => collider.synthetic) ?? {};
          const target = { zone: tile.zone, e: tile.originX + (bounds ? (bounds.minX + bounds.maxX) / 2 : 256),
            n: tile.originY + (bounds ? (bounds.minY + bounds.maxY) / 2 : 256) };
          const window = teleportTileRequests(target, true);
          const cold = window.map(({ key }) => source.get(key));
          const warm = window.map(({ key }, i) => arrivals.has(key)
            ? { ...cold[i], colliders: arrivals.get(key).payload.colliders } : cold[i]);
          const opts = { exact: true, buildingRequest: request, urbanBuildingInputs: inputs, styleRuralBuildings };
          assert.deepEqual(findTeleportSpot(target, warm, opts), findTeleportSpot(target, cold, opts));
        }
        if (site === 'Santarém' && order.every((address, i) => address === owners[i])) {
          const baseRuns = [...arrivals.values()].reduce((sum, reply) =>
            sum + (reply.profile.timings['build.urbanPlanRuns'] ?? 0), 0);
          assert.equal(baseRuns, 1);
          assert.equal(arrivals.get(owners[0].key).payload.instances.reduce((sum, batch) =>
            sum + batch.matrices.length / 16, 0), 1, 'the pooled owner plan also feeds yard placement');
          arrivals.clear();
          finished = Promise.withResolvers();
          pool.sync(new Map(owners.map(address => [address.key, { ...address, ...request,
            baseOnly: false, extension: true }])), 0, scope);
          await finished.promise;
          assert.equal(plans.length, 1);
          for (const reply of arrivals.values()) {
            assert.equal(reply.type, 'tile', reply.message);
            assert.ok('build.props' in reply.profile.timings);
            assert.equal(reply.profile.timings['build.urbanPlanRuns'], undefined);
            assert.equal(reply.profile.timings['build.infill'], undefined);
          }
        }
        pool.sync(new Map());
      }
    } finally { pool.close(); }
  });
}

for (const failure of ['cancel', 'crash']) {
  test(`a queued centre finishes via per-owner plans after a leader ${failure}`, async () => {
    const tiles = urbanFixture();
    const { neighbourhood, owners } = centreControl(-94, -94);
    const requests = new Map(owners.map(address => [address.key, { ...address, ...request }]));
    const scope = new Set([neighbourhood.key]);
    const received = new Map();
    const finished = Promise.withResolvers();
    const { pool, slots, plans } = fixturePool(({ key }) => structuredClone(tiles.get(key) ?? null), (address, reply) => {
      received.set(address.key, reply);
      if (received.size === owners.length) finished.resolve();
    });
    try {
      pool.sync(requests, 0, scope);
      assert.equal(slots.flatMap(slot => slot.jobs).length, 1);
      if (failure === 'crash') slots[0].crash();
      else {
        const leader = requests.get(owners[0].key);
        requests.delete(leader.key);
        pool.sync(requests, 0, scope);
        requests.set(leader.key, leader);
        pool.sync(requests, 0, scope);
      }
      await finished.promise;
      assert.equal(plans.length, 0);
      for (const reply of received.values()) {
        assert.equal(reply.type, 'tile', reply.message);
        assert.equal(reply.profile.timings['build.infillShared'], undefined);
        assert.ok(reply.payload.colliders.some(collider => collider.synthetic));
      }
    } finally { pool.close(); }
  });
}

test('waiting centre siblings add zero dispatch round trips to an unrelated request with an idle worker', () => {
  const { neighbourhood, owners } = centreControl(-94, -94);
  const ordinary = { key: '0/1/0/0', zone: 0, level: 1, x: 0, y: 0, priority: -1 };
  const requests = new Map([...owners, ordinary].map(address => [address.key, address]));
  const { pool, slots } = fixturePool(() => new Promise(() => {}), () => {}, 2);
  try {
    pool.sync(requests, 0, new Set([neighbourhood.key]));
    assert.equal(slots[0].jobs[0].request, owners[0]);
    assert.equal(slots[1].jobs[0].request, ordinary);
    assert.equal(pool.queued, 3);
  } finally { pool.close(); }
});
