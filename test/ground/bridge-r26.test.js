import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { bridgeSpanGrade } from '../../client/ground/bridge-span-grade.js';
import { pairedAbutmentGrades, lowDeckTerrainCuts } from '../../client/ground/bridge-span-grade-r26-data.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { bridgeRays } from './bridge-contact-mesh.mjs';
import { screenBridges } from './bridge-contact-screen.mjs';
import { clientReader } from './w354-r10-client.mjs';
import views from '../../tools/qa/cameras/polish-w354-r26.json' with { type: 'json' };
import audit from './bridge-r26-results.json' with { type: 'json' };

const bake = 'data/tiles-v10';
const hasBake = { skip: !existsSync(`${bake}/manifest.json`) && 'The v10 bake is unavailable' };

test('the national audit covers every Round 23 grade and no twin pair newly exceeds one metre', () => {
  assert.equal(audit.checkedDecks, 3934);
  assert.ok(audit.decksOverThreeMetres.length === 917 && audit.decksOverThreeMetres.every(row => row.max.m > 3));
  assert.ok(audit.pairedCarriagewaysOverOneMetre.length === 219);
  assert.ok(audit.remainingTwinSeparationsOverOneMetre.every(pair => pair.before.m > 1));
  for (const [a, b, before, limit] of [
    [77740766, 77740852, 40, 0.92],
    [513104250, 513104251, 19, 0.26],
  ]) {
    const pair = audit.pairedCarriagewaysOverOneMetre.find(pair => pair.ids.includes(a) && pair.ids.includes(b));
    assert.ok(pair.after.m > before && pair.corrected.m < limit);
  }
  const native = audit.decksOverThreeMetres.find(row => row.id === 102251711);
  assert.ok(native.max.m > 19 && native.corrected.m < 0.001);
});

test('the low carriageways meet their unchanged v10 approaches and clear the rendered ground profile', hasBake, t => {
  const ways = [...pairedAbutmentGrades, lowDeckTerrainCuts.at(-1)].map(({ zone, id, points }) =>
    ({ zone, id, pts: points }));
  const { rows } = screenBridges({ zones: [], ways }, bake, undefined, true);
  assert.equal(rows.length, 7);
  for (const row of rows) {
    assert.equal(bridgeSpanGrade(row.zone, row.id), undefined);
    assert.equal(row.joins.length, 2, String(row.id));
    assert.ok(row.step.m < 0.01 && row.clearance.m > 4, String(row.id));
    assert.ok(row.sink.m < (row.id === 64106220 ? 0.20 : 0.05), String(row.id));
    t.diagnostic(`${row.id} abutment step ${row.step.m.toFixed(3)} m, terrain intrusion ${row.sink.m.toFixed(3)} m`);
  }
});

test('all eight absolute camera targets hit a visible road surface in the client worker payload', hasBake, async t => {
  validateCameras(views);
  assert.deepEqual(views.map(view => view.bridge.id), audit.cameraWays);
  assert.equal(views.length, 8);
  const world = createWorld(tileReader(bake));
  const read = clientReader();
  for (const view of views) {
    assert.ok(view.eye === undefined && view.h > view.target.h);
    assert.equal(checkPose(world, view).after.bad, false, view.name);
    const [zone, x, y] = view.bridge.tile.split('/').map(Number);
    const [e, n] = project(zone, view.target.lon, view.target.lat);
    const payload = await read(x, y, 0, zone);
    const probe = { x: e - payload.originX, y: n - payload.originY, expected: view.bridge.pavementHeightM, rail: false };
    const ground = { ...probe };
    bridgeRays(payload.meshes, [probe], 0.3);
    bridgeRays(payload.meshes.filter(mesh => mesh.key === 'gnd.terrain')
      .map(mesh => ({ ...mesh, key: 'gnd.asphalt' })), [ground], Infinity);
    assert.ok(probe.error < 0.3 && (ground.h ?? -Infinity) < probe.h + 0.015, view.name);
    t.diagnostic(`${view.name} pavement ${probe.h.toFixed(3)} m, contact residual ${probe.error.toFixed(3)} m`);
  }
});
