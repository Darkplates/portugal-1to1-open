import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import cameras from '../../tools/qa/cameras/ember-centro-s1-r70.json' with { type: 'json' };
import { project } from '../../shared/geo.js';
import { scan } from './w344-r28-scan.mjs';

// Pre-edit (Round 70) scan rows for the five models detailed in this
// round, embedded so the test needs no separate baseline fixture.
// Triangle/draw counts are the fixed-tier High counts from
// test/landmarks-centro/w344-r28-scan.mjs before the Round 70 edits.
const baseline = [
  {"id":"convento-de-sao-francisco-coimbra","area":4285.952,"lat":40.20347708,"lon":-8.43619489,"rotationDeg":-96.1,"heightM":23,"heightRef":"ground","footprint":"3df9394cb74d08651282532c95d43c52901ff2f73a376d905b5ccaf9537c9065","tier":[{"triangles":30912,"draws":11,"digest":"f827eca1897986fd3ebdccc03c3d11191816a3f89fc9b4beb6dddcb0615634d9"},{"triangles":19620,"draws":8,"digest":"1effc93e4d607932c2ee281072eeba086b9dd920ea4d35da8cbb827f839e1bac"},{"triangles":8372,"draws":6,"digest":"0c9c4451c16ef0ef320daff29d42666b5a68da06d703ae09051665ee8b11fefb"}]},
  {"id":"se-de-viseu","area":1093.021,"lat":40.65979357,"lon":-7.9107355,"rotationDeg":29.36,"heightM":32,"heightRef":"ground","footprint":"e38e6b6d91378a05c062b29e45ff8046b6a3c642c74e02d2d963cbc0794a0e17","tier":[{"triangles":10246,"draws":12,"digest":"72d21d87bfbea55db02132932fe649dc9beffdcc7f1a369be903159c6739fdf0"},{"triangles":7000,"draws":9,"digest":"a13d5908bfeba90a3ad323fba1f41ccfeb9b182527a66181916094e2b71d91f8"},{"triangles":4292,"draws":6,"digest":"0e12097388d44f12ea1bcae087b1e9230f4cefde98520061b92bb1fc98cf05dd"}]},
  {"id":"coliseu-figueirense","area":2107.134,"lat":40.15382971,"lon":-8.865256597,"rotationDeg":0,"heightM":12.5,"heightRef":"ground","footprint":"886b3556c9ab5493c5f03412aca54753b1f718a9109e3e477f00833a48aa2a99","tier":[{"triangles":18302,"draws":12,"digest":"1e40bcd2d026b22b9cdc911d91dfb1650e6bf678b1d1c81154b3478f6ffbd939"},{"triangles":16174,"draws":9,"digest":"d6d4b1146da6154c7cd324497a86b83cff1d27b22fe7c2091da4144d27a46c5c"},{"triangles":6042,"draws":6,"digest":"b891dc2bea4b3793904b645765fc3f2b42df332b4cf98d04e4da9bc2f205ae1f"}]},
  {"id":"mercado-santana-leiria","area":1446.409,"lat":39.742869901,"lon":-8.80728099,"rotationDeg":0,"heightM":13.8,"heightRef":"ground","footprint":"207c4701134cfd1ec6f89fc5804eec78476958323babd9295bd980be6817989d","tier":[{"triangles":17394,"draws":10,"digest":"4392b2002d391b326cc518a97995a8e7efc9b0e3ecff2562e567f9860efba558"},{"triangles":12690,"draws":8,"digest":"1bc042d5a873abe03b6bc9abe6c7354307aadf155edcdf945a08ee4c45fb5659"},{"triangles":5178,"draws":6,"digest":"dfbfa14e0545debd8b080f92a0bb5331b35d0aabfc0fc4848518bdcf65925d8c"}]},
  {"id":"igreja-de-marvila-santarem","area":895.381,"lat":39.2352483,"lon":-8.68131167,"rotationDeg":62.56,"heightM":20,"heightRef":"ground","footprint":"54f672fa475bd3dc7982fb69e8d24f2ab73e92b1f7cc24fe5617fe8b39abf629","tier":[{"triangles":10877,"draws":13,"digest":"3850b4ce466e49807f45b32c1e2ad9af6c1f7cb1410261b5018bec173e7ab13c"},{"triangles":6065,"draws":10,"digest":"40effe41a5c3c7d9491201d2881ed8506f4d54c879a661427f610b10dc70a92b"},{"triangles":3179,"draws":7,"digest":"5ebb0181cb02927375a48ec719a68fc86a595eedde999cffc74c3331eb0d6c66"}]},
];
// Binding recorded caps per tier: the minimum of the superseding
// budgets in the existing tests (Ember round 1 baseline x1.25 for the
// first three models; Round 3 baseline x1.25 for Mercado Santana;
// Round 4 baseline x1.25 for Marvila). These stack with nothing: the
// Round 70 counts must stay under them and under +25% of the pre-edit
// counts above.
const caps = {
  'convento-de-sao-francisco-coimbra': [32340, 20640, 9520],
  'se-de-viseu': [12807, 8750, 5295],
  'coliseu-figueirense': [18827, 17502, 7552],
  'mercado-santana-leiria': [19477, 13732, 6367],
  'igreja-de-marvila-santarem': [11601, 6756, 3643],
};
const ids = baseline.map(row => row.id);
const surveyFields = ['lat', 'lon', 'rotationDeg', 'heightM', 'heightRef', 'footprint', 'area'];

test('ember centro s1 r70 cameras use absolute heights 30-60 m from their targets', () => {
  assert.equal(new Set(ids).size, 5);
  assert.deepEqual(cameras.map(camera => camera.name).sort(), ids.map(id => id + '-ember-s1-r70').sort());
  for (const camera of cameras) {
    assert.ok(Number.isFinite(camera.h));
    assert.equal(camera.eye, undefined);
    assert.equal(camera.time, 15);
    assert.equal(camera.date, '2026-06-21');
    const [e, n] = project(0, camera.lon, camera.lat);
    const [te, tn] = project(0, camera.target.lon, camera.target.lat);
    const range = Math.hypot(e - te, n - tn, camera.h - camera.target.h);
    assert.ok(range >= 30 && range <= 60, camera.name + ' range ' + range);
  }
});

test('ember centro s1 r70 keeps surveys, draws and triangle budgets in all tiers', {
  skip: !existsSync('data/tiles-v10/manifest.json'),
}, async () => {
  const first = await scan({ ids });
  assert.deepEqual(first, await scan({ ids }));
  for (const before of baseline) {
    const after = first.find(row => row.id === before.id);
    assert.ok(after, before.id);
    for (const key of surveyFields) assert.equal(after[key], before[key], before.id + ' ' + key);
    assert.notEqual(after.tier[0].digest, before.tier[0].digest, before.id);
    for (const [i, tier] of after.tier.entries()) {
      assert.equal(tier.draws, before.tier[i].draws, before.id + ' draws at tier ' + i);
      assert.ok(tier.triangles <= Math.floor(before.tier[i].triangles * 1.25), before.id + ' triangles at tier ' + i);
      assert.ok(tier.triangles <= caps[before.id][i], before.id + ' recorded cap at tier ' + i);
      assert.ok(tier.triangles >= before.tier[i].triangles, before.id + ' triangles decreased at tier ' + i);
    }
  }
});
