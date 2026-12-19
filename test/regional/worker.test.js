import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { buildTerrain } from '../../client/ground/terrain.js';
import { LAKE_MESH_KEY } from '../../client/ocean/lake-mesh.js';
import { listenForTiles } from '../../client/workers/tile-worker.js';
import { decodeTile } from '../../shared/tilecodec.js';

function worker() {
  const reply = Promise.withResolvers();
  let handler;
  listenForTiles({
    addEventListener(_type, callback) { handler = callback; },
    postMessage(data) { reply.resolve(data); },
  });
  return {
    load(request) {
      handler({ data: { id: 1, type: 'load', request: { profile: true, pluginIds: ['ocean'], baseOnly: true, ...request } } });
      return reply.promise;
    },
  };
}

test('a tile worker still builds precise shore and implicit platform for an older bake’s missing tile', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 404 }));
  const result = await worker().load({ key: '0/0/-186/-271', zone: 0, level: 0, x: -186, y: -271 });
  assert.equal(result.type, 'tile');
  assert.equal(result.payload.sea, true);
  assert.ok(result.payload.plugins.ocean.shore?.length);
  assert.equal(result.payload.plugins.ocean.implicitPlatform?.key, 'gnd.platform');
  assert.ok(result.profile.timings.prepare >= 0);
});

const lakePath = 'data/tiles-v8/4/0/-67/67.bin.gz';
test('prepared lake worker payload lowers the render bed and preserves collision heights', {
  skip: !existsSync(lakePath) && 'No v8 Sete Cidades tile',
}, async t => {
  const bytes = gunzipSync(readFileSync(lakePath)), tile = decodeTile(bytes);
  t.mock.method(globalThis, 'fetch', async () => new Response(bytes));
  const response = await worker().load({ key: '4/0/-67/67', zone: 4, level: 0, x: -67, y: 67, quality: 'ultra' });
  assert.equal(response.type, 'tile');
  const { payload } = response;
  assert.ok(payload.meshes.some(mesh => mesh.key === LAKE_MESH_KEY));
  assert.deepEqual(payload.terrain.heights, tile.terrain.heights);
  const old = buildTerrain(tile).meshes.find(mesh => mesh.key === 'gnd.terrain').positions;
  const adjusted = payload.meshes.find(mesh => mesh.key === 'gnd.terrain').positions;
  assert.equal(adjusted.length, old.length);
  assert.ok(adjusted.some((height, i) => i % 3 === 1 && height + 1 < old[i]));
});
