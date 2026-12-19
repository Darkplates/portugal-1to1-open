import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import cameras from '../../tools/qa/cameras/ember-centro-s0-r58.json' with { type: 'json' };
import r30 from './w344-r30-baseline.json' with { type: 'json' };
import r31 from './w344-r31-baseline.json' with { type: 'json' };
import { project } from '../../shared/geo.js';
import { scan } from './w344-r28-scan.mjs';

// Pre-edit (Round 58) fixed-tier High counts from the Round 28 scan
// (test/landmarks-centro/w344-r28-scan.mjs) for the five models
// detailed in this round: [triangles, draws] per tier.
const preEdit = {
  'pacos-do-concelho-viseu': [[7128, 12], [6324, 12], [3432, 12]],
  'museu-nacional-ferroviario': [[7209, 11], [4569, 9], [2049, 7]],
  'casa-dos-patudos': [[23498, 11], [13430, 8], [6094, 6]],
  'palacio-da-quinta-da-cardiga': [[18227, 14], [15023, 11], [7387, 8]],
  'museu-santa-joana': [[19575, 11], [13751, 8], [6303, 6]],
};
// Binding recorded caps: floor(baseline triangles * 1.25) per tier
// from test/landmarks-centro/w344-r30-baseline.json (Paços do
// Concelho de Viseu) and w344-r31-baseline.json (the other four),
// the same superseding budgets used by w344-r30-second.test.js and
// w344-r31.test.js. These stack with nothing.
const recorded = new Map([...r30, ...r31].map(row => [row.id, row]));
const ids = Object.keys(preEdit);
const surveyFields = ['lat', 'lon', 'rotationDeg', 'heightM', 'heightRef', 'footprint', 'area'];

test('ember centro s0 r58 cameras use absolute heights 30-60 m from their targets', () => {
  assert.equal(new Set(ids).size, 5);
  assert.deepEqual(cameras.map(camera => camera.name).sort(), ids.map(id => id + '-ember-s0-r58').sort());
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

test('ember centro s0 r58 keeps surveys, draws and triangle budgets in all tiers', {
  skip: !existsSync('data/tiles-v10/manifest.json'),
}, async () => {
  const first = await scan({ ids });
  assert.deepEqual(first, await scan({ ids }));
  for (const id of ids) {
    const before = recorded.get(id);
    assert.ok(before, id + ' recorded baseline');
    const after = first.find(row => row.id === id);
    assert.ok(after, id);
    for (const key of surveyFields) assert.equal(after[key], before[key], id + ' ' + key);
    assert.notEqual(after.tier[0].digest, before.tier[0].digest, id);
    for (const [i, tier] of after.tier.entries()) {
      const [triangles, draws] = preEdit[id][i];
      assert.equal(tier.draws, draws, id + ' draws at tier ' + i);
      assert.ok(tier.triangles <= Math.floor(triangles * 1.25), id + ' triangles at tier ' + i);
      assert.ok(tier.triangles <= Math.floor(before.tier[i].triangles * 1.25),
        id + ' recorded cap at tier ' + i);
      assert.ok(tier.triangles >= triangles, id + ' triangles decreased at tier ' + i);
    }
  }
});
