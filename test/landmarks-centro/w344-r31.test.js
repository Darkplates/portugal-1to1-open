import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import baseline from './w344-r31-baseline.json' with { type: 'json' };
import cameras from '../../tools/qa/cameras/polish-w344-r31.json' with { type: 'json' };
import views from './w344-r31-views.json' with { type: 'json' };
import { project } from '../../shared/geo.js';
import { scan } from './w344-r28-scan.mjs';

const ids = baseline.map(row => row.id);
const surveyFields = ['lat', 'lon', 'rotationDeg', 'heightM', 'heightRef', 'footprint', 'area'];

test('round 31 approaches use absolute heights and show the revised sectors above foreground trees and houses', () => {
  assert.equal(new Set(ids).size, 8);
  assert.deepEqual(cameras.map(camera => camera.name).sort(), ids.map(id => id + '-approach').sort());
  for (const camera of cameras) {
    assert.ok(Number.isFinite(camera.h));
    assert.equal(camera.eye, undefined);
    const [e, n] = project(0, camera.lon, camera.lat);
    const [te, tn] = project(0, camera.target.lon, camera.target.lat);
    const range = Math.hypot(e - te, n - tn, camera.h - camera.target.h);
    assert.ok(range >= 30 && range <= 80, camera.name);
    const proof = views.views.find(row => row.name === camera.name);
    assert.ok(proof, camera.name);
    assert.deepEqual(proof.pose, [camera.lon, camera.lat, camera.h, camera.yaw, camera.pitch]);
    assert.equal(proof.foregroundBuildings + proof.frontTrees + proof.frontBuildings, 0, camera.name);
    // The woodland clips an outer edge of the Malhoa museum's full mask.
    const treeLimit = camera.name === 'museu-jose-malhoa-approach' ? .06 : 0;
    assert.ok(proof.foregroundTrees <= treeLimit * proof.isolatedPixels, camera.name);
    assert.ok(proof.frontPixels > 100 && proof.frameWidth > 35, camera.name);
  }
});

test('round 31 keeps the original eight surveys and draw budgets in all tiers', {
  skip: !existsSync('data/tiles-v10/manifest.json'),
}, async () => {
  const first = await scan({ ids });
  assert.deepEqual(first, await scan({ ids }));
  for (const before of baseline) {
    const after = first.find(row => row.id === before.id);
    for (const key of surveyFields) assert.equal(after[key], before[key], before.id + ' ' + key);
    assert.notEqual(after.tier[0].digest, before.tier[0].digest, before.id);
    for (const [i, tier] of after.tier.entries()) {
      assert.ok(tier.draws <= before.tier[i].draws, before.id + ' draws at tier ' + i);
      assert.ok(tier.triangles <= Math.floor(before.tier[i].triangles * 1.25), before.id + ' triangles at tier ' + i);
    }
  }
});
