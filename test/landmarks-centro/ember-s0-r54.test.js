import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import cameras from '../../tools/qa/cameras/ember-centro-s0-r54.json' with { type: 'json' };
import { project } from '../../shared/geo.js';
import { scan } from './w344-r28-scan.mjs';

// Pre-edit (Round 54) scan rows for the four models detailed in this
// round, embedded so the test needs no separate baseline fixture.
// Triangle/draw counts are the fixed-tier High counts from
// test/landmarks-centro/w344-r28-scan.mjs before the Round 54 edits.
const baseline = [
  {"id":"conimbriga","area":77.144,"lat":40.09896137,"lon":-8.49324808,"rotationDeg":-0.05,"heightM":10,"heightRef":"ground","footprint":"d76f589a280ecb9be9c45a3d1fd4542a6bc54f5df35f5bdbf1dc434f72b705dc","tier":[{"triangles":6194,"draws":13,"digest":"6651d64dfdb2d1e8fdd2bb2cadfdfb6fc9c661fc8a7005cf6462eefb2fcc80c1"},{"triangles":5246,"draws":10,"digest":"b11caccfaf48c751425f30cf13fc4fd34c732601f6f73ea4cacf1c086180da67"},{"triangles":3998,"draws":8,"digest":"48afee0e15d7850679fb3df9224ea352ff59b55d3dbefcf97b044711d917e066"}]},
  {"id":"ermida-da-memoria-nazare","area":15.408,"lat":39.60461876,"lon":-9.0761405,"rotationDeg":163.17,"heightM":6.4,"heightRef":"ground","footprint":"70cf8af8dc69e26c5d4ed4f59040db5b7c8376b084cb89cd0133f902e90815a3","tier":[{"triangles":1860,"draws":13,"digest":"f26f29db21f71c69e30a461bd18ed55d94dbea0dc8f765bf13bfb6522b7dcef4"},{"triangles":1186,"draws":9,"digest":"06e200a2e23d1add2ba625d8c24d4af3635d373f5498b30ae286422424237e39"},{"triangles":730,"draws":6,"digest":"7c8528a688561efde4bb8e3c6a39ae18da0bdee92454497bebed05b0bb160574"}]},
  {"id":"torre-do-relogio-de-almeida","area":33.231,"lat":40.72598602,"lon":-6.906955891,"rotationDeg":0,"heightM":19.5,"heightRef":"ground","footprint":"efc46a978e8de74543e5985583132e61d1810d601ae43f6868304a3bd1194e05","tier":[{"triangles":5485,"draws":12,"digest":"77ebe49b89b8ad868cdefa17d907387a7e73dd2a72438f7c3f2283af260f48ed"},{"triangles":3833,"draws":9,"digest":"9f14feb51124eee957253297182d983f2cdb4c20ee623cc816977837d612405d"},{"triangles":2121,"draws":6,"digest":"7bbd2c457f6aa6c374280c937e0790488049d5ad76e83e8e17d0fe71b302e5bc"}]},
  {"id":"castelo-de-sortelha","area":23.199,"lat":40.32853086,"lon":-7.21520098,"rotationDeg":-13.56,"heightM":29,"heightRef":"ground","footprint":"5b528e53829e122b69e424ecee2e0abe179c84e2de638b16d2771d97ca2ea265","tier":[{"triangles":11701,"draws":13,"digest":"b8eed9da34e4502b205d368bc64f627692a54d6006254565b67b6d18406ea830"},{"triangles":10905,"draws":9,"digest":"230ace0541b9ce2482da493a7cf914f490e435415d309c64163b739bf2125d77"},{"triangles":10261,"draws":6,"digest":"a477be6df38085ded1213ca958a61fc9dad7345ebeca79bf229ff61b02537811"}]},
];
const ids = baseline.map(row => row.id);
const surveyFields = ['lat', 'lon', 'rotationDeg', 'heightM', 'heightRef', 'footprint', 'area'];

test('ember centro s0 r54 cameras use absolute heights 30-60 m from their targets', () => {
  assert.equal(new Set(ids).size, 4);
  assert.deepEqual(cameras.map(camera => camera.name).sort(), ids.map(id => id + '-ember-s0-r54').sort());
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

test('ember centro s0 r54 keeps surveys, draws and triangle budgets in all tiers', {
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
    }
  }
});
