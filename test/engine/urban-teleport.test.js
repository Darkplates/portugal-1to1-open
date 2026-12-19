import assert from 'node:assert/strict';
import test from 'node:test';
import { CollisionWorld } from '../../client/engine/collision.js';
import { Player } from '../../client/engine/player.js';
import { coldBuildingColliders, connectTeleport, teleportTileRequests } from '../../client/engine/teleport.js';
import { prepareUrbanBuildingInput, urbanNeighbourhoodRequests } from '../../client/engine/urban-neighbours.js';
import { urbanFixture, workerHarness } from '../workers/urban-fixture.mjs';

test('cold teleport reuses decoded tiles and reconstructs the streamed colliders across the edge', async () => {
  const fixtures = urbanFixture();
  const payloads = new Map();
  const worker = workerHarness(({ key }) => structuredClone(fixtures.get(key) ?? null));
  const collision = new CollisionWorld();
  let target;
  for (const tile of fixtures.values()) {
    const result = await worker.start(tile).done;
    assert.equal(result.type, 'tile', result.message);
    const { payload } = result;
    payloads.set(tile.key, payload);
    const opts = await prepareUrbanBuildingInput(tile, { pluginIds: [], quality: 'high' },
      ({ key }) => fixtures.get(key));
    const cold = coldBuildingColliders(tile, opts, undefined, { includeOutlines: false });
    assert.deepEqual(cold, payload.colliders);
    collision.add(payload);
    for (const collider of cold) {
      const { minX, maxX, minY, maxY } = collider.bounds;
      if (collider.synthetic && minX < 512 && maxX > 512) {
        target = { e: tile.originX + (512 + maxX) / 2, n: tile.originY + (minY + maxY) / 2, zone: 0 };
      }
    }
  }
  assert.ok(target, 'fixture needs a house extending beyond its west owner');
  assert.equal(collision.overlaps(0, target.e, target.n, .1, 0, 1.8), true);

  const player = new Player(), events = new EventTarget(), reads = [];
  let warm = false;
  const world = {
    cache: { peek: key => warm ? payloads.get(key) : undefined },
    adapter: { pluginIds: () => [] },
    quality: 'high', retargetSpawn() {},
  };
  const scope = { __game: { player, teleport() {
    player.teleport(target.zone, target.e, target.n);
    events.dispatchEvent(new CustomEvent('teleport', { detail: target }));
    return true;
  } } };
  const disconnect = connectTeleport({ events, player, world }, [], false, {
    scope, load({ key }) {
      reads.push(key);
      return fixtures.get(key) ?? null;
    },
  });
  try {
    scope.__game.teleport();
    await new Promise(resolve => setImmediate(resolve));
    reads.length = 0;
    const pose = () => ({ mode: player.mode, e: player.e, n: player.n, h: player.h });
    assert.equal(await scope.__game.teleport(0, 0, { exact: true, mode: 'walk' }), true);
    const cold = pose();
    assert.ok(cold.mode !== 'walk' || cold.e !== target.e || cold.n !== target.n);
    assert.ok(cold.h < 1_000, 'landing was resolved using the loaded terrain and colliders');
    const baseReads = teleportTileRequests(target, true).map(({ key }) => key);
    const haloReads = urbanNeighbourhoodRequests(fixtures.values().next().value).map(({ key }) => key);
    assert.equal(new Set(reads).size, reads.length);
    assert.deepEqual(new Set(reads), new Set([...baseReads, ...haloReads]));

    warm = true;
    reads.length = 0;
    assert.equal(await scope.__game.teleport(0, 0, { exact: true, mode: 'walk' }), true);
    assert.deepEqual(pose(), cold);
    assert.deepEqual(reads, baseReads);
  } finally { disconnect(); }
});
