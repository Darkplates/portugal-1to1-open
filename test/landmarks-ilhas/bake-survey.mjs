import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import { entries } from '../../client/landmarks/ilhas/wave4-registry.js';
import { bakeCell } from '../../pipeline/bake/cell.js';
import { createFeatureStore, loadDependencies } from '../../pipeline/bake/inputs.js';
import { BF } from '../../shared/enums.js';
import { l2CellOf, project, tileOf } from '../../shared/geo.js';
import { decodeTile, encodeTile } from '../../shared/tilecodec.js';

test('in-memory v2 island bake preserves every Wave 4 anchor and exact replacement', async t => {
  const features = new URL('../../data/features-v2/', import.meta.url);
  const terrain = new URL('../../data/terrain/', import.meta.url);
  for (const zone of [1, 2, 3, 4]) {
    try {
      await access(new URL(zone + '/', features));
      await access(new URL(zone + '/', terrain));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return t.skip('v2 features or Copernicus terrain missing for island zone ' + zone);
    }
  }

  const store = createFeatureStore(fileURLToPath(features));
  const deps = await loadDependencies({ terrain: fileURLToPath(terrain) });
  const expected = new Map(entries.flatMap(entry => entry.osmIds.map(id => [id, entry.id])));
  const cells = new Map(), anchorTiles = new Map();
  for (const { id, zone, lon, lat } of entries) {
    const coordinate = project(zone, lon, lat);
    const [bx, by] = l2CellOf(...coordinate);
    cells.set([zone, bx, by].join('/'), { zone, bx, by });
    anchorTiles.set(id, [zone, ...tileOf(0, ...coordinate)].join('/'));
  }

  const seenTiles = new Set(), seenIds = new Set();
  const start = performance.now();
  for (const job of cells.values()) {
    const report = { tiles: [], places: [], classifier: { shared: 0, fallback: 0 } };
    for await (const tile of bakeCell(job, store, deps, report)) {
      if (tile.level !== 0) continue;
      seenTiles.add([tile.zone, tile.x, tile.y].join('/'));
      if (!tile.buildings.some(building => expected.has(building.id))) continue;
      for (const building of decodeTile(encodeTile(tile)).buildings) {
        if (!expected.has(building.id)) continue;
        assert.equal(building.landmark, expected.get(building.id));
        assert.ok(building.flags & BF.LANDMARK, building.id);
        seenIds.add(building.id);
      }
    }
  }
  for (const [id, key] of anchorTiles) assert.ok(seenTiles.has(key), 'Missing anchor tile for ' + id);
  assert.deepEqual(seenIds, new Set(expected.keys()));
  t.diagnostic(`${cells.size} L2 cells, ${seenTiles.size} L0 tiles, ${entries.length} anchors, ${seenIds.size} replacements in ${(performance.now() - start).toFixed(1)} ms`);
});
