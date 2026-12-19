import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { project, tileOf, l2CellOf } from '../../shared/geo.js';
import { BF } from '../../shared/enums.js';
import { bridgeForLandmark, bridgeForLine, bridgeGradeProfile, bridgeStation } from '../../client/landmarks/bridge-decks.js';
import { build as buildDeckGround } from '../../client/landmarks/norte/build.js';
import { loadDependencies, matchLandmark } from '../../pipeline/bake/inputs.js';
import { createLandmark as createNational } from '../../client/landmarks/models.js';
import { LANDMARKS as NATIONAL } from '../../client/landmarks/registry.js';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/sul/index.js';
import { groundAt } from '../../client/landmarks/sul/w234-survey.mjs';
import { plans } from '../../client/landmarks/sul/w240-plans.js';
import { collectSurvey, surveySites } from '../../client/landmarks/sul/w240-survey.mjs';
import { tileReader } from '../../client/landmarks/sul/wave7-survey.mjs';
import { adapter, meshStats, partsFor } from '../landmarks/elevations.mjs';

const tiles = new URL('../../data/tiles-v10/', import.meta.url);
const featureRoot = new URL('../../data/features-v4/', import.meta.url);
const readTile = tileReader(tiles);
const ctx = { THREE: adapter, settings: { quality: 'high' } };
const find = (id, rows = LANDMARKS) => rows.find(row => row.id === id);
const bridge = 'ponte-antiga-de-tavira';
const cape = 'farol-do-cabo-de-sao-vicente';
const tol = 1e-5;

function triangleHeight(triangle, x, z) {
  const [[ax, ay, az], [bx, by, bz], [cx, cy, cz]] = triangle;
  const det = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
  if (Math.abs(det) < tol) return undefined;
  const u = ((x - ax) * (cz - az) - (z - az) * (cx - ax)) / det;
  const v = ((bx - ax) * (z - az) - (bz - az) * (x - ax)) / det;
  if (u < -tol || v < -tol || u + v > 1 + tol) return undefined;
  return ay + u * (by - ay) + v * (cy - ay);
}

function highest(parts, x, z) {
  return Math.max(...parts.flatMap(({ triangles }) => triangles.map(face => triangleHeight(face, x, z) ?? -Infinity)));
}

test('W240 source plans reproduce from v10 and register the exact building and wall claims', async t => {
  if (!existsSync(featureRoot) || !existsSync(new URL('manifest.json', tiles))) return t.skip('v10 or features-v4 absent');
  assert.deepEqual(await collectSurvey(fileURLToPath(featureRoot)), plans);
  const { landmarkIndex } = await loadDependencies({ terrain: 'none' });
  for (const [id, plan] of Object.entries(plans)) {
    const row = find(id), anchor = project(0, row.lon, row.lat);
    const distance = Math.hypot(anchor[0] - plan.control[0], anchor[1] - plan.control[1]);
    // The local X or Z axis can carry the longest side of the traced plan.
    const axisError = Math.abs(((row.rotationDeg - plan.axis + 495) % 90) - 45);
    assert.ok(distance < 3 && axisError < 2, JSON.stringify({ id, distance, axisError }));
    assert.ok(Math.abs(groundAt(...anchor) - plan.groundM) < .02);
    for (const osmId of plan.osmIds) {
      assert.equal(matchLandmark(landmarkIndex, 0, { id: osmId, centroid: anchor }), id);
    }
    for (const osmId of plan.lineIds) assert.equal(landmarkIndex.lines.get('0/' + osmId), id);
    t.diagnostic(`${id}: origin error ${distance.toFixed(3)} m, axis error ${axisError.toFixed(3)}°`);
  }
  assert.equal(surveySites.length, 2);
  assert.deepEqual(l2CellOf(...plans[surveySites[0].id].control), [-8, -25]);
  assert.deepEqual(l2CellOf(...plans['castelo-de-silves'].control), [-4, -34]);
});

for (const id of [...Object.keys(plans), bridge]) {
  test(`W240 ${id} retains its main silhouette across three descending LOD budgets`, t => {
    const root = createLandmark(id, ctx);
    try {
      assert.deepEqual(root.levels.map(({ object }) => object.name), ['Near', 'Middle', 'Far']);
      const levels = root.levels.map(({ object }) => meshStats(object));
      assert.ok(levels[0].triangles <= 7500 && levels[0].draws <= 35);
      assert.ok(levels[2].triangles < levels[1].triangles && levels[1].triangles <= levels[0].triangles);
      t.diagnostic(JSON.stringify(levels));
    } finally { disposeLandmark(root); }
  });
}

test('W240 fort character survives in geometry at High', () => {
  const [island, mainland, castle, cathedral] = Object.keys(plans).map(id => createLandmark(id, ctx, 0));
  try {
    const ruin = partsFor(island), fort = partsFor(mainland), walls = partsFor(castle), church = partsFor(cathedral);
    assert.ok(ruin.some(part => part.material === 'landmarks-sul.strata'));
    assert.ok(highest(ruin, 0, 0) < .5, 'The ruined fort must have no roof over its centre');
    assert.ok(highest(ruin, 0, -1.65) > .5, 'Central casemate remnants must be visible');
    assert.ok(highest(fort, 0, 0) < 1, 'The mainland courtyard must remain open');
    assert.ok(highest(fort, .6, -15.75) > 7.7, 'Chapel above the sea battery');
    assert.ok(highest(fort, 1, 21) > .8, 'Access bridge over the ditch');
    for (const role of ['women', 'albarranSouth', 'middle', 'albarranNorth', 'keep', 'secret']) {
      const ring = plans['castelo-de-silves'].parts[role].rings[0];
      const x = ring.reduce((sum, p) => sum + p[0] / ring.length, 0);
      const z = ring.reduce((sum, p) => sum + p[1] / ring.length, 0);
      assert.ok(highest(walls, x, z) > 8, role);
    }
    assert.ok(highest(walls, 0, 0) < 1, 'The castle must leave the alcáçova open');
    assert.ok(highest(church, 9.02, 15.70) > 24, 'The western south tower must retain its cap');
    assert.ok(highest(church, 0, -22) > 12, 'The east apse must retain its stepped silhouette');
    assert.ok(church.some(part => part.material.endsWith('.dark') &&
      part.points.every(([x, y, z]) => Math.abs(x + .7) < 2 && y < 5 && z > 21)));
  } finally { [island, mainland, castle, cathedral].forEach(disposeLandmark); }
});

test('W240 Tavira keeps seven bridge openings and same v10 road and boarding grades', t => {
  const row = find(bridge);
  assert.deepEqual(bridgeForLandmark(bridge).ids, [171894084, 171894073]);
  const axis = bridgeForLine(0, 171894084).axis;
  const origin = project(0, row.lon, row.lat), tile = readTile(0, ...tileOf(0, ...origin));
  if (!tile) return t.skip('Tavira v10 tile absent');
  const way = tile.roads.find(line => line.id === 171894084);
  const [a, b] = [way.pts.slice(0, 2), way.pts.slice(-2)];
  const chord = Math.atan2(a[1] - b[1], b[0] - a[0]) * 180 / Math.PI;
  const axisError = Math.abs(((chord - row.rotationDeg + 450) % 180) - 90);
  assert.ok(axisError < 2, String(axisError));
  const planMid = [(a[0] + b[0]) / 2 + tile.originX, (a[1] + b[1]) / 2 + tile.originY];
  assert.ok(Math.hypot(planMid[0] - origin[0], planMid[1] - origin[1]) < 3);
  const grades = bridgeGradeProfile(bridge), { decks } = buildDeckGround(tile).data;
  for (const [[station, height], id, end] of [[grades[0], 171894073, 1], [grades.at(-1), 171894077, -1]]) {
    const road = tile.roads.find(line => line.id === id);
    assert.ok(Math.abs(road.z.at(end) - height) < .30, JSON.stringify({ id, road: Array.from(road.z), height }));
    const near = decks.flatMap(deck => Array.from(deck.z).filter((_, i) =>
      Math.abs(bridgeStation(axis, tile.originX + deck.pts[2 * i], tile.originY + deck.pts[2 * i + 1]) - station) < .04));
    assert.ok(near.some(z => Math.abs(z - height) < .12));
  }
  for (const tier of [0, 1, 2]) {
    const model = createLandmark(bridge, ctx, tier);
    try {
      const parts = partsFor(model), bayWidths = [9.5, 10.7, 12.1, 12.6, 12.2, 11.6, 10.0];
      const total = bayWidths.reduce((sum, width) => sum + width, 0);
      const masonry = parts.filter(part => part.material === 'landmark.sandstone');
      assert.ok(masonry.length);
      let x = -42.71;
      for (const bay of bayWidths) {
        const w = 85.42 * bay / total, middle = x + w / 2;
        const opening = masonry.flatMap(({ triangles }) => triangles.map(face => triangleHeight(face, middle, 0)))
          .filter(y => y !== undefined);
        assert.ok(opening.length && Math.min(...opening) > 2.45, String(opening));
        x += w;
      }
    } finally { disposeLandmark(model); }
  }
  t.diagnostic(`Tavira v10 chord error ${axisError.toFixed(3)}°`);
});

test('W240 Cape St Vincent retains the lantern, three national LODs and the v10 plateau', t => {
  const row = find(cape, NATIONAL), e = project(0, row.lon, row.lat);
  const tile = readTile(0, ...tileOf(0, ...e));
  if (!tile) return t.skip('Cape St Vincent v10 tile absent');
  const root = createNational(cape, ctx);
  try {
    assert.equal(root.levels.length, 3);
    const parts = partsFor(root);
    const lantern = parts.filter(part => part.material.endsWith('.lighthouseRed') &&
      part.points.every(([, y]) => y >= 20));
    assert.ok(lantern.length > 10);
    const top = Math.max(...lantern.flatMap(part => part.points.map(([, y]) => y)));
    assert.ok(top > 27 && top < 28);
    assert.ok(parts.some(part => part.material.endsWith('.white') && part.points.some(([, y]) => y < 1)));
    assert.ok(groundAt(...e) >= 57.8);
    assert.ok(tile.buildings.some(b => b.id === 156529305 && b.flags & BF.LANDMARK));
    t.diagnostic(`Cape v10 model datum ${groundAt(...e).toFixed(2)} m ASL`);
  } finally { disposeLandmark(root); }
});
