import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import cameras from '../../tools/qa/cameras/ember-centro-s0-r52.json' with { type: 'json' };
import { project } from '../../shared/geo.js';
import { scan } from './w344-r28-scan.mjs';

// Pre-edit (Round 52) scan rows for the five models detailed in this
// round, embedded so the test needs no separate baseline fixture.
// Triangle/draw counts are the fixed-tier High counts from
// test/landmarks-centro/w344-r28-scan.mjs before the Round 52 edits.
const baseline = [
  {"id":"torre-de-menagem-da-guarda","area":88.281,"lat":40.53743298,"lon":-7.2715119,"rotationDeg":-96.83,"heightM":14,"heightRef":"ground","footprint":"205353b28a62183dab91dc5a2171fd21e23e40c7b80b9c554aa31435012d89dd","tier":[{"triangles":4569,"draws":12,"digest":"dad8e519ee6108a2052ac39b44f88450e96ecf4abad9b9966e9e6040125f3860"},{"triangles":1965,"draws":9,"digest":"5e9bfb35307e186fa2e87ece010c9195acbe10e616c37f4d87041a972b3bd3d5"},{"triangles":829,"draws":6,"digest":"6549d7fc854c8b94f0f54d6facfd4c45b3759816918afb70531f4add09076ebc"}]},
  {"id":"torre-de-anto","area":52.073,"lat":40.209876268,"lon":-8.428305889,"rotationDeg":0,"heightM":14.4,"heightRef":"ground","footprint":"6188c2762f047d6028ac8a1e189c511cd1f4152abde6dc8c5fcdc01c3945b6a2","tier":[{"triangles":4173,"draws":11,"digest":"4253429ad0accc0bf422e214f6cc4601cb21e8e2f4588671ff63b27d8d51be0c"},{"triangles":2705,"draws":8,"digest":"6309a4cebf22856951cc57fe303a2b7d129193968193a998f24af9e095c4c123"},{"triangles":1201,"draws":6,"digest":"f7680b95b2b3bac2a3db31463f6ca83287388aaa8e03a2ea6134d7af2fc6fd65"}]},
  {"id":"torre-sineira-da-se-de-leiria","area":56.09,"lat":39.74662655,"lon":-8.807821378,"rotationDeg":0,"heightM":21,"heightRef":"ground","footprint":"25e55216894c201f7d14c42e15ec9a16562cb1581807665160232f41b274bd56","tier":[{"triangles":4218,"draws":10,"digest":"0f9f72a5a1acd1cd2566d2110a065ceb021ff90796b28f9e53f387b40462371c"},{"triangles":2226,"draws":8,"digest":"82adb104fcb4879f8948ed9947ea5c5f725a01174da32c91033929b2f8a2c4e4"},{"triangles":1258,"draws":6,"digest":"509f358a9fe28e25d5b7071602bc7bd472a916f88581cd65bdfb928fb0d17d39"}]},
  {"id":"claustro-da-manga","area":67.58,"lat":40.21126501,"lon":-8.4278321,"rotationDeg":12,"heightM":10,"heightRef":"ground","footprint":"58582836b69cde449d6bc1421d2c415b4860d2f7c7e88b9fd4a53cf577dfd008","tier":[{"triangles":5224,"draws":12,"digest":"15821b59b4360ae3bd4fce2a2fcd8d852af35f7a42fad9b93c027685d1532019"},{"triangles":5224,"draws":12,"digest":"15821b59b4360ae3bd4fce2a2fcd8d852af35f7a42fad9b93c027685d1532019"},{"triangles":5224,"draws":12,"digest":"15821b59b4360ae3bd4fce2a2fcd8d852af35f7a42fad9b93c027685d1532019"}]},
  {"id":"castelo-de-monsanto","area":127.98,"lat":40.03577198,"lon":-7.11450359,"rotationDeg":2.09,"heightM":11.5,"heightRef":"ground","footprint":"ad40ff7fe05cd53b327ec8a23013b42161ba1a1d7172d088c59dd13ed9fe63a4","tier":[{"triangles":10256,"draws":12,"digest":"b4ab5938b733ea655fff6f04638e10d5da96a5ef04227d6b3f7b1f1728f84e25"},{"triangles":9496,"draws":9,"digest":"9def8e13b46187cff6c72c11420745ad9b5da650ead519ad0aca0be035653b9e"},{"triangles":8486,"draws":7,"digest":"d5a28610a4655910351b1a8352c0392d98306b0bd807a6915cb8501c3d525832"}]},
];
const ids = baseline.map(row => row.id);
const surveyFields = ['lat', 'lon', 'rotationDeg', 'heightM', 'heightRef', 'footprint', 'area'];
// Recorded Round 26/27 budgets in w344-r27-fixes.test.js for
// castelo-de-monsanto; binding on top of the +25% allowance.
const recordedCaps = { 'castelo-de-monsanto': [10666, 9906, 8896] };

test('ember centro s0 r52 cameras use absolute heights 30-60 m from their targets', () => {
  assert.equal(new Set(ids).size, 5);
  assert.deepEqual(cameras.map(camera => camera.name).sort(), ids.map(id => id + '-ember-s0-r52').sort());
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

test('ember centro s0 r52 keeps surveys, draws and triangle budgets in all tiers', {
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
      assert.ok(tier.triangles >= before.tier[i].triangles, before.id + ' triangles decreased at tier ' + i);
      const cap = recordedCaps[before.id]?.[i];
      if (cap !== undefined) assert.ok(tier.triangles <= cap, before.id + ' recorded cap at tier ' + i);
    }
  }
});
