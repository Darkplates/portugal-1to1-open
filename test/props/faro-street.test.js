import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { buildAreas, buildRoads } from '../../client/ground/build.js';
import { hardMeshQuery } from '../../client/landscape/greenery-clearance.js';
import { buildProps } from '../../client/props/build.js';
import { faroStreetFurniture } from '../../client/props/faro-street.js';
import { planStreetLamps } from '../../client/props/street-lamps.js';
import { streetSites } from '../../client/props/street-sites.js';
import { decodeTile } from '../../shared/tilecodec.js';

for (const bake of ['tiles-v10', 'tiles-v11']) {
  const filename = `data/${bake}/0/0/36/-574.bin.gz`;
  test(`Faro ${bake} keeps contained palms and furniture clear of rendered carriageways and paths`, {
    skip: !existsSync(filename),
  }, () => {
    const tile = decodeTile(gunzipSync(readFileSync(filename)));
    const lamps = planStreetLamps(tile).lamps, furniture = streetSites(tile, lamps, 6000);
    const at = quality => faroStreetFurniture(tile, quality, lamps, furniture);
    const high = at('high');
    assert.deepEqual(high.map(({ model }) => model), ['tree-planter', 'palm', 'tree-planter', 'palm', 'waste-basket']);
    assert.deepEqual(at('ultra'), high);
    for (const quality of ['low', 'medium']) {
      assert.deepEqual(at(quality), []);
      assert.deepEqual(buildProps(tile, { quality }), buildProps(tile));
    }

    const hard = hardMeshQuery([...buildRoads(tile, { quality: 'high' }),
      ...buildAreas(tile, { quality: 'high' })], tile.size);
    const batches = buildProps(tile, { quality: 'high' }).instances;
    for (const { model, x, y, z } of high) {
      assert.ok(!hard(x, y, model === 'tree-planter' ? 1.4 : 1.25), model);
      assert.ok(batches.find(batch => batch.model === model).matrices.some((value, i, matrices) =>
        i % 16 === 12 && value === x && matrices[i + 1] === Math.fround(z) && matrices[i + 2] === -y), model);
    }
    assert.deepEqual(faroStreetFurniture({ ...tile, roads: [] }, 'high'), []);
  });
}
