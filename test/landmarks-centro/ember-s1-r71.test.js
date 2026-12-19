import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import cameras from '../../tools/qa/cameras/ember-centro-s1-r71.json' with { type: 'json' };
import { project } from '../../shared/geo.js';
import { scan } from './w344-r28-scan.mjs';

// Pre-edit (Round 71) scan rows for the five models detailed in this
// round, embedded so the test needs no separate baseline fixture.
// Triangle/draw counts are the fixed-tier High counts from
// test/landmarks-centro/w344-r28-scan.mjs before the Round 71 edits.
const baseline = [
  {"id":"basilica-da-santissima-trindade","area":12307.345,"density":0.394,"lat":39.62925397,"lon":-8.67584147,"rotationDeg":-131.35,"heightM":18,"heightRef":"ground","footprint":"f73b1284a9ec9ec0659d880990628acfc627dc8900b04ccef2d710ebae0318fb","score":0.93,"tier":[{"triangles":4852,"draws":11,"materials":4,"untextured":0.2745259686727123,"digest":"e0626fed797e541ee8651a6e052e3acfabcbffa8c4d3cfe5fe744f41b4e0cb4d"},{"triangles":2752,"draws":8,"materials":4,"untextured":0.3183139534883721,"digest":"d8ab3815b378baf0aedbcd31624670fd8564f82ecd0238342b827880c73fe4c4"},{"triangles":1948,"draws":6,"materials":4,"untextured":0.43737166324435317,"digest":"64830455d1c58214405ca0a99ecc6485a3f9e5b38cd29f9eb6d50c205f8a48dc"}]},
  {"id":"praca-da-republica-tomar","area":3448.143,"density":1.094,"lat":39.60360168,"lon":-8.41505546,"rotationDeg":-105.97,"heightM":13,"heightRef":"ground","footprint":"59c2cb0ae5697d374ebd8542da914c26c217ea66a671a6bbbb6e1f6c07821c92","score":1.528,"tier":[{"triangles":3771,"draws":12,"materials":4,"untextured":0.26889419252187746,"digest":"22a15c2950952ad786b98a1a2d5d4dc2480789950dfd221b96bd46bda7fdd745"},{"triangles":3771,"draws":12,"materials":4,"untextured":0.26889419252187746,"digest":"22a15c2950952ad786b98a1a2d5d4dc2480789950dfd221b96bd46bda7fdd745"},{"triangles":3771,"draws":12,"materials":4,"untextured":0.26889419252187746,"digest":"22a15c2950952ad786b98a1a2d5d4dc2480789950dfd221b96bd46bda7fdd745"}]},
  {"id":"fabrica-da-vista-alegre","area":19403.436,"density":1.087,"lat":40.58940755,"lon":-8.68393496,"rotationDeg":-32.29,"heightM":30,"heightRef":"ground","footprint":"492d36979852b031f4b5e83c56ba0661f7fb0d62138e43b1c888bcd6a1cc88bd","score":1.652,"tier":[{"triangles":21088,"draws":11,"materials":4,"untextured":0.20447647951441578,"digest":"07cf4dae77e05714e31c2b89c392d9b323ea4b515c09837a079fdb3601ef8a6d"},{"triangles":14048,"draws":8,"materials":4,"untextured":0.2719248291571754,"digest":"b940b72dc28c1ebd1ac413d986a8fd7da93cdee7e692f5ee7703f6903e4e6779"},{"triangles":8236,"draws":6,"materials":4,"untextured":0.4638173870811073,"digest":"117baf787388da6f4f9cf08516e64aa33a5df24186f549a475dbff4fa0e28f1b"}]},
  {"id":"estadio-cidade-de-coimbra","area":24032.057,"density":0.314,"lat":40.20319243,"lon":-8.40765845,"rotationDeg":0.79,"heightM":30,"heightRef":"ground","footprint":"344b92b1dc346e1c96324de05067d786690815d65ad9a045f5815e564a8976e0","score":-0.519,"tier":[{"triangles":7535,"draws":9,"materials":4,"untextured":0.9560716655607167,"digest":"105698346062b0a6888ce7308aaa8763b3386753b21f33c7da7da557a0c07496"},{"triangles":7403,"draws":8,"materials":4,"untextured":0.9552883965959746,"digest":"877371a272b2a892c7498fa45add9f82d5458ca1a5e0806c6caad52dbc76713b"},{"triangles":7043,"draws":7,"materials":4,"untextured":0.9530029816839415,"digest":"d85d13e7a8333bbf5d61b43af200291a67993b04a2aaee32a4800af964cd0be4"}]},
  {"id":"capelinha-das-aparicoes","area":887.129,"density":2.942,"lat":39.63166189,"lon":-8.67331525,"rotationDeg":-54.47,"heightM":8,"heightRef":"ground","footprint":"08a5e39566364150c179d876e39dc5b1f49c0d57a37433b91e6cb92181793d3c","score":2.112,"tier":[{"triangles":2610,"draws":14,"materials":4,"untextured":0.4337164750957854,"digest":"1cf4c0024a2fcb7c60c68214e4d2cc63d09ffda62be8502a95b3ac11c090a8f6"},{"triangles":2142,"draws":12,"materials":4,"untextured":0.4668534080298786,"digest":"a36060a32952356fa730cc9f788d010c09fd255ecfb2a64723bc61165306b155"},{"triangles":1214,"draws":8,"materials":4,"untextured":0.6754530477759473,"digest":"63e5b521c7c95041c6bb1cd32b6aea673ca7edfa868bdb906e92f439bfb79f49"}]},
];
// Binding recorded caps per tier from the existing tests covering each
// model: w344-r28-baseline (estadio), w344-r17 (basilica preset budget
// 12000), w344-r28-polish (Tomar), ember-s0-r55/r28 (fabrica) and
// w344-r29-baseline (capelinha). They stack with nothing: the Round 71
// counts must stay under them and under +25% of the pre-edit counts.
const caps = {
  'basilica-da-santissima-trindade': [12000, 12000, 12000],
  'praca-da-republica-tomar': [6505, 6505, 6505],
  'fabrica-da-vista-alegre': [21720, 14390, 8610],
  'estadio-cidade-de-coimbra': [7968, 7803, 7353],
  'capelinha-das-aparicoes': [3450, 2710, 1500],
};
const ids = baseline.map(row => row.id);
const surveyFields = ['lat', 'lon', 'rotationDeg', 'heightM', 'heightRef', 'footprint', 'area'];
const skip = !existsSync('data/tiles-v10/manifest.json');
let cached;
function snapshot() {
  return cached ??= Promise.all([scan({ ids }), scan({ ids })]);
}

test('ember centro s1 r71 cameras use absolute heights 30-60 m from their targets', () => {
  assert.equal(new Set(ids).size, 5);
  assert.deepEqual(cameras.map(camera => camera.name).sort(), ids.map(id => id + '-ember-s1-r71').sort());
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

test('ember centro s1 r71 scan is deterministic', { skip }, async () => {
  const [first, second] = await snapshot();
  assert.deepEqual(first, second);
});

for (const before of baseline) {
  test(`ember centro s1 r71 ${before.id} keeps survey, draws and triangle budget`, { skip }, async () => {
    const [first] = await snapshot();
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
  });
}
