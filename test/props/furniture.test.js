import test from 'node:test';
import assert from 'node:assert/strict';
import { Mesh } from '../../client/props/mesh.js';
import { FURNITURE } from '../../client/props/furniture.js';
import { buildProps } from '../../client/props/build.js';
import { PT } from '../../shared/enums.js';

const items = new Map([
  [PT.BENCH, 'bench'], [PT.BUS_STOP, 'bus-shelter'], [PT.TRAM_STOP, 'tram-stop'],
  [PT.TRAFFIC_SIGNALS, 'traffic-signals'], [PT.BOLLARD, 'bollard'],
  [PT.POST_BOX, 'post-box'], [PT.WASTE_BASKET, 'waste-basket'],
]);
const lamps = ['lamp-modern', 'lamp-ornate', 'lamp-wall'];

test('street furniture keeps one batch per kind and identical transforms across tiers', () => {
  const points = [];
  for (const kind of items.keys()) for (let i = 0; i < 13; i++) {
    points.push({ kind, id: points.length, x: 8 + i * 4, y: kind * 10, z: 7, dir: i * 23 });
  }
  const tile = { mock: true, zone: 0, level: 0, size: 512, originX: -512, originY: 0, points };
  const batches = detail => buildProps(tile, { detail, yards: false }).instances;
  const near = batches(2);
  assert.deepEqual(near, batches(2));
  assert.equal(near.length, items.size);
  const far = batches(0);
  assert.equal(far.length, items.size);
  for (const name of items.values()) {
    const { matrices } = near.find(b => b.model === name);
    assert.equal(matrices.length, 13 * 16);
    assert.deepEqual(far.find(b => b.model === name + '@far').matrices, matrices);
  }
});

test('street meshes are repeatable, bounded and retain emissive glass only on lamps', t => {
  for (const name of [...items.values(), ...lamps]) {
    const counts = [false, true].map(far => {
      const mesh = new Mesh(), repeat = new Mesh();
      FURNITURE[name](mesh, far);
      FURNITURE[name](repeat, far);
      assert.deepEqual(mesh, repeat);
      assert.equal(mesh.paint.some(Boolean), lamps.includes(name));
      assert.ok(mesh.colors.every(Number.isFinite));
      return mesh.positions.length / 9;
    });
    t.diagnostic(name + ' near/far ' + counts.join('/'));
    assert.ok(counts[0] <= 400 && counts[1] < counts[0] && counts[1] <= 200, name);
  }
});
