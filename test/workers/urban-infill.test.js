import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { readUrbanTile } from '../buildings/urban-audit.mjs';
import { planBuildingInfill } from '../../client/buildings/infill.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { buildYardProps } from '../../client/props/build.js';
import { mergeTileInstances } from '../../client/workers/merge.js';
import { buildTilePayload, packedColliders } from '../../client/workers/tile-worker.js';
import { isUrbanInfillTile, prepareUrbanBuildingInput, urbanNeighbourhoodRequests } from '../../client/engine/urban-neighbours.js';
import { urbanFixture, workerHarness } from './urban-fixture.mjs';

function* orders(items) {
  if (!items.length) yield [];
  for (const tile of items) {
    for (const rest of orders(items.filter(other => other !== tile))) yield [tile, ...rest];
  }
}

test('all four Santarém tiles produce the same streamed houses in all 24 orders with cold and preloaded neighbours', async t => {
  const tiles = urbanFixture();
  const expected = new Map();
  const [west, east] = tiles.values();
  let warmHits = 0;
  for (const warmed of [false, true]) {
    for (const order of orders([...tiles.values()])) {
      let active;
      const preloaded = new Map(warmed ? [[east.key, structuredClone(east)]] : []);
      const worker = workerHarness(({ key }) => {
        if (key !== active.key && preloaded.has(key)) {
          warmHits++;
          return preloaded.get(key);
        }
        return structuredClone(tiles.get(key) ?? null);
      });
      for (const tile of order) {
        active = tile;
        const { type, payload, message } = await worker.start(tile).done;
        assert.equal(type, 'tile', message);
        const buildings = payload.meshes.filter(mesh => mesh.key.startsWith('bld.'));
        assert.ok(buildings.length > 0);
        const signature = { colliders: payload.colliders, buildings };
        if (expected.has(tile.key)) assert.deepEqual(signature, expected.get(tile.key));
        else expected.set(tile.key, signature);
      }
    }
  }
  assert.equal(warmHits, 24 * 3);

  const combined = [];
  for (const tile of tiles.values()) {
    const input = await prepareUrbanBuildingInput(tile, {}, ({ key }) => tiles.get(key));
    const houses = planBuildingInfill(tile, input);
    assert.deepEqual(expected.get(tile.key).colliders, packedColliders(tile, houses));
    for (const house of houses) combined.push({ tile, house });
  }
  assert.equal(new Set(combined.map(({ house }) => house.id)).size, combined.length);

  const seam = east.originX;
  const row = combined.flatMap(({ tile, house: { ring, id } }) => {
    if (tile.y !== west.y || Math.min(ring[1], ring[3], ring[5], ring[7]) < 239 ||
        Math.min(ring[1], ring[3], ring[5], ring[7]) > 246 || Math.abs(ring[1] - ring[3]) > .001) return [];
    const [a, b, c, d] = [ring[0], ring[2], ring[4], ring[6]].map(x => x + tile.originX);
    return [{ min: Math.min(a, b, c, d), max: Math.max(a, b, c, d), tile, id }];
  }).sort((a, b) => a.min - b.min);
  const i = row.findIndex(({ min, max }) => min < seam && max > seam);
  assert.ok(i > 0 && i < row.length - 1);
  const { min, max, tile } = row[i];
  assert.equal(Math.floor((min + max) / (2 * tile.size)), tile.x);
  for (const gap of [min - row[i - 1].max, row[i + 1].min - max]) {
    assert.ok(Math.abs(gap - .17) < .001, `expected the plot joint, got ${gap} m`);
  }
  t.diagnostic(`${combined.length} unique houses and 48 full four-tile orders`);
});

test('the Santarém read window covers the same sorted footprint owners on both sides', () => {
  const tiles = [...urbanFixture().values()];
  const addresses = urbanNeighbourhoodRequests(tiles[0]);
  assert.equal(addresses.length, 25);
  assert.ok(addresses.some(({ x, y }) => x === -96 && y === -96));
  assert.ok(addresses.some(({ x, y }) => x === -92 && y === -92));
  for (const tile of tiles) assert.deepEqual(urbanNeighbourhoodRequests(tile), addresses);
});

test('a failed edge read keeps the margin for that build, and cancelling stops a pending halo', async () => {
  const tiles = urbanFixture();
  const [west, east] = tiles.values();
  const waiting = Promise.withResolvers();
  let wait = false;
  let fail = true;
  const worker = workerHarness(({ key }, signal) => {
    if (key !== east.key) return structuredClone(tiles.get(key) ?? null);
    if (wait) {
      waiting.resolve(signal);
      return new Promise(() => {});
    }
    if (fail) throw new Error('injected decode failure');
    return structuredClone(east);
  });
  const failed = await worker.start(west).done;
  assert.equal(failed.type, 'tile', failed.message);
  const ringXs = failed.payload.colliders.filter(c => c.synthetic).map(c => c.bounds.maxX);
  assert.ok(ringXs.length > 0);
  assert.ok(ringXs.every(x => x <= west.size - 24));
  fail = false;
  const available = await worker.start(west).done;
  assert.equal(available.type, 'tile', available.message);
  assert.ok(available.payload.colliders.some(c => c.synthetic && c.bounds.maxX > west.size - 24));
  assert.ok(ringXs.every(x => x <= west.size - 24));

  wait = true;
  const job = worker.start(west);
  const signal = await waiting.promise;
  job.cancel();
  assert.equal((await job.done).type, 'cancelled');
  assert.equal(signal.aborted, true);
});

test('a dense Baixa tile makes no neighbour requests and adds only its planned yard batches', {
  skip: !existsSync('data/tiles-v8/0/0/-171/-207.bin.gz'),
}, async () => {
  const root = 'data/tiles-v8';
  const tile = readUrbanTile(root, 0, -171, -207);
  tile.key = '0/0/-171/-207';
  assert.equal(isUrbanInfillTile(tile), false);
  const calls = [];
  const worker = workerHarness(({ key }) => {
    calls.push(key);
    return structuredClone(tile);
  });
  const result = await worker.start(tile).done;
  assert.equal(result.type, 'tile', result.message);
  assert.deepEqual(calls, [tile.key]);
  const previous = await buildTilePayload({ ...tile, baseOnly: true, pluginIds: [], quality: 'high' },
    tile, { buildings: { buildBuildings }, ground: await import('../../client/ground/build.js') });
  const opts = { detail: 1, level: 0, quality: 'high' };
  const { instances } = buildYardProps(tile, { ...opts, infillPlan: planBuildingInfill(tile, opts) });
  assert.ok(instances.length > 0);
  assert.deepEqual(result.payload, structuredClone({ ...previous, instances: mergeTileInstances(instances) }));
});
