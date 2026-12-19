import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import cameras from '../../tools/qa/cameras/ember-centro-s1-r80.json' with { type: 'json' };
import { project } from '../../shared/geo.js';
import { scan } from './w344-r28-scan.mjs';

// Pre-edit (Round 80) scan rows for the four models detailed in this
// round, embedded so the test needs no separate baseline fixture.
const baseline = [
  {"id":"castelo-de-torres-novas","area":12917.267,"density":0.73,"lat":39.47994047,"lon":-8.54058958,"rotationDeg":-21.02,"heightM":13,"heightRef":"ground","footprint":"2f7f366ea04e51494865003140f0282f29d713697b3c1596d6aae00f623ce879","score":1.361,"tier":[{"triangles":9430,"draws":10,"materials":3,"untextured":0.0897136797454931,"digest":"87028f0391258d5839572fb91ab3d96e277d8b4729cd1cdd4ba4340bcf61fad1"},{"triangles":7966,"draws":8,"materials":3,"untextured":0.09716294250564901,"digest":"ac313f13deb01a6dc838812bcc9a1c846071f8c88449fbe4c1cdc53282cc9013"},{"triangles":5214,"draws":5,"materials":3,"untextured":0.14614499424626007,"digest":"e5a327c43deb03500e5c65aa5452e92e276231db48201f023a6a63d4de6feb47"}]},
  {"id":"mosteiro-de-lorvao","area":5207.78,"density":2.198,"lat":40.2593669,"lon":-8.31804574,"rotationDeg":-8.2,"heightM":34,"heightRef":"ground","footprint":"ade13cfd5003fde7e81bb6954a75fb2bd40808cf283657bc9debcc6e9f396e1b","score":2.023,"tier":[{"triangles":11447,"draws":12,"materials":4,"untextured":0.32689787717305846,"digest":"a580e91771e26a78505e5fe4720a3b7048ca1f7b403dceb741d4b80aba72bb52"},{"triangles":10903,"draws":9,"materials":4,"untextured":0.33990644776666973,"digest":"c0f15ad419c707f13b002d00c6fe13452e4d37043f623a2974c059efbb801b6c"},{"triangles":7441,"draws":6,"materials":4,"untextured":0.49482596425211667,"digest":"75542046cccf732aa5c45aac6fd06876be46195bbb7710705ce20bb8aa660738"}]},
  {"id":"biblioteca-universidade-aveiro","area":2464.644,"density":2.99,"lat":40.631247741,"lon":-8.659986817,"rotationDeg":0,"heightM":16.2,"heightRef":"ground","footprint":"9916bfc47078c6b440125e8bcf69eaad4c1a57ccdebba10b176193dcad7a3b96","score":2.537,"tier":[{"triangles":7369,"draws":10,"materials":4,"untextured":0.22961053060116704,"digest":"af97fbec8d4a2b6c251122b5b55152e375acf89c24ccd84a39dd22e9596f8fb6"},{"triangles":5821,"draws":9,"materials":4,"untextured":0.29067170589245833,"digest":"9b3e73e9af37d7082cbe91920c9d120f2a697b403ff41de502e24ba5446cabcb"},{"triangles":3745,"draws":8,"materials":4,"untextured":0.45180240320427234,"digest":"16cbbb38e6cfb88e43ddc498b0eb9dee059e371e568ab9859c1d503fc3b43890"}]},
  {"id":"se-da-guarda","area":1474.734,"density":6.986,"lat":40.538374,"lon":-7.26941238,"rotationDeg":104.98,"heightM":31,"heightRef":"ground","footprint":"08bdb6b40fe087201521f7ddfd65bf5b1333d0b3847810d98792206f716612c9","score":2.984,"tier":[{"triangles":10303,"draws":11,"materials":4,"untextured":0.5068426671843153,"digest":"69dc30a5e82e94e71852db394f2459f4da88710a24517974c537f60be8eab0e6"},{"triangles":6953,"draws":9,"materials":4,"untextured":0.26923630087731915,"digest":"4c5e64ccc2836056ef74f9a3f64e8dceda1ce78b069a0d9940e966e32a109feb"},{"triangles":4827,"draws":6,"materials":4,"untextured":0.3853325046612803,"digest":"0762eac589393a12c8e1851bf7474e6f742273c6a442285ffabe154348dd995e"}]},
];
// Binding recorded caps per tier from the existing tests covering each
// model: Round 28 baseline x1.25 for Torres Novas (ember-s0-r55),
// Round 26 budget for Lorvao (w344-r27-fixes), the tighter of the
// Round 29 baseline x1.25 and ember-s0-r56 cap for the Aveiro library,
// and the Round 25/31 budgets for Se da Guarda.
const caps = {
  'castelo-de-torres-novas': [9777, 8907, 6232],
  'mosteiro-de-lorvao': [12217, 11625, 7727],
  'biblioteca-universidade-aveiro': [7741, 6661, 4451],
  'se-da-guarda': [10901, 7585, 4987],
};
const ids = baseline.map(row => row.id);
const surveyFields = ['lat', 'lon', 'rotationDeg', 'heightM', 'heightRef', 'footprint', 'area'];
const skip = !existsSync('data/tiles-v10/manifest.json');
let cached;
function snapshot() {
  return cached ??= Promise.all([scan({ ids }), scan({ ids })]);
}

test('ember centro s1 r80 cameras use absolute heights 30-60 m from their targets', () => {
  assert.equal(new Set(ids).size, 4);
  assert.deepEqual(cameras.map(camera => camera.name).sort(), ids.map(id => id + '-ember-s1-r80').sort());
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

test('ember centro s1 r80 scan is deterministic', { skip }, async () => {
  const [first, second] = await snapshot();
  assert.deepEqual(first, second);
});

for (const before of baseline) {
  test(`ember centro s1 r80 ${before.id} keeps survey, draws and triangle budget`, { skip }, async () => {
    const [first] = await snapshot();
    const after = first.find(row => row.id === before.id);
    assert.ok(after, before.id);
    for (const key of surveyFields) assert.equal(after[key], before[key], before.id + ' ' + key);
    assert.notEqual(after.tier[0].digest, before.tier[0].digest, before.id);
    assert.notEqual(after.tier[0].triangles, before.tier[0].triangles, before.id + ' near triangle change');
    for (const [i, tier] of after.tier.entries()) {
      assert.equal(tier.draws, before.tier[i].draws, before.id + ' draws at tier ' + i);
      assert.ok(tier.triangles <= Math.floor(before.tier[i].triangles * 1.25), before.id + ' triangles at tier ' + i);
      assert.ok(tier.triangles <= caps[before.id][i], before.id + ' recorded cap at tier ' + i);
      assert.ok(tier.triangles >= before.tier[i].triangles, before.id + ' triangles decreased at tier ' + i);
    }
  });
}
