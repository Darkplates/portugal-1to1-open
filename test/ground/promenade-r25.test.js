import assert from 'node:assert/strict';
import { test } from '../bake.mjs';
import { project } from '../../shared/geo.js';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { triangulateClippedPavement } from '../../client/ground/polygons.js';
import { promenadeGrades } from '../../client/ground/promenade-grades-data.js';
import { auditCascaisWall, auditWalk, makeWalkProbe, walks } from './promenade-r25-audit.mjs';
import { figueiraWaterProof } from './promenade-r25-figueira.mjs';
import cameras from '../../tools/qa/cameras/polish-w354-r25.json' with { type: 'json' };
import expected from './promenade-r25-results.json' with { type: 'json' };

test('the detached Coliseu water patch clears while the mapped Oásis pond stays', async t => {
  const { figueira } = expected, measured = await figueiraWaterProof({ pixels: true });
  assert.ok(figueira.before.marineCells > 400 && figueira.before.camera.patchSeaPixels > 2000);
  assert.equal(measured.marineCells, 0);
  assert.equal(measured.exposedCells, 0);
  assert.equal(measured.camera.patchSeaPixels, 0);
  assert.equal(measured.samples.marinePatchBefore.sourceCoastSide, 1);
  assert.equal(measured.samples.marinePatchBefore.renderedCoastSide, 1);
  assert.ok(measured.samples.marinePatchBefore.shoreDistanceM > 400);
  assert.ok(Math.abs(measured.samples.oasisPond.water - figueira.before.samples.oasisPond.water) < 1e-5);
  assert.ok(measured.samples.lowAccess.paving > measured.samples.lowAccess.solid);
  t.diagnostic(`${figueira.before.camera.patchSeaPixels} to ${measured.camera.patchSeaPixels} visible marine pixels in the inland window`);
});

test('the thirteen audited promenades have seated paving and verified walking poses facing towards open water', async t => {
  const world = createWorld(tileReader('data/tiles-v10'));
  assert.equal(cameras.length, walks.length);
  for (const [i, site] of walks.entries()) {
    const probe = await makeWalkProbe(site), [name, zone] = site;
    const { before, after } = expected.promenades.find(row => row.name === name);
    const roads = auditWalk(probe, site[5]);
    assert.ok(roads.every(w => w.wetHits === 0 && w.sandHits === 0), name + ' still has water or sand over paving');
    assert.ok(roads.every(w => w.surface === 10 || w.centreMisses === 0), name + ' centreline hole');
    const cam = cameras[i], [e, n] = project(zone, cam.lon, cam.lat);
    assert.equal(cam.name, `w354-r25-${name}`);
    assert.ok(Math.abs(cam.h - probe.sample(e, n).paving - 1.65) < 1e-5, name + ' camera height');
    assert.ok(cam.promenade.seaWitness.distanceM >= 30 && !checkPose(world, cam).after.bad, name + ' camera sightline');
    assert.equal(roads.reduce((sum, w) => sum + w.samples, 0), after.ways.reduce((sum, w) => sum + w.samples, 0));
    if (name === 'cascais-estoril') {
      const wall = auditCascaisWall(probe);
      assert.ok(before.wall.faces < before.wall.probes / 2);
      assert.ok(wall.probes > 160 && wall.faces === wall.probes);
      t.diagnostic(`Cascais: ${before.wall.faces}/${before.wall.probes} to ${wall.faces}/${wall.probes} upright wall witnesses`);
    }
    if (name === 'espinho') {
      assert.ok(before.ways[0].centreMisses > 40);
      assert.equal(roads[0].paveHits, roads[0].samples);
    }
    if (name === 'praia-da-rocha') {
      assert.ok(before.ways[0].supportedAbove.m > 4);
      assert.ok(roads[0].supportedAbove.m < 0.4 && roads[1].terrainAbove.m < 0);
    }
    probe.close();
  }
});

test('the Esplanada fallback keeps openings and clips overlapping holes without filling them', () => {
  const outer = [0, 0, 20, 0, 20, 20, 0, 20];
  const corner = [0, 0, 5, 0, 5, 5, 0, 5];
  const hole = [12, 12, 16, 12, 16, 16, 12, 16];
  const overlapping = [14, 14, 18, 14, 18, 18, 14, 18];
  const { points, indices } = triangulateClippedPavement([outer, corner, hole, overlapping]);
  function contains(x, y) {
    const cross = (a, b) => (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = indices.slice(i, i + 3).map(index => points[index]);
      if (cross(a, b) >= -1e-8 && cross(b, c) >= -1e-8 && cross(c, a) >= -1e-8) return true;
    }
    return false;
  }
  assert.ok(contains(3, 10) && contains(10, 3));
  assert.ok(!contains(3, 3) && !contains(13, 13) && !contains(15, 15) && !contains(17, 17));
});

test('the reconstructed promenade profiles share the same elevation at connected landings', () => {
  const nodes = new Map();
  for (const { id, points } of promenadeGrades) for (const [e, n, h] of points) {
    const key = `${Math.round(e * 100)}/${Math.round(n * 100)}`;
    if (!nodes.has(key)) nodes.set(key, new Map());
    nodes.get(key).set(id, h);
  }
  const joints = [...nodes.values()].filter(values => values.size > 1);
  assert.ok(joints.length >= 11);
  for (const joint of joints) {
    assert.ok(Math.max(...joint.values()) - Math.min(...joint.values()) <= 0.002, JSON.stringify([...joint]));
  }
});
