import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { formatSurvey, generateSurvey, mergeSurveyControls } from '../../client/landmarks/audit/generate-survey.mjs';
import { bearingDifference, modelLongAxis } from '../../client/landmarks/audit/geometry.mjs';
import { tracedRoofIds, tracedRoofMesh } from '../../client/landmarks/audit/measure-survey.mjs';
import { sources } from '../../client/landmarks/audit/sources.mjs';
import { collectSurveyControls } from '../../client/landmarks/audit/survey-controls.mjs';
import { HEADLESS_THREE as THREE } from './headless-three.js';

const features = new URL('../../data/features-v4/', import.meta.url);

test('the placement fixture reproduces byte for byte from the surveys', {
  skip: !existsSync(new URL('0/', features)) && 'The national features-v4 extract is absent',
}, async () => {
  const expected = await readFile(new URL('./survey-centres.json', import.meta.url), 'utf8');
  assert.equal(formatSurvey(await generateSurvey(fileURLToPath(features))), expected);
});

test('an absent exact OSM control stops generation even when a site seed exists', async () => {
  const site = {
    id: 'missing-control', region: 'lisboa', zone: 0, seed: [38.71, -9.14], radius: 25,
    method: 'strip', refs: ['b/9007199254740991'],
  };
  await assert.rejects(collectSurveyControls([site], fileURLToPath(features)),
    /missing-control: missing OSM b\/9007199254740991/);
});

test('new registry entries and conflicting controls require survey input', () => {
  const legacy = [['established', 0, 100, -100]];
  assert.throws(() => mergeSurveyControls(legacy, [], ['established', 'new']), /Missing survey controls for new/);
  assert.throws(() => mergeSurveyControls(legacy, legacy, ['established']), /Duplicate survey control for established/);
  assert.throws(() => mergeSurveyControls(legacy, [], ['new']), /Survey control for unknown landmark established/);
});

test('the four flagged Centro roofs retain their surveyed long axes within 5°', () => {
  const bearings = new Map([
    ['moinho-do-papel', 110.52],
    ['museu-do-vidro', 74.44],
    ['casa-dos-patudos', 18.41],
    ['museu-da-ceramica-caldas', 69.66],
  ]);
  for (const id of tracedRoofIds) {
    const source = sources.centro;
    const entry = source.LANDMARKS.find(item => item.id === id);
    const model = source.createLandmark(id, { THREE, groundZ: 0, settings: { quality: 'high' } });
    try {
      model.rotation.y = -entry.rotationDeg * Math.PI / 180;
      const axis = modelLongAxis(model, tracedRoofMesh);
      assert.ok(axis, id);
      const error = Math.abs(bearingDifference(axis.bearing, bearings.get(id)));
      assert.ok(error <= 5, `${id} roof long axis differs by ${error.toFixed(2)}°`);
    } finally {
      source.disposeLandmark(model);
    }
  }
});
