import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { needsBake } from './bake.mjs';
import { BRIDGE_LIGHT_IDS, bridgeLightPlan } from '../../client/landmarks/bridge-light-plans.js';
import { VASCO_RAMP_LAMPS } from '../../client/landmarks/vasco-ramp-lamps.js';
import { estuary } from '../../client/landmarks/bridge-spans.js';
import { ModelBuilder } from '../../client/landmarks/geometry.js';
import { partsFor, adapter } from './elevations.mjs';
import { vascoRampSamples } from './vasco-ramp-samples.mjs';

const id = 'ponte-vasco-da-gama', start = 1013, end = 7235.7;
const close = (a, b) => Math.abs(a - b) < .001;

test('the opaque estuary deck meets exact station planes and has no low deck under the ramps', () => {
  for (const detail of [0, 1, 2]) {
    const material = new adapter.MeshStandardMaterial({ color:0xbdb9ae });
    const builder = new ModelBuilder(adapter, { concrete:material }, 'Vasco estuary');
    estuary(builder, detail);
    const root = builder.finish(), [part] = partsFor(root);
    assert.equal(root.children.length, 1, 'one draw for the deck and piers');
    assert.ok(part.triangles.length > 100 && part.triangles.length <= 3600);
    assert.ok(part.points.every(([x, y, z]) => [x, y, z].every(Number.isFinite) &&
      x >= start - .001 && x <= end + .001));
    const top = part.triangles.filter(tri => tri.every(([, y]) => close(y, 4.55)));
    const centreZ = 27.3 + (63.8 - 27.3) * (start - 942.8) / (1139.8 - 942.8);
    for (const [station, offset] of [[start, centreZ], [end, 4135.2]]) {
      const points = top.flat().filter(([x]) => close(x, station));
      const zs = points.map(([, , z]) => z), low = Math.min(...zs), high = Math.max(...zs);
      assert.ok(close((low + high) / 2, offset), 'interpolated full-width cap');
      assert.ok(high - low >= 19.5, 'at least the original cross width');
      assert.equal(part.triangles.filter(tri => tri.every(([x]) => close(x, station))).length, 2);
    }
    // Each run reuses both top corners from its neighbour, so neither the
    // shortened first span nor any other joint exposes a crack.
    const ribbons = top.map(tri => [Math.min(...tri.map(v => v[0])), Math.max(...tri.map(v => v[0]))]);
    ribbons.sort((a, b) => a[0] - b[0]);
    assert.ok(close(ribbons[0][0], start) && close(ribbons.at(-1)[1], end));
    for (let i = 0; i < ribbons.length - 2; i += 2) assert.ok(close(ribbons[i][1], ribbons[i + 2][0]));
  }
});

test('both rows of Vasco ramps sit 8 m above their own graded v10 carriageways', needsBake, () => {
  const plan = bridgeLightPlan(id);
  const ramps = vascoRampSamples();
  assert.equal(ramps.length, 60);
  assert.equal(ramps.filter(p => p.x < 0).length, 30);
  assert.deepEqual(VASCO_RAMP_LAMPS, ramps.map(({ index, surface, z }) => [index, surface, z]));
  for (const { index, x, surface, z } of ramps) {
    assert.deepEqual(plan[index], { kind:'deck', x, y:surface + 8, z });
    assert.ok(surface >= 5.05 && surface <= 50.05);
  }
  assert.ok(ramps.some((p, i) => i % 2 === 0 && p.way !== ramps[i + 1].way &&
    Math.abs(p.surface - ramps[i + 1].surface) > .3), 'separate approaches have distinct gradients');
  assert.equal(plan.length, 600, 'unchanged light instance budget');
});

test('Vasco keeps its original stations and the control lamp plans remain fixed', () => {
  const bridges = [...BRIDGE_LIGHT_IDS.filter(bridge => bridge !== id), 'ponte-da-leziria',
    'ponte-de-santa-clara', 'ponte-rainha-santa-isabel', id];
  const edited = new Set(VASCO_RAMP_LAMPS.map(([index]) => index));
  const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
  const plans = bridges.map(bridge => bridgeLightPlan(bridge).filter((_, i) => bridge !== id || !edited.has(i)));
  // The explicit lamp adjustments in Rounds 24 and 28 have their own
  // fixture and grade tests. The non-ramp Vasco plan remains in this digest.
  assert.equal(hash(plans), '7babc7dbd45281636918ce3365ebab8fa1d6f63ba5a6db66d6b3452650fef1a6');
  assert.equal(hash(bridgeLightPlan(id).filter((_, i) => edited.has(i)).map(lamp => lamp.x)),
    '367ecf8728ed3aface2f4bdc590734d957993be99433542dffd6c99b7f2ad95c');
  for (const [bridge, heights] of [['ponte-25-de-abril',[90]], ['ponte-dom-luis-i',[15,63.58]],
    ['ponte-da-arrabida',[78]]]) {
    const rows = new Set(bridgeLightPlan(bridge).filter(p => p.kind === 'deck').map(p => p.y));
    assert.deepEqual([...rows].sort((a, b) => a - b), heights);
  }
});
