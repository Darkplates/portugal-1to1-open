import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { Worker } from 'node:worker_threads';
import { cliffMeshNormals, cliffTransfers } from '../../client/landscape/cliff-job.js';
import { buildCliffPatch } from '../../client/landscape/cliffs.js';
import { loadHeadland, renderMeshes } from './headland-audit.mjs';
import { withArchivedRevision } from '../shared/paired-timing.mjs';

const v10 = new URL('../../data/tiles-v10/manifest.json', import.meta.url);
const workerUrl = new URL('../../client/landscape/cliff-worker.js', import.meta.url);
const bytes = array => new Uint8Array(array.buffer, array.byteOffset, array.byteLength);

function digest(patch, colors = true) {
  const hash = createHash('sha256');
  const add = array => hash.update(bytes(array));
  for (const array of [patch.ground.positions, patch.ground.uv, patch.ground.indices]) add(array);
  for (const face of patch.faces) {
    hash.update(`${face.rock}/${face.cutTriangles}/`);
    for (const array of [face.positions, face.normals, face.uv]) add(array);
    if (colors) add(face.colors);
  }
  return hash.digest('hex');
}

test('cliff normals use indexed area-weighted accumulation across shared vertices', () => {
  const positions = Float32Array.of(0, 0, 0, 2, 0, 0, 0, 0, -2, 0, 3, 0, 2, 2, 2);
  const indices = Uint16Array.of(0, 1, 2, 0, 3, 1);
  const normals = cliffMeshNormals(positions, indices);
  const length = Math.sqrt(4 ** 2 + 6 ** 2);
  assert.deepEqual(normals, Float32Array.of(0, 4 / length, -6 / length,
    0, 4 / length, -6 / length, 0, 1, 0, 0, 0, -1, 0, 0, 0));
});

test('the cliff worker matches the synchronous headland patches while retaining the caller’s live mesh',
  { skip: !existsSync(v10) && 'v10 fixture tiles unavailable' }, async t => {
    // Run the browser worker entry point in a real Node thread with the same
    // transfer-list semantics and filesystem reads for static regional data.
    const worker = new Worker(`
      const { parentPort } = require('node:worker_threads');
      globalThis.addEventListener = (_, callback) => parentPort.on('message', data => callback({ data }));
      globalThis.postMessage = (data, transfers) => parentPort.postMessage(data, transfers);
      import(${JSON.stringify(workerUrl.href)}).then(() => parentPort.postMessage('ready'));
    `, { eval: true });
    const pending = new Map();
    const ready = Promise.withResolvers();
    worker.on('message', data => {
      if (data === 'ready') ready.resolve();
      else if (data.error !== undefined) pending.get(data.id).reject(new Error(data.error));
      else pending.get(data.id).resolve(data.result);
    });
    worker.on('error', error => {
      ready.reject(error);
      for (const request of pending.values()) request.reject(error);
    });
    try {
      await ready.promise;
      await withArchivedRevision('03a2810', 'pt-w257-cliffs-', async root => {
        const { buildCliffPatch: previousPatch } = await import(new URL('client/landscape/cliffs.js', root));
        const { prepare } = await import(new URL('shared/regional-data.js', root));
        const { coastBox } = await import(new URL('client/ground/coast-source.js', root));
        for (const [site, key] of Object.entries({ sagres: '-142/-577', 'cabo-da-roca': '-232/-191', espichel: '-186/-271' })) {
          const { tiles } = await loadHeadland(site, 1);
          const entry = tiles.get(key);
          const { tile, mesh, shards, extras } = entry;
          await prepare('coast', tile.zone, coastBox(tile.originX, tile.originY, tile.size));
          const expected = buildCliffPatch(mesh, tile, 'high', undefined, shards);
          assert.ok(expected?.faces.length, site);
          if (site !== 'sagres') {
            // Compare the historic cliff and arch buffers independently of
            // W326 stacks. The worker comparison below includes every stack.
            const coast = shards.map(shard => ({ ...shard,
              formations: shard.formations.filter(feature => feature.arch) }));
            const current = buildCliffPatch(mesh, tile, 'high', undefined, coast);
            const colors = site === 'cabo-da-roca';
            assert.equal(digest(current, colors), digest(previousPatch(mesh, tile, 'high', undefined, coast), colors), site);
          }
          const { zone, level, originX, originY, size, landcover } = tile;
          const isOverlay = ({ key }) => key === 'gnd.sand' || key === 'gnd.platform';
          const overlays = extras.filter(isOverlay);
          const expectedOverlays = renderMeshes(entry).slice(1, 1 + extras.length).filter(isOverlay);
          const input = structuredClone({ tile: { zone, level, originX, originY, size, landcover },
            quality: 'high', terrain: [mesh], overlays });
          const response = Promise.withResolvers();
          pending.set(site, response);
          worker.postMessage({ id: site, input, shards }, cliffTransfers(input));
          const { patches: [patch], overlays: changes } = await response.promise;
          pending.delete(site);
          assert.equal(digest(patch), digest(expected), site);
          assert.ok(patch.ground.normals.every(Number.isFinite), site);
          assert.ok(mesh.positions.byteLength > 0);
          for (const [i, expected] of expectedOverlays.entries()) for (const part of ['positions', 'indices']) {
            const array = changes?.[i]?.[part] ?? overlays[i][part];
            assert.equal(createHash('sha256').update(bytes(array)).digest('hex'),
              createHash('sha256').update(bytes(expected[part])).digest('hex'), `${site}/${expected.key}/${part}`);
          }
          t.diagnostic(`${site}: ${digest(patch)}`);
        }
      });
    } finally {
      await worker.terminate();
    }
  });
