import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeTile, emptyTile, encodeTile } from '../../shared/tilecodec.js';
import { fallbackBlocks } from '../../client/workers/fallback.js';
import { buildTilePayload, transferables } from '../../client/workers/tile-worker.js';

test('block geometry preserves the roof and wall winding and skips invalid inputs', () => {
  const tile = emptyTile(0, 2, -1, 2);
  tile.terrain.heights.fill(5);
  tile.blocks = [{ x: 8, y: 9, w: 4, d: 6, h: 3 }, { x: 0, y: 0, w: 0, d: 1, h: 1 },
    { x: 0, y: NaN, w: 1, d: 1, h: 1 }];
  const [mesh] = fallbackBlocks(tile);
  assert.equal(mesh.positions.length, 60);
  assert.equal(mesh.indices.length, 30);
  assert.deepEqual([...mesh.positions.slice(0, 12)], [6, 8, -6, 6, 5, -6, 10, 5, -6, 10, 8, -6]);
  assert.deepEqual([...mesh.positions.slice(48)], [6, 8, -6, 10, 8, -6, 10, 8, -12, 6, 8, -12]);
  assert.deepEqual([...mesh.indices.slice(24)], [16, 17, 18, 16, 18, 19]);
  assert.deepEqual([...mesh.normals.slice(48)], [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]);
  assert.deepEqual([...mesh.colors.slice(48, 51)], [0x98, 0x72, 0x5d]);
});

test('the worker transfers packed collider views and only the landcover bytes from the encoded tile', async () => {
  const tile = decodeTile(encodeTile(emptyTile(0, 0, -1, 0)));
  const { landcover } = tile;
  const wall = { ring: new Float32Array([0, 0, 8, 0, 8, 8, 0, 8]),
    holes: [new Float32Array([2, 2, 2, 6, 6, 6, 6, 2])], baseZ: 0, groundZ: 0, height: 7 };
  tile.buildings = [wall, { ...wall, ring: wall.ring.map(value => value + 20), holes: [] }];
  const payload = await buildTilePayload(tile, tile, { ground: { buildTerrain: () => [] } });
  const buffers = transferables(payload);
  const packed = payload.colliders[0].ring.buffer;
  assert.equal(payload.colliders[0].holes[0].buffer, packed);
  assert.equal(payload.colliders[1].ring.buffer, packed);
  assert.equal(buffers.filter(buffer => buffer === packed).length, 1);
  assert.ok(!buffers.includes(landcover.cls.buffer));
  assert.equal(payload.landcover.cls.buffer.byteLength, landcover.cls.byteLength);
  const copy = structuredClone(payload, { transfer: buffers });
  assert.deepEqual(copy.colliders[0].holes[0], wall.holes[0]);
  assert.deepEqual(copy.colliders[1].ring, tile.buildings[1].ring);
  assert.deepEqual(copy.landcover.cls, landcover.cls);
});

test('building geometry can finish while regional data is pending and Ground and plugins wait for it', async () => {
  const tile = emptyTile(1, 0, -38, -43);
  const request = { ...tile, key: '1/0/-38/-43', quality: 'high' };
  const calls = [];
  const modules = {
    buildings: { buildBuildings() { calls.push('buildings'); return []; } },
    ground: { buildTerrain() { calls.push('terrain'); return []; } },
    plugins: { ocean() { calls.push('ocean'); return { data: { kind: 2 } }; } },
  };
  const { promise, resolve } = Promise.withResolvers();
  const building = buildTilePayload(request, tile, modules, undefined, undefined, () => {
    calls.push('regional');
    return promise;
  });
  assert.deepEqual(calls, ['buildings', 'regional']);
  resolve();
  const result = await building;
  assert.deepEqual(calls, ['buildings', 'regional', 'terrain', 'ocean']);
  assert.deepEqual(result, await buildTilePayload(request, tile, modules));
});
