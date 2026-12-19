import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import cameras from '../../tools/qa/cameras/ember-centro-s0-r71.json' with { type: 'json' };
import { project } from '../../shared/geo.js';
import { scan } from './w344-r28-scan.mjs';

// Pre-edit (Round 71) scan rows for the five models detailed in this
// round, embedded so the test needs no separate baseline fixture.
// Triangle/draw counts are the fixed-tier High counts from
// test/landmarks-centro/w344-r28-scan.mjs before the Round 71 edits.
const baseline = [
  {"id":"mosteiro-de-celas","area":1558.163,"lat":40.2153625,"lon":-8.41209341,"rotationDeg":65.31,"heightM":16,"heightRef":"ground","footprint":"98d998807aa4c5931d5ccac64e081497e73e17595d2da18b9fb1a966a8d2d89b","tier":[{"triangles":13194,"draws":11,"digest":"e894f535685e8685e8ed972346999fb4754ceb2a2949296610abc2e566ef2456"},{"triangles":9442,"draws":8,"digest":"f055dae5d4e7145339411064681a3d25e564c95fda88c3913ebbff4f45b5c366"},{"triangles":4678,"draws":6,"digest":"13bfdc2a2cc1348818dfb8c35cdc080ef117928a15de98443ba9212cb4a05a72"}]},
  {"id":"forte-de-sao-miguel-arcanjo","area":829.836,"lat":39.60445844,"lon":-9.08516221,"rotationDeg":-111.29,"heightM":13,"heightRef":"ground","footprint":"39ea8869bcdb4720a94b9981eb1ebf7d56df06acddc758b9bc37844e4aa5dc54","tier":[{"triangles":9138,"draws":21,"digest":"8097ec4d0e3b1de8eb79cd8442e6d2a5fd114b230c04d2c7fcaa47632eb401c3"},{"triangles":7178,"draws":17,"digest":"19e9b96f7cdd9551b28cd2def26aaafd44c2c273307a64d476a2adbb897200e1"},{"triangles":3318,"draws":13,"digest":"6bbf9bb0e586dc78ffb5993e8a055eb0448bb0bd41377295c73cd2c781b0cf6d"}]},
  {"id":"santuario-da-nazare","area":1267.38,"lat":39.60545836,"lon":-9.07692406,"rotationDeg":-88.03,"heightM":29,"heightRef":"ground","footprint":"5478c59ff86d9f9e3bb9c8d3eefd0a24512b8401eccfb46700530bb01917e10a","tier":[{"triangles":18881,"draws":12,"digest":"dfbc2c795ca0eb985d979b59af5e1e023f4eb77116a8152532b06db051bc68e8"},{"triangles":13489,"draws":9,"digest":"14b45498df3899c3f291db7be03a81af047495b796b74e88d2f70e6f658cb927"},{"triangles":6761,"draws":6,"digest":"b850a1267c6c3925580392858ebebc1bb49b8b2763ef801cf962c8c889717736"}]},
  {"id":"mosteiro-santa-clara-a-velha","area":1156.016,"lat":40.20275784,"lon":-8.43343509,"rotationDeg":60.6,"heightM":18,"heightRef":"ground","footprint":"7e7a03f8979f79d67712b54f606d7b04ad86b0925ef98c37561cb3417ff48a5c","tier":[{"triangles":7344,"draws":13,"digest":"099fcaf30859f282f5f99add980589728488774409aa68e475b7c59bff804633"},{"triangles":5408,"draws":10,"digest":"405791491275ae39c14f689de80872172abd545fe5c7cd993610786cf5decf70"},{"triangles":2942,"draws":7,"digest":"a822165d2b20b80d2d739eae1c8d60b083b821672449145a0d9029b150676240"}]},
  {"id":"igreja-sao-joao-baptista-tomar","area":1106.037,"lat":39.60372528,"lon":-8.41445226,"rotationDeg":73.65,"heightM":34,"heightRef":"ground","footprint":"50fc1777202a87eea8e755a228fabdfac6485820a58a9c06ee2b9ff9090829ea","tier":[{"triangles":14188,"draws":22,"digest":"06f56296e656bfa04788fbefa5e226d27179337e5f3c20ae25204da1c8004144"},{"triangles":11852,"draws":17,"digest":"8d6efc32423597097e60fa07c6a2dcd19717d2cb4fe1ed537d63034d396cd612"},{"triangles":7930,"draws":11,"digest":"19eb6dd64be9f4d1505b6c9489506f862c76a4bb762f6280729ff42832e54475"}]},
];
// Binding recorded caps per tier: floor(baseline triangles * 1.25) from
// the existing Ember tests that cover each model (ember-r2 for Celas
// and Forte de São Miguel, ember-r5 for Nazaré and Tomar, ember-r4 for
// Santa Clara-a-Velha). These stack with nothing: the Round 71 counts
// must stay under them and under +25% of the pre-edit counts above.
const caps = {
  'mosteiro-de-celas': [16492, 11802, 5847],
  'forte-de-sao-miguel-arcanjo': [9622, 7997, 4027],
  'santuario-da-nazare': [21756, 15526, 8151],
  'mosteiro-santa-clara-a-velha': [14040, 7465, 3692],
  'igreja-sao-joao-baptista-tomar': [16055, 13510, 9462],
};
const ids = baseline.map(row => row.id);
const surveyFields = ['lat', 'lon', 'rotationDeg', 'heightM', 'heightRef', 'footprint', 'area'];

test('ember centro s0 r71 cameras use absolute heights 30-60 m from their targets', () => {
  assert.equal(new Set(ids).size, 5);
  assert.deepEqual(cameras.map(camera => camera.name).sort(), ids.map(id => id + '-ember-s0-r71').sort());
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

test('ember centro s0 r71 keeps surveys, draws and triangle budgets in all tiers', {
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
