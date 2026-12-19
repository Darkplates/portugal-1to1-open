import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { createLandmark, disposeLandmark, prepareLandmarkLevels } from '../../client/landmarks/models.js';
import { batalhaPlans, basilicaPlans, conventPlans } from '../../client/landmarks/national-plans.js';
import { localSurvey, readLandmarkSurvey } from '../../client/landmarks/audit/w211-data.mjs';
import { HEADLESS_THREE as THREE } from './headless-three.js';
import { detailsFor } from './elevations.mjs';

const noFeatures = !existsSync('data/features-v4/0') && 'The national features-v4 extract is absent';

test('national models use the unmirrored projected OSM controls', { skip: noFeatures }, async () => {
  assert.deepEqual(localSurvey(await readLandmarkSurvey()), {
    batalha: batalhaPlans, convent: conventPlans, basilica: basilicaPlans,
  });
  const { scores, flights, southPinnaclePeaks, westWindowAspect } = await detailsFor('batalha');
  for (const [part, result] of Object.entries(scores)) {
    assert.ok(result.iou >= .80, part);
    assert.ok(result.centroidErrorM <= 4, part);
  }
  assert.ok(scores.founder.modelCentroid[1] < scores.church.modelCentroid[1]);
  assert.ok(scores.royal.modelCentroid[1] > scores.church.modelCentroid[1]);
  assert.ok(flights.openGaps >= 8);
  assert.ok(southPinnaclePeaks.unobscured >= 20);
  assert.ok(westWindowAspect >= 2.5);
});

test('terracotta at Batalha is confined to the Afonso V ranges', () => {
  const model = prepareLandmarkLevels(createLandmark('mosteiro-da-batalha', { THREE }));
  const tileMeshes = [];
  model.traverse(mesh => { if (mesh.material?.name === 'landmark.tile') tileMeshes.push(mesh.name); });
  assert.deepEqual(tileMeshes, Array(3).fill('afonso roof'));
  disposeLandmark(model);
});

test('the convent wraps around its open cloisters and fits the retained Charola', { skip: noFeatures }, async () => {
  const details = await detailsFor('convent');
  assert.ok(details.scores.iou >= .8);
  assert.equal(details.mappedCourtsOpen, details.mappedCourts);
  assert.ok(details.greatCloisterOpen);
  assert.ok(details.naveRotundaPlaneGapM <= .3);
});

test('the basilica faces the stairs, and its adro lands at the upper flight and v7 ground', {
  skip: noFeatures || (!existsSync('data/terrain-v7/0') || !existsSync('data/tiles-v10/0')) &&
    'The v7 terrain or v10 tiles are absent',
}, async () => {
  const details = await detailsFor('basilica');
  assert.ok(Math.abs(details.facingDegrees - 261) <= 5);
  assert.ok(details.towerHeightDifferenceM <= .3);
  assert.ok(details.towerSymmetryErrorM <= .3);
  assert.ok(Math.abs(details.foundationAtFacadeAslM - details.terrainAtFacadeAslM) <= 1);
  assert.ok(Math.abs(details.thresholdAslM - details.terrainAtFacadeAslM) <= 1);
  assert.ok(details.adroLandingDeltaM <= .5);
});
