import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { project, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { build, MODEL as M, STRIDE, TILE_INSTANCE_LIMIT } from '../../client/landscape/build.js';
import { COVER as C } from '../../client/landscape/biomes.js';
import { modelData } from '../../client/landscape/models.js';
import { vineyardModel } from '../../client/landscape/vineyard.js';
import { planScatter, QUALITY } from '../../client/landscape/plugin.js';

const cameras = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/polish-w357-r5.json', import.meta.url)));
const catalogue = [...modelData(), vineyardModel()];
const reference = {
  'aveiro-salt': [36, M.GREENHOUSE, C.SALT, 19],
  'figueira-salt': [227, M.GREENHOUSE, C.SALT, 19],
  'castro-marim-salt': [106, M.GREENHOUSE, C.SALT, 19],
  'douro-hedge': [4608, M.TERRACE, C.TERRACE, 41],
  'barrocal-almond': [4608, M.ORCHARD, C.ALMOND, 300],
  'sao-miguel-hydrangea': [586, M.SCRUB, 3, 300],
  'madeira-risers': [4238, M.POIO, C.MADEIRA_BANANA_POIO, 300],
  'alentejo-plain': [4608, M.OAK, 0, 300],
};

for (const { name, lat, lon, yaw, focusM, h } of cameras) {
  const zone = zoneForLonLat(lon, lat), [e, n] = project(zone, lon, lat);
  const x = e - focusM * Math.sin(yaw), y = n + focusM * Math.cos(yaw);
  const path = (u, v) => 'data/tiles-v10/' + zone + '/0/' + Math.floor(u/512) + '/' + Math.floor(v/512) + '.bin.gz';
  const read = file => decodeTile(gunzipSync(readFileSync(file)));
  test('R5 ' + name + ' keeps placement totals and High budgets', {
    skip: (!existsSync(path(x,y)) || !existsSync(path(e,n))) && 'v10 fixture unavailable',
  }, () => {
    const [total, model, variant, eye] = reference[name.slice(0, -3)];
    const camera = read(path(e,n)), tile = read(path(x,y));
    assert.ok(Math.abs(h - terrainSampler(camera)(e-camera.originX,n-camera.originY) - eye) < 0.02);
    const data = build(tile).data, repeat = build(tile).data;
    assert.deepEqual(data.groups, repeat.groups);
    assert.deepEqual(data.mask, repeat.mask);
    assert.equal(data.groups.reduce((sum, group) => sum + group.values.length/STRIDE, 0), total);
    assert.ok(total <= TILE_INSTANCE_LIMIT);
    const values = data.groups.find(g => g.model === model).values;
    const points = [];
    for (let i = 0; i < values.length; i += STRIDE) {
      if (values[i+7] === variant) points.push([tile.originX + values[i], tile.originY - values[i+2]]);
    }
    assert.ok(points.length);
    if (model === M.GREENHOUSE) {
      assert.equal(points.length, 1);
      assert.ok(Math.hypot(points[0][0]-x, points[0][1]-y) < 0.05);
      assert.ok(data.groups.some(g => g.model === M.SALT_MOUND));
    }
    if (model === M.OAK) {
      assert.ok(points.length >= 2);
      let resting = 0;
      for (let k = 0; k < data.side**2; k++) {
        if (data.mask[4*k+1] !== C.GRASS) continue;
        assert.equal(data.cereal[k], 0);
        resting++;
      }
      assert.equal(resting, 858);
      for (const [i,[u,v]] of points.entries()) for (const [a,b] of points.slice(i+1))
        assert.ok(Math.hypot(u-a,v-b) >= 85);
    }
    for (const height of [h, ...[10,50,200].map(d => d + terrainSampler(tile)(x-tile.originX,y-tile.originY))]) {
      const plan = planScatter([data], { zone, h: height, e: height === h ? e : x, n: height === h ? n : y }, 'high', catalogue);
      assert.ok(plan.draws <= 25 && plan.triangles <= QUALITY.high.budget);
      if (model === M.SCRUB) {
        assert.ok(plan.groups[M.SCRUB].some(item => item.hedge));
        assert.ok(plan.groups[M.WALL].some(item => item.hedge && item.values[7] === 2));
      }
    }
  });
}
