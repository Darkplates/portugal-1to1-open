import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { AREA, LC, ROAD } from '../../shared/enums.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { build, MODEL as M, ROW, STRIDE, TILE_INSTANCE_LIMIT } from '../../client/landscape/build.js';
import { BIOME, COVER as C, coverFor } from '../../client/landscape/biomes.js';
import { modelData } from '../../client/landscape/models.js';
import { vineyardModel } from '../../client/landscape/vineyard.js';
import { planScatter, QUALITY } from '../../client/landscape/plugin.js';
import { contains } from '../../client/landscape/fields.js';
import { POPLAR, WILLOW } from '../../client/landscape/rural-fabric.js';

const poses = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/polish-w357-r6.json', import.meta.url)));
const catalogue = [...modelData(), vineyardModel()];
const reference = {
  lordelo: [1471, C.GRASS, 233], pacos: [5, C.GRASS],
  'pinhal-interior': [4608, C.EUCALYPTUS], lousa: [4608, C.PINE],
  montemor: [420, C.MONTADO], evora: [356, C.HOLM_OAK],
  mondego: [4608, C.GRASS], sorraia: [4608, C.WHEAT], arouce: [4608, C.WHEAT],
  barrocal: [4608, C.ALMOND],
};

test('a fire scar requires evidence in the source forest feature', () => {
  const region = { biome: BIOME.BEIRAS };
  const kind = hint => coverFor(LC.FOREST_CONIFER, region, 480, 0.1, 872, hint);
  assert.equal(kind(''), C.PINE);
  assert.equal(kind('pinhal'), C.PINE);
  assert.equal(kind('area ardida'), C.BURN);
});

for (const camera of poses) {
  const { name, lat, lon, yaw, focusM, h } = camera;
  const [e,n] = project(0, lon, lat);
  const x = e - focusM * Math.sin(yaw), y = n + focusM * Math.cos(yaw);
  const [a,b] = tileOf(0,x,y);
  const file = 'data/tiles-v10/0/0/' + a + '/' + b + '.bin.gz';
  test('R6 ' + name + ' checks habitat, worker counts and High selection', {
    skip: !existsSync(file) && 'v10 fixture unavailable',
  }, () => {
    const tile = decodeTile(gunzipSync(readFileSync(file)));
    const [total, cover, altitude] = reference[name];
    const sample = terrainSampler(tile);
    const data = build(tile).data, repeat = build(tile).data;
    const { groups, mask, side } = data;
    const cell = tile.size / side;
    const index = (u,v) => 4 * (Math.floor(u / cell) + side * Math.floor(v / cell));
    assert.equal(mask[index(x-tile.originX,y-tile.originY)+1], cover);
    assert.ok(Number.isFinite(h) && camera.eye == null);
    if (altitude) assert.equal(h, altitude);
    assert.deepEqual(groups, repeat.groups);
    assert.deepEqual(mask, repeat.mask);
    assert.equal(groups.reduce((sum,g) => sum + g.values.length / STRIDE, 0), total);
    assert.ok(total <= TILE_INSTANCE_LIMIT);
    const records = groups.flatMap(({model,values}) => Array.from({length: values.length/STRIDE},
      (_,i) => [model,...values.subarray(i*STRIDE,(i+1)*STRIDE)]));
    if (name === 'lordelo' || name === 'pacos') {
      const phases = mask.filter((v,i) => i%4 === 3 && mask[i-2] === C.GRASS);
      assert.ok(new Set(phases).size >= 12);
      if (name === 'lordelo') {
        assert.ok(records.filter(r => r[0] === M.WALL).length > 30);
        assert.ok(records.some(r => r[0] === M.SCRUB && r[5] > 7));
      }
    }
    if (cover === C.MONTADO || cover === C.HOLM_OAK) {
      const oaks = records.filter(r => r[0] === M.OAK);
      assert.ok(oaks.length > 300);
      assert.ok(oaks.some(r => cover === C.MONTADO ? r[8] === 1 : r[8] === 0));
      const widths = oaks.map(r => r[5]);
      assert.ok(Math.max(...widths) > 1.8 * Math.min(...widths));
    }
    if (cover === C.PINE || cover === C.EUCALYPTUS) {
      const i = index(x-tile.originX,y-tile.originY);
      const angle = mask[i+2] * Math.PI / 255, pitch = ROW[cover][1];
      const lane = ((y*Math.cos(angle)-x*Math.sin(angle))/pitch - mask[i+3]/255 - 0.5) / 12;
      assert.ok(Math.abs(lane-Math.round(lane)) * 12 * pitch < 0.02);
      assert.ok(!mask.some((v,i) => i%4 === 1 && v === C.BURN));
      if (cover === C.PINE) assert.ok(records.some(r => r[0] === M.PINE && r[7] < 4));
    }
    if (['mondego','sorraia','arouce'].includes(name)) {
      const water = tile.areas.filter(a => a.cls === AREA.WATER);
      const bank = records.filter(r => r[8] === WILLOW || r[8] === POPLAR);
      assert.ok(tile.roads.some(r => r.cls === ROAD.RIVER) && bank.length >= 10);
      assert.ok(bank.some(r => r[8] === WILLOW) && bank.some(r => r[8] === POPLAR));
      for (const [,u,z,v] of bank) {
        assert.ok(!water.some(area => contains(area.rings,u,-v)));
        assert.ok(Math.abs(z-sample(u,-v)) < 0.005);
      }
    }
    for (const height of [null,10,50,200]) {
      const observer = height == null ? { zone:0,e,n,h } :
        { zone:0,e:x,n:y,h:sample(x-tile.originX,y-tile.originY)+height };
      const plan = planScatter([data], observer, 'high', catalogue);
      assert.ok(plan.draws <= 25 && plan.triangles <= QUALITY.high.budget);
      assert.equal(plan.triangles, plan.groups.reduce((sum,g,i) => sum + g.length*catalogue[i].tris, 0));
    }
  });
}
