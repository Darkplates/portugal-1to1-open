import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import baseline from './w344-r30-baseline.json' with { type: 'json' };
import cameras from '../../tools/qa/cameras/polish-w344-r30.json' with { type: 'json' };
import { project } from '../../shared/geo.js';
import { LANDMARKS } from '../../client/landmarks/centro/index.js';
import { scan } from './w344-r28-scan.mjs';

const ids = baseline.map(row => row.id);
const surveyFields = ['lat', 'lon', 'rotationDeg', 'heightM', 'heightRef', 'footprint', 'area'];

test('round 30 has an absolute-altitude approach for every upgrade and the dam road', () => {
  const road = 'barragem-de-castelo-do-bode-road-approach';
  assert.equal(new Set(ids).size, 8);
  assert.deepEqual(cameras.map(camera => camera.name).sort(), [...ids.map(id => id + '-approach'), road].sort());
  for (const camera of cameras) {
    const site = LANDMARKS.find(row => camera.name === row.id + '-approach' ||
      camera.name === road && row.id === 'barragem-de-castelo-do-bode');
    assert.ok(Number.isFinite(camera.h));
    assert.equal(camera.eye, undefined);
    const [e, n] = project(site.zone, camera.lon, camera.lat);
    const [targetE, targetN] = project(site.zone, camera.target.lon, camera.target.lat);
    const distance = Math.hypot(e - targetE, n - targetN, camera.h - camera.target.h);
    assert.ok(distance >= 15 && distance <= 40, camera.name + ' range ' + distance);
  }
});

test('the eight round 30 facades are deterministic and within the original placement and LOD budgets', {
  skip: !existsSync('data/tiles-v10/manifest.json'),
}, async () => {
  const first = await scan({ ids });
  assert.deepEqual(first, await scan({ ids }));
  for (const before of baseline) {
    const after = first.find(row => row.id === before.id);
    assert.ok(after, before.id);
    for (const key of surveyFields) assert.equal(after[key], before[key], before.id + ' ' + key);
    assert.notEqual(after.tier[0].digest, before.tier[0].digest, before.id + ' facade');
    for (const [i, tier] of after.tier.entries()) {
      assert.ok(tier.draws <= before.tier[i].draws, before.id + ' tier ' + i + ' draw calls');
      assert.ok(tier.triangles <= Math.floor(before.tier[i].triangles * 1.25), before.id + ' tier ' + i + ' triangles');
    }
  }
});
