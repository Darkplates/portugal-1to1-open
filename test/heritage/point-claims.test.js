import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { indexLandmarks } from '../../client/engine/landmarks.js';
import { build, MATERIAL } from '../../client/heritage/build.js';
import { pointFallbackPrefix } from '../../client/heritage/point-claims.js';
import { createHeritagePlugin } from '../../client/heritage/plugin.js';
import * as norte from '../../client/landmarks/norte/index.js';
import * as sul from '../../client/landmarks/sul/index.js';
import { buildProps } from '../../client/props/build.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { PT } from '../../shared/enums.js';
import { tileOf } from '../../shared/geo.js';
import { decodeTile, emptyTile } from '../../shared/tilecodec.js';
import { adapter, meshStats } from '../landmarks/elevations.mjs';

const fountain = 'chafariz-praca-da-rainha';
const pillory = 'pelourinho-de-beja';
const entries = indexLandmarks([norte, sul]).entries;
const bejaKey = pointFallbackPrefix + pillory;
const tiles = new URL('../../data/tiles-v10/', import.meta.url);

function installPlugin() {
  const materials = new Map();
  const plugin = createHeritagePlugin();
  plugin.init({ THREE: adapter, services: { materials: {
    register(key, material) {
      materials.set(key, material);
      return () => materials.delete(key);
    },
  } } });
  assert.equal(materials.get(bejaKey), materials.get(MATERIAL.solid));
  return plugin;
}

test('Beja splits the tagged or legacy pillory into the same single landmark fallback', () => {
  const tile = emptyTile(0, 0, 46, -359);
  const mapped = { id: 3995961452, x: 16.48, y: 332.11, z: 0, tags: { historic: 'pillory' } };
  const outside = { ...mapped, id: 123, x: mapped.x + 16 };
  const batches = points => build({ ...tile, points });
  const indexed = batches([]);
  assert.deepEqual(indexed.meshes.map(mesh => mesh.key), [bejaKey]);
  assert.deepEqual(batches([mapped]), indexed);
  assert.deepEqual(batches([{ ...mapped, z: NaN }]), indexed);
  const output = batches([mapped, outside]);
  assert.equal(output.data.counts.pillory, 2);
  assert.deepEqual(output.meshes.map(mesh => mesh.key), [MATERIAL.solid, bejaKey]);
  assert.deepEqual(output.meshes[1], indexed.meshes[0]);
  assert.deepEqual(build({ ...tile, points: [mapped] }, { mock: true }).meshes.map(mesh => mesh.key),
    [MATERIAL.solid]);
});

for (const [id, osmId, source] of [[fountain, 1354205976, norte], [pillory, 3995961452, sul]]) {
  test(`${id} yields to its mounted landmark and returns when disabled`, {
    skip: !existsSync(new URL('manifest.json', tiles)) && 'tiles-v10 absent',
  }, async t => {
    const entry = entries.get(id);
    const { zone, e, n, radius } = entry;
    const [minX, minY] = tileOf(0, e - radius, n - radius);
    const [maxX, maxY] = tileOf(0, e + radius, n + radius);
    assert.deepEqual([minX, minY], [maxX, maxY], 'the entire claim lies in one tile');
    const key = `${zone}/0/${minX}/${minY}`;
    const tile = decodeTile(gunzipSync(readFileSync(new URL(key + '.bin.gz', tiles))));
    const point = tile.points.find(point => point.id === osmId);
    if (id === fountain) assert.equal(point.kind, PT.FOUNTAIN);
    else assert.equal(point.tags.historic, 'pillory');
    const payload = await buildTilePayload({ ...tile, key, extension: true, quality: 'high' },
      tile, { props: { buildProps }, plugins: { heritage: build } });
    const ownerKey = pointFallbackPrefix + id;
    const claimed = payload.instances.filter(batch => batch.model.startsWith(ownerKey + '/'));
    const solid = payload.meshes.filter(mesh => mesh.key === ownerKey);
    const count = claimed.reduce((sum, batch) => sum + batch.matrices.length / 16, 0);
    assert.equal(count, id === fountain ? 1 : 0);
    assert.equal(solid.length, id === pillory ? 1 : 0);
    if (id === pillory) assert.equal(payload.plugins.heritage.counts.pillory, 1);
    assert.equal(tile.points.find(point => point.id === osmId), point);

    const [batch] = claimed;
    const fallback = batch ? { isInstancedMesh: true, count, userData: { meshKey: batch.model } }
      : { visible: true, userData: { meshKey: solid[0].key } };
    const submitted = () => batch ? fallback.count : Number(fallback.visible);
    const plugin = installPlugin();
    const root = entry.create(id, { THREE: adapter, settings: { quality: 'high' } }, 0);
    assert.equal(root.userData.landmark, id);
    assert.ok(meshStats(root).triangles > 0);
    try {
      plugin.onTileAdded(key, { children: [fallback] }, payload);
      assert.equal(submitted(), 1);
      plugin.onTileAdded(key, { children: [root, fallback] }, payload);
      assert.equal(submitted(), 0);
      root.visible = false;
      plugin.update(0);
      assert.equal(submitted(), 1);
      root.visible = true;
      plugin.update(0);
      assert.equal(submitted(), 0);
      plugin.onTileAdded(key, { children: [fallback] }, payload);
      assert.equal(submitted(), 1);
      plugin.onTileAdded('anchor', { children: [root] }, payload);
      assert.equal(submitted(), 0);
      plugin.onTileRemoved('anchor');
      assert.equal(submitted(), 1);
      plugin.onTileAdded(key, { children: [root, fallback] }, payload);
      t.diagnostic(`${key}: ${batch ? '1 instance' : solid[0].indices.length / 3 + ' triangles'}; 1 fallback → 0 submitted`);
    } finally {
      plugin.dispose();
      source.disposeLandmark(root);
    }
    assert.equal(submitted(), 1);
  });
}
