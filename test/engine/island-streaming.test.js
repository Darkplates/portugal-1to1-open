import assert from 'node:assert/strict';
import test from 'node:test';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { LC } from '../../shared/enums.js';
import { decodeTile, encodeTile } from '../../shared/tilecodec.js';
import { replayTeleport } from '../../client/engine/measure-island-streaming.mjs';
import { makeMockTile } from '../../client/engine/mock.js';
import { buildTilePayload, listenForTiles } from '../../client/workers/tile-worker.js';
import * as ground from '../../client/ground/build.js';
import * as buildings from '../../client/buildings/build.js';
import * as props from '../../client/props/build.js';

test('a coastal fixture dispatches the occupied L0 first and returns the original base and extension payloads', async t => {
  const camera = { lat: 32.65, lon: -16.91, time: 12.5 };
  const zone = zoneForLonLat(camera.lon, camera.lat);
  const [x, y] = tileOf(0, ...project(zone, camera.lon, camera.lat));
  const key = `${zone}/0/${x}/${y}`;
  const fixture = makeMockTile(zone, 0, x, y);
  fixture.landcover.cls.fill(LC.BUILTUP);
  const bytes = encodeTile(fixture);
  t.mock.method(globalThis, 'fetch', async path =>
    path === `/tiles/${key}.bin` ? new Response(bytes) : new Response(null, { status: 404 }));

  const received = new Map(), requests = new Map();
  const createWorker = () => {
    let handle, receive, closed = false;
    listenForTiles({
      addEventListener(_type, callback) { handle = callback; },
      postMessage(data, buffers) {
        const reply = structuredClone(data, { transfer: buffers });
        if (closed) return;
        if (reply.payload?.key === key) {
          received.set(reply.payload.terrain ? 'base' : 'extension', reply.payload);
        }
        queueMicrotask(() => receive({ data: reply }));
      },
    });
    return {
      addEventListener(type, callback) { if (type === 'message') receive = callback; },
      postMessage(data) {
        if (data.request?.key === key) requests.set(data.request.extension ? 'extension' : 'base', data.request);
        queueMicrotask(() => handle({ data }));
      },
      terminate() { closed = true; },
    };
  };
  const result = await replayTeleport(camera, { createWorker, quality: 'low', pluginIds: [], count: 2, cadence: 1 });
  assert.equal(result.firstDispatched[0], key);
  assert.notEqual(result.firstLandL0Ms, null, 'occupied L0 mounted with land');
  assert.notEqual(result.firstVisibleL0Ms, null, JSON.stringify({
    occupied: result.occupied, mounted: result.mounted, visible: result.visible, sea: result.sea,
  }));
  assert.notEqual(result.idleMs, null, 'stream settled');
  assert.ok(result.hasVisibleLandL0);
  assert.equal(result.pending, 0);
  assert.ok(result.sea.some(count => count > 0));
  assert.equal(requests.get('base').baseOnly, true);
  assert.equal(requests.get('extension').extension, true);
  for (const [phase, request] of requests) {
    const reference = await buildTilePayload(request, decodeTile(bytes), { ground, buildings, props });
    assert.deepEqual(received.get(phase), reference, phase);
  }
});
