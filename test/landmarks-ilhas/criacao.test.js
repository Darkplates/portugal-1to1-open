import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { project } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { LC } from '../../shared/enums.js';
import { build } from '../../client/landmarks/ilhas/build.js';
import { planPicoFields } from '../../client/props/island-fields.js';

const path = 'data/tiles-v10/3/0/-91/-31.bin.gz';
test('Criação Velha has basalt, vine cover and lava in the walking camera view', {
  skip: !existsSync(path) && 'v10 Pico fixture missing',
}, () => {
  const tile = decodeTile(gunzipSync(readFileSync(path)));
  const [e, n] = project(3, -28.53, 38.51);
  const x = e - tile.originX, y = n - tile.originY;
  const { meshes, data } = build(tile, { quality: 'high' });
  assert.equal(meshes.length, 2);
  for (const { positions } of meshes) {
    let count = 0;
    for (let i = 0; i < positions.length; i += 3) {
      const dx = positions[i] - x, dy = -positions[i + 2] - y;
      const forward = dx * Math.sin(0.5) + dy * Math.cos(0.5);
      if (forward > 0.8 * Math.hypot(dx, dy) && forward < 45) count++;
    }
    assert.ok(count > 10);
  }
  const { side, mask } = data.pico;
  const index = Math.floor(y / 4) * side + Math.floor(x / 4);
  assert.equal(tile.landcover.cls[index], LC.DEFAULT);
  assert.equal(mask[index * 2], 255);
  tile.landcover.cls[index] = LC.RESIDENTIAL;
  assert.equal(planPicoFields(tile).ground[index * 2], 0);
});
