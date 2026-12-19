import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AREA, LC, RF, ROAD, ZONE } from '../../shared/enums.js';
import { indexCoastline } from '../../client/ground/coastline.js';
import { bakeArea, bakeLine } from '../../pipeline/bake/features.js';
import { lineDistances } from '../../pipeline/bake/geometry.js';
import { indexShoreCuts, planCliffFeet } from '../../pipeline/dem/shore-cuts.js';
import { indexWaterShapes } from '../../pipeline/dem/waterfront-profiles.js';
import { groundSurface, landcoverGrid, terrainGrid } from '../../pipeline/bake/terrain.js';

// A flat 10 m store whose waterfront sidecar puts a 4 m quay north of y = 0.
function store({ waterfront = true } = {}) {
  const base = {
    sample: () => 10,
    sampleGrid: (zone, x, y, step, n) => new Float32Array(n * n).fill(10),
    sampleWater: () => 0,
  };
  if (!waterfront) return base;
  return {
    ...base,
    sampleWaterfront: (zone, x, y, height) => y >= 0 ? 4 : height,
    waterfrontLevel: (zone, id) => id === 42 ? 1.25 : undefined,
  };
}

const box = { minX: 0, minY: 0, maxX: 256, maxY: 256, size: 256 };

test('ground applies the waterfront sampler inside and outside the prepared grid', () => {
  const ground = groundSurface(store(), ZONE.MAINLAND, box, [], [], null);
  assert.equal(ground.sample(128, 128), 4);
  assert.equal(ground.sample(100000, 100000), 4);
  assert.equal(ground.sample(128, -100000), 10);
  const legacy = groundSurface(store({ waterfront: false }), ZONE.MAINLAND, box, [], [], null);
  assert.equal(legacy.sample(128, 128), 10);
});

test('water areas take the waterfront level when the sidecar matches them', () => {
  const ground = { sample: () => 7 };
  const rings = [[[10, 10], [200, 10], [200, 200], [10, 200], [10, 10]]];
  const terrain = store();
  const [matched] = bakeArea({ id: 42, cls: AREA.WATER, rings }, box, ground, ZONE.MAINLAND, terrain);
  assert.equal(matched.z, 1.25);
  const [unmatched] = bakeArea({ id: 43, cls: AREA.WATER, rings }, box, ground, ZONE.MAINLAND, terrain);
  assert.equal(unmatched.z, 7);
  const [legacy] = bakeArea({ id: 42, cls: AREA.WATER, rings }, box, ground, ZONE.MAINLAND);
  assert.equal(legacy.z, 7);
});

test('baked quay levels step down into water after interpolation, even over painted roads', () => {
  const edge = 128;
  const profile = { zone: 0, waterId: 42, level: 1.25, height: 4, width: 12, wetWidth: 32,
    x: 112, y: edge, ux: 1, uy: 0, span: 16 };
  const rings = [[[64, edge - 40], [192, edge - 40], [192, edge], [64, edge]]];
  const terrain = { ...store(), sampleWaterfront: (_z, _x, y) => y >= edge ? 4 : 1.25,
    shoreCutsFor: indexShoreCuts({ feet: [], beaches: [] }, [profile], indexWaterShapes([{ zone: 0, id: 42, rings }])) };
  const surface = groundSurface(terrain, 0, box, [], []);
  const { heights, n } = terrainGrid(surface, box);
  const at = (x, y) => heights[y / 2 * n + x / 2];
  assert.equal(at(122, edge - 2), -0.75);
  assert.equal(at(122, edge), 4);
  assert.equal(at(122, edge + 2), 4);
  const roads = [{ cls: ROAD.RESIDENTIAL, flags: 0, width: 20, pts: [[90, edge], [155, edge]] }];
  const { cls } = landcoverGrid(terrain, 0, box, [], roads);
  assert.equal(cls[63 * 128 + 60], LC.WATER);
  assert.equal(cls[64 * 128 + 60], LC.ROAD_SURFACE);
  assert.equal(bakeArea({ id: 42, cls: AREA.WATER, rings }, box, surface, 0, terrain)[0].z, 1.25);
  const pts = [[122, 94], [122, 168]];
  const bridge = { id: 1, cls: ROAD.RESIDENTIAL, flags: RF.BRIDGE, width: 4, pts, distances: lineDistances(pts) };
  const [baked] = bakeLine(bridge, box, surface, (_x, y) => y < edge ? LC.WATER : LC.DEFAULT);
  const [uncut] = bakeLine(bridge, box, { sample: surface.sampleUncut }, (_x, y) => y < edge ? LC.WATER : LC.DEFAULT);
  assert.deepEqual(baked.z, uncut.z);
});

test('baked cliff pixels stay below the sea plane while a sandy pocket keeps its original grade', () => {
  const edge = 128;
  const coast = indexCoastline([[-200, edge, 600, edge]]);
  const shore = { zone: 0, kind: 'coastline', pts: [[-200, edge], [600, edge]] };
  const sand = { zone: 0, kind: 'beach', rings: [[[60, 110], [140, 110], [140, 170], [60, 170]]] };
  const sample = (_z, x, y) => Math.min(26, x >= 60 && x < 140 ? 2 + (y - edge) * 0.08 : 2 + Math.max(0, y - edge));
  const terrain = { sample, sampleWater: () => 0, sampleGrid: (z, x, y, step, n) =>
    Float32Array.from({ length: n * n }, (_, i) => sample(z, x + i % n * step, y + Math.floor(i / n) * step)) };
  const planned = planCliffFeet(terrain, [shore, sand], { 0: coast });
  terrain.shoreCutsFor = indexShoreCuts({ ...planned, beaches: [sand] }, []);
  const surface = groundSurface(terrain, 0, box, [], [], null, coast);
  const legacy = groundSurface({ ...terrain, shoreCutsFor: undefined }, 0, box, [], []);
  assert.equal(surface.sample(180, edge - 4), -2);
  assert.ok(surface.sample(180, edge + 4) >= 20);
  for (const y of [edge - 4, edge, edge + 4]) assert.equal(surface.sample(100, y), legacy.sample(100, y));
  const { cls } = landcoverGrid(terrain, 0, box, [], [], undefined, coast);
  const { cls: legacyCls } = landcoverGrid({ ...terrain, shoreCutsFor: undefined }, 0, box, [], [], undefined, coast);
  assert.equal(cls[63 * 128 + 89], LC.SEA);
  assert.equal(cls[63 * 128 + 49], legacyCls[63 * 128 + 49]);
});
