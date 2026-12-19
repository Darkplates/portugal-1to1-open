import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { ARCH, BF, ROOF } from '../../shared/enums.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { building } from './fixture.js';
import { exteriorShot, shots } from './exterior-shots.mjs';
// Geometry pinned here predates the High and Ultra perimeter roofs.
globalThis.PORTUGAL_PERIMETER_ROOFS = 0;

function build(record, detail, onCanopySupports) {
  return buildBuildings({ level: 0, zone: 0, buildings: [record], size: 512,
    terrain: { n: 2, heights: new Float32Array(4).fill(20) } },
  { detail, infillPlan: [], onCanopySupports });
}

test('invalid rings and rotated sub-metre strips never produce a slab, soffit or post', () => {
  for (const ring of [
    [0, 0, 1, 1, 4, 4],
    [0, 0, 20, 0, 20, .99, 0, .99],
    [0, 0, 40, 40, 39.3, 40.7, -.7, .7],
    [0, 0, 20, 20, 19.3, 20.7, 9.9, 10.1, -.7, .7],
  ]) for (const detail of [0, 1, 2]) {
    for (const fields of [{}, { flags: BF.PART, minHeight: 6 }, { archetype: ARCH.ROOF_ONLY }]) {
      assert.deepEqual(build(building({ ring: Float32Array.from(ring), ...fields }), detail, assert.fail), []);
    }
  }
});

test('one metre is inclusive and a thin return does not remove a wider house', () => {
  for (const ring of [[0, 0, 12, 16, 11.2, 16.6, -.8, .6],
    [0, 0, 20, 0, 20, .4, 5, .4, 5, 6, 0, 6]]) {
    assert.ok(build(building({ ring: Float32Array.from(ring) }), 1).length);
  }
});

test('raised floors have a downward face and viable open roofs retain grounded supports', () => {
  for (const open of [false, true]) {
    const record = building({ flags: BF.PART, roofShape: ROOF.FLAT, roofHeight: 0,
      height: 6, minHeight: open ? 5.78 : 3, archetype: open ? ARCH.ROOF_ONLY : ARCH.CONTEMPORARY });
    let count = 0;
    const meshes = build(record, 1, (_, posts) => {
      count += posts.length;
      assert.ok(posts.every(post => post.base === 20));
    });
    const roof = meshes.find(mesh => mesh.key === 'bld.roof.flat');
    assert.ok(roof.normals.some((v, i) => i % 3 === 1 && v < -.99 &&
      Math.abs(roof.positions[i] - (20 + record.minHeight)) < .001));
    assert.equal(count >= 4, open);
  }
});

test('v10 district poses see the inside of ordinary buildings and clear them outdoors', t => {
  for (const file of ['-94/-94', '63/352']) {
    if (!existsSync('data/tiles-v10/0/0/' + file + '.bin.gz')) return t.skip('Requires v10 district tiles');
  }
  assert.equal(shots.length, 2);
  for (const shot of shots) {
    const result = exteriorShot(shot);
    const library = shot.name === 'c-santarem-centro';
    assert.equal(result.id, library ? 679329606 : 802200824);
    assert.ok(result.before['bld.facade'] > 0);
    if (library) assert.ok(result.before['bld.roof.flat'] > 0);
    assert.deepEqual(result.after, {});
  }
});
