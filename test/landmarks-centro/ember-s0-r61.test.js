import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import cameras from '../../tools/qa/cameras/ember-centro-s0-r61.json' with { type: 'json' };
import { project } from '../../shared/geo.js';
import { scan } from './w344-r28-scan.mjs';

// Pre-edit (Round 61) scan rows for the five models detailed in this
// round, embedded so the test needs no separate baseline fixture.
// Triangle/draw counts are the fixed-tier High counts from
// test/landmarks-centro/w344-r28-scan.mjs before the Round 61 edits.
const baseline = [
  {"id":"se-de-leiria","area":3194.974,"lat":39.74618135,"lon":-8.8066252,"rotationDeg":73.82,"heightM":24,"heightRef":"ground","footprint":"b13c9228dcef725ebae3fc74837bd4aafa513847a46a69c01f4a0a649a83b73a","tier":[{"triangles":21321,"draws":11,"digest":"d128b722005993f58243a71b00fcf09b0221fde667798d7cf10d044c5edf5220"},{"triangles":16065,"draws":8,"digest":"a5829b6b6a633b900c3a936a012ef3eb56de3ce40f1aead1003ea0a1e37e835c"},{"triangles":7181,"draws":6,"digest":"70e22d183b511f1816bc507bac22a859fdfdb05ef601feb4e7159513fa54b245"}]},
  {"id":"casa-dos-patudos","area":1463.253,"lat":39.25018922,"lon":-8.5901724,"rotationDeg":-70.98,"heightM":17,"heightRef":"ground","footprint":"fb9b55b48466fb187119162329fc650e0047bd6ec34b78958f76eb945f90303a","tier":[{"triangles":27146,"draws":11,"digest":"486bea906b2cb522c42e5e02f9386b798ee560000c99da4196f283792a233ed5"},{"triangles":15806,"draws":8,"digest":"3058fadb7e4c5def024a62179856b1202b9f88ca0ecdac0a039f8505dc1cbb25"},{"triangles":6094,"draws":6,"digest":"c5695417fc7930872c27964f1e2b2917ab21ba742a0fad5616cf7eadb215f861"}]},
  {"id":"aldeia-de-monsanto","area":2164.406,"lat":40.03945794,"lon":-7.11583569,"rotationDeg":-0.91,"heightM":72,"heightRef":"ground","footprint":"ceae98cd6b86db83cc426b1a40c27d2d17f6d931689a6d2fd15336d4f8c37b22","tier":[{"triangles":13907,"draws":11,"digest":"50d00bd9bd82f2ca18419cb2ac9d4544f7868e16dd89fbfbcf9c354987c18cd7"},{"triangles":9743,"draws":9,"digest":"11e609413e137c71672b75bf1a440c662eb2e794f81811de8922ee040a0683ce"},{"triangles":5735,"draws":6,"digest":"f4a1b592ebe811796df4d3d04a4cb6719837321d85e1b593f8200a6dfee4f66b"}]},
  {"id":"convento-de-sao-francisco-coimbra","area":4285.952,"lat":40.20347708,"lon":-8.43619489,"rotationDeg":-96.1,"heightM":23,"heightRef":"ground","footprint":"3df9394cb74d08651282532c95d43c52901ff2f73a376d905b5ccaf9537c9065","tier":[{"triangles":28332,"draws":11,"digest":"a8ee1a59c9bc121599584927f2c92027a1caf4fbebbbd9d5a503fa57978bc8c6"},{"triangles":17712,"draws":8,"digest":"08849513f5b5cbf147eb6e9ea6c06f10e36c3d4b5d222fb11af07d078213b220"},{"triangles":8372,"draws":6,"digest":"0c9c4451c16ef0ef320daff29d42666b5a68da06d703ae09051665ee8b11fefb"}]},
  {"id":"jardim-do-paco-episcopal","area":6278.174,"lat":39.82782094,"lon":-7.4941549,"rotationDeg":-29.35,"heightM":12,"heightRef":"ground","footprint":"772fcf3c1dccff072446fa1a557b041be8b21b5390f009bc3fd86dfacbd244e6","tier":[{"triangles":28320,"draws":13,"digest":"82cedbff69343895c1f7a7e90cdef639c21304f04f9b1c46ecb49822d8a07e1b"},{"triangles":28320,"draws":13,"digest":"82cedbff69343895c1f7a7e90cdef639c21304f04f9b1c46ecb49822d8a07e1b"},{"triangles":28320,"draws":13,"digest":"82cedbff69343895c1f7a7e90cdef639c21304f04f9b1c46ecb49822d8a07e1b"}]},
];
// Binding recorded caps per tier: the minimum of the superseding
// budgets in the existing tests (Round 30 baseline x1.25 for
// Se de Leiria; Round 31 baseline x1.25 for Casa dos Patudos and
// Aldeia de Monsanto; Ember round 1 baseline x1.25 for Convento de
// Sao Francisco and Jardim do Paco Episcopal) and the +25% allowances
// of the Round 57/58 tests (floor of their pre-edit counts x1.25).
// These stack with nothing: the Round 61 counts must stay under them
// and under +25% of the pre-edit counts above.
const caps = {
  'se-de-leiria': [22171, 16756, 8216],
  'casa-dos-patudos': [28622, 16292, 7197],
  'aldeia-de-monsanto': [15568, 11518, 6553],
  'convento-de-sao-francisco-coimbra': [32340, 20640, 9520],
  'jardim-do-paco-episcopal': [32865, 32865, 32865],
};
const ids = baseline.map(row => row.id);
const surveyFields = ['lat', 'lon', 'rotationDeg', 'heightM', 'heightRef', 'footprint', 'area'];

test('ember centro s0 r61 cameras use absolute heights 30-60 m from their targets', () => {
  assert.equal(new Set(ids).size, 5);
  assert.deepEqual(cameras.map(camera => camera.name).sort(), ids.map(id => id + '-ember-s0-r61').sort());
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

test('ember centro s0 r61 keeps surveys, draws and triangle budgets in all tiers', {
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
