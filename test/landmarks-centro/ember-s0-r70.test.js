import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import cameras from '../../tools/qa/cameras/ember-centro-s0-r70.json' with { type: 'json' };
import { project } from '../../shared/geo.js';
import { scan } from './w344-r28-scan.mjs';

// Pre-edit (Round 70) scan rows for the five models detailed in this
// round, embedded so the test needs no separate baseline fixture.
// Triangle/draw counts are the fixed-tier High counts from
// test/landmarks-centro/w344-r28-scan.mjs before the Round 70 edits.
const baseline = [
  {"id":"mosteiro-de-santa-cruz","area":2732.624,"lat":40.2109397,"lon":-8.42874018,"rotationDeg":81.33,"heightM":28,"heightRef":"ground","footprint":"ca087ccac3870ab460391d294e8753bcc3fa916e10690fa26a858cf180e796ef","tier":[{"triangles":18071,"draws":12,"digest":"639de74622dc30056bba3c5b2f784da549253d540b1410e13663b1e4709ebdd6"},{"triangles":13483,"draws":9,"digest":"6846c5eb7d71cc0ae4eb2ffcb8424abf253b8d6a87c0937db4cfdde654c8b730"},{"triangles":6739,"draws":6,"digest":"072ce7a53bd970f15144df2d5cc360b6fb2223a5434377c3102ae3d23ae0951b"}]},
  {"id":"aveiro-arte-nova","area":1258.648,"lat":40.64184254,"lon":-8.65560384,"rotationDeg":1.61,"heightM":16,"heightRef":"ground","footprint":"dc2dc3d009d99cca8e6eac2eb9fc75f536cd4ef2b72a5b19c0fe180a7759fe7e","tier":[{"triangles":10639,"draws":9,"digest":"eaa79ce313a8610709023d7d52f7d6a13598f2f0fc3adb994b063b09f0007aff"},{"triangles":10639,"draws":9,"digest":"eaa79ce313a8610709023d7d52f7d6a13598f2f0fc3adb994b063b09f0007aff"},{"triangles":10639,"draws":9,"digest":"eaa79ce313a8610709023d7d52f7d6a13598f2f0fc3adb994b063b09f0007aff"}]},
  {"id":"farol-da-barra","area":546.906,"lat":40.64282697,"lon":-8.74788569,"rotationDeg":-0.74,"heightM":62,"heightRef":"ground","footprint":"b7bcb037b8a0d17e64f618c7607d88140761a09329e36d6e8bd2f35ebc77bb9d","tier":[{"triangles":10977,"draws":14,"digest":"213c1230dd6e4d61173ca90f7da0deef7e2752bda107f42dac13707fec90f568"},{"triangles":9557,"draws":10,"digest":"0ef2df577d7007fc9c32aa688cc04c8e8d572c3dd17acb5d080e2cd465dd7c6f"},{"triangles":7217,"draws":7,"digest":"416a3e124df05f4acf4ac2e8801408d59792980c3f558e9f33c302657cc12d54"}]},
  {"id":"se-velha-de-coimbra","area":1663.166,"lat":40.20877671,"lon":-8.42698792,"rotationDeg":92.01,"heightM":23,"heightRef":"ground","footprint":"e3c465511a9af7c18e3d63a29714339e32bd89c0fcb62d6b94586aa4eb5cb20b","tier":[{"triangles":13512,"draws":12,"digest":"d1c2857a2fe6853bfe25d653dcd407847b0882c3e5119afaebc0019ce733f6bf"},{"triangles":11280,"draws":9,"digest":"58a92a2206589d11b89eac3182d43006a43da5b57bd7ebe45e6699270ec9bc9e"},{"triangles":6110,"draws":6,"digest":"01fb06debb160099db73dd059da7bb001ce7dbb67e246ba1abc1db592db29e90"}]},
  {"id":"museu-de-leiria","area":2586.976,"lat":39.74177705,"lon":-8.80225498,"rotationDeg":-80,"heightM":25,"heightRef":"ground","footprint":"84841054793b9b78b305281cbb066a1f15bc6f179c92d8fb7c40bf8dd624e394","tier":[{"triangles":29145,"draws":11,"digest":"f174312f5d670d6405ca0fecfbdf0b5c0f911448f22df348af980215f79f90f2"},{"triangles":16381,"draws":8,"digest":"7d367d6d7604e404303408e81c42a0b652e28313a74bb8fe9ab642e54f6adfd0"},{"triangles":6581,"draws":6,"digest":"1bace0f56f804913fc354a3d81cae762f2c2a1544992d18ee420240ed98c19f5"}]},
];
// Binding recorded caps per tier: floor(baseline triangles * 1.25) from
// the existing Ember tests that cover each model (ember-centro-r1 for
// Santa Cruz and Farol da Barra, ember-centro-r2 for Aveiro Arte Nova
// and Se Velha, ember-r3 for Museu de Leiria). These stack with nothing:
// the Round 70 counts must stay under them and under +25% of the
// pre-edit counts above.
const caps = {
  'mosteiro-de-santa-cruz': [22543, 16658, 8288],
  'aveiro-arte-nova': [12443, 12443, 12443],
  'farol-da-barra': [12056, 10281, 7671],
  'se-velha-de-coimbra': [16890, 14100, 7637],
  'museu-de-leiria': [34181, 18331, 7956],
};
const ids = baseline.map(row => row.id);
const surveyFields = ['lat', 'lon', 'rotationDeg', 'heightM', 'heightRef', 'footprint', 'area'];

test('ember centro s0 r70 cameras use absolute heights 30-60 m from their targets', () => {
  assert.equal(new Set(ids).size, 5);
  assert.deepEqual(cameras.map(camera => camera.name).sort(), ids.map(id => id + '-ember-s0-r70').sort());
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

test('ember centro s0 r70 keeps surveys, draws and triangle budgets in all tiers', {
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
