import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import cameras from '../../tools/qa/cameras/ember-centro-s0-r62.json' with { type: 'json' };
import { project } from '../../shared/geo.js';
import { scan } from './w344-r28-scan.mjs';

// Pre-edit (Round 62) scan rows for the five models detailed in this
// round, embedded so the test needs no separate baseline fixture.
// Triangle/draw counts are the fixed-tier High counts from
// test/landmarks-centro/w344-r28-scan.mjs before the Round 62 edits.
const baseline = [
  {"id":"se-de-viseu","area":1093.021,"lat":40.65979357,"lon":-7.9107355,"rotationDeg":29.36,"heightM":32,"heightRef":"ground","footprint":"e38e6b6d91378a05c062b29e45ff8046b6a3c642c74e02d2d963cbc0794a0e17","tier":[{"triangles":10246,"draws":12,"digest":"7b7f2bde5a8fad12eb99c64f01507f723da525f31fb8165542bb3acfd73375b8"},{"triangles":7000,"draws":9,"digest":"9ab4a8b44ebe673de1da5b24826cf6b9bf897f6611205cbbe21db146a14dce6b"},{"triangles":4292,"draws":6,"digest":"2fe6cc9c7dbc10e7c92a4a6776231e9356a0b06a798f32202001686da719f4db"}]},
  {"id":"palacio-da-quinta-da-cardiga","area":3610.918,"lat":39.444617296,"lon":-8.449678966,"rotationDeg":0,"heightM":16,"heightRef":"ground","footprint":"69302a39bf51160e0b5d1fccb7f84e56fd08c943ce2c009d93ba967e780dce84","tier":[{"triangles":21863,"draws":14,"digest":"da83ffb529ac3e4504e81e01407b9b80b9eae46c68079a0cd231444763d1d7e1"},{"triangles":17039,"draws":11,"digest":"e9f295cef0c87106e509eb64003c9b2078939cf532e1b2bab8c0d8e4e31d6053"},{"triangles":7387,"draws":8,"digest":"6c20cb92fd172465f7c78a34d298a8aadd1f07be22e94ab60038964059028aff"}]},
  {"id":"coliseu-figueirense","area":2107.134,"lat":40.15382971,"lon":-8.865256597,"rotationDeg":0,"heightM":12.5,"heightRef":"ground","footprint":"886b3556c9ab5493c5f03412aca54753b1f718a9109e3e477f00833a48aa2a99","tier":[{"triangles":16634,"draws":12,"digest":"b1bce16b7a110c30f491df5d705740daf04904c8a9c8e0621215580cf7f74b58"},{"triangles":14566,"draws":9,"digest":"81292e585fd9aa018ecacd5249ba34bc6142dadddcb4df6121b14b4517ee822e"},{"triangles":6042,"draws":6,"digest":"b891dc2bea4b3793904b645765fc3f2b42df332b4cf98d04e4da9bc2f205ae1f"}]},
  {"id":"hospital-termal-caldas","area":2551.378,"lat":39.40323169,"lon":-9.13236252,"rotationDeg":68.72,"heightM":20,"heightRef":"ground","footprint":"bec80e15e332d94bbe032906b715aa0749d7bbc157022ebd6ce472a9aaa9ac57","tier":[{"triangles":17098,"draws":12,"digest":"da23d17ed4df520715f950a7f607d8fde44bd6d53fbed711ef049d90e165cc2b"},{"triangles":11910,"draws":9,"digest":"4e4b8ca80b99418b8623ddb6a13c4e2c965be9d32f5bc82f0bbecce08bec2b23"},{"triangles":5250,"draws":6,"digest":"dbb325003230ad0ba17ff4a23f1eb1e1fe8dc77c58e717bb9efd71e2f5388e3e"}]},
  {"id":"jardim-do-paco-episcopal","area":6278.174,"lat":39.82782094,"lon":-7.4941549,"rotationDeg":-29.35,"heightM":12,"heightRef":"ground","footprint":"772fcf3c1dccff072446fa1a557b041be8b21b5390f009bc3fd86dfacbd244e6","tier":[{"triangles":30576,"draws":13,"digest":"dab79ed90a9b861f7f67aea3d7193ebe7a7de4b407dfa3e4d70a4fb500267c0e"},{"triangles":30576,"draws":13,"digest":"dab79ed90a9b861f7f67aea3d7193ebe7a7de4b407dfa3e4d70a4fb500267c0e"},{"triangles":30576,"draws":13,"digest":"dab79ed90a9b861f7f67aea3d7193ebe7a7de4b407dfa3e4d70a4fb500267c0e"}]},
];
// Binding recorded caps per tier: the minimum of the superseding
// budgets in the existing tests (Ember round 1 baseline x1.25 for
// Se de Viseu, the Coliseu, Hospital Termal and Jardim; Round 31
// baseline x1.25 for Cardiga, as already used by ember-s0-r58).
// These stack with nothing: the Round 62 counts must stay under
// them and under +25% of the pre-edit counts above. The older
// Round 26 budget for Se de Viseu in w344-r27-fixes.test.js was
// already superseded by the Ember round 1 baseline before this
// round and already failed at the pre-edit count.
const caps = {
  'se-de-viseu': [12807, 8750, 5295],
  'palacio-da-quinta-da-cardiga': [22628, 18623, 9138],
  'coliseu-figueirense': [18827, 17502, 7552],
  'hospital-termal-caldas': [17987, 12342, 6242],
  'jardim-do-paco-episcopal': [32865, 32865, 32865],
};
const ids = baseline.map(row => row.id);
const surveyFields = ['lat', 'lon', 'rotationDeg', 'heightM', 'heightRef', 'footprint', 'area'];

test('ember centro s0 r62 cameras use absolute heights 30-60 m from their targets', () => {
  assert.equal(new Set(ids).size, 5);
  assert.deepEqual(cameras.map(camera => camera.name).sort(), ids.map(id => id + '-ember-s0-r62').sort());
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

test('ember centro s0 r62 keeps surveys, draws and triangle budgets in all tiers', {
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
