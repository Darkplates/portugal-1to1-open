import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ARCH, BF, STYLE } from '../../shared/enums.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { WALL_CLUTTER_BUDGET, wallClutterEnabled } from '../../client/buildings/wall-clutter.js';
import { scale } from '../../client/engine/quality-budgets.js';
import { building, denseTile, sizes } from './fixture.js';

const near = { detail: 2, streamedFacadeRelief: true, nearWindowReveals: true, detailCenter: [256, 256] };
const triangles = groups => sizes(groups).triangles;
const keys = groups => groups.map(group => group.key).sort().join(',');
const roofTile = groups => groups.find(group => group.key === 'bld.roof.tile');

function build(options, tile = denseTile()) {
  let report;
  const groups = buildBuildings(tile, { ...options, onWallClutter: result => { report = result; } });
  return { groups, report };
}

test('wall clutter follows the quality tier and stays inside its triangle allowance', () => {
  for (const quality of ['high', 'ultra']) {
    const on = build({ ...near, quality });
    const off = build({ ...near, quality, wallClutter: false });
    const added = triangles(on.groups) - triangles(off.groups);
    const allowance = Math.floor(scale(WALL_CLUTTER_BUDGET, quality));
    // The cap is soft by at most one item (the last item may overshoot its estimate).
    assert.ok(added > 0 && added <= allowance + 64, `${quality}: ${added} of ${allowance}`);
    assert.equal(added, on.report.triangles);
    assert.equal(off.report, undefined);
    // No new material batch and therefore no new draw call.
    assert.equal(keys(on.groups), keys(off.groups));
  }
  // Low and Medium keep their exact legacy geometry: no clutter at all.
  for (const quality of ['low', 'medium']) {
    const tier = build({ ...near, quality });
    assert.equal(tier.report, undefined, quality);
    assert.deepEqual(tier.groups, build({ ...near, quality, wallClutter: false }).groups, quality);
  }
});

test('Medium emits no clutter and High draws every kind', () => {
  assert.equal(WALL_CLUTTER_BUDGET.medium, 0);
  const high = build({ ...near, quality: 'high' }).report.counts;
  for (const kind of ['pipe', 'ac', 'laundry', 'cable', 'dish', 'meter']) assert.ok(high[kind] > 0, kind);
});

test('wall clutter only appends to a roof batch and leaves existing geometry byte for byte', () => {
  const on = build({ ...near, quality: 'high' }).groups;
  const off = build({ ...near, quality: 'high', wallClutter: false }).groups;
  for (const group of off) {
    const other = on.find(candidate => candidate.key === group.key);
    assert.ok(other, group.key);
    if (group.key !== 'bld.roof.tile') {
      assert.deepEqual(other.positions, group.positions, group.key);
      assert.deepEqual(other.indices, group.indices, group.key);
      continue;
    }
    assert.deepEqual(other.positions.subarray(0, group.positions.length), group.positions);
    assert.deepEqual(other.indices.subarray(0, group.indices.length), group.indices);
    assert.ok(other.positions.length > group.positions.length);
    // Every new vertex carries a colour, a finish word and the stack surface.
    const count = other.positions.length / 3;
    assert.equal(other.colors.length, count * 3);
    assert.equal(other.attrs.aRoofDetail.array.length, count);
    assert.ok(other.attrs.aRoofDetail.array.subarray(group.positions.length / 3).every(value => value === 4));
  }
});

test('wall clutter is deterministic and never rises above the buildings it hangs on', () => {
  const a = build({ ...near, quality: 'high' }).groups, b = build({ ...near, quality: 'high' }).groups;
  assert.deepEqual(roofTile(a).positions, roofTile(b).positions);
  assert.deepEqual(roofTile(a).indices, roofTile(b).indices);
  const tile = denseTile();
  const off = roofTile(build({ ...near, quality: 'high', wallClutter: false }, tile).groups);
  const on = roofTile(build({ ...near, quality: 'high' }, tile).groups);
  const top = Math.max(...tile.buildings.map(item => item.groundZ + item.height));
  const bottom = Math.min(...tile.buildings.map(item => item.baseZ)) - .6;
  for (let i = off.positions.length; i < on.positions.length; i += 3) {
    const height = on.positions[i + 1];
    assert.ok(height <= top && height >= bottom, `vertex height ${height}`);
  }
});

test('the clutter switch honours the option, the worker flag and the page query', () => {
  assert.equal(wallClutterEnabled({}), true);
  assert.equal(wallClutterEnabled({ wallClutter: false }), false);
  assert.equal(wallClutterEnabled({ wallClutter: true }), true);
  globalThis.PORTUGAL_WALL_CLUTTER = 0;
  try {
    assert.equal(wallClutterEnabled({}), false);
    assert.equal(wallClutterEnabled({ wallClutter: true }), true);
    assert.equal(build({ ...near, quality: 'high' }).report, undefined);
  } finally { delete globalThis.PORTUGAL_WALL_CLUTTER; }
  globalThis.location = { search: '?manual=1&clutter=0' };
  try { assert.equal(wallClutterEnabled({}), false); } finally { delete globalThis.location; }
  assert.equal(wallClutterEnabled({}), true);
});

test('wall clutter is a detail-2 feature only', () => {
  for (const options of [{ detail: 0 }, { detail: 1 }, { detail: 1, nearWindowReveals: true }]) {
    assert.equal(build({ ...options, quality: 'high' }).report, undefined, JSON.stringify(options));
  }
  assert.ok(build({ detail: 2, quality: 'high' }).report.triangles > 0);
});

test('regional odds keep air conditioners out of whitewashed Alentejo and favour modern Lisbon', () => {
  function row(style, archetype) {
    const buildings = [];
    for (let i = 0; i < 160; i++) {
      const x = (i % 20) * 24, y = Math.floor(i / 20) * 40;
      buildings.push(building({ id: i + 1, ring: Float32Array.of(x, y, x + 20, y, x + 20, y + 12, x, y + 12),
        height: 15, levels: 5, style, archetype, flags: BF.HISTORIC, groundZ: 10, baseZ: 10 }));
    }
    return { zone: 0, level: 0, x: 0, y: 0, size: 512, buildings };
  }
  const count = (style, archetype) => build({ detail: 2, quality: 'ultra' }, row(style, archetype)).report?.counts.ac ?? 0;
  assert.equal(count(STYLE.ALENTEJO_WHITE, ARCH.DETACHED_HOUSE), 0);
  assert.ok(count(STYLE.LISBOA_MODERN, ARCH.MODERN_APARTMENT) >= count(STYLE.LISBOA_BAIXA_CHIADO, ARCH.HISTORIC_TOWNHOUSE));
});
