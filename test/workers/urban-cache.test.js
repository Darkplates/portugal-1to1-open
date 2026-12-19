import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { TILE_SIZE } from '../../shared/enums.js';
import { listenForTiles } from '../../client/workers/tile-worker.js';
import { UrbanTileCache } from '../../client/workers/urban-cache.js';
import { coldBuildingColliders, findTeleportSpot, teleportTileRequests } from '../../client/engine/teleport.js';
import { prepareUrbanBuildingInput } from '../../client/engine/urban-neighbours.js';
import { LANDMARKS } from '../../client/landmarks/centro/registry.js';
import { readUrbanTile } from '../buildings/urban-audit.mjs';
import { centreControl, controls, scopedWorker } from './urban-cache-fixture.mjs';
import { urbanFixture } from './urban-fixture.mjs';

function* orders(items) {
  if (!items.length) yield [];
  for (const address of items) {
    for (const rest of orders(items.filter(other => other !== address))) yield [address, ...rest];
  }
}

const request = { pluginIds: [], landmarkIds: LANDMARKS.map(({ id }) => id), baseOnly: true,
  quality: 'high', time: 16, profile: true };

function signature({ payload: { meshes, colliders, terrain } }) {
  return { meshes: meshes.filter(mesh => mesh.key.startsWith('bld.')), colliders, terrain };
}

for (const [site, x, y] of controls) {
  const data = process.env.PT_TEST_TILES ?? 'data/tiles-v8';
  test(`${site}: all owner's buffers and colliders match the unmemoised path in every visit order`, {
    skip: !existsSync(`${data}/0/0/${x}/${y}.bin.gz`),
  }, async t => {
    const { neighbourhood, owners } = centreControl(x, y);
    const source = new Map(neighbourhood.requests.map(({ key, zone, x, y }) => [key, readUrbanTile(data, zone, x, y)]));
    const reads = [];
    const load = ({ key }) => {
      reads.push(key);
      return structuredClone(source.get(key) ?? null);
    };
    const worker = scopedWorker(listenForTiles, load);
    const baselines = new Map();
    for (const address of owners) {
      const reply = await worker.run({ ...address, ...request });
      assert.equal(reply.type, 'tile', reply.message);
      baselines.set(address.key, signature(reply));
    }

    let runs = 0;
    for (const order of orders(owners)) {
      worker.retain([neighbourhood.key]);
      reads.length = 0;
      for (const address of order) {
        const reply = await worker.run({ ...address, ...request });
        assert.equal(reply.type, 'tile', reply.message);
        assert.deepEqual(signature(reply), baselines.get(address.key));
        assert.equal(reply.profile.timings['build.infillHit'], undefined);
        runs++;
      }
      assert.equal(reads.length, neighbourhood.requests.length);
      assert.equal(new Set(reads).size, reads.length);
      for (const address of [...order].reverse()) {
        const reply = await worker.run({ ...address, ...request });
        assert.equal(reply.type, 'tile', reply.message);
        assert.equal(reply.profile.timings['build.infillHit'], 1);
        assert.deepEqual(signature(reply), baselines.get(address.key));
      }
      assert.equal(reads.length, neighbourhood.requests.length, 'warm rebuilds make no reads');
      worker.retain([]);
    }
    t.diagnostic(`${runs} first-time owner computations and ${runs} repeat-owner plan hits`);

    const inputs = new Map();
    for (const address of owners) {
      const tile = source.get(address.key);
      const input = await prepareUrbanBuildingInput(tile, request, ({ key }) => source.get(key));
      inputs.set(address.key, input);
      assert.deepEqual(coldBuildingColliders(tile, input, undefined, { includeOutlines: false }),
        baselines.get(address.key).colliders);
    }
    for (const address of owners) {
      const tile = source.get(address.key);
      const hit = baselines.get(address.key).colliders.find(collider => collider.synthetic)?.bounds;
      const target = { zone: 0,
        e: tile.originX + (hit ? (hit.minX + hit.maxX) / 2 : TILE_SIZE[0] / 2),
        n: tile.originY + (hit ? (hit.minY + hit.maxY) / 2 : TILE_SIZE[0] / 2),
      };
      const tiles = teleportTileRequests(target, true).map(({ key }) => source.get(key));
      const streamed = teleportTileRequests(target, true).map(({ key }, i) => baselines.has(key)
        ? { ...tiles[i], colliders: baselines.get(key).colliders } : tiles[i]);
      const options = { exact: true, buildingRequest: request, urbanBuildingInputs: inputs };
      assert.deepEqual(findTeleportSpot(target, streamed, options), findTeleportSpot(target, tiles, options));
    }
  });
}

test('the visit cache evicts old decoded tiles and visits and releases a departed centre', async () => {
  const cache = new UrbanTileCache();
  const centres = controls.map(([, x, y]) => centreControl(x, y));
  cache.retain(centres.map(({ neighbourhood }) => neighbourhood.key));
  const first = cache.visit(centres[0].owners[0]).visit;
  const signal = new AbortController().signal;
  let reads = 0;
  const load = () => { reads++; return null; };
  const addresses = Array.from({ length: 33 }, (_, x) => ({ zone: 0, level: 0, x, y: 0, key: `0/0/${x}/0` }));
  for (const address of addresses) await first.read(address, load, signal);
  await first.read(addresses[32], load, signal);
  assert.equal(reads, 33);
  await first.read(addresses[0], load, signal);
  assert.equal(reads, 34);
  cache.visit(centres[1].owners[0]);
  cache.visit(centres[2].owners[0]);
  const reentered = cache.visit(centres[0].owners[0]).visit;
  assert.notEqual(reentered, first);
  cache.retain([]);
  assert.equal(cache.visit(centres[0].owners[0]), undefined);
  cache.retain([centres[0].neighbourhood.key]);
  assert.notEqual(cache.visit(centres[0].owners[0]).visit, reentered);
});

test('a scoped worker retries halo failures without remembering the incomplete plan', async () => {
  const tiles = urbanFixture();
  const [west, east] = [...tiles.values()];
  const { neighbourhood } = centreControl(west.x, west.y);
  let failed = false, tries = 0;
  const worker = scopedWorker(listenForTiles, ({ key }) => {
    if (key === east.key && !failed) {
      tries++;
      throw new Error('injected read failure');
    }
    if (key === east.key) tries++;
    return structuredClone(tiles.get(key) ?? null);
  });
  worker.retain([neighbourhood.key]);
  const before = await worker.run({ ...west, ...request });
  assert.equal(before.type, 'tile', before.message);
  failed = true;
  const after = await worker.run({ ...west, ...request });
  assert.equal(after.type, 'tile', after.message);
  assert.notDeepEqual(signature(before), signature(after));
  assert.equal(after.profile.timings['build.infillHit'], undefined);
  const warm = await worker.run({ ...west, ...request });
  assert.equal(warm.profile.timings['build.infillHit'], 1);
  assert.equal(tries, 2);
});
