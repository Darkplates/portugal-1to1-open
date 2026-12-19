import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import cameras from '../../tools/qa/cameras/ember-centro-s0-r60.json' with { type: 'json' };
import { project } from '../../shared/geo.js';
import { scan } from './w344-r28-scan.mjs';

// Pre-edit (Round 60) scan rows for the five models detailed in this
// round, embedded so the test needs no separate baseline fixture.
// Triangle/draw counts are the fixed-tier High counts from
// test/landmarks-centro/w344-r28-scan.mjs before the Round 60 edits.
const baseline = [
  {"id":"castelo-de-almourol","area":16720.374,"lat":39.46194658,"lon":-8.38391002,"rotationDeg":0,"heightM":44,"heightRef":"ground","footprint":"b6190c49739cb3530dbc33b32468805d5f79937944253afb075e5b5bf332c94a","tier":[{"triangles":7206,"draws":15,"digest":"39e832ac04faf8e5b01e22f6841ad83f9b7a31ac60e0d59b3327e6b76530b93a"},{"triangles":6426,"draws":15,"digest":"a8f8b4480a5fc186485809d707b639c38551e6202987e3a85ff4a868387813ae"},{"triangles":5190,"draws":11,"digest":"f8e4800cddf233841bf45f74dad771de323e354f8e80fca27d01ceff55432021"}]},
  {"id":"mosteiro-santa-clara-a-nova","area":12274.299,"lat":40.20290025,"lon":-8.43739467,"rotationDeg":-105.43,"heightM":31,"heightRef":"ground","footprint":"824c5970566e833ae285602e35ec4e285cb439c6b588512e9a1486e3ce618f8e","tier":[{"triangles":24583,"draws":12,"digest":"1ec90bf595ff0db4cfdd71b68dc185b16bbdd88f074fc595686c1e82735424cc"},{"triangles":16851,"draws":9,"digest":"9beeee25e5990a42cd0a02eca3d6bba8ffa17d6b50d0ebf39da6902e7be0012a"},{"triangles":10083,"draws":6,"digest":"762f654f48b4e5586542896f7a85fa7af97e5d79d657f452ba82a368d2a9feb6"}]},
  {"id":"castelo-de-castelo-novo","area":1901.079,"lat":40.07796972,"lon":-7.49625848,"rotationDeg":3.86,"heightM":13,"heightRef":"ground","footprint":"2b2f6e75f7a5926b5b3eb8115613cb310d4db953570ecb34b9e6158d8cc19e56","tier":[{"triangles":5596,"draws":10,"digest":"167d77965b301ca7df33346c8c1676f3ec26d22193cd8d24107d0a3add749b85"},{"triangles":4948,"draws":8,"digest":"7757cd5f49f31475965157bc63d05e5536c1d09bf00ded576f355c589cba5e73"},{"triangles":3464,"draws":5,"digest":"387e305be4db52bb324a8d9f52c4ecf97f590ba9bfd4cfaadc5e8e9ad6ceebd3"}]},
  {"id":"museu-nacional-de-machado-de-castro","area":4324.302,"lat":40.20905824,"lon":-8.42569118,"rotationDeg":-19.02,"heightM":23,"heightRef":"ground","footprint":"48b195939780b6978bde009eb6b5f808047103f75cdac0ba2fa43d2eab6b4f56","tier":[{"triangles":16535,"draws":11,"digest":"5b0a6f1e41eb67ff469ed825e2875ef92a8829e32bc6bc1dd80ad64db0ff07ce"},{"triangles":11363,"draws":9,"digest":"ab8cb056b0f63793056810410eaa6218f1ce28ddd283d1e8b35af19f399579ce"},{"triangles":6849,"draws":6,"digest":"e97a727e74008ff82e0ae98e863aa46bd87042d6b594a7d5ef80ddafbc7e4779"}]},
  {"id":"praca-da-fruta","area":3098.452,"lat":39.40391798,"lon":-9.13356639,"rotationDeg":-26.79,"heightM":6,"heightRef":"ground","footprint":"19937bf1413321ab7d24dd1ebce2eabb8415da7007ba1ee7fa58ad8e6575c917","tier":[{"triangles":16896,"draws":7,"digest":"ccfd048b8ea34b4db23c417953e0055bfbeaeda68db2a0909e83dbdf2fd9f1d9"},{"triangles":12864,"draws":5,"digest":"bb2574c13bec4d2c7f955bd6e1c8795f341e483dc30932c39b5f2ab0b9dbad6a"},{"triangles":10560,"draws":4,"digest":"453ec95a6101ca76681b76c9e9a303ab527439ba92e6f741bd965366f0ef3ea6"}]},
];
// Binding recorded caps per tier: the minimum of the superseding
// budgets in the existing tests (Round 28 baseline x1.25 for
// Almourol, Santa Clara-a-Nova and Machado de Castro; Round 30
// baseline x1.25 for Praça da Fruta; Round 29 baseline x1.25 for
// Castelo Novo) and the +25% allowances of the Round 55/56/57
// tests (floor of their pre-edit counts x1.25). These stack with
// nothing: the Round 60 counts must stay under them and under
// +25% of the pre-edit counts above.
const caps = {
  'castelo-de-almourol': [7837, 7447, 6172],
  'mosteiro-santa-clara-a-nova': [25338, 18058, 12328],
  'castelo-de-castelo-novo': [6665, 6035, 4330],
  'museu-nacional-de-machado-de-castro': [17563, 12373, 8126],
  'praca-da-fruta': [17760, 13440, 12000],
};
const ids = baseline.map(row => row.id);
const surveyFields = ['lat', 'lon', 'rotationDeg', 'heightM', 'heightRef', 'footprint', 'area'];

test('ember centro s0 r60 cameras use absolute heights 30-60 m from their targets', () => {
  assert.equal(new Set(ids).size, 5);
  assert.deepEqual(cameras.map(camera => camera.name).sort(), ids.map(id => id + '-ember-s0-r60').sort());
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

test('ember centro s0 r60 keeps surveys, draws and triangle budgets in all tiers', {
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
