import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { build, STRIDE, TILE_INSTANCE_LIMIT } from '../../client/landscape/build.js';
import { modelData } from '../../client/landscape/models.js';
import { vineyardModel } from '../../client/landscape/vineyard.js';
import { planScatter, QUALITY } from '../../client/landscape/plugin.js';
import { terrainSampler } from '../../client/ground/terrain.js';

const cameras = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/polish-w357.json', import.meta.url)));
const catalogue = [...modelData(), vineyardModel()];
// Decoded v10 centre tiles, unchanged W357 input builder (d885414).
const placements = new Map([
  ['minho-maize', 4608], ['tras-os-montes', 4608], ['beira-interior', 4608],
  ['ribatejo-leziria', 4608], ['alentejo-plain', 4608], ['algarve-barrocal', 4608],
  ['sao-miguel-pastures', 167], ['madeira-poios', 4238],
]);
assert.deepEqual(cameras.map(camera => camera.name), [...placements.keys()]);
for (const { name, lat, lon, eye } of cameras) {
  const zone = zoneForLonLat(lon, lat);
  const [e, n] = project(zone, lon, lat);
  const [x, y] = tileOf(0, e, n);
  const file = 'data/tiles-v10/' + [zone, 0, x, y].join('/') + '.bin.gz';
  test('Rural High placement and batch stability at ' + name, {
    skip: !existsSync(file) && 'v10 fixture unavailable'
  }, t => {
    const tile = decodeTile(gunzipSync(readFileSync(file)));
    const data = build(tile).data;
    const h = terrainSampler(tile)(e - tile.originX, n - tile.originY) + eye;
    const view = { zone, e, n, h };
    const plan = planScatter([data], view, 'high', catalogue);
    const count = data.groups.reduce((sum, group) => sum + group.values.length / STRIDE, 0);
    assert.ok(count <= TILE_INSTANCE_LIMIT);
    assert.equal(count, placements.get(name));
    assert.ok(plan.draws <= 25 && plan.triangles <= QUALITY.high.budget);
    assert.equal(plan.draws, plan.groups.filter(group => group.length).length);
    const replay = build(tile).data;
    assert.deepEqual(replay.mask, data.mask);
    assert.deepEqual(replay.groups, data.groups);
    const repeated = planScatter([replay], view, 'high', catalogue);
    assert.deepEqual(repeated.groups.map(g => g.length), plan.groups.map(g => g.length));
    t.diagnostic([name, count, plan.draws, plan.triangles].join(' '));
  });
}
