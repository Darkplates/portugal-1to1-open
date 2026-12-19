import assert from 'node:assert/strict';
import { test } from 'node:test';
import { indexCoastline } from '../../client/ground/coastline.js';
import { indexShoreCuts, planCliffFeet } from '../../pipeline/dem/shore-cuts.js';
import { indexWaterShapes } from '../../pipeline/dem/waterfront-profiles.js';

const rectangle = (x0, y0, x1, y1) => [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]];
const box = { minX: -100, minY: -100, maxX: 100, maxY: 100 };

test('a quay cut is bounded by the mapped shore, preserves dry islands and respects slipways', () => {
  const profile = { zone: 0, x: -8, y: 0, ux: 1, uy: 0, span: 16,
    width: 18, wetWidth: 40, height: 7.5, level: 3.5, waterId: 20 };
  const ramp = { ...profile, x: 8, edgeHeight: 3.5 };
  const rings = [...rectangle(-36, -22, 36, 0), ...rectangle(-4, -12, 4, -6)];
  const mappedWater = indexWaterShapes([{ zone: 0, id: 20, rings }]);
  const forBox = indexShoreCuts({ feet: [], beaches: [] }, [profile, ramp], mappedWater);
  const at = forBox(0, box);
  assert.deepEqual(at(0, -0.01), { water: 3, ceiling: 1.5 });
  assert.deepEqual(at(-9, -4), { water: 3, ceiling: 1.5 }, 'next to a short segment endpoint');
  assert.deepEqual(at(0, 0.01), { water: 0 });
  assert.notEqual(at(0, -8)?.water, 3, 'a real mapped island remains dry');
  assert.notEqual(at(0, -23)?.water, 3, 'the cut cannot cross the opposite bank');
  assert.equal(at(16, -4), undefined, 'the neighbouring ramp still slopes to the water');
  assert.equal(forBox(1, box), undefined);
});

test('cliff planning uses landward height and preserves a mapped beach or a gently sloping shore', () => {
  const cliffStore = { sample: (_zone, _x, y) => y < 0 ? 2 : Math.min(28, 2 + 1.5 * y) };
  const coast = indexCoastline([[-300, 0, 300, 0]]);
  const coastFeature = { zone: 0, kind: 'coastline', pts: [[-300, 0], [300, 0]] };
  const beach = { zone: 0, kind: 'sand', rings: rectangle(-160, 0, -32, 36) };
  const planned = planCliffFeet(cliffStore, [coastFeature, beach], { 0: coast });
  const at = indexShoreCuts({ ...planned, beaches: [beach] }, [])(0,
    { ...box, minX: -200 }, coast);
  assert.ok(planned.feet.length > 0);
  assert.deepEqual(at(40, -0.1), { water: 1, ceiling: -2 });
  assert.deepEqual(at(40, -4), { water: 1, ceiling: -2 });
  assert.deepEqual(at(40, 4), { water: 0, floor: 28 });
  assert.equal(at(40, 48), undefined);
  assert.equal(at(-48, -4), undefined, 'a nearby cliff must not cut across a mapped sandy pocket');
  const gentlyRising = { sample: (_zone, _x, y) => Math.max(0, y * 0.18) };
  assert.deepEqual(planCliffFeet(gentlyRising, [coastFeature], { 0: coast }).feet, []);
});

test('a detached mapped stack keeps its dry side even within the main cliff cut', () => {
  const coast = indexCoastline([[-200, 0, 200, 0], [-4, -20, 4, -20, 4, -12, -4, -12, -4, -20]]);
  const feet = [{ zone: 0, x: -8, y: 0, ux: 1, uy: 0, span: 16, crest: 22, reach: 16 }];
  const at = indexShoreCuts({ feet, beaches: [] }, [])(0, box, coast);
  assert.equal(at(0, -16), undefined);
  assert.deepEqual(at(0, -24), { water: 1, ceiling: -2 });
  assert.deepEqual(at(0, -8), { water: 1, ceiling: -2 });
});

test('cliff lift stays connected to the measured shoulder across a low DEM shelf', () => {
  const coast = indexCoastline([[-200, 0, 200, 0]]);
  const shore = { zone: 0, kind: 'coastline', pts: [[-200, 0], [200, 0]] };
  const terrain = { sample: (_zone, _x, y) => Math.min(28, Math.max(0, (y - 8) * 1.75)) };
  const planned = planCliffFeet(terrain, [shore], { 0: coast });
  const at = indexShoreCuts({ ...planned, beaches: [] }, [])(0, box, coast);
  for (const y of [0.1, 4, 8, 16, 24]) assert.ok(at(0, y).floor >= 27);
});
