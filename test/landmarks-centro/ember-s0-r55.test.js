import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import cameras from '../../tools/qa/cameras/ember-centro-s0-r55.json' with { type: 'json' };
import { project } from '../../shared/geo.js';
import { scan } from './w344-r28-scan.mjs';

// Pre-edit (Round 55) scan rows for the five models detailed in this
// round, embedded so the test needs no separate baseline fixture.
// Triangle/draw counts are the fixed-tier High counts from
// test/landmarks-centro/w344-r28-scan.mjs before the Round 55 edits.
const baseline = [
  {"id":"castelo-de-torres-novas","area":12917.267,"lat":39.47994047,"lon":-8.54058958,"rotationDeg":-21.02,"heightM":13,"heightRef":"ground","footprint":"2f7f366ea04e51494865003140f0282f29d713697b3c1596d6aae00f623ce879","tier":[{"triangles":8074,"draws":10,"digest":"89665434d9aaecc7d2e14383f05376ac2fa550f9039187d6102cbc23ffb42b39"},{"triangles":7378,"draws":8,"digest":"30b4c569db997db41d8b3cc9ac2f3f9ad9fef8c7f8e40c9d8cee026345137263"},{"triangles":5214,"draws":5,"digest":"e5a327c43deb03500e5c65aa5452e92e276231db48201f023a6a63d4de6feb47"}]},
  {"id":"fabrica-da-vista-alegre","area":19403.436,"lat":40.58940755,"lon":-8.68393496,"rotationDeg":-32.29,"heightM":30,"heightRef":"ground","footprint":"492d36979852b031f4b5e83c56ba0661f7fb0d62138e43b1c888bcd6a1cc88bd","tier":[{"triangles":18340,"draws":11,"digest":"a6b69c3adab857418cf03cecdaae9854c9d5eb6aedf47c31d11c2c80170dbe26"},{"triangles":12692,"draws":8,"digest":"b33f1c99f0adad1c1806a8b9a82e6de7102ce6e740f29605947ab09d0bd94271"},{"triangles":8236,"draws":6,"digest":"117baf787388da6f4f9cf08516e64aa33a5df24186f549a475dbff4fa0e28f1b"}]},
  {"id":"mosteiro-santa-clara-a-nova","area":12274.299,"lat":40.20290025,"lon":-8.43739467,"rotationDeg":-105.43,"heightM":31,"heightRef":"ground","footprint":"824c5970566e833ae285602e35ec4e285cb439c6b588512e9a1486e3ce618f8e","tier":[{"triangles":20587,"draws":12,"digest":"ad45726f72829663e22aeb130bfc5ae1e56a23dcf17a66bfaf02ca7d0b5c2eb3"},{"triangles":14715,"draws":9,"digest":"884f8e4dfcad1ca2c22520753d970031579d7cd56c3365484c3efd0fe0a8b543"},{"triangles":10083,"draws":6,"digest":"762f654f48b4e5586542896f7a85fa7af97e5d79d657f452ba82a368d2a9feb6"}]},
  {"id":"castelo-de-almourol","area":16720.374,"lat":39.46194658,"lon":-8.38391002,"rotationDeg":0,"heightM":44,"heightRef":"ground","footprint":"b6190c49739cb3530dbc33b32468805d5f79937944253afb075e5b5bf332c94a","tier":[{"triangles":6474,"draws":15,"digest":"ce4e573a4a483bf3c0d5776aaddc244860bf3a497ee2ee40e31e588ec09573b2"},{"triangles":6162,"draws":15,"digest":"6f7d3baf7295b3f3e9afffc225e5fd3443c6aa5b3c9cce70a282e8d03767324c"},{"triangles":4998,"draws":11,"digest":"dffa1fe4f48074918faf71d86dc3d9f0cb978d87e837712e4896f15ee20783b1"}]},
  {"id":"se-nova-de-coimbra","area":9014.61,"lat":40.2098837,"lon":-8.42456244,"rotationDeg":-11.89,"heightM":35,"heightRef":"ground","footprint":"5eb58b4bd4c57efab31d956f2b29fac95b5e502a4b04e432046eea596fb2f60d","tier":[{"triangles":16552,"draws":14,"digest":"a6251914729a484c5a630bf569a2f3c878202c656e3fb8ab88090e7abc35e686"},{"triangles":12304,"draws":11,"digest":"bd3751c664dd110c4f62fcf75a123a513f4c8213b247a2f8bb5436e9e544ca82"},{"triangles":7314,"draws":8,"digest":"664ec9f185383c0a10fa09c7a7ea0fc462e0d32773a3441e590fa4cb69faeb95"}]},
];
// Binding recorded caps: floor(Round 28 baseline triangles * 1.25) per
// tier from test/landmarks-centro/w344-r28-baseline.json, the same
// superseding budgets used by w344-r27-fixes.test.js. These stack with
// nothing: the Round 55 counts must stay under them and under +25% of
// the pre-edit counts above.
const caps = {
  'castelo-de-torres-novas': [9777, 8907, 6232],
  'fabrica-da-vista-alegre': [21720, 14390, 8610],
  'mosteiro-santa-clara-a-nova': [25338, 18058, 12328],
  'castelo-de-almourol': [7837, 7447, 6172],
  'se-nova-de-coimbra': [20330, 15020, 8782],
};
const ids = baseline.map(row => row.id);
const surveyFields = ['lat', 'lon', 'rotationDeg', 'heightM', 'heightRef', 'footprint', 'area'];

test('ember centro s0 r55 cameras use absolute heights 30-60 m from their targets', () => {
  assert.equal(new Set(ids).size, 5);
  assert.deepEqual(cameras.map(camera => camera.name).sort(), ids.map(id => id + '-ember-s0-r55').sort());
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

test('ember centro s0 r55 keeps surveys, draws and triangle budgets in all tiers', {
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
