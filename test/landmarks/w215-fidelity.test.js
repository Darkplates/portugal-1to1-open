import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { createLandmark, disposeLandmark } from '../../client/landmarks/models.js';
import { LANDMARKS } from '../../client/landmarks/registry.js';
import { collectW215Data } from '../../client/landmarks/audit/w215-data.mjs';
import { landmarkForWall, maskedLineIds, wallFragments } from '../../client/heritage/wall-masks.js';
import { adapter, elevationW215, partsFor, w215TerrainChecks } from './elevations.mjs';

const fixtures = ['data/features-v4/0', 'data/terrain-v7/0', 'data/tiles-v10/0/0'];
const skip = fixtures.some(dir => !existsSync(dir)) && 'The W215 national survey fixtures are absent';
let data;

async function withModel(id, callback) {
  data ??= collectW215Data();
  const reference = (await data)[id];
  const model = createLandmark(id, { THREE: adapter, settings: { quality: 'high' } });
  try {
    const parts = partsFor(model);
    const metrics = elevationW215(parts, reference, id);
    await callback(metrics, reference, parts);
  } finally {
    disposeLandmark(model);
  }
}

test('Jerónimos follows both mapped footprints, with an open garth and portal below the documented bell tower',
  { skip }, async () => {
    const id = 'mosteiro-dos-jeronimos';
    await withModel(id, async (scores, reference, parts) => {
      assert.ok(scores.church.iou >= .85);
      assert.ok(scores.monastery.iou >= .8);
      assert.ok(scores.church.centroidErrorM <= 3);
      assert.ok(scores.garth >= .95);
      assert.ok(scores.bellTowerPositionErrorM <= 4);
      assert.ok(scores.bellTowerTopM > scores.nonCrossTopOutsideTowerM);
      assert.ok(scores.portalCrownM > scores.churchMassingTopM);
      const terrain = await w215TerrainChecks(id, reference, parts);
      assert.ok(terrain.facadeSamples > 100);
      assert.deepEqual(terrain.outsideTolerance, []);
      assert.ok(terrain.maxSkirtDepthM <= 3);
    });
  });

test('Cristo Rei follows the mapped base and documented dimensions with four open porticoes', { skip }, async () => {
  await withModel('cristo-rei', (scores, reference, parts) => {
    const outline = reference.parts.base.rings[0];
    for (const [axis, dimension] of scores.baseDimensionsM.entries()) {
      const coordinate = outline.map(p => p[axis]);
      assert.ok(Math.abs(dimension - (Math.max(...coordinate) - Math.min(...coordinate))) <= .5);
    }
    assert.ok(scores.base.iou > .9);
    assert.equal(scores.baseCornerClearanceM.length, 4);
    assert.ok(scores.baseCornerClearanceM.every(clearance => clearance >= -1.5 && clearance <= 0));
    assert.ok(Math.abs(scores.armSpanM - 28) <= 1);
    assert.ok(Math.abs(scores.overallHeightM - 110) <= .5);
    assert.ok(Math.abs(scores.parapetTopM - 82) <= 1);
    for (const open of Object.values(scores.skyFraction)) assert.ok(open >= .30);
    const record = LANDMARKS.find(entry => entry.id === 'cristo-rei');
    const nose = parts.find(part => part.name === 'nose').points;
    assert.ok(nose.every(p => p[2] > 0) && record.rotationDeg === 180, 'Face must point to Lisbon');
  });
});

test('Mouros replaces only the surveyed inner curtain and mapped tower buildings', { skip }, async () => {
  const id = 'castelo-dos-mouros';
  await withModel(id, async (scores, reference, parts) => {
    const record = LANDMARKS.find(entry => entry.id === id);
    const terrain = await w215TerrainChecks(id, reference, parts);
    assert.ok(terrain.maxTraceErrorM <= .05);
    assert.ok(terrain.footSamples > 1000 && !terrain.misses);
    const [below, above] = terrain.terrainClearanceM;
    assert.ok(below >= -1.5 && above <= .1, `Clearance range: ${below}, ${above}`);
    assert.equal(Object.keys(scores.towers).length, 10);
    for (const [name, { centroidErrorM, iou }] of Object.entries(scores.towers)) {
      assert.ok(centroidErrorM <= 1 && iou > .97, name);
    }
    const royal = reference.parts.royal.centroid;
    let highest = [0, -Infinity, 0];
    for (const part of parts) for (const p of part.points) if (p[1] > highest[1]) highest = p;
    assert.ok(Math.hypot(highest[0] - royal[0], highest[2] - royal[1]) < 4.5);
    assert.equal(record.mode, 'replace');
    const expected = Object.entries(reference.parts).filter(([name, part]) =>
      part.cell && name !== 'chapel').map(([, part]) => Number(part.ref.split('/')[1]));
    assert.deepEqual(new Set(record.osmIds), new Set(expected));
  });
});

test('the Mouros heritage mask affects only the inner wall and requires an active L0 model', () => {
  const id = 'castelo-dos-mouros', inner = 169389713;
  assert.equal(landmarkForWall(0, inner), id);
  assert.deepEqual([...maskedLineIds(0, new Set([id]))], [inner]);
  assert.deepEqual([...maskedLineIds(0, new Set([id]), 1)], []);
  assert.deepEqual([...maskedLineIds(0, new Set())], []);
  assert.equal(wallFragments({ zone: 0 }, { id: inner })[0].owner, id);
  for (const other of [199880120, 1225443482, 1225443483]) {
    assert.equal(wallFragments({ zone: 0 }, { id: other })[0].owner, undefined);
  }
});
