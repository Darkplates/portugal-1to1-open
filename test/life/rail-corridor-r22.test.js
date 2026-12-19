import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from '../bake.mjs';
import { railCorridors } from '../../client/life/rail-corridors-data.js';
import { cases, inspectR22, views } from './rail-corridor-r22.mjs';

const skip = !existsSync('data/tiles-v10/places.json');
const held = new Map([
  [88507534, 'gnd.terrain'],
  [88507572, 'gnd.terrain'],
  [88508986, 'gnd.terrain'],
  [88540343, 'gnd.kerb'],
  [98935720, 'gnd.terrain'],
]);

test('Life keeps the published levels and six scheduled absolute cameras, with 88507576 outside the registry', () => {
  const cameras = views();
  assert.deepEqual(cameras.map(v => v.rail.id), cases.map(c => c.id));
  assert.ok(cameras.every(v => Number.isFinite(v.h) && v.eye === undefined && v.date && Number.isFinite(v.time)));
  assert.ok(!railCorridors.some(c => c.id === 88507576));
  for (const row of cases) {
    const { heldByClearance, ...profile } = railCorridors.find(c => c.id === row.id);
    assert.deepEqual(profile, row.lifeContract);
    assert.equal(Boolean(heldByClearance), held.has(row.id));
    assert.equal(Boolean(cameras.find(v => v.rail.id === row.id).rail.clearanceDiagnostic), held.has(row.id));
  }
});

test('running carriages on the mounted W354 levels release the Vouga deck and retain the five clearance holds', { skip }, async t => {
  const cameras = views(), seen = [];
  await inspectR22(cameras, { diagnostics: true, report(result) {
    const id = cameras.find(v => v.name === result.name).rail.id;
    seen.push(id);
    assert.equal(result.enabled, !held.has(id));
    assert.equal(result.diagnostic, held.has(id));
    assert.deepEqual(result.running.map(r => r.direction), [0, 1]);
    for (const row of result.running) {
      assert.ok(row.poses >= 50, result.name);
      assert.equal(row.wheels, 8 * row.poses, result.name);
      assert.ok(row.minTread > 0 && row.joinStep <= .035, result.name);
      if (id === 88507572 || id === 88540343) {
        const [target, sampled, clearance] = row.r21Shoulder;
        assert.ok(Math.abs(target - sampled) < .25 && clearance > 0, result.name + ' lost its repaired R21 witness');
      }
      if (held.has(id)) {
        assert.ok(row.minBody < 0 && row.worstBody[4] === held.get(id), result.name + ' lost its measured obstruction');
        if (id === 88507534 || id === 88507572) assert.ok(row.maxWheel > .30, result.name + ' lost its measured outer transition error');
        else assert.ok(row.maxWheel <= .30, result.name);
      } else {
        assert.ok(row.minBody > 0 && row.maxWheel <= .30, result.name);
        assert.equal(row.violations.length, 0, result.name);
      }
    }
    if (result.sharedPavement) assert.ok(Math.abs(result.sharedPavement.gap - .025) < .001);
    t.diagnostic(result.name + ' ' + JSON.stringify(result.running.map(({violations,...row})=>row)));
  } });
  assert.deepEqual(seen, cameras.map(v => v.rail.id));
});
