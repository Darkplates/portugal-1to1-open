import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { LC } from '../../shared/enums.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { build, MODEL as M, STRIDE, TILE_INSTANCE_LIMIT } from '../../client/landscape/build.js';
import { COVER as C } from '../../client/landscape/biomes.js';
import { modelData } from '../../client/landscape/models.js';
import { vineyardModel } from '../../client/landscape/vineyard.js';
import { forestPropFilter, planScatter, QUALITY } from '../../client/landscape/plugin.js';

const cameras = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/polish-w357-r7.json', import.meta.url)));
const catalogue = [...modelData(), vineyardModel()];
const reference = {
  'aveiro-salt': 36, 'figueira-salt': 227, 'castro-marim-salt': 106,
  estrela: 29, gulbenkian: 58, cristal: 275, serralves: 22, coimbra: 323,
};
const count = groups => groups.reduce((sum,g) => sum + g.values.length / STRIDE, 0);

test('legacy garden flags cannot thin trees in the park or beyond it', () => {
  const mask = Uint8Array.of(LC.PARK, C.GRASS, 240, 0, LC.GRASS, C.GRASS, 240, 0, 0,0,0,0, 0,0,0,0);
  const filter = forestPropFilter({ mask, side:2, size:8, hasGardens:true, mappedTrees:[1,-2] });
  const input = new Float32Array(48);
  for (const [i,x] of [1,2,6].entries()) input.set([x,0,-2,1], i*16+12);
  assert.equal(filter, undefined);
  assert.deepEqual([input.length, input[12], input[28], input[44]], [48, 1, 2, 6]);
});

for (const camera of cameras) {
  const { name, lat, lon, yaw, focusM, h } = camera;
  const [e,n] = project(0, lon, lat);
  const x = e - focusM * Math.sin(yaw), y = n + focusM * Math.cos(yaw);
  const [a,b] = tileOf(0,x,y);
  const file = 'data/tiles-v10/0/0/' + a + '/' + b + '.bin.gz';
  test('R7 ' + name + ' preserves worker totals and bounded deterministic scatter', {
    skip: !existsSync(file) && 'v10 fixture unavailable',
  }, () => {
    const tile = decodeTile(gunzipSync(readFileSync(file)));
    const sample = terrainSampler(tile);
    const data = build(tile).data, repeat = build(tile).data;
    const { groups, mask, side } = data;
    const cell = tile.size / side;
    const index = (u,v) => 4 * (Math.floor(u / cell) + side * Math.floor(v / cell));
    const centre = index(x-tile.originX,y-tile.originY);
    assert.ok(Number.isFinite(h) && camera.eye == null);
    assert.deepEqual(groups, repeat.groups);
    assert.deepEqual(mask, repeat.mask);
    assert.equal(count(groups), reference[name.replace(/-r7$/, '')]);
    if (name.includes('salt')) {
      assert.equal(mask[centre+1], C.SALT);
      assert.ok(groups.some(g => g.model === M.SALT_MOUND));
    } else {
      assert.equal(data.hasGardens, undefined);
      assert.ok(groups.every(group => !group.garden));
    }
    assert.ok(count(data.groups) <= TILE_INSTANCE_LIMIT);
    for (const height of [null,10,50,200]) {
      const observer = height == null ? { zone:0,e,n,h } :
        { zone:0,e:x,n:y,h:sample(x-tile.originX,y-tile.originY)+height };
      const plan = planScatter([data], observer, 'high', catalogue);
      assert.ok(plan.draws <= 25 && plan.triangles <= QUALITY.high.budget);
    }
  });
}
