import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/centro/index.js';
import { W237_SURVEY } from '../../client/landmarks/centro/w237-data.js';
import { collectW237Survey, surveySites, tileSurvey } from '../../client/landmarks/centro/w237-survey.mjs';
import { collectSurveyControls } from '../../client/landmarks/audit/survey-controls.mjs';
import { bearingDifference, longAxis } from '../../client/landmarks/audit/geometry.mjs';
import { containsPoint } from '../../client/buildings/polygon.js';
import { indexLandmarkRegistries, matchLandmark } from '../../pipeline/bake/inputs.js';
import { LC, BF } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { decodePng } from '../../tools/qa/png.mjs';
import { adapter as THREE, bounds3, measurePlan, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { cameras } from './w237-evidence.mjs';

const castle = 'castelo-de-almourol';
const palace = 'palace-hotel-do-bucaco';
const village = 'aldeia-do-piodao';
const tiles = 'data/tiles-v10';
const features = 'data/features-v4';
const missingTiles = !existsSync(tiles + '/0/0');
const missingSources = missingTiles || !existsSync(features + '/0');
const evidence = new URL('./evidence/w237/', import.meta.url);
const make = (id, tier) => createLandmark(id, { THREE, settings: { quality: 'high' },
  groundZ: W237_SURVEY[id].groundM }, tier);
const plan = ([x, , z]) => [x, -z];
const planRings = rings => rings.map(ring => ring.map(([x, z]) => [x, -z]));

function zone(site, x, z) {
  const [e, n] = project(0, site.lon, site.lat);
  const a = site.rotationDeg * Math.PI / 180;
  return [e + x * Math.cos(a) - z * Math.sin(a), n - x * Math.sin(a) - z * Math.cos(a)];
}

for (const id of Object.keys(W237_SURVEY)) {
  test(id + ' has three distance tiers and keeps landmark material and drawing budgets', t => {
    const root = make(id);
    try {
      assert.equal(root.userData.landmark, id);
      assert.ok(root.isLOD);
      assert.equal(root.levels.length, 3);
      assert.deepEqual(root.levels.map(({ object }) => object.visible), [true, false, false]);
      assert.ok(root.levels[1].distance > 100 && root.levels[2].distance > root.levels[1].distance);
      for (const { hysteresis } of root.levels) assert.equal(hysteresis, .1);
      const common = meshStats(root.children[0]);
      const stats = root.levels.map(({ object }) => {
        const tier = meshStats(object);
        return { triangles: common.triangles + tier.triangles, draws: common.draws + tier.draws };
      });
      assert.ok(stats[0].triangles < 26000 && stats[0].draws <= 30);
      assert.ok(stats[0].triangles > stats[1].triangles && stats[1].triangles > stats[2].triangles);
      root.traverse(mesh => {
        if (!mesh.isMesh) return;
        const { position, uv, normal } = mesh.geometry.attributes;
        assert.ok(position.array.every(Number.isFinite));
        if (uv) assert.equal(uv.count, position.count);
        if (normal) assert.equal(normal.count, position.count);
      });
      t.diagnostic(JSON.stringify(stats));
    } finally { disposeLandmark(root); }
  });
}

test('survey replays from features-v4 and pins placement, claim ownership, and cell changes',
  { skip: missingSources && 'National feature or tile data unavailable' }, async t => {
    assert.deepEqual(await collectW237Survey(), W237_SURVEY);
    const audited = await collectSurveyControls(surveySites, features);
    const index = indexLandmarkRegistries([LANDMARKS]);
    const { tileAt } = tileSurvey();
    const additions = [];
    for (const [id, site] of Object.entries(W237_SURVEY)) {
      const record = LANDMARKS.find(entry => entry.id === id);
      const tilesByBuilding = new Map();
      assert.deepEqual([record.lat, record.lon, record.rotationDeg], [site.lat, site.lon, site.rotationDeg]);
      const [e, n] = project(0, record.lon, record.lat);
      for (const part of site.parts.filter(p => p.ref[0] === 'b')) {
        const osmId = Number(part.ref.slice(2));
        assert.equal(matchLandmark(index, 0, { id: osmId, centroid: [e, n], tags: {} }), id);
        const ring = part.rings[0].map(point => zone(site, ...point));
        const axes = [0, 1].map(axis => ring.map(p => p[axis]));
        const ownerPoint = axes.map(a => (Math.min(...a) + Math.max(...a)) / 2);
        const tile = await tileAt(ownerPoint);
        const baked = tile.buildings.find(b => b.id === osmId);
        assert.ok(baked, part.ref + ' missing from v10');
        tilesByBuilding.set(osmId, baked);
        if (baked.landmark !== id || !(baked.flags & BF.LANDMARK)) additions.push([osmId, part.cell]);
      }
      assert.equal(tilesByBuilding.size, record.osmIds.length);
    }
    // W237 asked for a rebake of cell 0/3/7 to claim 196924833 and 532951364; the v10 tiles now carry them.
    assert.deepEqual(additions, []);
    t.diagnostic(JSON.stringify([...audited.values()].map(({ control }) => control)));
  });

test('castle ward, palace range and parish church retain their OSM plan centroids and axes', t => {
  const results = [];
  for (const [id, finish] of [[castle, 'landmark.sandstone'],
    [palace, 'landmark.tile'], [village, 'landmark.tile']]) {
    const root = make(id, 0);
    const ref = planRings(W237_SURVEY[id].parts[0].rings);
    const roof = partsFor(root.children[0]).filter(p => p.material === finish && p.instance === undefined);
    const physical = roof.map(part => {
      const triangles = part.triangles.filter(face => {
        const [x, z] = [0, 2].map(axis => (face[0][axis] + face[1][axis] + face[2][axis]) / 3);
        return containsPoint(ref[0], x, -z);
      });
      return { points: triangles.flat(), triangles };
    });
    try {
      const measured = measurePlan(physical, ref);
      const assetBearing = longAxis(physical.flatMap(p => p.points.map(plan))).bearing;
      const surveyBearing = longAxis(ref.flat()).bearing;
      const difference = Math.abs(bearingDifference(assetBearing, surveyBearing));
      assert.ok(measured.centroidErrorM < 3, `${id} centroid ${measured.centroidErrorM}`);
      assert.ok(difference < 2, `${id} axis ${difference}`);
      results.push({ id, centroid: measured.centroidErrorM, difference });
    } finally { disposeLandmark(root); }
  }
  t.diagnostic(JSON.stringify(results));
});

test('Almourol preserves ten mapped tower stations, a tall central keep and dry rock at the foot',
  { skip: missingTiles && 'National tiles unavailable' }, async t => {
    const site = W237_SURVEY[castle], model = make(castle, 0);
    try {
      const parts = partsFor(model.children[0]);
      const body = parts.filter(p => p.material === 'landmark.granite' && p.instance !== undefined)
        .map(p => bounds3([p])).filter(p => p.top - p.bottom > 4);
      assert.equal(body.length, 10);
      assert.ok(bounds3(parts).top > 19.9);
      const { tileAt, ground } = tileSurvey();
      const visibleHeights = [];
      for (const [x, z, base, top] of site.towers) {
        const point = zone(site, x, z), tile = await tileAt(point);
        const terrain = await ground(point);
        const e = Math.floor((point[0] - tile.originX) / 4), n = Math.floor((point[1] - tile.originY) / 4);
        const land = tile.landcover.cls[n * tile.landcover.n + e];
        assert.ok(land !== LC.WATER && land !== LC.SEA, 'tower is mapped on land');
        assert.ok(terrain - site.waterM > 8, 'rock must stand above the water surface');
        assert.ok(site.groundM + base < terrain && site.groundM + top > terrain + 6.5);
        assert.ok(body.some(p => Math.hypot(p.x - x, p.z - z) < .02 && terrain > p.bottom + site.groundM - 1.8));
        visibleHeights.push(top + site.groundM - terrain);
      }
      assert.ok(Math.max(...visibleHeights) - Math.min(...visibleHeights) > 2.5);
      assert.ok(parts.some(p => p.material === 'landmark.mourosGranite'));
      assert.ok(partsFor(model).filter(p => p.material === 'landmarks-centro.hedge').length >= 30);
      t.diagnostic('Tower heights above the mesh ' + visibleHeights.map(h => h.toFixed(2)).join(', '));
    } finally { disposeLandmark(model); }
  });

test('the Buçaco loggia contains open bays, recessed tile panels and an armillary above the turret', () => {
  const site = W237_SURVEY[palace], root = make(palace, 0);
  try {
    const parts = partsFor(root), [main, arcade] = site.parts;
    const panels = parts.filter(p => p.material === 'landmark.azulejo');
    assert.ok(panels.length >= 15);
    const spandrels = parts.filter(p => p.material === 'landmark.lioz' && p.instance === undefined)
      .flatMap(p => p.triangles).filter(face => face.some(v => Math.abs(v[1] - (site.entry + 4.1)) < .01) &&
        face.every(v => v[1] >= site.entry + 2.44));
    assert.ok(spandrels.length >= panels.length * 8, 'open intrados spandrels above the piers');
    const sphere = parts.filter(p => p.material === 'landmark.iron' && bounds3([p]).bottom > site.entry + 46);
    assert.ok(sphere.length >= 60);
    assert.ok(Math.abs(bounds3(sphere).top - site.entry - 50.23) < .08);
    assert.ok(parts.some(p => p.material === 'landmarks-centro.hedge'));
    const eastBay = [20, 0];
    assert.ok(containsPoint(arcade.rings[0], ...eastBay) && !containsPoint(main.rings[0], ...eastBay));
  } finally { disposeLandmark(root); }
});

test('Piódão rises on the surveyed slope and keeps slate, blue joinery and four church buttresses', () => {
  const site = W237_SURVEY[village], root = make(village, 0);
  try {
    const parts = partsFor(root), church = site.parts[0];
    assert.ok(Math.max(...site.parts.map(p => p.y)) - Math.min(...site.parts.map(p => p.y)) > 40);
    assert.ok(parts.some(p => p.material === 'landmarks-centro.slate'));
    assert.ok(parts.filter(p => p.material === 'landmarks-centro.blue').length >= 65);
    const front = church.rings[0][0][1];
    const buttresses = parts.filter(p => p.material === 'landmarks-centro.whitewash' && p.instance !== undefined)
      .map(p => bounds3([p])).filter(p => p.top - p.bottom > 6 && Math.abs(p.z - front) < .30);
    assert.equal(buttresses.length, 4);
  } finally { disposeLandmark(root); }
});

test('matched before and after plans and elevations decode, and the six cameras clear v10',
  { skip: missingTiles && 'National tiles unavailable' }, async () => {
    for (const id of Object.keys(W237_SURVEY)) for (const view of ['plan', 'elevation']) {
      const before = decodePng(await readFile(new URL(`${id}-${view}-before.png`, evidence)));
      const after = decodePng(await readFile(new URL(`${id}-${view}-after.png`, evidence)));
      assert.deepEqual([before.width, before.height], [after.width, after.height]);
      assert.notDeepEqual(before.rgba, after.rgba);
    }
    const replay = await cameras();
    assert.equal(replay.length, 6);
    assert.deepEqual(replay, JSON.parse(await readFile(new URL('cameras.json', evidence))));
  });
