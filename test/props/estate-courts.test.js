import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { buildAreas, buildRoads } from '../../client/ground/build.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { contains } from '../../client/landscape/fields.js';
import { hardMeshQuery, hardPolygonNear } from '../../client/landscape/greenery-clearance.js';
import { buildProps } from '../../client/props/build.js';
import { estateCourts, planEstateCourts } from '../../client/props/estate-courts.js';
import { ARCH, AREA, LC, PT, ROAD, STYLE } from '../../shared/enums.js';
import { styleAt } from '../../shared/regions.js';
import { tileReader } from '../../tools/qa/pose/world.mjs';

const box = (x, y, w, h) => [x, y, x + w, y, x + w, y + h, x, y + h];
const apartment = (id, x, y) => ({ id, height: 12, archetype: ARCH.MODERN_APARTMENT, ring: box(x, y, 65, 12) });
const settings = tile => ({
  models: new Map(buildProps(tile).instances.map(batch => [batch.model, { ...batch, count: batch.matrices.length / 16 }])),
  style: styleAt(tile.zone, tile.originX + 256, tile.originY + 256),
  sampleGround: terrainSampler(tile),
});

test('estate proposals are a deterministic sparse subset which leaves mapped routes and entrances free', () => {
  const tile = {
    x: 0, y: 0, originX: 0, originY: 0, zone: 0, level: 0, size: 128,
    landcover: { n: 16, cls: new Uint8Array(256).fill(LC.RESIDENTIAL) },
    terrain: { n: 2, heights: new Float32Array(4) },
    buildings: [apartment(1, 25, 16), apartment(2, 25, 80)],
    areas: [{ id: 64, cls: AREA.GRASS, rings: [box(27, 30, 59, 49)] },
      { id: 65, cls: AREA.PLAYGROUND, rings: [box(29, 59, 13, 16)] }],
    roads: [{ id: 23, cls: ROAD.FOOTWAY, width: 2, flags: 0, pts: [52, 4, 52, 120] }],
    points: [{ id: 7, kind: PT.TREE, x: 66, y: 40 }, { id: 8, kind: PT.PARKING_ENTRANCE, x: 74, y: 70 }],
  };
  const opts = { models: new Map([['stone-pine', {}], ['plane', {}], ['olive', {}], ['bench', {}]]),
    style: STYLE.LISBOA_MODERN, sampleGround: terrainSampler(tile) };
  const plan = quality => planEstateCourts(tile, { ...opts, quality });
  const high = plan('high'), medium = plan('medium'), low = plan('low');
  assert.ok(high.filter(item => item.kind === 'tree').length >= 4);
  assert.equal(estateCourts(tile)[0].source, 'mapped');
  assert.deepEqual(high, plan('ultra'));
  assert.deepEqual(high, plan('high'));
  const before = new Set(high.map(item => JSON.stringify(item)));
  assert.ok(low.length > 0 && low.length < medium.length && medium.length < high.length);
  assert.ok([...low, ...medium].every(item => before.has(JSON.stringify(item))));
  for (const { x, y, model } of high) {
    assert.ok(opts.models.has(model));
    assert.ok(tile.buildings.every(building => !hardPolygonNear([building.ring], x, y, 4)));
    assert.ok(Math.abs(x - 52) > 2.3);
    assert.ok(Math.hypot(x - 74, y - 70) > 6);
    assert.ok(!hardPolygonNear(tile.areas[1].rings, x, y, .5));
  }
  const untagged = { ...tile, areas: [] };
  assert.equal(estateCourts(untagged)[0].source, 'between-blocks');
  assert.ok(planEstateCourts(untagged, { ...opts, quality: 'high' }).length > 0);
  assert.deepEqual(planEstateCourts({ ...tile, buildings: [] }, { ...opts, quality: 'high' }), []);
});

const places = [
  ['Bela Vista', -126, -248, 'notch'],
  ['Olivais', -167, -195, 'mapped'],
  ['Aldoar', -88, 327, 'mapped'],
];
test('estate inference leaves the approved Faro approach protection intact', {
  skip: !existsSync('data/tiles-v10/0/0/35/-573.bin.gz'),
}, () => {
  const tile = tileReader('data/tiles-v10')(0, 35, -573);
  assert.ok(estateCourts(tile).length > 0);
  const opts = settings(tile);
  assert.deepEqual(planEstateCourts(tile, { ...opts, quality: 'high' }), []);
  assert.deepEqual(planEstateCourts(tile, { ...opts, quality: 'ultra' }), []);
});
for (const bake of ['tiles-v10', 'tiles-v11']) for (const [site, x, y, source] of places) {
  test(`${site} ${bake} keeps new estate instances in existing draw families and clear of real surfaces`, {
    skip: !existsSync(`data/${bake}/0/0/${x}/${y}.bin.gz`),
  }, () => {
    const tile = tileReader(`data/${bake}`)(0, x, y), opts = settings(tile);
    const plan = planEstateCourts(tile, { ...opts, quality: 'high' });
    const courts = estateCourts(tile);
    assert.ok(plan.some(item => item.kind === 'tree'));
    assert.ok(plan.some(item => courts.some(court => court.id === item.court && court.source === source)));
    if (site === 'Bela Vista') {
      const court = courts.find(court => court.id === 384409353);
      const [x0, y0, x1, y1] = court.rings[0];
      const { ax, ay, dx, dy, length } = court.link;
      assert.ok(Math.abs((x1 - x0) * dy - (y1 - y0) * dx) < .001);
      const trees = plan.filter(item => item.court === court.id && item.kind === 'tree');
      assert.ok(trees.length > 0);
      for (const tree of trees) {
        const t = Math.max(0, Math.min(length, (tree.x - ax) * dx + (tree.y - ay) * dy));
        assert.ok(Math.hypot(tree.x - ax - t * dx, tree.y - ay - t * dy) > 3.75);
      }
    }
    const hard = hardMeshQuery([...buildRoads(tile, { quality: 'high' }),
      ...buildAreas(tile, { quality: 'high' })], tile.size);
    for (const item of plan) {
      assert.ok(courts.some(court => court.id === item.court && (item.kind === 'car' || contains(court.rings, item.x, item.y))));
      assert.ok(tile.buildings.every(building => !hardPolygonNear([building.ring, ...building.holes ?? []], item.x, item.y, 4)));
      if (item.kind !== 'car') assert.ok(!hard(item.x, item.y, .5), `${item.kind} at ${item.x}, ${item.y}`);
    }
    const baseline = buildProps(tile).instances;
    for (const quality of ['low', 'medium', 'high', 'ultra']) {
      const actual = buildProps(tile, { quality }).instances;
      assert.deepEqual(actual.map(batch => batch.model), baseline.map(batch => batch.model));
      for (const [i, batch] of baseline.entries()) {
        assert.deepEqual(actual[i].matrices.subarray(0, batch.matrices.length), batch.matrices);
      }
    }
  });
}
