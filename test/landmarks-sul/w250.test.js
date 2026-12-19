import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { collectSurveyControls } from '../../client/landmarks/audit/survey-controls.mjs';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/sul/index.js';
import { plans } from '../../client/landmarks/sul/w240-plans.js';
import { surveySites } from '../../client/landmarks/sul/w250-survey.mjs';
import { adapter, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { measureCamera, sites, tiles } from './w250-cameras.mjs';

const cathedral = 'se-de-silves';
const ctx = { THREE: adapter, settings: { quality: 'high' } };

function westSurface(parts, x, y) {
  let front = { z: -Infinity };
  for (const { material, triangles } of parts) for (const [[ax, ay, az], [bx, by, bz], [cx, cy, cz]] of triangles ?? []) {
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-8) continue;
    const u = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / area;
    const v = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / area;
    if (u < 0 || v < 0 || u + v > 1) continue;
    const z = az + u * (bz - az) + v * (cz - az);
    if (z > front.z) front = { z, material };
  }
  return front;
}

test('W250 sandstone west front and white bell chamber survive all three LODs', t => {
  const root = createLandmark(cathedral, ctx);
  const castle = createLandmark('castelo-de-silves', ctx, 0);
  try {
    const stone = partsFor(castle).find(({ material }) => material.endsWith('.redStone'));
    assert.ok(stone, 'Castle supplies the common Silves sandstone');
    const white = 'landmark.white', dark = 'landmark.dark';
    const levels = root.levels.map(({ object }, tier) => {
      const parts = partsFor(object, false);
      assert.deepEqual(parts.find(part => part.material === stone.material)?.color, stone.color);
      const front = (x, y) => westSurface(parts, x, y);
      assert.equal(front(1.02, 8.3).material, stone.material, 'central west field');
      assert.equal(front(-.7, 13).material, stone.material, 'Baroque gable');
      assert.equal(front(-11.2, 8.4).material, stone.material, 'short north tower');
      assert.equal(front(9, 10.1).material, stone.material, 'south tower shaft');
      assert.equal(front(6.6, 18.6).material, white, 'upper whitewashed belfry');
      assert.ok(front(6.6, 18.6).z - front(9, 19.25).z > .8, 'open bell arch');
      assert.equal(front(-.7, 3.65).material, dark, 'pointed portal rises on axis');
      assert.equal(front(.41, 3.65).material, stone.material, 'portal narrows towards the pointed apex');
      for (const x of [-4.1, 2.7]) {
        assert.ok(front(x, 3.0).z > 21.7 && front(x, 10).z > 21.5, 'projecting buttress');
      }
      if (tier < 2) assert.equal(front(9.02, 15.15).material, white, 'clock face');
      return meshStats(object);
    });
    assert.ok(levels[0].triangles <= 3000 && levels[0].draws <= 18);
    assert.ok(levels[2].triangles < levels[1].triangles && levels[1].triangles < levels[0].triangles);
    t.diagnostic(JSON.stringify(levels));
  } finally { [root, castle].forEach(disposeLandmark); }
});

test('W250 local OSM audit agrees with the existing placement controls', async t => {
  const features = new URL('../../data/features-v4/', import.meta.url);
  if (!existsSync(features)) return t.skip('features-v4 absent');
  const expected = JSON.parse(readFileSync(new URL('../landmarks/survey-centres.json', import.meta.url), 'utf8'));
  const controls = await collectSurveyControls(surveySites, fileURLToPath(features));
  for (const { control } of controls) {
    const [id, zone, east, north] = control;
    const row = LANDMARKS.find(entry => entry.id === id);
    assert.deepEqual(control, expected.find(([key]) => key === id));
    const [e, n] = project(zone, row.lon, row.lat);
    const distance = Math.hypot(e - east, n - north);
    assert.ok(distance < 3, `${id} centroid drift ${distance} m`);
    t.diagnostic(`${id} centroid drift ${distance.toFixed(3)} m`);
    if (id === cathedral) {
      const axis = Math.abs(((row.rotationDeg - plans[id].axis + 495) % 90) - 45);
      assert.ok(axis < 2, `Cathedral axis drift ${axis}°`);
      t.diagnostic(`Cathedral axis drift ${axis.toFixed(3)}°`);
    }
  }
});

test('W250 captures preserve fly coordinates and have clearance above rendered ground', async t => {
  if (!existsSync(new URL('manifest.json', tiles))) return t.skip('tiles-v10 absent');
  const tracked = JSON.parse(readFileSync(new URL('./evidence/w250/cameras.json', import.meta.url), 'utf8'));
  for (const site of sites) for (const view of ['aerial', 'eye']) {
    const result = await measureCamera(site, view);
    const { shot, surface } = result;
    assert.deepEqual(shot, tracked.find(({ name }) => name === shot.name));
    assert.deepEqual([result.landing.e, result.landing.n, result.landing.h], result.origin, shot.name);
    assert.deepEqual(result.player, result.origin, shot.name);
    assert.equal(result.inLandmark, false, shot.name);
    assert.equal(result.collision, false, shot.name);
    assert.ok(result.approachClearance > .5, shot.name);
    if (view === 'eye') {
      assert.ok(shot.h - surface.engine >= .5 && shot.h - surface.rendered >= 1.7, shot.name);
      assert.ok(result.dryDisk, shot.name);
      if (site.beach) assert.ok(result.mappedBeach && surface.sand && !surface.water, shot.name);
    } else assert.ok(shot.h - surface.rendered >= 40 && shot.h - surface.rendered <= 80, shot.name);
    t.diagnostic(`${shot.name}: rendered ${surface.rendered.toFixed(2)} m, camera ${shot.h} m ASL`);
  }
});
